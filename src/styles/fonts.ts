import { Inter } from "next/font/google";

/** Inter Variable, self-hosted by next/font (LL-CR-2026-1225-001 D1, as on adbyrd.com). */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

/** Font variables for every root layout (`<html className>`). Latin subset covers Spanish. */
export const fontClassName = inter.variable;
