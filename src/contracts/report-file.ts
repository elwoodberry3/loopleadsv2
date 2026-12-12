/** What the account shows for a report's PDF (S3, ADR-0010). */
export const PDF_STATES = ["none", "preparing", "stored", "failed"] as const;
export type PdfState = (typeof PDF_STATES)[number];
