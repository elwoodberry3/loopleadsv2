import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { COOKIES } from "@/contracts/cookies";
import type { Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { getIntakeStatus } from "@/use-cases/intake/get-intake-status";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

// Reads the session cookie at request time and blocks on the server, so the page
// works with JavaScript off (no streamed Suspense content).
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return { title: t("checkTitle"), robots: { index: false } };
}

export default async function CheckPage({
  params,
}: PageProps<"/[locale]/check">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  // Per-request page: the session status depends on the cookie and the current time.
  await connection();
  const token = (await cookies()).get(COOKIES.session)?.value;
  const status = await getIntakeStatus(token);
  const [t, tProduct] = await Promise.all([
    getTranslations("check"),
    getTranslations("product"),
  ]);

  return (
    <>
      <SiteHeader path="/check" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <Card className="motion-rise mt-6 p-6 sm:p-10">
          {status.state === "active" ? (
            <>
              <p className="text-sm font-semibold text-good-700">
                {t("saved")}
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-navy-900">
                {t("title")}
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                {t("body", { product: tProduct("freeName") })}
              </p>
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy-900">
                {status.state === "expired"
                  ? t("expiredTitle")
                  : t("missingTitle")}
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                {t("startAgainBody")}
              </p>
              <Link href="/" className={`${buttonClass()} mt-6`}>
                {t("startAgain")}
              </Link>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
