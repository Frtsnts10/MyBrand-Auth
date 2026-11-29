"use client";

import { Suspense, useState, useCallback, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import {
  EyeIcon,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
  Lock,
  MailCheck,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { addToast } from "@heroui/toast";
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  verifyPasswordResetCode,
} from "firebase/auth";
import { Dancing_Script } from "next/font/google";

import { ThemeSwitch } from "@/components/theme-switch";
import { PasswordStrengthMeter } from "@/components/password-strength-meter";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";
import {
  GENERIC_LOGIN_ERROR,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeCallbackUrl,
  updatePasswordSchema,
} from "@/lib/validations/auth";
import { formatWaitTime } from "@/lib/rate-limit";

const scriptFont = Dancing_Script({ subsets: ["latin"] });

const VERIFY_COOLDOWN_STORAGE_KEY = "mybrand_verify_cooldown_until";

type AuthView = "login" | "signup" | "reset" | "update";

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [view, setViewState] = useState<AuthView>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [oobCode, setOobCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const callbackUrl = sanitizeCallbackUrl(
    searchParams.get("callbackUrl"),
    "/dashboard"
  );

  // Clean up any legacy mock_session artifact in localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("mock_session");
    }
  }, []);

  // Countdown timer when rate-limited (HTTP 429)
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  // Handle session expiration notices & Firebase email action links (?mode=resetPassword / ?mode=verifyEmail)
  useEffect(() => {
    const sessionReason = searchParams.get("session");
    if (sessionReason === "revoked" || sessionReason === "expired") {
      addToast({
        title: "Sesi berakhir atau telah dicabut. Silakan masuk kembali.",
        color: "warning",
      });
    }

    const mode = searchParams.get("mode");
    const code = searchParams.get("oobCode");

    if (!mode || !code || !isFirebaseClientConfigured()) return;

    const auth = getClientAuth();

    if (mode === "resetPassword") {
      verifyPasswordResetCode(auth, code)
        .then((accountEmail) => {
          setOobCode(code);
          setEmail(accountEmail);
          setViewState("update");
        })
        .catch(() => {
          addToast({
            title: "Tautan reset kata sandi tidak valid atau sudah kedaluwarsa.",
            color: "danger",
          });
        });
    } else if (mode === "verifyEmail") {
      applyActionCode(auth, code)
        .then(() => {
          addToast({
            title: "Email berhasil diverifikasi! Silakan login ke akun Anda.",
            color: "success",
          });
          setViewState("login");
        })
        .catch(() => {
          addToast({
            title: "Tautan verifikasi tidak valid atau sudah digunakan.",
            color: "warning",
          });
        });
    }
  }, [searchParams]);

  const resetForm = useCallback(() => {
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }, []);

  const switchView = useCallback(
    (nextView: AuthView) => {
      resetForm();
      setViewState(nextView);
    },
    [resetForm]
  );

  // ── 1. Login Handler (Firebase Auth -> Server Session Cookie + Rate Limit + Anti-Enumeration)
  const handleSignIn = useCallback(async () => {
    if (lockoutSeconds > 0) {
      addToast({
        title: `Terlalu banyak percobaan gagal. Tunggu ${formatWaitTime(lockoutSeconds)}.`,
        color: "danger",
      });
      return;
    }

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      addToast({
        title: parsed.error.issues[0]?.message ?? "Input tidak valid",
        color: "danger",
      });
      return;
    }

    if (!isFirebaseClientConfigured()) {
      addToast({
        title:
          "Konfigurasi Firebase belum diatur di .env.local. Lihat .env.example untuk panduan.",
        color: "danger",
      });
      return;
    }

    try {
      setLoading(true);
      const normalizedEmail = parsed.data.email.toLowerCase();

      // Step A: Pre-check rate limit on server before calling Firebase
      const precheckRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "precheck", email: normalizedEmail }),
      });

      if (precheckRes.status === 429) {
        const precheckData = await precheckRes.json();
        const waitSec = Number(precheckData.retryAfterSeconds ?? 900);
        setLockoutSeconds(waitSec);
        addToast({
          title:
            precheckData.error ??
            `Terlalu banyak percobaan gagal. Coba lagi dalam ${formatWaitTime(waitSec)}.`,
          color: "danger",
        });
        return;
      }

      // Step B: Authenticate credentials with Firebase Client SDK
      const auth = getClientAuth();
      let userCredential;
      try {
        userCredential = await signInWithEmailAndPassword(
          auth,
          normalizedEmail,
          parsed.data.password
        );
      } catch {
        // Record failed attempt on server & enforce uniform anti-enumeration message
        const failRes = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "failed", email: normalizedEmail }),
        });

        const failData = await failRes.json().catch(() => ({}));
        if (failRes.status === 429) {
          const waitSec = Number(failData.retryAfterSeconds ?? 900);
          setLockoutSeconds(waitSec);
          addToast({
            title:
              failData.error ??
              `Terlalu banyak percobaan login gagal. Coba lagi dalam ${formatWaitTime(waitSec)}.`,
            color: "danger",
          });
          return;
        }

        addToast({
          title: GENERIC_LOGIN_ERROR,
          color: "danger",
        });
        return;
      }

      await userCredential.user.reload();

      // Step C: Email Verification Gate
      if (!userCredential.user.emailVerified) {
        addToast({
          title: "Email Anda belum diverifikasi. Silakan selesaikan verifikasi email.",
          color: "warning",
        });
        router.push("/verify-email");
        return;
      }

      // Step D: Exchange verified ID Token for HttpOnly Server Session Cookie
      const idToken = await userCredential.user.getIdToken(true);
      const sessionRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, email: normalizedEmail }),
      });

      const sessionData = await sessionRes.json().catch(() => ({}));

      if (sessionRes.status === 429) {
        const waitSec = Number(sessionData.retryAfterSeconds ?? 900);
        setLockoutSeconds(waitSec);
        addToast({
          title: sessionData.error ?? "Terlalu banyak percobaan login.",
          color: "danger",
        });
        return;
      }

      if (sessionRes.status === 403 && sessionData.code === "EMAIL_NOT_VERIFIED") {
        router.push("/verify-email");
        return;
      }

      if (!sessionRes.ok) {
        addToast({
          title: sessionData.error ?? GENERIC_LOGIN_ERROR,
          color: "danger",
        });
        return;
      }

      addToast({ title: "Autentikasi berhasil. Selamat datang!", color: "success" });
      router.replace(callbackUrl);
      router.refresh();
    } catch {
      addToast({
        title: "Terjadi gangguan jaringan saat memproses autentikasi.",
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  }, [email, password, lockoutSeconds, callbackUrl, router]);

  // ── 2. Sign Up Handler (Strict Zod Policy + Auto Verification Email -> /verify-email)
  const handleSignUp = useCallback(async () => {
    const parsed = registerSchema.safeParse({
      email,
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      addToast({
        title: parsed.error.issues[0]?.message ?? "Data pendaftaran belum valid",
        color: "danger",
      });
      return;
    }

    if (!isFirebaseClientConfigured()) {
      addToast({
        title:
          "Konfigurasi Firebase belum diatur di .env.local. Lihat .env.example untuk panduan.",
        color: "danger",
      });
      return;
    }

    try {
      setLoading(true);
      const auth = getClientAuth();
      const normalizedEmail = parsed.data.email.toLowerCase();

      const credential = await createUserWithEmailAndPassword(
        auth,
        normalizedEmail,
        parsed.data.password
      );

      await sendEmailVerification(credential.user);

      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          VERIFY_COOLDOWN_STORAGE_KEY,
          String(Date.now() + 60_000)
        );
      }

      addToast({
        title: "Akun berhasil dibuat! Tautan verifikasi telah dikirim ke email Anda.",
        color: "success",
      });
      router.push("/verify-email");
    } catch (err: unknown) {
      const firebaseCode = (err as { code?: string })?.code;
      if (firebaseCode === "auth/email-already-in-use") {
        addToast({
          title:
            "Tidak dapat mendaftarkan email ini. Jika Anda sudah memiliki akun, silakan login atau reset kata sandi.",
          color: "warning",
        });
      } else if (firebaseCode === "auth/too-many-requests") {
        addToast({
          title: "Terlalu banyak permintaan. Silakan coba beberapa saat lagi.",
          color: "danger",
        });
      } else {
        addToast({
          title: "Gagal membuat akun. Periksa kembali koneksi atau konfigurasi Firebase.",
          color: "danger",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [email, password, confirmPassword, router]);

  // ── 3. Reset Password Handler (Neutral Response to Prevent User Enumeration)
  const handleResetPassword = useCallback(async () => {
    const parsed = resetPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      addToast({
        title: parsed.error.issues[0]?.message ?? "Format email tidak valid",
        color: "danger",
      });
      return;
    }

    if (!isFirebaseClientConfigured()) {
      addToast({
        title: "Konfigurasi Firebase belum diatur di .env.local.",
        color: "danger",
      });
      return;
    }

    try {
      setLoading(true);
      const auth = getClientAuth();
      try {
        await sendPasswordResetEmail(auth, parsed.data.email.toLowerCase());
      } catch {
        // Intentionally swallow user-not-found errors to prevent email enumeration
      }

      addToast({
        title:
          "Jika email terdaftar di sistem kami, tautan pemulihan kata sandi telah dikirimkan.",
        color: "success",
      });
      switchView("login");
    } finally {
      setLoading(false);
    }
  }, [email, switchView]);

  // ── 4. Confirm Password Reset Handler (when arriving with ?mode=resetPassword&oobCode=...)
  const handleUpdatePassword = useCallback(async () => {
    const parsed = updatePasswordSchema.safeParse({
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      addToast({
        title: parsed.error.issues[0]?.message ?? "Kata sandi belum memenuhi syarat",
        color: "danger",
      });
      return;
    }

    if (!oobCode || !isFirebaseClientConfigured()) {
      addToast({
        title: "Kode pemulihan kata sandi tidak ditemukan atau sudah kedaluwarsa.",
        color: "danger",
      });
      return;
    }

    try {
      setLoading(true);
      const auth = getClientAuth();
      await confirmPasswordReset(auth, oobCode, parsed.data.password);
      setOobCode(null);
      addToast({
        title: "Kata sandi berhasil diperbarui! Silakan login menggunakan kata sandi baru.",
        color: "success",
      });
      switchView("login");
    } catch {
      addToast({
        title: "Gagal memperbarui kata sandi. Tautan reset mungkin sudah kedaluwarsa.",
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  }, [password, confirmPassword, oobCode, switchView]);

  const inputClassNames = {
    inputWrapper: "dark:bg-white/5 dark:border-white/10 dark:hover:bg-white/10",
    input: "text-foreground placeholder:text-foreground/60",
  };

  const passwordToggleButton = (
    <button
      type="button"
      onClick={() => setShowPassword((prev) => !prev)}
      aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
      className="flex items-center justify-center cursor-pointer">
      {showPassword ? (
        <EyeIcon className="w-5 h-5 text-default-400" />
      ) : (
        <EyeOff className="w-5 h-5 text-default-400" />
      )}
    </button>
  );

  return (
    <div className="flex min-h-screen flex-col-reverse md:flex-row relative">
      {/* Left Auth Form Panel */}
      <motion.div
        initial={{ x: -80, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="flex flex-[2.2] bg-gradient-to-br from-blue-50 to-blue-100 dark:from-slate-900 dark:via-blue-950 dark:to-slate-900 items-center justify-center px-6 py-10 md:p-8 relative">
        <div className="flex flex-col gap-4 justify-center items-center w-full max-w-sm">
          <AnimatePresence mode="wait">
            {view === "login" && (
              <motion.form
                key="login"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSignIn();
                }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="w-full flex flex-col gap-4">
                <div className="text-center space-y-1">
                  <h2 className="text-2xl font-semibold text-foreground">
                    Masuk ke Akun
                  </h2>
                  <p className="text-xs text-foreground/65">
                    Dilindungi HttpOnly Session Cookie & Server Verification
                  </p>
                </div>

                {lockoutSeconds > 0 && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2.5 text-xs text-rose-600 dark:text-rose-300">
                    <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Proteksi Brute-Force Aktif (429)</p>
                      <p className="mt-0.5">
                        Percobaan login dikunci sementara. Silakan tunggu{" "}
                        <span className="font-mono font-semibold">
                          {formatWaitTime(lockoutSeconds)}
                        </span>
                        .
                      </p>
                    </div>
                  </div>
                )}

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">Email</label>
                  <Input
                    placeholder="nama@domain.com"
                    type="email"
                    autoComplete="email"
                    radius="sm"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                  />
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">
                    Kata Sandi
                  </label>
                  <Input
                    placeholder="Masukkan kata sandi"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    radius="sm"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                    endContent={passwordToggleButton}
                  />
                </div>

                <div className="flex justify-between w-full items-center gap-4 pt-1">
                  <Button
                    type="submit"
                    radius="sm"
                    className="flex-1 bg-blue-600 text-white dark:bg-white/10 dark:text-white dark:hover:bg-white/20 dark:border-white/10 border border-transparent font-medium"
                    isLoading={loading}
                    isDisabled={loading || lockoutSeconds > 0}>
                    Sign In
                  </Button>
                  <button
                    type="button"
                    onClick={() => switchView("reset")}
                    className="text-sm text-foreground/80 hover:text-foreground cursor-pointer">
                    Lupa Sandi?
                  </button>
                </div>

                <p className="text-sm text-foreground/80 text-center pt-1">
                  Belum punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchView("signup")}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                    Daftar Akun
                  </button>
                </p>
              </motion.form>
            )}

            {view === "signup" && (
              <motion.form
                key="signup"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSignUp();
                }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="w-full flex flex-col gap-3.5">
                <div className="text-center space-y-1">
                  <h2 className="text-2xl font-semibold text-foreground">
                    Daftar Akun Baru
                  </h2>
                  <p className="text-xs text-foreground/65">
                    Wajib verifikasi email & kebijakan kata sandi kuat
                  </p>
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">Email</label>
                  <Input
                    placeholder="nama@domain.com"
                    type="email"
                    autoComplete="email"
                    radius="sm"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                  />
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">
                    Kata Sandi
                  </label>
                  <Input
                    placeholder="Minimal 10 karakter kompleks"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    radius="sm"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                    endContent={passwordToggleButton}
                  />
                  <PasswordStrengthMeter password={password} />
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">
                    Konfirmasi Kata Sandi
                  </label>
                  <Input
                    placeholder="Ulangi kata sandi"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    radius="sm"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                    endContent={passwordToggleButton}
                  />
                </div>

                <Button
                  type="submit"
                  radius="sm"
                  className="w-full bg-blue-600 text-white dark:bg-white/10 dark:text-white dark:hover:bg-white/20 dark:border-white/10 border border-transparent font-medium mt-1"
                  isLoading={loading}
                  isDisabled={loading}>
                  Buat Akun & Kirim Verifikasi
                </Button>

                <p className="text-sm text-foreground/80 text-center">
                  Sudah punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchView("login")}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                    Masuk
                  </button>
                </p>
              </motion.form>
            )}

            {view === "reset" && (
              <motion.form
                key="reset"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleResetPassword();
                }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="w-full flex flex-col gap-4">
                <div className="text-center space-y-1">
                  <h2 className="text-2xl font-semibold text-foreground">
                    Reset Kata Sandi
                  </h2>
                  <p className="text-xs text-foreground/65">
                    Kami akan mengirimkan tautan pemulihan ke email Anda
                  </p>
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">Email</label>
                  <Input
                    placeholder="nama@domain.com"
                    type="email"
                    autoComplete="email"
                    radius="sm"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                  />
                </div>

                <Button
                  type="submit"
                  radius="sm"
                  className="w-full bg-blue-600 text-white dark:bg-white/10 dark:text-white dark:hover:bg-white/20 dark:border-white/10 border border-transparent font-medium"
                  isLoading={loading}
                  isDisabled={loading}>
                  Kirim Tautan Pemulihan
                </Button>

                <p className="text-xs text-foreground/65 text-center">
                  Demi keamanan anti-enumerasi, sistem selalu menampilkan respons netral
                  terlepas dari status pendaftaran email.
                </p>

                <p className="text-sm text-foreground/80 text-center">
                  Ingat kata sandi Anda?{" "}
                  <button
                    type="button"
                    onClick={() => switchView("login")}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                    Kembali ke Login
                  </button>
                </p>
              </motion.form>
            )}

            {view === "update" && (
              <motion.form
                key="update"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpdatePassword();
                }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="w-full flex flex-col gap-4">
                <div className="text-center space-y-1">
                  <h2 className="text-2xl font-semibold text-foreground">
                    Buat Kata Sandi Baru
                  </h2>
                  {email && (
                    <p className="text-xs text-foreground/65">
                      Memperbarui kata sandi untuk <b>{email}</b>
                    </p>
                  )}
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">
                    Kata Sandi Baru
                  </label>
                  <Input
                    placeholder="Minimal 10 karakter kompleks"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    radius="sm"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                    endContent={passwordToggleButton}
                  />
                  <PasswordStrengthMeter password={password} />
                </div>

                <div className="w-full">
                  <label className="block text-sm text-foreground mb-1">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <Input
                    placeholder="Ulangi kata sandi baru"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    radius="sm"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    variant="faded"
                    classNames={inputClassNames}
                    endContent={passwordToggleButton}
                  />
                </div>

                <Button
                  type="submit"
                  radius="sm"
                  isLoading={loading}
                  isDisabled={loading}
                  className="w-full bg-blue-600 text-white dark:bg-white/10 dark:text-white dark:hover:bg-white/20 dark:border-white/10 border border-transparent font-medium">
                  Simpan Kata Sandi Baru
                </Button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Right Brand & Security Highlights Panel */}
      <motion.div
        initial={{ x: 80, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="flex-[3.8] bg-white dark:bg-black flex flex-col items-center justify-center px-6 py-10 md:p-12 text-center relative">
        <div className="flex flex-col gap-5 items-center justify-center max-w-lg">
          <h1
            className={`text-5xl md:text-6xl font-bold text-foreground ${scriptFont.className}`}>
            MyBrand
          </h1>
          <p className="text-base md:text-lg text-foreground/70">
            Selamat datang di{" "}
            <span className={`text-2xl ${scriptFont.className}`}>MyBrand</span> —
            demonstrasi arsitektur autentikasi berlapis (<i>Defense-in-Depth</i>)
            dan keamanan sesi berbasis server.
          </p>

          <div className="hidden sm:grid grid-cols-3 gap-3 w-full pt-2 text-left">
            <div className="rounded-xl border border-foreground/10 bg-foreground/[0.02] p-3">
              <Lock className="size-4 text-blue-500 mb-1.5" />
              <p className="text-xs font-semibold">HttpOnly Cookie</p>
              <p className="text-[11px] text-foreground/60 mt-0.5">
                Kebal pencurian token via XSS di sisi klien.
              </p>
            </div>
            <div className="rounded-xl border border-foreground/10 bg-foreground/[0.02] p-3">
              <ShieldCheck className="size-4 text-emerald-500 mb-1.5" />
              <p className="text-xs font-semibold">Server Gatekeeper</p>
              <p className="text-[11px] text-foreground/60 mt-0.5">
                Verifikasi Edge Middleware & Firebase Admin SDK.
              </p>
            </div>
            <div className="rounded-xl border border-foreground/10 bg-foreground/[0.02] p-3">
              <MailCheck className="size-4 text-amber-500 mb-1.5" />
              <p className="text-xs font-semibold">Hardened Auth</p>
              <p className="text-[11px] text-foreground/60 mt-0.5">
                Rate limit 429, verifikasi email, & anti-enumerasi.
              </p>
            </div>
          </div>
        </div>

        <footer className="mt-8 md:mt-0 md:absolute md:bottom-4 text-xs text-foreground/50">
          © {new Date().getFullYear()}{" "}
          <span className={`text-sm ${scriptFont.className}`}>MyBrand</span>.
          Security Architecture Demo.
        </footer>
      </motion.div>

      <div className="fixed bottom-4 right-4 z-50">
        <ThemeSwitch />
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={null}>
      <AuthPageContent />
    </Suspense>
  );
}
