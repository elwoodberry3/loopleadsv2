import { LOCALE_NAMES } from "@/content/locales";
import type { Locale } from "@/contracts/locale";
import {
  isFunnelEnabled as funnelFlag,
  isSecureCookieEnv,
} from "@/server/config";

/** Whether the funnel (landing form, calculator) is served. Always off in production. */
export const isFunnelEnabled = () => funnelFlag();
export const secureCookies = () => isSecureCookieEnv();

export type LandingVideo = {
  src: string | null;
  captionsSrc: string | null;
  posterSrc: string | null;
  captionsLang: Locale;
  captionsLabel: string;
};

/**
 * Video for the landing page. Until the owner supplies one, the page shows a placeholder.
 * Spanish pages use Spanish captions when LANDING_VIDEO_CAPTIONS_SRC_ES is set; otherwise
 * they fall back to the English captions, labelled as English.
 */
export function getLandingVideo(locale: Locale): LandingVideo {
  const spanish =
    locale === "es" ? process.env.LANDING_VIDEO_CAPTIONS_SRC_ES || null : null;
  const captionsLang: Locale = spanish ? "es" : "en";
  return {
    src: process.env.LANDING_VIDEO_SRC || null,
    captionsSrc: spanish ?? (process.env.LANDING_VIDEO_CAPTIONS_SRC || null),
    posterSrc: process.env.LANDING_VIDEO_POSTER_SRC || null,
    captionsLang,
    captionsLabel: LOCALE_NAMES[captionsLang],
  };
}

export const getGtmId = () => process.env.NEXT_PUBLIC_GTM_ID || null;
