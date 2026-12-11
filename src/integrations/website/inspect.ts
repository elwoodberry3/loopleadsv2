import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Reads a business's own public website for the baseline checks: the home page text,
 * LocalBusiness markup, robots.txt and a sitemap. Untrusted input, so: http(s) only, default
 * ports, no credentials, public IP addresses only (checked on every redirect hop), at most
 * 3 redirects, 1 MB per response, short timeouts. Nothing is executed or stored except the
 * observed facts.
 */
export type WebsiteInspection =
  | {
      status: "ok";
      finalUrl: string;
      text: string;
      hasLocalBusinessMarkup: boolean;
      allowsAiCrawlers: boolean | null;
      sitemap: boolean | null;
    }
  | { status: "unreachable"; code: string };

/**
 * Failures that say something about the site itself (no such domain, page gone). Anything
 * else (blocked by bot protection, rate limits, timeouts, server errors) is about our
 * check and must not be reported to the owner as "your website didn't load".
 */
export function isDefiniteFailure(code: string): boolean {
  return code === "dns_not_found" || code === "http_404" || code === "http_410";
}

function failureCode(e: unknown): string {
  const err = e as {
    code?: string;
    cause?: { code?: string };
    name?: string;
    message?: string;
  };
  const code = err.code ?? err.cause?.code;
  if (code === "ENOTFOUND") return "dns_not_found";
  if (err.name === "TimeoutError") return "timeout";
  return (code ?? err.message ?? "fetch_failed").slice(0, 40);
}

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const USER_AGENT = "LoopLeadsBaselineCheck/1.0 (+https://loopleads.app)";

/** Crawlers whose access matters for AI and search visibility. */
export const CHECKED_CRAWLERS = [
  "OAI-SearchBot",
  "PerplexityBot",
  "Googlebot",
  "Bingbot",
];

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("ff")
  );
}

export type Resolver = (host: string) => Promise<string[]>;
const defaultResolver: Resolver = async (host) =>
  (await lookup(host, { all: true })).map((a) => a.address);

/** Throws unless the URL is a public http(s) address. */
export async function assertPublicUrl(
  raw: string,
  resolve: Resolver = defaultResolver,
): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("scheme");
  if (url.username || url.password) throw new Error("credentials");
  if (url.port && url.port !== "80" && url.port !== "443")
    throw new Error("port");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) throw new Error("ip_literal");
  if (
    !host.includes(".") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    throw new Error("host");
  const addresses = await resolve(host);
  if (!addresses.length || addresses.some(isPrivateAddress))
    throw new Error("private_address");
  return url;
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

type Got = { status: number; url: string; body: string };

async function safeGet(
  raw: string,
  doFetch: typeof fetch,
  resolve: Resolver,
): Promise<Got> {
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertPublicUrl(current, resolve);
    const res = await doFetch(url, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain,*/*" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, url).toString();
      continue;
    }
    return {
      status: res.status,
      url: url.toString(),
      body: await readCapped(res),
    };
  }
  throw new Error("too_many_redirects");
}

/** Visible text: scripts, styles and tags removed; entities for spaces and & decoded. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const LOCAL_TYPES =
  /"@type"\s*:\s*(?:"|\[[^\]]*")(?:LocalBusiness|HomeAndConstructionBusiness|HVACBusiness|Plumber|Electrician|RoofingContractor|GeneralContractor|HousePainter|Locksmith|MovingCompany|ProfessionalService)"/;

export function hasLocalBusinessMarkup(html: string): boolean {
  const blocks =
    html.match(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ??
    [];
  return blocks.some((b) => LOCAL_TYPES.test(b));
}

/**
 * Whether robots.txt lets the checked crawlers fetch the home page. A crawler is blocked
 * only by "Disallow: /" in the group that applies to it (its own group, else "*").
 */
export function robotsAllows(
  robots: string,
  agents = CHECKED_CRAWLERS,
): boolean {
  const groups: { agents: string[]; disallowRoot: boolean }[] = [];
  let current: { agents: string[]; disallowRoot: boolean } | null = null;
  let lastWasAgent = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], disallowRoot: false };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (current && field === "disallow" && value === "/")
      current.disallowRoot = true;
  }
  return agents.every((agent) => {
    const own = groups.find((g) => g.agents.includes(agent.toLowerCase()));
    const group = own ?? groups.find((g) => g.agents.includes("*"));
    return !group?.disallowRoot;
  });
}

export async function inspectWebsite(
  website: string,
  deps: { fetch?: typeof fetch; resolve?: Resolver } = {},
): Promise<WebsiteInspection> {
  const doFetch = deps.fetch ?? fetch;
  const resolve = deps.resolve ?? defaultResolver;
  let home: Got;
  try {
    home = await safeGet(website, doFetch, resolve);
  } catch (e) {
    return { status: "unreachable", code: failureCode(e) };
  }
  if (home.status >= 400)
    return { status: "unreachable", code: `http_${home.status}` };

  const origin = new URL(home.url).origin;
  let allowsAiCrawlers: boolean | null = null;
  let sitemapFromRobots = false;
  try {
    const robots = await safeGet(`${origin}/robots.txt`, doFetch, resolve);
    if (robots.status === 200) {
      allowsAiCrawlers = robotsAllows(robots.body);
      sitemapFromRobots = /^\s*sitemap\s*:/im.test(robots.body);
    } else if (robots.status === 404 || robots.status === 410)
      allowsAiCrawlers = true;
  } catch {
    allowsAiCrawlers = null;
  }
  let sitemap: boolean | null = sitemapFromRobots ? true : null;
  if (!sitemapFromRobots) {
    try {
      const s = await safeGet(`${origin}/sitemap.xml`, doFetch, resolve);
      sitemap =
        s.status === 200
          ? /<(urlset|sitemapindex)/i.test(s.body)
          : s.status === 404
            ? false
            : null;
    } catch {
      sitemap = null;
    }
  }
  return {
    status: "ok",
    finalUrl: home.url,
    text: visibleText(home.body).slice(0, 200_000),
    hasLocalBusinessMarkup: hasLocalBusinessMarkup(home.body),
    allowsAiCrawlers,
    sitemap,
  };
}
