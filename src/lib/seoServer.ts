import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  MULTILINGUAL_ROUTE_SEO,
  OG_IMAGE_URL,
  SITE_NAME,
  SITE_URL,
  getLanguageAlternates,
  type RoutePath,
  type SeoLocale,
} from "@/lib/seo";

export const OG_LOCALE_BY_SEO: Record<SeoLocale, string> = {
  en: "en_US",
  es: "es_ES",
  ru: "ru_RU",
  zh: "zh_CN",
  "pt-BR": "pt_BR",
};

export const HTML_LANG_BY_SEO: Record<SeoLocale, string> = {
  en: "en",
  es: "es",
  ru: "ru",
  zh: "zh-CN",
  "pt-BR": "pt-BR",
};

export const LOCALE_PREFIX_BY_SEO: Record<SeoLocale, string> = {
  en: "",
  es: "/es",
  ru: "/ru",
  zh: "/zh",
  "pt-BR": "/pt-br",
};

const BREADCRUMB_LABELS: Record<
  Exclude<RoutePath, "/">,
  Record<SeoLocale, string>
> = {
  "/reclaim": {
    en: "Reclaim SOL",
    es: "Recuperar SOL",
    ru: "Возврат SOL",
    zh: "回收 SOL 租金",
    "pt-BR": "Recuperar SOL",
  },
  "/volume-bot": {
    en: "Volume Bot",
    es: "Volume Bot",
    ru: "Volume Bot",
    zh: "市值机器人",
    "pt-BR": "Volume Bot",
  },
  "/vesting": {
    en: "Token Vesting",
    es: "Vesting de Tokens",
    ru: "Вестинг токенов",
    zh: "代币锁仓 Vesting",
    "pt-BR": "Vesting de Tokens",
  },
  "/add-liquidity": {
    en: "Liquidity Pool",
    es: "Pool de Liquidez",
    ru: "Пул ликвидности",
    zh: "流动性池",
    "pt-BR": "Pool de Liquidez",
  },
  "/burn": {
    en: "Burn & Earn",
    es: "Burn & Earn",
    ru: "Сжигание и LP Lock",
    zh: "销毁与锁池",
    "pt-BR": "Burn & Earn",
  },
  "/airdrop": {
    en: "Mass Airdrop",
    es: "Airdrop Masivo",
    ru: "Массовый Airdrop",
    zh: "批量空投",
    "pt-BR": "Airdrop em Massa",
  },
  "/dashboard": {
    en: "Authorities & Taxes",
    es: "Autoridades e Impuestos",
    ru: "Права и налоги",
    zh: "权限与税率管理",
    "pt-BR": "Autoridades e Taxas",
  },
  "/affiliates": {
    en: "Affiliates (30%)",
    es: "Afiliados (30%)",
    ru: "Партнеры (30%)",
    zh: "联盟返佣 (30%)",
    "pt-BR": "Afiliados (30%)",
  },
  "/costs": {
    en: "Pricing & Fees",
    es: "Precios y Tarifas",
    ru: "Тарифы и комиссии",
    zh: "费用明细",
    "pt-BR": "Custos e Taxas",
  },
  "/documentacao": {
    en: "Documentation",
    es: "Documentación",
    ru: "Документация",
    zh: "技术文档",
    "pt-BR": "Documentação",
  },
};

export function resolveRequestSeoContext(): {
  locale: SeoLocale;
  routePath: RoutePath;
  rawPath: string;
} {
  try {
    const hdrs = headers();
    const rawLocale = hdrs.get("x-app-locale") || "en";
    const rawPath = hdrs.get("x-app-pathname") || "/";
    const locale: SeoLocale =
      rawLocale === "pt-BR" ||
      rawLocale === "es" ||
      rawLocale === "ru" ||
      rawLocale === "zh"
        ? rawLocale
        : "en";

    const stripped =
      rawPath.replace(/^\/(pt-br|pt|es|ru|zh)(?=\/|$)/i, "") || "/";
    const canonicalRoute =
      stripped === "/afiliates" || stripped === "/afiliados"
        ? "/affiliates"
        : stripped === "/docs"
        ? "/documentacao"
        : stripped === "/create"
        ? "/"
        : stripped;
    const routePath: RoutePath =
      canonicalRoute in MULTILINGUAL_ROUTE_SEO
        ? (canonicalRoute as RoutePath)
        : "/";

    return { locale, routePath, rawPath };
  } catch {
    return { locale: "en", routePath: "/", rawPath: "/" };
  }
}

