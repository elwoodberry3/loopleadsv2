import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FreeReportView } from "@/components/report/report-view";
import { getFixtureReportPreview } from "@/use-cases/report/get-report-preview";

export const metadata: Metadata = {
  title: "Report preview (example data) · LoopLeads",
  robots: { index: false, follow: false },
};

/** Development-only preview of the free report, rendered from the fixture. */
export default function ReportPreviewPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <FreeReportView report={getFixtureReportPreview()} />;
}
