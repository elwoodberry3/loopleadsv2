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
};

/** Video for the landing page. Until the owner supplies one, the page shows a placeholder. */
export function getLandingVideo(): LandingVideo {
  return {
    src: process.env.LANDING_VIDEO_SRC || null,
    captionsSrc: process.env.LANDING_VIDEO_CAPTIONS_SRC || null,
    posterSrc: process.env.LANDING_VIDEO_POSTER_SRC || null,
  };
}

export const getGtmId = () => process.env.NEXT_PUBLIC_GTM_ID || null;
