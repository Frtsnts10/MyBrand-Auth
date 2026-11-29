// app/(protected)/dashboard/session/page.tsx
"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import { KeyRound, Copy, Check, LogOut, ShieldAlert, Cookie } from "lucide-react";
import { signOut } from "firebase/auth";
import { useSession } from "@/components/session-context";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";

function formatFullTimestamp(iso: string | null): string {
  if (!iso) return "—";
  try {
    return `${new Intl.DateTimeFormat("id-ID", {
      dateStyle: "full",
      timeStyle: "long",
    }).format(new Date(iso))} (${iso})`;
  } catch {
    return iso;
  }
}

export default function SessionInspectorPage() {
  const session = useSession();
  const router = useRouter();
  const [copiedUid, setCopiedUid] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  const copyUid = async () => {
    await navigator.clipboard.writeText(session.uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 2000);
  };

  const handleLogoutCurrent = async () => {
    try {
      setLoggingOut(true);
      await fetch("/api/auth/session", { method: "DELETE" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth()).catch(() => undefined);
      }
      addToast({ title: "Cookie sesi perangkat ini telah dihapus.", color: "success" });
      router.replace("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleRevokeAll = async () => {
    try {
      setRevokingAll(true);
      await fetch("/api/auth/revoke", { method: "POST" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth()).catch(() => undefined);
      }
      addToast({
        title: "Refresh token dicabut! Seluruh sesi perangkat langsung hangus.",
        color: "success",
      });
      router.replace("/?session=revoked");
      router.refresh();
    } finally {
      setRevokingAll(false);
    }
  };

  const claimsRows = [
    { label: "Subject / UID", value: session.uid, mono: true, copyable: true },
    { label: "Email Terautentikasi", value: session.email, mono: false },
    {
      label: "Klaim email_verified",
      value: session.emailVerified ? "true (Terverifikasi)" : "false",
      mono: true,
    },
    { label: "Metode Autentikasi", value: session.signInProvider, mono: true },
    {
      label: "Waktu Login Asli (auth_time)",
      value: formatFullTimestamp(session.authTimeIso),
      mono: false,
    },
    {
      label: "Sesi Diterbitkan (iat)",
      value: formatFullTimestamp(session.issuedAtIso),
      mono: false,
    },
    {
      label: "Kedaluwarsa Cookie (exp)",
      value: formatFullTimestamp(session.expiresAtIso),
      mono: false,
    },
    {
      label: "Batas Validitas Token (tokensValidAfterTime)",
      value: formatFullTimestamp(session.tokensValidAfterIso),
      mono: false,
    },
  ];

  const cookieAttributes = [
    { attr: "Name", val: session.cookieName, purpose: "Identitas cookie sesi aplikasi" },
    { attr: "HttpOnly", val: "true", purpose: "Mencegah pembacaan cookie oleh document.cookie (Anti-XSS)" },
    { attr: "Secure", val: "true", purpose: "Cookie hanya dikirim melalui konteks aman (HTTPS / localhost)" },
    { attr: "SameSite", val: "Lax", purpose: "Mitigasi pengiriman cookie lintas situs tanpa izin (Anti-CSRF)" },
    { attr: "Path", val: "/", purpose: "Berlaku untuk seluruh rute aplikasi & API internal" },
    { attr: "Max-Age", val: "432000 detik (5 Hari)", purpose: "Batas umur otomatis sesi sebelum wajib login ulang" },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
          <KeyRound className="size-4" />
          <span>Server-Decoded JWT Claims</span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">
          Session &amp; Token Inspector
        </h1>
        <p className="text-sm text-foreground/65">
          Rincian klaim kriptografi yang didekode di sisi server oleh{" "}
          <code>adminAuth.verifySessionCookie()</code> tanpa pernah mengekspos
          mentahan JWT ke JavaScript klien.
        </p>
      </header>

      {/* Decoded Server Claims */}
      <section className="rounded-2xl border border-white/25 dark:border-foreground/10 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-foreground/10">
          <h2 className="font-semibold text-foreground">
            Klaim Token Sesi Terverifikasi
          </h2>
        </div>
        <dl className="divide-y divide-foreground/10 text-sm">
          {claimsRows.map((row) => (
            <div
              key={row.label}
              className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
            >
              <dt className="text-foreground/65 font-medium">{row.label}</dt>
              <dd
                className={`flex items-center gap-2 text-foreground ${
                  row.mono ? "font-mono text-xs" : "text-xs sm:text-sm"
                }`}
              >
                <span className="break-all">{row.value}</span>
                {row.copyable && (
                  <button
                    type="button"
                    onClick={() => void copyUid()}
                    className="p-1 rounded hover:bg-foreground/10 cursor-pointer"
                    title="Salin UID"
                  >
                    {copiedUid ? (
                      <Check className="size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5 text-foreground/60" />
                    )}
                  </button>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Cookie Security Flags Table */}
      <section className="rounded-2xl border border-white/25 dark:border-foreground/10 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-foreground/10 flex items-center gap-2">
          <Cookie className="size-4 text-indigo-500" />
          <h2 className="font-semibold text-foreground">
            Konfigurasi Atribut Keamanan Cookie
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs sm:text-sm">
            <thead>
              <tr className="bg-foreground/5 text-left">
                <th className="px-6 py-3 font-semibold">Atribut</th>
                <th className="px-6 py-3 font-semibold">Nilai</th>
                <th className="px-6 py-3 font-semibold">Fungsi Pertahanan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/10">
              {cookieAttributes.map((item) => (
                <tr key={item.attr}>
                  <td className="px-6 py-3 font-mono font-semibold">{item.attr}</td>
                  <td className="px-6 py-3 font-mono text-emerald-600 dark:text-emerald-400">
                    {item.val}
                  </td>
                  <td className="px-6 py-3 text-foreground/70">{item.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Session Termination & Global Revocation */}
      <section className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="size-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-bold text-foreground">
              Manajemen Penghentian &amp; Pencabutan Sesi
            </h2>
            <p className="text-xs sm:text-sm text-foreground/70">
              <b>Logout Perangkat Ini</b> hanya menghapus cookie di peramban saat
              ini. <b>Logout Semua Perangkat</b> memanggil{" "}
              <code>adminAuth.revokeRefreshTokens(uid)</code> sehingga seluruh
              cookie sesi yang pernah diterbitkan langsung ditolak oleh server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            radius="sm"
            variant="bordered"
            isLoading={loggingOut}
            isDisabled={revokingAll}
            onClick={() => void handleLogoutCurrent()}
            startContent={!loggingOut ? <LogOut className="size-4" /> : undefined}
          >
            Logout Perangkat Ini
          </Button>
          <Button
            radius="sm"
            color="danger"
            isLoading={revokingAll}
            isDisabled={loggingOut}
            onClick={() => void handleRevokeAll()}
          >
            Logout Semua Perangkat (Revoke All Sessions)
          </Button>
        </div>
      </section>
    </div>
  );
}
