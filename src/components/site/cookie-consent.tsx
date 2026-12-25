"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  CONSENT_COOKIE,
  CONSENT_EVENT,
  CONSENT_MAX_AGE,
  CONSENT_OPEN_EVENT,
  consentFromCookieHeader,
  serializeConsent,
  type ConsentChoice,
} from "@/contracts/consent";

export type CookieConsentCopy = {
  label: string;
  title: string;
  body: string;
  privacyLink: string;
  acceptAll: string;
  rejectNonEssential: string;
  settings: string;
  save: string;
  essentialTitle: string;
  essentialBody: string;
  alwaysOn: string;
  analyticsTitle: string;
  analyticsBody: string;
};

function subscribeConsent(onChange: () => void) {
  window.addEventListener(CONSENT_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_EVENT, onChange);
}

/** The saved choice, or "none" when the visitor has not chosen yet. */
function storedChoice(): ConsentChoice | "none" {
  return consentFromCookieHeader(document.cookie)?.choice ?? "none";
}

const noSubscribe = () => () => {};

function saveChoice(choice: ConsentChoice) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(choice, new Date())}; Max-Age=${CONSENT_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }));
  // Accepting on a campaign link: ask for this page again so the proxy can record which
  // campaign brought the visitor (it only does so with consent). Nothing changes on screen.
  if (choice === "granted" && window.location.search)
    void fetch(window.location.href, {
      credentials: "same-origin",
      cache: "no-store",
    }).catch(() => undefined);
}

/**
 * Cookie banner (LL-CR-2026-1225-001, LF-005). Shown until the visitor chooses; "Cookie
 * settings" in the footer brings it back. It never blocks the page. Without JavaScript it
 * does not appear, and nothing non-essential can load either.
 */
export function CookieConsent({
  copy,
  privacyHref,
}: {
  copy: CookieConsentCopy;
  privacyHref: string;
}) {
  const choice = useSyncExternalStore(
    subscribeConsent,
    storedChoice,
    () => null,
  );
  const [reopened, setReopened] = useState(false);
  const [details, setDetails] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const reopen = () => {
      setAnalytics(storedChoice() === "granted");
      setDetails(true);
      setReopened(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  // null = server render / before hydration: nothing to show yet.
  if (choice === null || (choice !== "none" && !reopened)) return null;
  const choose = (c: ConsentChoice) => {
    saveChoice(c);
    setReopened(false);
    setDetails(false);
  };
  const button =
    "inline-flex min-h-11 items-center justify-center rounded-full px-5 font-semibold";
  return (
    <section
      aria-label={copy.label}
      data-testid="cookie-consent"
      className="on-ink fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-2xl border border-ink-700 bg-ink-900 p-5 text-neutral-0 shadow-lift sm:inset-x-6 sm:p-6"
    >
      <h2 className="font-display text-lg font-bold">{copy.title}</h2>
      <p className="mt-2 text-sm text-ink-300">
        {copy.body}{" "}
        <a
          href={privacyHref}
          className="font-semibold text-neutral-0 underline underline-offset-4"
        >
          {copy.privacyLink}
        </a>
      </p>
      {details ? (
        <fieldset className="mt-4 flex flex-col gap-3 rounded-xl bg-ink-800 p-4">
          <legend className="sr-only">{copy.settings}</legend>
          <div className="flex items-start gap-3">
            <input
              id="consent-essential"
              type="checkbox"
              checked
              disabled
              className="mt-1 h-5 w-5 accent-orange-500"
            />
            <label htmlFor="consent-essential" className="text-sm">
              <span className="font-semibold">
                {copy.essentialTitle} ({copy.alwaysOn})
              </span>
              <span className="block text-ink-300">{copy.essentialBody}</span>
            </label>
          </div>
          <div className="flex items-start gap-3">
            <input
              id="consent-analytics"
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="mt-1 h-5 w-5 accent-orange-500"
            />
            <label htmlFor="consent-analytics" className="text-sm">
              <span className="font-semibold">{copy.analyticsTitle}</span>
              <span className="block text-ink-300">{copy.analyticsBody}</span>
            </label>
          </div>
        </fieldset>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => choose("granted")}
          className={`${button} bg-orange-500 text-navy-900 hover:bg-orange-600`}
        >
          {copy.acceptAll}
        </button>
        <button
          type="button"
          onClick={() => choose("denied")}
          className={`${button} border border-ink-700 text-neutral-0 hover:bg-ink-800`}
        >
          {copy.rejectNonEssential}
        </button>
        {details ? (
          <button
            type="button"
            onClick={() => choose(analytics ? "granted" : "denied")}
            className={`${button} border border-ink-700 text-neutral-0 hover:bg-ink-800`}
          >
            {copy.save}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDetails(true)}
            className={`${button} text-neutral-0 underline underline-offset-4 hover:bg-ink-800`}
          >
            {copy.settings}
          </button>
        )}
      </div>
    </section>
  );
}

/** Footer "Cookie settings": reopens the banner. Hidden without JavaScript (nothing to change). */
export function CookieSettingsButton({ label }: { label: string }) {
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  if (!hydrated) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
      className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
    >
      {label}
    </button>
  );
}
