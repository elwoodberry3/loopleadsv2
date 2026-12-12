"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { startCheckout } from "@/use-cases/checkout/checkout";
import { checkoutOrigin, checkoutReturnUrls } from "@/use-cases/checkout/urls";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";

/** "Get the full report": sends the visitor to Stripe's hosted checkout page. */
export async function startCheckoutAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const checkPath = getPathname({ href: "/check", locale });
  if (!isFunnelEnabled()) redirect(checkPath);
  const origin = checkoutOrigin((await headers()).get("host"));
  const result = await startCheckout(
    (await cookies()).get(COOKIES.session)?.value,
    checkoutReturnUrls(origin, checkPath),
    locale,
  );
  if (result.kind === "redirect") redirect(result.url);
  redirect(result.kind === "error" ? `${checkPath}?checkout=error` : checkPath);
}
