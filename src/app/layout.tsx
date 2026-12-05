import "./globals.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import AppShell from "@/components/AppShell";
import { JSON_LD_STRUCTURED_DATA } from "@/lib/seo";
import {
  HTML_LANG_BY_SEO,
  buildLocalizedRouteMetadata,
  resolveRequestSeoContext,
} from "@/lib/seoServer";

const GA4_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || "";
const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim() || "";
const PRIMARY_GTAG_ID = GA4_MEASUREMENT_ID || GOOGLE_ADS_ID;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#09090B",
};

export async function generateMetadata(): Promise<Metadata> {
  const { routePath } = resolveRequestSeoContext();
  return buildLocalizedRouteMetadata(routePath, { isRoot: true });
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale } = resolveRequestSeoContext();
  const htmlLang = HTML_LANG_BY_SEO[locale] || "en";

  return (
    <html
      lang={htmlLang}
      className="dark"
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
