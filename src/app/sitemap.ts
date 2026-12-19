import type { MetadataRoute } from "next";
import { sitemapEntries } from "@/use-cases/seo";

/** Public website pages only, and only once production is launched (S8). */
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries();
}
