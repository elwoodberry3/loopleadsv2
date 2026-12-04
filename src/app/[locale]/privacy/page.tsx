import { SiteHeader } from "@/components/ui/site-header";
import { PRIVACY_COPY } from "@/content/product";

export const metadata = { title: "Privacy notice — LoopLeads" };

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          Privacy notice
        </h1>
        <p className="mt-2 text-sm font-semibold text-orange-700">
          {PRIVACY_COPY.status}
        </p>
        {PRIVACY_COPY.sections.map((s) => (
          <section key={s.title} className="mt-8">
            <h2 className="font-display text-xl font-bold text-navy-900">
              {s.title}
            </h2>
            <p className="mt-2 text-slate-500">{s.body}</p>
          </section>
        ))}
      </main>
    </>
  );
}
