// middleware.ts
// First-line Edge route protection.
// Checks presence & structural expiry of the HttpOnly session cookie before any UI renders.
// Full cryptographic & revocation verification is enforced in app/(protected)/layout.tsx.

import { NextRequest, NextResponse } from "next/server";
import { sanitizeCallbackUrl } from "@/lib/validations/auth";

const SESSION_COOKIE_NAME = "mybrand_session";

function hasActiveSessionStructure(cookieValue: string | undefined): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 3) return false;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "="
    );
    const payloadJson = atob(padded);
    const payload = JSON.parse(payloadJson) as {
      exp?: number;
      sub?: string;
      email_verified?: boolean;
    };

    if (!payload.sub || typeof payload.exp !== "number") return false;
    if (payload.exp * 1000 <= Date.now()) return false;
    if (payload.email_verified === false) return false;

    return true;
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const hasLikelyValidCookie = hasActiveSessionStructure(sessionCookie);

  const isProtectedPath =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");

  // 1. Block unauthenticated access to /dashboard/* with HTTP 307 Temporary Redirect
  if (isProtectedPath && !hasLikelyValidCookie) {
    const loginUrl = new URL("/", request.url);
    const requestedTarget = `${pathname}${request.nextUrl.search}`;
    const safeCallback = sanitizeCallbackUrl(requestedTarget, "/dashboard");
    if (safeCallback !== "/dashboard") {
      loginUrl.searchParams.set("callbackUrl", safeCallback);
    }
    return NextResponse.redirect(loginUrl, 307);
  }

  // 2. Redirect already-authenticated users visiting '/' directly to /dashboard
  //    (unless handling a Firebase email action link such as ?mode=resetPassword)
  if (pathname === "/" && hasLikelyValidCookie && !searchParams.has("mode")) {
    const destination = sanitizeCallbackUrl(
      searchParams.get("callbackUrl"),
      "/dashboard"
    );
    return NextResponse.redirect(new URL(destination, request.url), 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/dashboard/:path*"],
};
