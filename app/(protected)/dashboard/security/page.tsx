// app/(protected)/dashboard/security/page.tsx
"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { Switch } from "@heroui/switch";
import { addToast } from "@heroui/toast";
import { Lock, EyeIcon, EyeOff, ShieldCheck, ShieldAlert } from "lucide-react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from "firebase/auth";
import { useSession } from "@/components/session-context";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";
import { changePasswordSchema } from "@/lib/validations/auth";
import { PasswordStrengthMeter } from "@/components/password-strength-meter";

export default function AccountSecurityPage() {
  const session = useSession();
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      addToast({
        title: parsed.error.issues[0]?.message ?? "Periksa kembali isian kata sandi",
        color: "danger",
      });
      return;
    }

    if (!isFirebaseClientConfigured()) {
      addToast({
        title: "Konfigurasi Firebase Client belum lengkap.",
        color: "danger",
      });
      return;
    }

    try {
      setUpdating(true);
      const auth = getClientAuth();

      // Step 1: Mandatory Re-authentication with current password
      let activeUser = auth.currentUser;
      try {
        if (activeUser && activeUser.email?.toLowerCase() === session.email.toLowerCase()) {
          const credential = EmailAuthProvider.credential(
            session.email,
            parsed.data.currentPassword
          );
          await reauthenticateWithCredential(activeUser, credential);
        } else {
          // If client IndexedDB was cleared while HttpOnly cookie remained valid,
          // verify current password via signInWithEmailAndPassword
          const cred = await signInWithEmailAndPassword(
            auth,
            session.email,
            parsed.data.currentPassword
          );
          activeUser = cred.user;
        }
      } catch {
        addToast({
          title: "Verifikasi gagal: Kata sandi saat ini tidak sesuai.",
          color: "danger",
        });
        return;
      }

      // Step 2: Update password in Firebase Auth
      await updatePassword(activeUser, parsed.data.newPassword);

      // Step 3: Optionally revoke old refresh tokens & rotate current HttpOnly session cookie
      if (revokeOtherSessions) {
        await fetch("/api/auth/revoke", { method: "POST" });
        // Re-sign-in seamlessly to mint a fresh non-revoked session cookie for this device
        const refreshedCred = await signInWithEmailAndPassword(
          auth,
          session.email,
          parsed.data.newPassword
        );
        const freshToken = await refreshedCred.user.getIdToken(true);
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: freshToken, email: session.email }),
        });
      } else {
        const freshToken = await activeUser.getIdToken(true);
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: freshToken, email: session.email }),
        });
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      addToast({
        title: revokeOtherSessions
          ? "Kata sandi diperbarui & sesi perangkat lain berhasil dicabut!"
          : "Kata sandi berhasil diperbarui!",
        color: "success",
      });
      router.refresh();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/too-many-requests") {
        addToast({
          title: "Terlalu banyak percobaan gagal. Silakan coba lagi nanti.",
          color: "danger",
        });
      } else {
        addToast({
          title: "Gagal memperbarui kata sandi. Silakan coba kembali.",
          color: "danger",
        });
      }
    } finally {
      setUpdating(false);
    }
  };

  const handleGlobalRevoke = async () => {
    try {
      setRevoking(true);
      await fetch("/api/auth/revoke", { method: "POST" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth()).catch(() => undefined);
      }
      addToast({
        title: "Seluruh sesi aktif berhasil dicabut. Silakan login kembali.",
        color: "success",
      });
      router.replace("/?session=revoked");
      router.refresh();
    } finally {
      setRevoking(false);
    }
  };

  const toggleButton = (
    <button
      type="button"
      onClick={() => setShowPasswords((prev) => !prev)}
      className="cursor-pointer flex items-center justify-center"
      aria-label={showPasswords ? "Sembunyikan sandi" : "Tampilkan sandi"}
    >
      {showPasswords ? (
        <EyeIcon className="size-4 text-default-400" />
      ) : (
        <EyeOff className="size-4 text-default-400" />
      )}
    </button>
  );

  return (
    <div className="space-y-6 max-w-3xl">
      <header className="space-y-1">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <Lock className="size-4" />
          <span>Re-authenticated Credential Management</span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">
          Account Security
        </h1>
        <p className="text-sm text-foreground/65">
          Perubahan kredensial sensitif untuk <b>{session.email}</b> wajib
          melalui verifikasi ulang kata sandi lama (<i>re-authentication</i>)
          untuk mencegah pengambilalihan akun jika perangkat ditinggalkan terbuka.
        </p>
      </header>

      {/* Change Password with Re-authentication Card */}
      <form
        onSubmit={handlePasswordChange}
        className="rounded-2xl border border-white/25 dark:border-foreground/10 bg-white/50 dark:bg-black/30 backdrop-blur-xl shadow-sm p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-foreground/10 pb-4">
          <ShieldCheck className="size-5 text-blue-600 dark:text-blue-400" />
          <div>
            <h2 className="font-bold text-foreground">
              Ubah Kata Sandi (Wajib Re-authentication)
            </h2>
            <p className="text-xs text-foreground/60">
              Kebijakan sandi: minimal 10 karakter dengan huruf besar, huruf
              kecil, angka, dan simbol.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Kata Sandi Saat Ini
            </label>
            <Input
              type={showPasswords ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Masukkan kata sandi lama untuk re-autentikasi"
              radius="sm"
              variant="faded"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              endContent={toggleButton}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Kata Sandi Baru
            </label>
            <Input
              type={showPasswords ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Minimal 10 karakter kompleks"
              radius="sm"
              variant="faded"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              endContent={toggleButton}
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Konfirmasi Kata Sandi Baru
            </label>
            <Input
              type={showPasswords ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Ketik ulang kata sandi baru"
              radius="sm"
              variant="faded"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              endContent={toggleButton}
            />
          </div>

          <div className="rounded-xl border border-foreground/10 p-3.5 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-medium text-foreground">
                Cabut sesi di perangkat lain secara otomatis
              </p>
              <p className="text-xs text-foreground/60">
                Memanggil <code>revokeRefreshTokens</code> lalu menerbitkan
                cookie sesi baru khusus perangkat ini.
              </p>
            </div>
            <Switch
              size="sm"
              isSelected={revokeOtherSessions}
              onValueChange={setRevokeOtherSessions}
              aria-label="Cabut sesi perangkat lain"
            />
          </div>
        </div>

        <Button
          type="submit"
          radius="sm"
          isLoading={updating}
          isDisabled={updating}
          className="bg-blue-600 text-white font-medium"
        >
          Verifikasi Ulang &amp; Perbarui Kata Sandi
        </Button>
      </form>

      {/* Emergency Session Revocation */}
      <section className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="size-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-bold text-foreground">
              Darurat: Logout Semua Perangkat
            </h2>
            <p className="text-xs sm:text-sm text-foreground/70">
              Mencurigai aktivitas tidak sah? Tombol ini mencabut seluruh{" "}
              <i>refresh token</i> akun Anda di sisi server Firebase dan langsung
              mengakhiri semua sesi aktif, termasuk perangkat ini.
            </p>
          </div>
        </div>

        <Button
          radius="sm"
          color="danger"
          isLoading={revoking}
          onClick={() => void handleGlobalRevoke()}
        >
          Cabut Semua Sesi Sekarang
        </Button>
      </section>
    </div>
  );
}
