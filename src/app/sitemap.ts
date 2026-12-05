import { MetadataRoute } from "next";
import { SITE_URL, getLanguageAlternates } from "@/lib/seo";

const BASE_URL = SITE_URL || "https://www.createtokensol.store";
const LAST_MODIFIED = new Date("2026-12-05T00:00:00.000Z");

const LOCALE_PREFIXES: ReadonlyArray<string> = ["", "/pt-br", "/es", "/ru", "/zh"];

interface CanonicalRouteEntry {
  path: string;
  changeFrequency: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority: number;
}

/**
 * Only 200 OK canonical indexable routes across all 5 localized URL prefixes
 * (55 canonical URLs total), each annotated with clean path-based hreflang alternates.
 */
const CANONICAL_ROUTES: ReadonlyArray<CanonicalRouteEntry> = [
  { path: "/", changeFrequency: "daily", priority: 1.0 },
  { path: "/reclaim", changeFrequency: "weekly", priority: 0.9 },
  { path: "/volume-bot", changeFrequency: "weekly", priority: 0.8 },
  { path: "/vesting", changeFrequency: "weekly", priority: 0.9 },
  { path: "/add-liquidity", changeFrequency: "weekly", priority: 0.95 },
  { path: "/burn", changeFrequency: "weekly", priority: 0.9 },
  { path: "/airdrop", changeFrequency: "weekly", priority: 0.9 },
  { path: "/dashboard", changeFrequency: "weekly", priority: 0.85 },
  { path: "/affiliates", changeFrequency: "monthly", priority: 0.85 },
  { path: "/costs", changeFrequency: "monthly", priority: 0.85 },
  { path: "/documentacao", changeFrequency: "monthly", priority: 0.8 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return CANONICAL_ROUTES.flatMap((route) => {
    const languages = getLanguageAlternates(route.path);
    const suffix = route.path === "/" ? "" : route.path;

    return LOCALE_PREFIXES.map((prefix) => {
      const routeUrl = `${BASE_URL}${prefix}${suffix}` || BASE_URL;
      return {
        url: routeUrl,
        lastModified: LAST_MODIFIED,
        changeFrequency: route.changeFrequency,
        priority: prefix === "" ? route.priority : Number((route.priority * 0.95).toFixed(2)),
        alternates: {
          languages,
        },
      };
    });
  });
}
