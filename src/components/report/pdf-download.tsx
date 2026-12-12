import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import type { Locale } from "@/contracts/locale";
import type { PdfState } from "@/contracts/report-file";

/**
 * The report's PDF: a download link once it is stored (S3), otherwise what is happening.
 * The link goes to a server route that checks sign-in and ownership, then hands out a
 * 60-second storage link. Works without JavaScript.
 */
export async function PdfDownload({
  locale,
  reportRequestId,
  state,
  kind = "baseline",
}: {
  locale: Locale;
  reportRequestId: string;
  state: PdfState;
  /** The free report's PDF, or the paid deep report's (S4). */
  kind?: "baseline" | "deep";
}) {
  if (state === "none") return null;
  const t = await getTranslations({ locale, namespace: "reportPage.pdf" });
  if (state === "stored")
    return (
      <div className="mt-6 flex justify-end">
        <a
          href={`/api/reports/${reportRequestId}/pdf?locale=${locale}${kind === "deep" ? "&kind=deep" : ""}`}
          className={buttonClass("secondary")}
        >
          {kind === "deep" ? t("downloadDeep") : t("download")}
        </a>
      </div>
    );
  if (state === "failed")
    return (
      <p
        className="mt-6 rounded-xl bg-neutral-0 p-4 text-slate-500 shadow-card"
        role="status"
      >
        {t("failed")}
      </p>
    );
  return (
    <div
      className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-0 p-4 shadow-card"
      role="status"
      aria-live="polite"
    >
      <p className="text-navy-900">
        <span className="font-semibold">{t("preparing")}</span>{" "}
        <span className="text-slate-500">{t("preparingHint")}</span>
      </p>
      <a href="" className={buttonClass("secondary")}>
        {t("refresh")}
      </a>
    </div>
  );
}
