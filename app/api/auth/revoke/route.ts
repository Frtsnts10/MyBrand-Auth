// app/api/auth/revoke/route.ts
// Revokes all Firebase Refresh Tokens for the current user across all devices
// and clears the current device's HttpOnly session cookie.

import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getSessionCookieOptions,
  isFirebaseAdminConfigured,
  SESSION_COOKIE_NAME,
} from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (sessionCookie && isFirebaseAdminConfigured()) {
    try {
      const adminAuth = getAdminAuth();
      const decodedClaims = await adminAuth.verifySessionCookie(
        sessionCookie,
        false
      );
      await adminAuth.revokeRefreshTokens(decodedClaims.uid);
    } catch {
      // Even if cookie is already invalid/expired, proceed to clear cookie cleanly
    }
  }

  const response = NextResponse.json(
    {
      status: "revoked_all_sessions",
      revokedAt: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );

  const cookieOpts = getSessionCookieOptions(0);
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: cookieOpts.httpOnly,
    secure: cookieOpts.secure,
    sameSite: cookieOpts.sameSite,
    path: cookieOpts.path,
    maxAge: 0,
  });

  return response;
}
