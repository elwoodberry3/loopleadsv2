import { describe, expect, it } from "vitest";
import { LISTING_FIELDS, parseListingsForm } from "@/contracts/listings";
import {
  freeStatus,
  fullStatus,
  isMoving,
  type FullRow,
} from "@/domain/account/library";

const paid: FullRow = {
  purchase: "paid",
  refundRequested: false,
  run: { status: "running", started: true, errorCode: null },
  snapshot: false,
  pdfStored: false,
};

describe("library statuses (CR §9.2)", () => {
  it("shows the free report as being built, preparing its PDF, ready or failed", () => {
    expect(freeStatus({ status: "pending", pdfStored: false })).toBe(
      "generating",
    );
    expect(freeStatus({ status: "scanning", pdfStored: false })).toBe(
      "generating",
    );
    expect(freeStatus({ status: "ready", pdfStored: false })).toBe("preparing");
    expect(freeStatus({ status: "ready", pdfStored: true })).toBe("ready");
    expect(freeStatus({ status: "failed", pdfStored: false })).toBe("failed");
  });

  it("keeps payment, building and the PDF apart for the full report", () => {
    expect(fullStatus({ ...paid, purchase: null })).toBeNull();
    expect(fullStatus({ ...paid, purchase: "failed" })).toBeNull();
    expect(fullStatus({ ...paid, purchase: "pending", run: null })).toBe(
      "awaiting_payment",
    );
    expect(fullStatus({ ...paid, run: null })).toBe("queued");
    expect(
      fullStatus({
        ...paid,
        run: { status: "queued", started: false, errorCode: null },
      }),
    ).toBe("queued");
    expect(fullStatus(paid)).toBe("generating");
    expect(fullStatus({ ...paid, snapshot: true })).toBe("preparing");
    expect(fullStatus({ ...paid, snapshot: true, pdfStored: true })).toBe(
      "ready",
    );
    expect(
      fullStatus({
        ...paid,
        run: { status: "failed", started: true, errorCode: "provider" },
      }),
    ).toBe("failed");
  });

  it("shows a refund as soon as it is asked of Stripe", () => {
    expect(fullStatus({ ...paid, refundRequested: true })).toBe("refunded");
    expect(fullStatus({ ...paid, purchase: "refunded" })).toBe("refunded");
    expect(
      fullStatus({
        ...paid,
        run: { status: "failed", started: true, errorCode: "refunded" },
      }),
    ).toBe("refunded");
  });

  it("refreshes only while something can still change", () => {
    expect(isMoving("generating")).toBe(true);
    expect(isMoving("preparing")).toBe(true);
    expect(isMoving("ready")).toBe(false);
    expect(isMoving("awaiting_payment")).toBe(false);
    expect(isMoving(null)).toBe(false);
  });
});

describe("listings form", () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };

  it("keeps answered sites and links only for listed ones", () => {
    const r = parseListingsForm(
      form({
        [LISTING_FIELDS.status("bing")]: "listed",
        [LISTING_FIELDS.url("bing")]: " https://www.bing.com/maps?x=1 ",
        [LISTING_FIELDS.status("facebook")]: "not_listed",
        [LISTING_FIELDS.url("facebook")]: "https://facebook.com/x",
      }),
    );
    expect(r).toEqual({
      ok: true,
      entries: [
        {
          site: "bing",
          status: "listed",
          url: "https://www.bing.com/maps?x=1",
        },
        { site: "facebook", status: "not_listed", url: null },
      ],
    });
  });

  it("refuses links that aren't https and unknown answers", () => {
    expect(
      parseListingsForm(
        form({
          [LISTING_FIELDS.status("bbb")]: "listed",
          [LISTING_FIELDS.url("bbb")]: "http://bbb.org/x",
          [LISTING_FIELDS.status("angi")]: "maybe",
        }),
      ),
    ).toEqual({ ok: false, invalid: ["bbb", "angi"] });
    expect(
      parseListingsForm(
        form({
          [LISTING_FIELDS.status("apple")]: "listed",
          [LISTING_FIELDS.url("apple")]: "javascript:alert(1)",
        }),
      ),
    ).toEqual({ ok: false, invalid: ["apple"] });
  });

  it("allows a listed site without a link", () => {
    expect(
      parseListingsForm(form({ [LISTING_FIELDS.status("apple")]: "listed" })),
    ).toEqual({
      ok: true,
      entries: [{ site: "apple", status: "listed", url: null }],
    });
  });
});
