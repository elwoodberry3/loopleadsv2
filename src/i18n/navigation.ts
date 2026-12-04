import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/** Locale-aware Link and pathname helpers. Prefer these over next/link for page links. */
export const { Link, getPathname, redirect } = createNavigation(routing);
