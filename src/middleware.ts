import { NextRequest, NextResponse } from "next/server";

const LOCALE_PREFIX_MAP: Record<string, string> = {
  "pt-br": "pt-BR",
  pt: "pt-BR",
  es: "es",
  ru: "ru",
  zh: "zh",
};

const LANG_PARAM_TO_PREFIX: Record<string, string> = {
  en: "",
  "pt-br": "/pt-br",
  pt_br: "/pt-br",
  pt: "/pt-br",
  es: "/es",
  ru: "/ru",
  zh: "/zh",
  "zh-cn": "/zh",
  zh_cn: "/zh",
};

const CANONICAL_ORIGIN = "https://www.createtokensol.store";

function normalizeRouteAlias(pathWithoutLocale: string): string {
  const normalized = pathWithoutLocale.startsWith("/")
    ? pathWithoutLocale
    : `/${pathWithoutLocale}`;
  const lower = normalized.toLowerCase();
  if (lower === "/afiliates" || lower === "/afiliados") return "/affiliates";
  if (lower === "/docs") return "/documentacao";
  if (lower === "/create") return "/";
  return normalized || "/";
}

export function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const hostHeader = request.headers.get("host") || request.nextUrl.hostname || "";
  const host = hostHeader.toLowerCase().split(":")[0];

  const rawLang = searchParams.get("lang");
  const isVercelProdAlias = host === "createtokensol.vercel.app";

  if (rawLang !== null) {
    const normalizedLang = rawLang.trim().toLowerCase();
    const targetPrefix = LANG_PARAM_TO_PREFIX[normalizedLang] ?? "";
    const stripped =
      pathname.replace(/^\/(pt-br|pt|es|ru|zh)(?=\/|$)/i, "") || "/";
    const cleanPath = normalizeRouteAlias(stripped);
    const targetPath =
      cleanPath === "/" ? targetPrefix || "/" : `${targetPrefix}${cleanPath}`;

    const targetUrl = isVercelProdAlias
      ? new URL(`${targetPath}${request.nextUrl.search}`, CANONICAL_ORIGIN)
      : request.nextUrl.clone();
    targetUrl.pathname = targetPath;
    targetUrl.searchParams.delete("lang");

    return NextResponse.redirect(targetUrl, 301);
  }

  if (isVercelProdAlias) {
    const targetUrl = new URL(
      `${pathname}${request.nextUrl.search}`,
      CANONICAL_ORIGIN
    );
    return NextResponse.redirect(targetUrl, 301);
  }

  const firstSegment = pathname.split("/").filter(Boolean)[0]?.toLowerCase() || "";
  const matchedLocale = LOCALE_PREFIX_MAP[firstSegment] || "en";

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-locale", matchedLocale);
  requestHeaders.set("x-app-pathname", pathname);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (host.endsWith(".vercel.app")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
