import type { MetadataRoute } from "next";
import { PRIVATE_PATHS, siteOriginForRobots } from "@/use-cases/seo";
import { LOCALES } from "@/contracts/locale";

/**
 * Previews and an unlaunched production ask search engines to stay out entirely. A launched
 * production allows the public site and keeps accounts, reports and the funnel out.
 */
export default function robots(): MetadataRoute.Robots {
  const origin = siteOriginForRobots();
  if (!origin) return { rules: { userAgent: "*", disallow: "/" } };
  const disallow = PRIVATE_PATHS.flatMap((p) => [
    p,
    ...LOCALES.map((l) => `/${l}${p}`),
  ]);
  return {
    rules: { userAgent: "*", allow: "/", disallow },
    sitemap: `${origin}/sitemap.xml`,
  };
}
