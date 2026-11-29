// app/(auth)/verify-email/page.tsx
"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import { MailCheck, RefreshCw, LogOut, Clock, ShieldCheck } from "lucide-react";
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from "firebase/auth";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";
import { sanitizeCallbackUrl } from "@/lib/validations/auth";
import { ThemeSwitch } from "@/components/theme-switch";

const COOLDOWN_KEY = "mybrand_verify_cooldown_until";
const COOLDOWN_SECONDS = 60;

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = sanitizeCallbackUrl(searchParams.get("callbackUrl"), "/dashboard");

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Restore remaining 60-second cooldown from sessionStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawUntil = window.sessionStorage.getItem(COOLDOWN_KEY);
    if (rawUntil) {
      const remaining = Math.ceil((Number(rawUntil) - Date.now()) / 1000);
      if (remaining > 0) setCooldown(remaining);
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!isFirebaseClientConfigured()) {
      setInitializing(false);
      return;
    }
    const auth = getClientAuth();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setInitializing(false);
    });
    return () => unsub();
  }, []);

  const handleResendVerification = useCallback(async () => {
    if (!firebaseUser || cooldown > 0) return;
    try {
      setResending(true);
      await sendEmailVerification(firebaseUser);
      const until = Date.now() + COOLDOWN_SECONDS * 1000;
      window.sessionStorage.setItem(COOLDOWN_KEY, String(until));
      setCooldown(COOLDOWN_SECONDS);
      addToast({
        title: "Tautan verifikasi baru telah dikirim ke email Anda.",
        color: "success",
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/too-many-requests") {
        setCooldown(COOLDOWN_SECONDS);
        addToast({
          title: "Terlalu banyak permintaan pengiriman email. Silakan tunggu sebentar.",
          color: "warning",
        });
      } else {
        addToast({
          title: "Gagal mengirim ulang email verifikasi.",
          color: "danger",
        });
      }
    } finally {
      setResending(false);
    }
  }, [firebaseUser, cooldown]);

  const handleVerifyAndContinue = useCallback(async () => {
    if (!firebaseUser) {
      router.replace("/");
      return;
    }

    try {
      setCheckingStatus(true);
      await firebaseUser.reload();

      if (!firebaseUser.emailVerified) {
        addToast({
          title:
            "Email Anda belum terverifikasi. Silakan buka tautan di kotak masuk Anda terlebih dahulu.",
          color: "warning",
        });
        return;
      }

      // Force token refresh so `email_verified: true` claim is included in ID token
      const freshIdToken = await firebaseUser.getIdToken(true);
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken: freshIdToken,
          email: firebaseUser.email ?? undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        addToast({
          title: data.error ?? "Gagal menerbitkan sesi keamanan. Silakan login kembali.",
          color: "danger",
        });
        return;
      }

      addToast({
        title: "Email terverifikasi! Mengarahkan ke Security Inspector...",
        color: "success",
      });
      router.replace(callbackUrl);
      router.refresh();
    } catch {
      addToast({
        title: "Gagal memeriksa status verifikasi.",
        color: "danger",
      });
    } finally {
      setCheckingStatus(false);
    }
  }, [firebaseUser, callbackUrl, router]);

  const handleSwitchAccount = useCallback(async () => {
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth());
      }
    } finally {
      router.replace("/");
    }
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-slate-950 dark:via-blue-950/60 dark:to-slate-950 p-6 relative">
      <div className="w-full max-w-md rounded-2xl border border-white/30 dark:border-white/10 bg-white/75 dark:bg-black/50 backdrop-blur-2xl shadow-xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="size-14 rounded-2xl bg-blue-600/10 dark:bg-blue-400/10 border border-blue-500/20 flex items-center justify-center">
            <MailCheck className="size-7 text-blue-600 dark:text-blue-400" />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 px-3 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
            <ShieldCheck className="size-3.5" />
            <span>Email Verification Gate</span>
          </div>

          <h1 className="text-2xl font-bold text-foreground">
            Verifikasi Email Anda
          </h1>

          {initializing ? (
            <p className="text-sm text-foreground/60">Memuat informasi akun...</p>
          ) : firebaseUser ? (
            <p className="text-sm text-foreground/75 leading-relaxed">
              Kami telah mengirimkan tautan verifikasi ke{" "}
              <span className="font-semibold text-foreground break-all">
                {firebaseUser.email}
              </span>
              . Demi keamanan, akses ke <code>/dashboard</code> ditahan sampai
              kepemilikan email terbukti valid.
            </p>
          ) : (
            <p className="text-sm text-foreground/75 leading-relaxed">
              Sesi pendaftaran tidak ditemukan di peramban ini. Silakan masuk
              terlebih dahulu untuk mengirim ulang atau melanjutkan verifikasi.
            </p>
          )}
        </div>

        {firebaseUser ? (
          <div className="space-y-3">
            <Button
              radius="sm"
              onClick={handleVerifyAndContinue}
              isLoading={checkingStatus}
              isDisabled={checkingStatus || resending}
              className="w-full bg-blue-600 text-white font-medium"
              startContent={!checkingStatus ? <RefreshCw className="size-4" /> : undefined}
            >
              Saya Sudah Verifikasi — Masuk ke Dashboard
            </Button>

            <Button
              radius="sm"
              variant="bordered"
              onClick={handleResendVerification}
              isLoading={resending}
              isDisabled={cooldown > 0 || resending || checkingStatus}
              className="w-full border-foreground/15"
              startContent={
                cooldown > 0 ? <Clock className="size-4" /> : undefined
              }
            >
              {cooldown > 0
                ? `Kirim Ulang dalam ${cooldown} detik`
                : "Kirim Ulang Email Verifikasi"}
            </Button>

            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full pt-2 inline-flex items-center justify-center gap-1.5 text-xs text-foreground/60 hover:text-foreground cursor-pointer"
            >
              <LogOut className="size-3.5" />
              <span>Gunakan akun lain / Kembali ke Login</span>
            </button>
          </div>
        ) : (
          <Button
            radius="sm"
            onClick={() => router.replace("/")}
            className="w-full bg-blue-600 text-white font-medium"
          >
            Kembali ke Halaman Login
          </Button>
        )}
      </div>

      <div className="fixed bottom-4 right-4 z-50">
        <ThemeSwitch />
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}
