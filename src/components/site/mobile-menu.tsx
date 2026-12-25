"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Mobile menu (LL-CR-2026-1225-001, LF-003). A native <details> disclosure, so it opens and
 * closes without JavaScript and screen readers announce its state. With JavaScript it also
 * closes on Escape (focus back to the button), on a link click and on a click outside.
 */
export function MobileMenu({
  openLabel,
  closeLabel,
  children,
}: {
  openLabel: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const close = () => {
      menu.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.open) {
        close();
        menu.querySelector("summary")?.focus();
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (menu.open && !menu.contains(e.target as Node)) close();
    };
    const onLink = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("a")) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onDocClick);
    menu.addEventListener("click", onLink);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onDocClick);
      menu.removeEventListener("click", onLink);
    };
  }, []);
  return (
    <details ref={ref} className="group lg:hidden" data-testid="mobile-menu">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-ink-700 bg-ink-900 px-4 font-semibold text-neutral-0 hover:bg-ink-800 [&::-webkit-details-marker]:hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path className="group-open:hidden" d="M4 7h16M4 12h16M4 17h16" />
          <path className="hidden group-open:block" d="M6 6l12 12M18 6L6 18" />
        </svg>
        <span className="group-open:hidden">{openLabel}</span>
        <span className="hidden group-open:inline">{closeLabel}</span>
      </summary>
      <div className="absolute inset-x-0 top-full max-h-[calc(100dvh-8rem)] overflow-y-auto border-b border-ink-700 bg-ink-900 shadow-lift">
        {children}
      </div>
    </details>
  );
}
