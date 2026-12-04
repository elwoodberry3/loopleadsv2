import type { ReactNode } from "react";

/** Label, optional hint and error for one form control. The control receives the ids. */
export function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Text shown after the label for optional fields, e.g. "(optional)". */
  optional?: string;
  children: (ids: {
    describedBy: string | undefined;
    invalid: boolean;
  }) => ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-navy-900">
        {label}
        {optional ? (
          <span className="font-normal text-slate-500"> {optional}</span>
        ) : null}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-slate-500">
          {hint}
        </p>
      ) : null}
      {children({ describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errorId} className="text-sm font-medium text-bad-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const inputClass =
  "min-h-12 w-full rounded-xl border border-slate-500 bg-neutral-0 px-4 py-3 text-base text-navy-900 placeholder:text-slate-500 aria-invalid:border-bad-700 aria-invalid:ring-1 aria-invalid:ring-bad-700";
