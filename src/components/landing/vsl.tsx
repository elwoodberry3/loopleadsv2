"use client";

import { useState } from "react";

export type VslProps = {
  title: string;
  src: string | null;
  captionsSrc: string | null;
  posterSrc: string | null;
  /** Language of the captions track (BCP 47) and its label in the player menu. */
  captionsLang: string;
  captionsLabel: string;
  copy: { comingSoon: string; comingSoonLabel: string; play: string };
};

const frame =
  "relative aspect-video w-full overflow-hidden rounded-2xl bg-navy-900 shadow-lift";

/**
 * Click-to-load video. Nothing is downloaded until the visitor presses play, it never
 * autoplays on page load, and captions are on by default.
 */
export function Vsl({
  title,
  src,
  captionsSrc,
  posterSrc,
  captionsLang,
  captionsLabel,
  copy,
}: VslProps) {
  const [playing, setPlaying] = useState(false);

  // A video without captions is not shown (accessibility requirement).
  if (!src || !captionsSrc) {
    return (
      <div
        className={`${frame} flex items-center justify-center`}
        role="img"
        aria-label={copy.comingSoonLabel}
      >
        <Glow />
        <p className="relative font-display text-lg font-semibold text-neutral-0">
          {copy.comingSoon}
        </p>
      </div>
    );
  }

  if (playing) {
    return (
      <div className={frame}>
        {/* Started by the visitor's click, so playback with sound is expected. */}
        {/* crossOrigin: captions (.vtt) are served from the media bucket, another origin;
            browsers only load cross-origin tracks for CORS requests. */}
        <video
          className="h-full w-full"
          controls
          autoPlay
          playsInline
          preload="metadata"
          poster={posterSrc ?? undefined}
          aria-label={title}
          crossOrigin="anonymous"
        >
          <source src={src} type="video/mp4" />
          <track
            kind="captions"
            src={captionsSrc}
            srcLang={captionsLang}
            label={captionsLabel}
            default
          />
        </video>
      </div>
    );
  }

  return (
    <div className={frame}>
      <button
        type="button"
        onClick={() => setPlaying(true)}
        className="group absolute inset-0 flex h-full w-full items-center justify-center"
        data-testid="vsl-play"
      >
        {posterSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- poster is an env-configured URL
          <img
            src={posterSrc}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-80"
            loading="lazy"
          />
        ) : (
          <Glow />
        )}
        <span className="relative inline-flex items-center gap-3 rounded-full bg-orange-500 px-6 py-3 font-display font-bold text-navy-900 shadow-glow transition-transform duration-200 group-hover:scale-105">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-5 w-5 fill-current"
          >
            <path d="M6 4.5v11l9-5.5-9-5.5z" />
          </svg>
          <span>
            {copy.play}
            <span className="sr-only">: {title}</span>
          </span>
        </span>
      </button>
      <noscript>
        <video
          className="absolute inset-0 h-full w-full"
          controls
          preload="none"
          poster={posterSrc ?? undefined}
          crossOrigin="anonymous"
        >
          <source src={src} type="video/mp4" />
          <track
            kind="captions"
            src={captionsSrc}
            srcLang={captionsLang}
            label={captionsLabel}
            default
          />
        </video>
      </noscript>
    </div>
  );
}

function Glow() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_srgb,var(--color-orange-500)_45%,transparent),transparent_55%),radial-gradient(circle_at_80%_90%,color-mix(in_srgb,var(--color-ivory-500)_25%,transparent),transparent_50%)]"
    />
  );
}
