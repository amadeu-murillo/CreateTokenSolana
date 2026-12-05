import { NextRequest, NextResponse } from "next/server";

const LOCALE_PREFIX_MAP: Record<string, string> = {
  "pt-br": "pt-BR",
  pt: "pt-BR",
  es: "es",
  ru: "ru",
  zh: "zh",
};

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/").filter(Boolean)[0]?.toLowerCase() || "";
  const matchedLocale = LOCALE_PREFIX_MAP[firstSegment] || "en";

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-locale", matchedLocale);
  requestHeaders.set("x-app-pathname", pathname);

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
