// app/(protected)/layout.tsx
// Second-line Server Component security gatekeeper.
// Cryptographically verifies the HttpOnly session cookie with Firebase Admin SDK
// and enforces checkRevoked = true + email_verified = true on every server render.

import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getAdminAuth,
  isFirebaseAdminConfigured,
  SESSION_COOKIE_NAME,
} from "@/lib/firebase-admin";
import { SessionProvider, type SessionUser } from "@/components/session-context";
import { Sidebar } from "@/components/sidebar";
import { Navbar } from "@/components/navbar";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!sessionCookie) {
    redirect("/");
  }

  if (!isFirebaseAdminConfigured()) {
    redirect("/api/auth/session/clear?reason=expired");
  }

  let sessionData: SessionUser;

  try {
    const adminAuth = getAdminAuth();
    // Parameter `true` enforces revocation check against Firebase Auth backend
    const decodedClaims = await adminAuth.verifySessionCookie(
      sessionCookie,
      true
    );

    if (!decodedClaims.email_verified) {
      redirect("/api/auth/session/clear?target=verify-email");
    }

    const userRecord = await adminAuth.getUser(decodedClaims.uid);
    if (!userRecord.emailVerified) {
      redirect("/api/auth/session/clear?target=verify-email");
    }

    sessionData = {
      uid: decodedClaims.uid,
      email: userRecord.email ?? decodedClaims.email ?? "unknown@user",
      displayName: userRecord.displayName ?? null,
      photoURL: userRecord.photoURL ?? null,
      emailVerified: Boolean(decodedClaims.email_verified && userRecord.emailVerified),
      authTimeIso: new Date(decodedClaims.auth_time * 1000).toISOString(),
      issuedAtIso: new Date(decodedClaims.iat * 1000).toISOString(),
      expiresAtIso: new Date(decodedClaims.exp * 1000).toISOString(),
      tokensValidAfterIso: userRecord.tokensValidAfterTime
        ? new Date(userRecord.tokensValidAfterTime).toISOString()
        : null,
      signInProvider: decodedClaims.firebase?.sign_in_provider ?? "password",
      cookieName: SESSION_COOKIE_NAME,
    };
  } catch (error) {
    // Re-throw Next.js internal redirect exceptions
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof (error as { digest?: unknown }).digest === "string" &&
      (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }

    redirect("/api/auth/session/clear?reason=revoked");
  }

  return (
    <SessionProvider session={sessionData}>
      <div className="relative flex min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100/80 dark:bg-none dark:from-transparent dark:to-transparent">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Navbar />
          <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
            {children}
          </main>
          <footer className="w-full flex items-center justify-center py-3 text-xs md:text-sm text-foreground/60">
            © {new Date().getFullYear()} MyBrand Auth — Server-Validated Security
            Demo
          </footer>
        </div>
      </div>
    </SessionProvider>
  );
}
