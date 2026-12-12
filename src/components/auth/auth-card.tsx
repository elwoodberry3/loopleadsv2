import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/** Narrow centred card shared by the sign-in and account pages. */
export function AuthCard({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="motion-rise mx-auto mt-6 w-full max-w-md p-6 sm:mt-10 sm:p-8">
      {eyebrow ? (
        <p className="text-sm font-semibold text-orange-700">{eyebrow}</p>
      ) : null}
      <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
        {title}
      </h1>
      {intro ? <div className="mt-3 text-slate-500">{intro}</div> : null}
      <div className="mt-6">{children}</div>
    </Card>
  );
}

export function FormNotice({
  tone,
  children,
}: {
  tone: "error" | "info";
  children: ReactNode;
}) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`mb-4 rounded-xl p-3 text-sm ${
        tone === "error"
          ? "border border-bad-700 text-bad-700"
          : "bg-neutral-100 text-navy-900"
      }`}
    >
      {children}
    </p>
  );
}
