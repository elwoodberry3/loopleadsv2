import Link from "next/link";
import type { ComponentProps } from "react";

// Navy text on orange (6.01:1). Never white text on orange-500.
const base =
  "sheen inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 font-display text-base font-bold transition-[background-color,box-shadow,transform] duration-200 disabled:cursor-not-allowed disabled:opacity-70";
const variants = {
  primary:
    "bg-orange-500 text-navy-900 hover:bg-orange-600 hover:shadow-glow active:translate-y-px",
  secondary:
    "border border-navy-900 bg-neutral-0 text-navy-900 hover:bg-neutral-100",
} as const;

type Variant = keyof typeof variants;

/** Button styling for links rendered by another Link (e.g. the locale-aware one). */
export const buttonClass = (variant: Variant = "primary") =>
  `${base} ${variants[variant]}`;

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return (
    <button
      className={`${base} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return (
    <Link className={`${base} ${variants[variant]} ${className}`} {...props} />
  );
}
