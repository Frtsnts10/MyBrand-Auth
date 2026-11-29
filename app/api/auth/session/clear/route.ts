// app/api/auth/session/clear/route.ts
// Clears invalid, expired, or revoked session cookies via an HTTP response
// before redirecting to '/' or '/verify-email', preventing redirect loops.

import { NextRequest, NextResponse } from "next/server";
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/firebase-admin";
import { sanitizeCallbackUrl } from "@/lib/validations/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const target = searchParams.get("target");
  const reason = searchParams.get("reason") || "expired";
  const callbackUrl = searchParams.get("callbackUrl");

  let destinationPath = `/?session=${encodeURIComponent(reason)}`;

  if (target === "verify-email" || target === "/verify-email") {
    destinationPath = "/verify-email";
  } else if (callbackUrl) {
    const safeCallback = sanitizeCallbackUrl(callbackUrl, "/dashboard");
    if (safeCallback !== "/dashboard") {
      destinationPath += `&callbackUrl=${encodeURIComponent(safeCallback)}`;
    }
  }

  const response = NextResponse.redirect(
    new URL(destinationPath, request.url),
    307
  );

  const cookieOpts = getSessionCookieOptions(0);
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: cookieOpts.httpOnly,
    secure: cookieOpts.secure,
    sameSite: cookieOpts.sameSite,
    path: cookieOpts.path,
    maxAge: 0,
  });

  response.headers.set("Cache-Control", "no-store");
  return response;
}
