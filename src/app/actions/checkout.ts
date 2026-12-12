"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { reportPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { currentAccount } from "@/use-cases/accounts/auth";
import { startCheckout } from "@/use-cases/checkout/checkout";
import { checkoutOrigin, checkoutReturnUrls } from "@/use-cases/checkout/urls";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";
import { z } from "zod";

/** "Get the full report": signed-in customers only; sends them to Stripe's checkout page. */
export async function startCheckoutAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const reportId = z.uuid().safeParse(formData.get("report"));
  if (!isFunnelEnabled() || !reportId.success)
    redirect(getPathname({ href: "/account", locale }));
  const path = reportPath(reportId.data);
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  if (state.state !== "signed_in")
    redirect(
      `${getPathname({ href: "/sign-in", locale })}?next=${encodeURIComponent(path)}`,
    );
  const pagePath = getPathname({ href: path, locale });
  const origin = checkoutOrigin((await headers()).get("host"));
  const result = await startCheckout(
    state.account,
    reportId.data,
    checkoutReturnUrls(origin, pagePath),
    locale,
  );
  if (result.kind === "redirect") redirect(result.url);
  redirect(result.kind === "error" ? `${pagePath}?checkout=error` : pagePath);
}
