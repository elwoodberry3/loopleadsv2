"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { reportPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import { parseListingsForm } from "@/contracts/listings";
import { LOCALE_FIELD, LOCALES } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import {
  chooseEmailLanguage,
  startAccountReport,
  updateListings,
} from "@/use-cases/accounts/library";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { isFunnelEnabled, secureCookies } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";

/** "Start a new report": straight to the calculator, no landing form (S6). */
export async function startReportAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  if (!isFunnelEnabled()) redirect(getPathname({ href: "/", locale }));
  const account = await requireAccount(locale, "/account");
  const started = await startAccountReport(account);
  // An account without a lead (signed in without ever requesting a report) fills in the
  // website's short form first, which creates it.
  if (!started)
    redirect(`${getPathname({ href: "/register", locale })}?form=1`);
  (await cookies()).set(COOKIES.session, started.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    maxAge: started.maxAge,
  });
  redirect(getPathname({ href: "/check", locale }));
}

/** Saves what the customer told us about their other listings, then back to the report. */
export async function saveListingsAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const reportId = z.uuid().safeParse(formData.get("report"));
  if (!isFunnelEnabled() || !reportId.success)
    redirect(getPathname({ href: "/account", locale }));
  const path = reportPath(reportId.data);
  const account = await requireAccount(locale, path);
  const pagePath = getPathname({ href: path, locale });
  const parsed = parseListingsForm(formData);
  if (!parsed.ok)
    redirect(
      `${pagePath}?listings=invalid&sites=${parsed.invalid.join(",")}#listings`,
    );
  const saved = await updateListings(account, reportId.data, parsed.entries);
  redirect(`${pagePath}?listings=${saved ? "saved" : "error"}#listings`);
}

/** Settings: the language of account emails. */
export async function chooseLanguageAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  if (!isFunnelEnabled()) redirect(getPathname({ href: "/", locale }));
  const account = await requireAccount(locale, "/account/settings");
  const chosen = z.enum(LOCALES).safeParse(formData.get("emailLocale"));
  const page = getPathname({ href: "/account/settings", locale });
  if (!chosen.success) redirect(`${page}?saved=0`);
  await chooseEmailLanguage(account, chosen.data);
  redirect(`${page}?saved=1`);
}
