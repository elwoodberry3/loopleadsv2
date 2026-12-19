/**
 * Plain, accessible transactional email: one heading, a few paragraphs, one button.
 * Pure; all copy comes from the caller (translated messages). Values are HTML-escaped.
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export type SimpleEmail = {
  lang: string;
  heading: string;
  paragraphs: string[];
  /** Optional: operator alerts (S8) have no button. */
  button?: { label: string; url: string };
  footer: string;
};

export function renderSimpleEmail(e: SimpleEmail): {
  html: string;
  text: string;
} {
  const url = e.button ? new URL(e.button.url) : null;
  if (url && url.protocol !== "https:" && url.hostname !== "localhost")
    throw new Error("unsafe_url");
  const p = e.paragraphs
    .map(
      (t) => `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(t)}</p>`,
    )
    .join("");
  const html =
    `<!doctype html><html lang="${escapeHtml(e.lang)}"><body style="margin:0;background:#F6F4EF">` +
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#121627">` +
    `<p style="font-size:20px;font-weight:bold;margin:0 0 24px">LoopLeads</p>` +
    `<h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(e.heading)}</h1>${p}` +
    (url && e.button
      ? `<p style="margin:24px 0"><a href="${escapeHtml(url.toString())}" style="background:#E07A40;color:#121627;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block">${escapeHtml(e.button.label)}</a></p>`
      : "") +
    `<p style="font-size:12px;color:#38434F;margin:32px 0 0">${escapeHtml(e.footer)}</p>` +
    `</div></body></html>`;
  const text = [
    e.heading,
    "",
    ...e.paragraphs,
    ...(url && e.button ? ["", `${e.button.label}: ${url.toString()}`] : []),
    "",
    e.footer,
  ].join("\n");
  return { html, text };
}
