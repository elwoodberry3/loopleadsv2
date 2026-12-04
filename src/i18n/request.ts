import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
import * as rootParams from "next/root-params";
import { routing } from "./routing";

/**
 * Messages for the active locale. Pages read it from the `[locale]` root param (keeps them
 * static); Server Actions and route handlers pass the locale explicitly, because root
 * params are not available there.
 */
export default getRequestConfig(async ({ locale }) => {
  const requested = locale ?? (await rootParams.locale());
  if (!hasLocale(routing.locales, requested)) notFound();
  return {
    locale: requested,
    messages: (await import(`../content/messages/${requested}.json`)).default,
  };
});
