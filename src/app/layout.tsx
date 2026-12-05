import "./globals.css";
import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import AppShell from "@/components/AppShell";
import {
  SITE_NAME,
  SITE_URL,
  OG_IMAGE_URL,
  MULTILINGUAL_ROUTE_SEO,
  JSON_LD_STRUCTURED_DATA,
  getLanguageAlternates,
  type SeoLocale,
  type RoutePath,
} from "@/lib/seo";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const PRIMARY_DOMAIN = SITE_URL;
const GA4_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || "";
const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim() || "";
const PRIMARY_GTAG_ID = GA4_MEASUREMENT_ID || GOOGLE_ADS_ID;

const OG_LOCALE_BY_SEO: Record<SeoLocale, string> = {
  en: "en_US",
  es: "es_ES",
  ru: "ru_RU",
  zh: "zh_CN",
  "pt-BR": "pt_BR",
};

const HTML_LANG_BY_SEO: Record<SeoLocale, string> = {
  en: "en",
  es: "es",
  ru: "ru",
  zh: "zh-CN",
  "pt-BR": "pt-BR",
};

const LOCALE_PREFIX_BY_SEO: Record<SeoLocale, string> = {
  en: "",
  es: "/es",
  ru: "/ru",
  zh: "/zh",
  "pt-BR": "/pt-br",
};

function resolveRequestSeoContext(): { locale: SeoLocale; routePath: RoutePath; rawPath: string } {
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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#09090B",
};

export async function generateMetadata(): Promise<Metadata> {
  const { locale, routePath } = resolveRequestSeoContext();
  const routePack = MULTILINGUAL_ROUTE_SEO[routePath] || MULTILINGUAL_ROUTE_SEO["/"];
  const entry = routePack[locale] || routePack.en;
  const prefix = LOCALE_PREFIX_BY_SEO[locale];
  const suffix = routePath === "/" ? "" : routePath;
  const canonicalUrl = `${PRIMARY_DOMAIN}${prefix}${suffix}` || PRIMARY_DOMAIN;

  const allHomeKeywords = Array.from(
    new Set([
      ...entry.keywords,
      ...routePack.en.keywords,
      "www.createtokensol.store",
      "CreateTokenSolana",
    ])
  );

  return {
    metadataBase: new URL(PRIMARY_DOMAIN),
    title: {
      default: entry.title,
      template: `%s | ${SITE_NAME}`,
    },
    description: entry.description,
    applicationName: SITE_NAME,
    category: "Web3 & Blockchain Development Tools",
    keywords: allHomeKeywords,
    authors: [{ name: SITE_NAME, url: PRIMARY_DOMAIN }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    alternates: {
      canonical: canonicalUrl,
      languages: getLanguageAlternates(routePath),
    },
    verification: {
      google: [
        "Rn6YsjYWjAnnHv7Qn_TuE4tLy1cxjO_LvybiUCOixYY",
        "KgtGmUrAXO4vF6RITCjOmdyXvH3Bh4zzf01pDYs2pbc",
      ],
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
          alt: "CreateTokenSolana — Solana Token Creator & No Code SPL Token Builder",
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
          alt: "CreateTokenSolana — No Code Solana Token Creator",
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

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale } = resolveRequestSeoContext();
  const htmlLang = HTML_LANG_BY_SEO[locale] || "en";

  return (
    <html
      lang={htmlLang}
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD_STRUCTURED_DATA) }}
        />
        {PRIMARY_GTAG_ID && (
          <>
            <Script
              async
              src={`https://www.googletagmanager.com/gtag/js?id=${PRIMARY_GTAG_ID}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                ${GA4_MEASUREMENT_ID ? `gtag('config', '${GA4_MEASUREMENT_ID}', { anonymize_ip: true });` : ""}
                ${GOOGLE_ADS_ID ? `gtag('config', '${GOOGLE_ADS_ID}');` : ""}
              `}
            </Script>
          </>
        )}
      </head>
      <body className="dark">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
