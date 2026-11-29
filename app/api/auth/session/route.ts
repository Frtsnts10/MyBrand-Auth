// app/api/auth/session/route.ts
import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getSessionCookieOptions,
  isFirebaseAdminConfigured,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_MS,
} from "@/lib/firebase-admin";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  formatWaitTime,
  getClientIp,
  recordFailedLoginAttempt,
} from "@/lib/rate-limit";
import { GENERIC_LOGIN_ERROR } from "@/lib/validations/auth";

export const runtime = "nodejs";

function rateLimitedResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    {
      error: `Terlalu banyak percobaan login gagal. Silakan tunggu ${formatWaitTime(
        retryAfterSeconds
      )} sebelum mencoba kembali.`,
      code: "RATE_LIMITED",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let body: {
    idToken?: string;
    email?: string;
    action?: "precheck" | "failed" | "create";
  } = {};

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload permintaan tidak valid.", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }

  const normalizedEmail =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : undefined;

  // 1. Check existing rate limit lock before processing any action
  const currentLimit = checkLoginRateLimit(ip, normalizedEmail);
  if (!currentLimit.allowed) {
    return rateLimitedResponse(currentLimit.retryAfterSeconds);
  }

  // 2. Pre-check before client attempts Firebase signInWithEmailAndPassword
  if (body.action === "precheck") {
    return NextResponse.json(
      {
        allowed: true,
        remainingAttempts: currentLimit.remainingAttempts,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // 3. Record failed client authentication attempt (anti-enumeration + rate limit)
  if (body.action === "failed") {
    const updatedLimit = recordFailedLoginAttempt(ip, normalizedEmail);
    if (!updatedLimit.allowed) {
      return rateLimitedResponse(updatedLimit.retryAfterSeconds);
    }

    return NextResponse.json(
      {
        error: GENERIC_LOGIN_ERROR,
        code: "INVALID_CREDENTIALS",
        remainingAttempts: updatedLimit.remainingAttempts,
      },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  // 4. Verify Firebase ID Token & issue HttpOnly Session Cookie
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      {
        error:
          "Server belum memiliki konfigurasi Firebase Admin SDK (.env.local). Periksa FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, dan FIREBASE_PRIVATE_KEY.",
        code: "SERVER_MISCONFIGURED",
      },
      { status: 500 }
    );
  }

  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
  if (!idToken) {
    const updatedLimit = recordFailedLoginAttempt(ip, normalizedEmail);
    if (!updatedLimit.allowed) {
      return rateLimitedResponse(updatedLimit.retryAfterSeconds);
    }
    return NextResponse.json(
      { error: GENERIC_LOGIN_ERROR, code: "INVALID_TOKEN" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const adminAuth = getAdminAuth();
    const decodedToken = await adminAuth.verifyIdToken(idToken, true);

    // Check rate limit against verified token email as well
    const tokenEmail = decodedToken.email?.toLowerCase() ?? normalizedEmail;
    const verifiedLimit = checkLoginRateLimit(ip, tokenEmail);
    if (!verifiedLimit.allowed) {
      return rateLimitedResponse(verifiedLimit.retryAfterSeconds);
    }

    // Require recent sign-in (within last 5 minutes) to prevent replay of stale ID tokens
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds - decodedToken.auth_time > 5 * 60) {
      return NextResponse.json(
        {
          error: "Sesi autentikasi awal kedaluwarsa. Silakan login ulang.",
          code: "RECENT_LOGIN_REQUIRED",
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Enforce Email Verification Gate on the server
    if (!decodedToken.email_verified) {
      return NextResponse.json(
        {
          error: "Alamat email belum diverifikasi.",
          code: "EMAIL_NOT_VERIFIED",
          email: decodedToken.email ?? null,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_MAX_AGE_MS,
    });

    clearLoginRateLimit(ip, tokenEmail);

    const response = NextResponse.json(
      {
        status: "authenticated",
        uid: decodedToken.uid,
        email: decodedToken.email ?? null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );

    const cookieOpts = getSessionCookieOptions();
    response.cookies.set(cookieOpts.name, sessionCookie, {
      httpOnly: cookieOpts.httpOnly,
      secure: cookieOpts.secure,
      sameSite: cookieOpts.sameSite,
      path: cookieOpts.path,
      maxAge: cookieOpts.maxAge,
    });

    return response;
  } catch {
    const updatedLimit = recordFailedLoginAttempt(ip, normalizedEmail);
    if (!updatedLimit.allowed) {
      return rateLimitedResponse(updatedLimit.retryAfterSeconds);
    }

    return NextResponse.json(
      { error: GENERIC_LOGIN_ERROR, code: "INVALID_CREDENTIALS" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json(
    { status: "logged_out" },
    { status: 200, headers: { "Cache-Control": "no-store" } }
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
