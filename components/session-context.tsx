// components/session-context.tsx
"use client";

import React, { createContext, useContext } from "react";

export type SessionUser = {
  uid: string;
  email: string;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  authTimeIso: string;
  issuedAtIso: string;
  expiresAtIso: string;
  tokensValidAfterIso: string | null;
  signInProvider: string;
  cookieName: string;
};

const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({
  session,
  children,
}: {
  session: SessionUser;
  children: React.ReactNode;
}) {
  return (
    <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionUser {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside a ProtectedLayout SessionProvider");
  }
  return ctx;
}
