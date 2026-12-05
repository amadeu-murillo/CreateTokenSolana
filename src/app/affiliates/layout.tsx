import type { ReactNode } from "react";
import type { Metadata } from "next";
import enDictionary from "@/i18n/locales/en";
import esDictionary from "@/i18n/locales/es";
import ptBRDictionary from "@/i18n/locales/pt-BR";
import ruDictionary from "@/i18n/locales/ru";
import zhDictionary from "@/i18n/locales/zh";
import type { SeoLocale } from "@/lib/seo";
import {
  buildLocalizedBreadcrumbJsonLd,
  buildLocalizedRouteMetadata,
  resolveRequestSeoContext,
} from "@/lib/seoServer";

const FAQ_BY_LOCALE = {
  en: enDictionary.affiliatesPage.faqItems,
  es: esDictionary.affiliatesPage.faqItems,
  "pt-BR": ptBRDictionary.affiliatesPage.faqItems,
  ru: ruDictionary.affiliatesPage.faqItems,
  zh: zhDictionary.affiliatesPage.faqItems,
} as const satisfies Record<SeoLocale, ReadonlyArray<{ question: string; answer: string }>>;

export async function generateMetadata(): Promise<Metadata> {
  return buildLocalizedRouteMetadata("/affiliates");
}

export default function RouteLayout({ children }: { children: ReactNode }) {
  const { locale } = resolveRequestSeoContext();
  const faqItems = FAQ_BY_LOCALE[locale] || FAQ_BY_LOCALE.en;
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
  const breadcrumbJsonLd = buildLocalizedBreadcrumbJsonLd("/affiliates", locale);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {children}
    </>
  );
}
