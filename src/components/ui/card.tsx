import type { ComponentProps } from "react";

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return (
    <div
      className={`rounded-2xl border border-neutral-200 bg-neutral-0 shadow-card ${className}`}
      {...props}
    />
  );
}
