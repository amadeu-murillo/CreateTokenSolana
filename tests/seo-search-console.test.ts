import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import sitemap from "@/app/sitemap";
import { buildLocalizedBreadcrumbJsonLd } from "@/lib/seoServer";
import type { RoutePath, SeoLocale } from "@/lib/seo";

describe("Google Search Console SEO Hardening", () => {
  it("301-redirects ?lang= query URLs to clean canonical localized paths while preserving other params", () => {
    const cases: Array<{ input: string; expectedLocation: string }> = [
      {
        input: "https://www.createtokensol.store/?lang=zh",
        expectedLocation: "https://www.createtokensol.store/zh",
      },
      {
        input: "https://www.createtokensol.store/airdrop?lang=es",
        expectedLocation: "https://www.createtokensol.store/es/airdrop",
      },
      {
        input: "https://www.createtokensol.store/documentacao?lang=en",
        expectedLocation: "https://www.createtokensol.store/documentacao",
      },
      {
        input: "https://www.createtokensol.store/afiliates?lang=ru",
        expectedLocation: "https://www.createtokensol.store/ru/affiliates",
      },
      {
        input: "https://www.createtokensol.store/burn?lang=pt-BR&ref=ABC",
        expectedLocation: "https://www.createtokensol.store/pt-br/burn?ref=ABC",
      },
    ];

    for (const testCase of cases) {
      const req = new NextRequest(testCase.input);
      const res = middleware(req);
      expect(res.status).toBe(301);
      expect(res.headers.get("location")).toBe(testCase.expectedLocation);
    }
  });

  it("301-redirects createtokensol.vercel.app to www.createtokensol.store and marks preview vercel hosts noindex", () => {
    const prodVercelReq = new NextRequest("https://createtokensol.vercel.app/costs?lang=es", {
      headers: { host: "createtokensol.vercel.app" },
    });
    const prodVercelRes = middleware(prodVercelReq);
    expect(prodVercelRes.status).toBe(301);
    expect(prodVercelRes.headers.get("location")).toBe(
      "https://www.createtokensol.store/es/costs"
    );

    const directVercelReq = new NextRequest("https://createtokensol.vercel.app/reclaim", {
      headers: { host: "createtokensol.vercel.app" },
    });
    const directVercelRes = middleware(directVercelReq);
    expect(directVercelRes.status).toBe(301);
    expect(directVercelRes.headers.get("location")).toBe(
      "https://www.createtokensol.store/reclaim"
    );

    const previewReq = new NextRequest("https://createtokensol-git-feat.vercel.app/es/reclaim", {
      headers: { host: "createtokensol-git-feat.vercel.app" },
    });
    const previewRes = middleware(previewReq);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(previewRes.headers.get("x-middleware-request-x-app-locale")).toBe("es");
  });

  it("sets x-app-locale header on clean localized routes", () => {
    const reqPt = new NextRequest("https://www.createtokensol.store/pt-br/vesting");
    const resPt = middleware(reqPt);
    expect(resPt.status).toBe(200);
    expect(resPt.headers.get("x-middleware-request-x-app-locale")).toBe("pt-BR");
    expect(resPt.headers.get("x-middleware-request-x-app-pathname")).toBe("/pt-br/vesting");
  });

  it("generates 55 unique canonical URLs across 11 routes and 5 locales without ?lang= queries", () => {
    const entries = sitemap();
    expect(entries).toHaveLength(55);

    const urls = entries.map((e) => e.url);
    expect(new Set(urls).size).toBe(55);

    for (const entry of entries) {
      expect(entry.url).not.toContain("?lang=");
      expect(entry.alternates?.languages).toBeDefined();
      const langs = entry.alternates?.languages as Record<string, string>;
      expect(langs.en).toBeTruthy();
      expect(langs["pt-BR"]).toContain("/pt-br");
      expect(langs.es).toContain("/es");
      expect(langs.ru).toContain("/ru");
      expect(langs.zh).toContain("/zh");
      expect(langs["x-default"]).toBe(langs.en);
    }
  });

  it("builds valid localized BreadcrumbList JSON-LD for all 10 subpages across all 5 locales", () => {
    const subpages: Array<Exclude<RoutePath, "/">> = [
      "/reclaim",
      "/volume-bot",
      "/vesting",
      "/add-liquidity",
      "/burn",
      "/airdrop",
      "/dashboard",
      "/affiliates",
      "/costs",
      "/documentacao",
    ];
    const locales: Array<{ locale: SeoLocale; prefix: string }> = [
      { locale: "en", prefix: "" },
      { locale: "es", prefix: "/es" },
      { locale: "ru", prefix: "/ru" },
      { locale: "zh", prefix: "/zh" },
      { locale: "pt-BR", prefix: "/pt-br" },
    ];

    for (const route of subpages) {
      for (const { locale, prefix } of locales) {
        const jsonLd = buildLocalizedBreadcrumbJsonLd(route, locale);
        expect(jsonLd["@type"]).toBe("BreadcrumbList");
        expect(jsonLd.itemListElement).toHaveLength(2);
        expect(jsonLd.itemListElement[0].position).toBe(1);
        expect(jsonLd.itemListElement[0].name.length).toBeGreaterThan(0);
        expect(jsonLd.itemListElement[1].position).toBe(2);
        expect(jsonLd.itemListElement[1].name.length).toBeGreaterThan(0);
        expect(jsonLd.itemListElement[1].item).toBe(
          `https://www.createtokensol.store${prefix}${route}`
        );
      }
    }
  });
});
