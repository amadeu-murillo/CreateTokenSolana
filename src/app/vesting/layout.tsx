import type { ReactNode } from "react";
import type { Metadata } from "next";
import {
  buildLocalizedBreadcrumbJsonLd,
  buildLocalizedRouteMetadata,
  resolveRequestSeoContext,
} from "@/lib/seoServer";

export async function generateMetadata(): Promise<Metadata> {
  return buildLocalizedRouteMetadata("/vesting");
}

export default function RouteLayout({ children }: { children: ReactNode }) {
  const { locale } = resolveRequestSeoContext();
  const breadcrumbJsonLd = buildLocalizedBreadcrumbJsonLd("/vesting", locale);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {children}
    </>
  );
}
