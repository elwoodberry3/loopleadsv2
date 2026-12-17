import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LISTING_SITES } from "@/contracts/deep-report";
import {
  LISTING_FIELDS,
  LISTING_STATUSES,
  type ListingEntry,
  type ListingSite,
} from "@/contracts/listings";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";

/**
 * "Your other listings" (S6): what the customer tells us about Bing, Apple Maps, Facebook,
 * BBB and Angi. A plain form post, so it works without JavaScript. Saved answers are used
 * by every later full report of this business; delivered reports never change.
 */
export async function ListingsCard({
  locale,
  reportRequestId,
  businessName,
  entries,
  action,
  notice,
  invalid,
}: {
  locale: Locale;
  reportRequestId: string;
  businessName: string;
  entries: readonly ListingEntry[];
  action: (formData: FormData) => Promise<void>;
  notice: "saved" | "invalid" | "error" | null;
  invalid: readonly ListingSite[];
}) {
  const [t, tSites] = await Promise.all([
    getTranslations({ locale, namespace: "reportPage.listings" }),
    getTranslations({ locale, namespace: "deep.listingSites" }),
  ]);
  const saved = (site: ListingSite) => entries.find((e) => e.site === site);
  return (
    <Card id="listings" className="mt-8 scroll-mt-6 p-6 sm:p-10">
      <h2 className="font-display text-xl font-extrabold text-navy-900">
        {t("title")}
      </h2>
      <p className="mt-1 text-slate-500">
        {t("intro", { business: businessName })}
      </p>
      {notice ? (
        <p
          role={notice === "saved" ? "status" : "alert"}
          className={`mt-4 rounded-xl p-3 text-sm ${
            notice === "saved"
              ? "bg-good/10 text-good-700"
              : "bg-bad/10 text-bad-700"
          }`}
        >
          {notice === "invalid"
            ? t("invalid", {
                sites: invalid.map((s) => tSites(s)).join(", "),
              })
            : t(notice)}
        </p>
      ) : null}
      <form action={action} className="mt-6 flex flex-col gap-6">
        <input type="hidden" name={LOCALE_FIELD} value={locale} />
        <input type="hidden" name="report" value={reportRequestId} />
        {LISTING_SITES.map((site) => {
          const entry = saved(site);
          const urlId = `listing-${site}-url`;
          return (
            <fieldset
              key={site}
              className="rounded-xl border border-neutral-200 p-4"
            >
              <legend className="px-1 font-semibold text-navy-900">
                {tSites(site)}
              </legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {LISTING_STATUSES.map((status) => (
                  <label
                    key={status}
                    className="inline-flex min-h-11 items-center gap-2 text-navy-900"
                  >
                    <input
                      type="radio"
                      name={LISTING_FIELDS.status(site)}
                      value={status}
                      defaultChecked={entry?.status === status}
                      className="size-5 accent-navy-900"
                    />
                    {t(`status.${status}`)}
                  </label>
                ))}
              </div>
              <label
                htmlFor={urlId}
                className="mt-3 block text-sm font-semibold text-navy-900"
              >
                {t("url")}
              </label>
              <input
                id={urlId}
                name={LISTING_FIELDS.url(site)}
                type="url"
                inputMode="url"
                maxLength={300}
                defaultValue={entry?.url ?? ""}
                placeholder="https://"
                aria-describedby={`${urlId}-hint`}
                aria-invalid={invalid.includes(site) || undefined}
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-500 bg-neutral-0 px-3 text-navy-900"
              />
              <p id={`${urlId}-hint`} className="mt-1 text-sm text-slate-500">
                {t("urlHint")}
              </p>
            </fieldset>
          );
        })}
        <div>
          <Button type="submit">{t("save")}</Button>
        </div>
      </form>
    </Card>
  );
}
