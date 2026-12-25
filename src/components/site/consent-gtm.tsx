"use client";

import { useEffect } from "react";
import {
  CONSENT_EVENT,
  consentFromCookieHeader,
  type ConsentChoice,
} from "@/contracts/consent";

type Gtag = (...args: unknown[]) => void;
type WithLayer = typeof globalThis & {
  dataLayer?: unknown[];
  __llGtm?: boolean;
};

const DENIED = {
  ad_storage: "denied",
  analytics_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
};
const GRANTED = {
  ad_storage: "granted",
  analytics_storage: "granted",
  ad_user_data: "granted",
  ad_personalization: "granted",
};

function gtag(w: WithLayer): Gtag {
  w.dataLayer = w.dataLayer ?? [];
  // Consent Mode reads `arguments` objects, as Google's own snippet pushes them.
  return function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
}

function loadGtm(id: string) {
  const w = window as WithLayer;
  const g = gtag(w);
  if (w.__llGtm) {
    g("consent", "update", GRANTED);
    return;
  }
  w.__llGtm = true;
  g("consent", "default", DENIED);
  g("consent", "update", GRANTED);
  w.dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

/**
 * Google Tag Manager, loaded only after the visitor accepts (LL-CR-2026-1225-001, LF-005).
 * A later "reject" tells Tag Manager consent is withdrawn (Consent Mode).
 */
export function ConsentGtm({ id }: { id: string }) {
  useEffect(() => {
    if (consentFromCookieHeader(document.cookie)?.choice === "granted")
      loadGtm(id);
    const onChoice = (e: Event) => {
      const choice = (e as CustomEvent<ConsentChoice>).detail;
      if (choice === "granted") loadGtm(id);
      else if ((window as WithLayer).__llGtm)
        gtag(window as WithLayer)("consent", "update", DENIED);
    };
    window.addEventListener(CONSENT_EVENT, onChoice);
    return () => window.removeEventListener(CONSENT_EVENT, onChoice);
  }, [id]);
  return null;
}
