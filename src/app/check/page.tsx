import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { COOKIES } from "@/contracts/cookies";
import { FREE_PRODUCT_NAME } from "@/content/product";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { getIntakeStatus } from "@/use-cases/intake/get-intake-status";

// Reads the session cookie at request time and blocks on the server, so the page
// works with JavaScript off (no streamed Suspense content).
export const instant = false;

export const metadata = {
  title: "Your request — LoopLeads",
  robots: { index: false },
};

export default async function CheckPage() {
  if (!isFunnelEnabled()) notFound();
  const status = await getIntakeStatus(
    (await cookies()).get(COOKIES.session)?.value,
  );

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <Card className="motion-rise mt-6 p-6 sm:p-10">
          {status.state === "active" ? (
            <>
              <p className="text-sm font-semibold text-good-700">
                Request saved
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-navy-900">
                Thanks. Next, tell us about your business.
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                To prepare your {FREE_PRODUCT_NAME}, we need your business name
                and the area you serve. That step is still being built on this
                preview.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy-900">
                {status.state === "expired"
                  ? "This request has expired"
                  : "We couldn't find your request"}
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                Start again from the home page. It takes under a minute.
              </p>
              <LinkButton href="/" className="mt-6">
                Start again
              </LinkButton>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
