import "server-only";
import { chromium, type Browser } from "playwright-core";

export type PdfRenderResult =
  | { ok: true; bytes: Uint8Array }
  | {
      ok: false;
      code: string;
      /** Where it failed and the browser's error text (no personal data), for the log. */
      stage?: string;
      detail?: string;
    };

export type PdfRenderer = (input: {
  /** The print page to load. Its origin is the only origin the browser may reach. */
  url: string;
  /** Sent only to that origin (print token, deployment protection bypass). */
  headers: Record<string, string>;
  /** Footer HTML (Chromium print template: escape everything you put in it). */
  footerTemplate: string;
}) => Promise<PdfRenderResult>;

/**
 * Prints a page to a tagged (screen-reader friendly) PDF with headless Chromium, so the
 * PDF is the same report page the customer sees (S3 decision, 2026-12-12).
 *
 * On Vercel the browser comes from @sparticuz/chromium; locally from PDF_CHROMIUM_PATH or
 * Playwright's own download. Requests to any other origin are blocked, so the print
 * token never leaves the site and no analytics run during printing.
 */
export function createChromiumRenderer(opts: {
  executablePath?: string;
  serverless: boolean;
  timeoutMs?: number;
}): PdfRenderer {
  const timeout = opts.timeoutMs ?? 45_000;
  return async ({ url, headers, footerTemplate }) => {
    const origin = new URL(url).origin;
    let browser: Browser | null = null;
    let stage = "launch";
    try {
      browser = await launch(opts);
      stage = "load";
      const page = await browser.newPage();
      page.setDefaultTimeout(timeout);
      await page.route("**/*", (route) => {
        const req = route.request();
        if (new URL(req.url()).origin !== origin) return route.abort();
        return route.continue({ headers: { ...req.headers(), ...headers } });
      });
      await page.emulateMedia({ media: "print", reducedMotion: "reduce" });
      const res = await page.goto(url, { waitUntil: "networkidle", timeout });
      if (!res || res.status() !== 200)
        return { ok: false, code: `print_page_${res?.status() ?? "none"}` };
      // The print page marks itself ready; anything else (a 404 page) is not a report.
      if (!(await page.locator("[data-print-ready]").count()))
        return { ok: false, code: "print_page_not_report" };
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      stage = "print";
      const pdf = await page.pdf({
        format: "Letter",
        printBackground: true,
        tagged: true,
        outline: true,
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate,
        margin: {
          top: "0.5in",
          bottom: "0.7in",
          left: "0.5in",
          right: "0.5in",
        },
      });
      return { ok: true, bytes: new Uint8Array(pdf) };
    } catch (error) {
      const name = error instanceof Error ? error.name : "Error";
      return {
        ok: false,
        code: name === "TimeoutError" ? "print_timeout" : "print_error",
        stage,
        detail:
          error instanceof Error ? error.message.slice(0, 300) : undefined,
      };
    } finally {
      await browser?.close().catch(() => undefined);
    }
  };
}

async function launch(opts: {
  executablePath?: string;
  serverless: boolean;
}): Promise<Browser> {
  if (opts.serverless) {
    const { default: Sparticuz } = await import("@sparticuz/chromium");
    return chromium.launch({
      executablePath: await Sparticuz.executablePath(),
      args: Sparticuz.args,
      headless: true,
    });
  }
  return chromium.launch({
    executablePath: opts.executablePath,
    headless: true,
  });
}
