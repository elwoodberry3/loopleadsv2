import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { reportPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import { getPathname } from "@/i18n/navigation";
import { currentAccount } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";
import { reportPdfDownload } from "@/use-cases/reports/download";

/**
 * Report PDF download (ADR-0010): sign-in and an ownership check on the server, then a
 * redirect to a storage link that expires in 60 seconds. Nothing here is cacheable.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/reports/[reportId]/pdf">,
): Promise<Response> {
  const { reportId } = await ctx.params;
  if (!isFunnelEnabled() || !z.uuid().safeParse(reportId).success)
    return notFound();
  const locale = parseLocale(request.nextUrl.searchParams.get("locale"));
  const path = reportPath(reportId.toLowerCase());
  const go = (to: string) => {
    const res = NextResponse.redirect(new URL(to, request.url), 303);
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  };
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  if (state.state === "refresh")
    return go(
      `/api/auth/refresh?next=${encodeURIComponent(path)}&locale=${locale}`,
    );
  if (state.state !== "signed_in")
    return go(
      `${getPathname({ href: "/sign-in", locale })}?next=${encodeURIComponent(path)}`,
    );
  const which =
    request.nextUrl.searchParams.get("kind") === "deep" ? "deep" : "baseline";
  const result = await reportPdfDownload(
    state.account,
    reportId.toLowerCase(),
    which,
  );
  switch (result.kind) {
    case "redirect":
      return go(result.url);
    case "not_ready":
      return go(getPathname({ href: path, locale }));
    case "not_found":
      return notFound();
    case "rate_limited":
      return new Response(null, {
        status: 429,
        headers: { "retry-after": "600", "cache-control": "no-store" },
      });
    case "unavailable":
      return new Response(null, {
        status: 503,
        headers: { "cache-control": "no-store" },
      });
  }
}

const notFound = () =>
  new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
