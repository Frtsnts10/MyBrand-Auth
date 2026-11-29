// app/(protected)/dashboard/page.tsx
"use client";

import React, { useCallback, useEffect, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import {
  ShieldCheck,
  MailCheck,
  Cookie,
  Clock,
  Terminal,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";
import { signOut } from "firebase/auth";
import { useSession } from "@/components/session-context";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatRemainingDuration(expiresAtIso: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000)
  );
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days} hari ${hours} jam`;
  if (hours > 0) return `${hours} jam ${mins} menit`;
  return `${mins} menit`;
}

type ProbeResult = {
  checkedAt: string;
  rawDocumentCookie: string;
  sessionVisibleInCookie: boolean;
  localStorageKeys: string[];
  hasMockOrTokenInStorage: boolean;
};

export default function SecurityDashboardPage() {
  const session = useSession();
  const router = useRouter();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [revoking, setRevoking] = useState(false);

  const runClientXssProbe = useCallback(() => {
    if (typeof window === "undefined") return;
    const rawCookie = document.cookie || "(kosong)";
    const sessionVisible = rawCookie.includes(session.cookieName);
    const keys = Object.keys(window.localStorage);
    const suspicious = keys.some((k) =>
      /mock_session|token|session|auth/i.test(k)
    );

    setProbe({
      checkedAt: new Date().toLocaleTimeString("id-ID"),
      rawDocumentCookie: rawCookie,
      sessionVisibleInCookie: sessionVisible,
      localStorageKeys: keys,
      hasMockOrTokenInStorage: suspicious,
    });
  }, [session.cookieName]);

  useEffect(() => {
    runClientXssProbe();
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [runClientXssProbe]);

  const handleRevokeAllSessions = async () => {
    try {
      setRevoking(true);
      const res = await fetch("/api/auth/revoke", { method: "POST" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth()).catch(() => undefined);
      }
      if (res.ok) {
        addToast({
          title: "Seluruh sesi aktif di semua perangkat berhasil dicabut!",
          color: "success",
        });
      }
      router.replace("/?session=revoked");
      router.refresh();
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="size-3.5" />
            <span>Garis Finis Keamanan Tercapai — Sesi Valid</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground">
            Security Inspector
          </h1>
          <p className="text-sm text-foreground/65">
            Masuk sebagai{" "}
            <span className="font-semibold text-foreground">{session.email}</span>{" "}
            · Diverifikasi di sisi server via Firebase Admin SDK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <NextLink href="/dashboard/security">
            <Button radius="sm" variant="bordered" size="sm" startContent={<Lock className="size-4" />}>
              Ubah Sandi
            </Button>
          </NextLink>
          <Button
            radius="sm"
            color="danger"
            variant="flat"
            size="sm"
            isLoading={revoking}
            onClick={() => void handleRevokeAllSessions()}
            startContent={!revoking ? <LogOut className="size-4" /> : undefined}
          >
            Logout Semua Perangkat
          </Button>
        </div>
      </header>

      {/* 4 Core Security Proof Cards */}
      <section className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-5 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground/65">
              Status Autentikasi
            </span>
            <div className="size-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="size-5" />
            </div>
          </div>
          <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
            Server-Validated
          </p>
          <p className="text-xs text-foreground/60">
            <code>verifySessionCookie(token, true)</code> lolos kriptografi &amp; cek revokasi
          </p>
        </div>

        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-5 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground/65">
              Status Email
            </span>
            <div className="size-9 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <MailCheck className="size-5" />
            </div>
          </div>
          <p className="text-lg font-bold text-foreground">
            {session.emailVerified ? "Email Verified" : "Unverified"}
          </p>
          <p className="text-xs text-foreground/60 truncate" title={session.email}>
            Kepemilikan <b>{session.email}</b> terkonfirmasi
          </p>
        </div>

        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-5 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground/65">
              Perlindungan Cookie
            </span>
            <div className="size-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Cookie className="size-5" />
            </div>
          </div>
          <p className="text-lg font-bold text-foreground">
            HttpOnly &amp; SameSite
          </p>
          <p className="text-xs text-foreground/60">
            <code>HttpOnly · Secure · SameSite=Lax</code> aktif pada{" "}
            <code>{session.cookieName}</code>
          </p>
        </div>

        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-5 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground/65">
              Masa Aktif Sesi
            </span>
            <div className="size-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="size-5" />
            </div>
          </div>
          <p className="text-lg font-bold text-foreground">
            {formatRemainingDuration(session.expiresAtIso, nowMs)}
          </p>
          <p className="text-[11px] text-foreground/60 leading-snug">
            Login: {formatDateTime(session.authTimeIso)}
            <br />
            Kedaluwarsa: {formatDateTime(session.expiresAtIso)}
          </p>
        </div>
      </section>

      {/* Interactive Anti-XSS Probe & Defense-in-Depth Layers */}
      <section className="grid gap-6 grid-cols-1 lg:grid-cols-2">
        {/* Live Anti-XSS Verification */}
        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-6 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Terminal className="size-4" />
                <span>Simulasi Eksfiltrasi XSS (Sisi Klien)</span>
              </div>
              <h2 className="text-lg font-bold text-foreground">
                Bukti Isolasi Cookie dari JavaScript
              </h2>
              <p className="text-xs text-foreground/65">
                Menguji apakah skrip di peramban dapat membaca cookie sesi{" "}
                <code>{session.cookieName}</code> lewat{" "}
                <code>document.cookie</code> atau <code>localStorage</code>.
              </p>
            </div>
            <Button
              size="sm"
              radius="sm"
              variant="flat"
              color="primary"
              onClick={runClientXssProbe}
            >
              Uji Ulang
            </Button>
          </div>

          {probe && (
            <div className="space-y-3 rounded-xl border border-foreground/10 bg-foreground/[0.03] dark:bg-white/[0.03] p-4 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-foreground/60">Waktu Inspeksi:</span>
                <span>{probe.checkedAt}</span>
              </div>
              <div className="space-y-1">
                <span className="text-foreground/60 block">
                  Output document.cookie:
                </span>
                <div className="rounded-lg bg-black/5 dark:bg-black/50 p-2.5 break-all text-foreground/85">
                  {probe.rawDocumentCookie}
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-foreground/70 font-sans">
                  Token <code>{session.cookieName}</code> terbaca JS?
                </span>
                {probe.sessionVisibleInCookie ? (
                  <span className="inline-flex items-center gap-1 text-rose-500 font-sans font-semibold">
                    <ShieldAlert className="size-4" /> RENTAN
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                    <CheckCircle2 className="size-4" /> TIDAK TERLIHAT (AMAN)
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-foreground/70 font-sans">
                  Flag <code>mock_session</code> di localStorage?
                </span>
                {probe.hasMockOrTokenInStorage ? (
                  <span className="text-amber-500 font-sans font-semibold">
                    Ditemukan kunci auth
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                    <CheckCircle2 className="size-4" /> BERSIH (AMAN)
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Active Defense-in-Depth Architecture */}
        <div className="rounded-2xl border border-white/25 dark:border-foreground/10 p-6 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm space-y-4">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Arsitektur Berlapis Aktif
            </span>
            <h2 className="text-lg font-bold text-foreground">
              Lapisan Pertahanan (Defense-in-Depth)
            </h2>
            <p className="text-xs text-foreground/65">
              Seluruh permintaan ke area ini telah melewati pemeriksaan keamanan
              berurutan dari tepi jaringan hingga verifikasi kriptografi server.
            </p>
          </div>

          <ul className="space-y-2.5 text-xs">
            {[
              {
                title: "Lapis 1 — Edge Middleware Gatekeeper",
                desc: "Menolak forced browsing ke /dashboard dengan HTTP 307 sebelum komponen UI dimuat.",
              },
              {
                title: "Lapis 2 — Server Component Admin Verification",
                desc: "Memvalidasi tanda tangan JWT sesi & status pencabutan (checkRevoked: true) di server.",
              },
              {
                title: "Lapis 3 — Rate Limiting & Anti-User Enumeration",
                desc: "Maksimal 5 kegagalan login / 15 menit (HTTP 429) dengan pesan kesalahan seragam.",
              },
              {
                title: "Lapis 4 — Email Verification Gate & Kebijakan Sandi",
                desc: "Wajib 10+ karakter kompleks (Zod) dan email terverifikasi sebelum cookie diterbitkan.",
              },
              {
                title: "Lapis 5 — HTTP Security Headers",
                desc: "CSP, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, dan Referrer-Policy aktif.",
              },
            ].map((layer) => (
              <li
                key={layer.title}
                className="flex items-start gap-2.5 rounded-xl border border-foreground/10 p-3 bg-foreground/[0.02]"
              >
                <CheckCircle2 className="size-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-foreground">{layer.title}</p>
                  <p className="text-foreground/65 mt-0.5">{layer.desc}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <NextLink
              href="/dashboard/session"
              className="flex items-center justify-between rounded-xl border border-foreground/15 px-4 py-3 hover:bg-foreground/5 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="size-4 text-blue-500" />
                <span className="text-xs font-semibold">Inspeksi Klaim Token</span>
              </div>
              <span className="text-xs text-foreground/50">→</span>
            </NextLink>
            <NextLink
              href="/dashboard/security"
              className="flex items-center justify-between rounded-xl border border-foreground/15 px-4 py-3 hover:bg-foreground/5 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Lock className="size-4 text-emerald-500" />
                <span className="text-xs font-semibold">Re-auth &amp; Ubah Sandi</span>
              </div>
              <span className="text-xs text-foreground/50">→</span>
            </NextLink>
          </div>
        </div>
      </section>
    </div>
  );
}
