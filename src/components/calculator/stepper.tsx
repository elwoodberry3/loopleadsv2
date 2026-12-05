import type { CalculatorStep } from "@/contracts/calculator";
import { Link } from "@/i18n/navigation";

export type StepperItem = {
  step: CalculatorStep;
  label: string;
  state: "done" | "current" | "upcoming";
};

type Props = {
  items: readonly StepperItem[];
  copy: { label: string; progress: string; done: string; upcoming: string };
};

/**
 * Step list: vertical on wide screens, a compact progress line on phones. Done steps are
 * links (plain anchors, so they work without JavaScript); the server still decides which
 * step may be shown.
 */
export function Stepper({ items, copy }: Props) {
  return (
    <nav aria-label={copy.label}>
      <p className="text-sm font-semibold text-slate-500 lg:hidden">
        {copy.progress}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-1.5 lg:hidden">
        {items.map((item) => (
          <span
            key={item.step}
            className={`h-1.5 flex-1 rounded-full ${
              item.state === "upcoming" ? "bg-neutral-200" : "bg-orange-500"
            }`}
          />
        ))}
      </div>
      <ol className="hidden flex-col gap-1 lg:flex">
        {items.map((item, i) => {
          const marker = (
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                item.state === "current"
                  ? "bg-orange-500 text-navy-900"
                  : item.state === "done"
                    ? "bg-navy-900 text-neutral-0"
                    : "border border-slate-500 text-slate-500"
              }`}
            >
              {item.state === "done" ? "✓" : i + 1}
            </span>
          );
          const text = (
            <span className="flex flex-col">
              <span
                className={
                  item.state === "upcoming"
                    ? "text-slate-500"
                    : "font-semibold text-navy-900"
                }
              >
                {item.label}
              </span>
              {item.state !== "current" ? (
                <span className="sr-only">
                  {item.state === "done" ? copy.done : copy.upcoming}
                </span>
              ) : null}
            </span>
          );
          return (
            <li key={item.step}>
              {item.state === "done" ? (
                <Link
                  href={{ pathname: "/check", query: { step: item.step } }}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-neutral-100"
                >
                  {marker}
                  {text}
                </Link>
              ) : (
                <span
                  className={`flex items-center gap-3 rounded-xl px-2 py-2 ${
                    item.state === "current" ? "bg-orange-100" : ""
                  }`}
                  aria-current={item.state === "current" ? "step" : undefined}
                >
                  {marker}
                  {text}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
