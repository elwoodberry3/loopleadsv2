import { Inter, Inter_Tight } from "next/font/google";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  display: "swap",
});

/** Font variables for every root layout (`<html className>`). Latin subset covers Spanish. */
export const fontClassName = `${inter.variable} ${interTight.variable}`;
