import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/ui/site-header";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("title")}
        </h1>
        <p className="mt-4 text-lg text-slate-500">{t("body")}</p>
        <Link href="/" className={`${buttonClass()} mt-6`}>
          {t("home")}
        </Link>
      </main>
    </>
  );
}
