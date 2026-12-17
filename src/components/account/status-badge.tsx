import { getTranslations } from "next-intl/server";
import type { Locale } from "@/contracts/locale";
import type { LibraryStatus } from "@/contracts/library";

const TONE: Record<LibraryStatus, string> = {
  awaiting_payment: "bg-orange-100 text-orange-700",
  queued: "bg-neutral-100 text-navy-900",
  generating: "bg-neutral-100 text-navy-900",
  preparing: "bg-neutral-100 text-navy-900",
  ready: "bg-good/10 text-good-700",
  failed: "bg-bad/10 text-bad-700",
  refunded: "bg-neutral-100 text-slate-500",
};

/** One report status in words (CR §9.2), never color alone. */
export async function StatusBadge({
  locale,
  status,
}: {
  locale: Locale;
  status: LibraryStatus;
}) {
  const t = await getTranslations({ locale, namespace: "account.status" });
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${TONE[status]}`}
    >
      {t(status)}
    </span>
  );
}