export function buildLocalizedRouteMetadata(
  routePath: RoutePath,
  options?: { isRoot?: boolean }
): Metadata {
  const { locale } = resolveRequestSeoContext();
  const routePack = MULTILINGUAL_ROUTE_SEO[routePath] || MULTILINGUAL_ROUTE_SEO["/"];
  const entry = routePack[locale] || routePack.en;
  const prefix = LOCALE_PREFIX_BY_SEO[locale];
  const suffix = routePath === "/" ? "" : routePath;
  const canonicalUrl = `${SITE_URL}${prefix}${suffix}` || SITE_URL;

  const mergedKeywords = Array.from(
    new Set([
      ...entry.keywords,
      ...routePack.en.keywords,
      "www.createtokensol.store",
      "CreateTokenSolana",
    ])
  );

  const isRoot = Boolean(options?.isRoot);

  return {
    ...(isRoot ? { metadataBase: new URL(SITE_URL) } : {}),
    title: isRoot
      ? {
          default: entry.title,
          template: `%s | ${SITE_NAME}`,
        }
      : entry.title,
    description: entry.description,
    ...(isRoot
      ? {
          applicationName: SITE_NAME,
          category: "Web3 & Blockchain Development Tools",
          authors: [{ name: SITE_NAME, url: SITE_URL }],
          creator: SITE_NAME,
          publisher: SITE_NAME,
          verification: {
            google: [
              "Rn6YsjYWjAnnHv7Qn_TuE4tLy1cxjO_LvybiUCOixYY",
              "KgtGmUrAXO4vF6RITCjOmdyXvH3Bh4zzf01pDYs2pbc",
            ],
          },
        }
      : {}),
    keywords: mergedKeywords,
    alternates: {
      canonical: canonicalUrl,
      languages: getLanguageAlternates(routePath),
    },
    openGraph: {
      type: "website",
      locale: OG_LOCALE_BY_SEO[locale],
      alternateLocale: ["en_US", "es_ES", "ru_RU", "zh_CN", "pt_BR"].filter(
        (l) => l !== OG_LOCALE_BY_SEO[locale]
      ),
      url: canonicalUrl,
      siteName: SITE_NAME,
      title: entry.title,
      description: entry.description,
      images: [
        {
          url: OG_IMAGE_URL,
          secureUrl: OG_IMAGE_URL,
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} — Solana Token & Liquidity Pool Launchpad`,
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: "@CreateTokenSols",
      creator: "@CreateTokenSols",
      title: entry.title,
      description: entry.description,
      images: [
        {
          url: OG_IMAGE_URL,
          alt: `${SITE_NAME} — No Code Solana Token Creator`,
        },
      ],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

export function buildLocalizedBreadcrumbJsonLd(
  routePath: Exclude<RoutePath, "/">,
  locale: SeoLocale
) {
  const prefix = LOCALE_PREFIX_BY_SEO[locale] || "";
  const homeUrl = `${SITE_URL}${prefix}` || SITE_URL;
  const pageUrl = `${SITE_URL}${prefix}${routePath}`;
  const labels = BREADCRUMB_LABELS[routePath];
  const pageLabel = (labels && (labels[locale] || labels.en)) || routePath.slice(1);

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: SITE_NAME,
        item: homeUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: pageLabel,
        item: pageUrl,
      },
    ],
  };
}
