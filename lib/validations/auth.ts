// lib/validations/auth.ts
import { z } from "zod";

export const GENERIC_LOGIN_ERROR = "Email atau kata sandi tidak valid";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email wajib diisi")
  .email("Format alamat email tidak valid");

export const strongPasswordSchema = z
  .string()
  .min(10, "Kata sandi minimal 10 karakter")
  .max(128, "Kata sandi maksimal 128 karakter")
  .regex(/[A-Z]/, "Kata sandi wajib mengandung minimal 1 huruf besar (A-Z)")
  .regex(/[a-z]/, "Kata sandi wajib mengandung minimal 1 huruf kecil (a-z)")
  .regex(/\d/, "Kata sandi wajib mengandung minimal 1 angka (0-9)")
  .regex(
    /[^A-Za-z0-9]/,
    "Kata sandi wajib mengandung minimal 1 simbol (!@#$%^&* dll.)"
  );

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Kata sandi wajib diisi").max(128),
});

export const registerSchema = z
  .object({
    email: emailSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi kata sandi tidak cocok",
  });

export const resetPasswordSchema = z.object({
  email: emailSchema,
});

export const updatePasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi kata sandi tidak cocok",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi"),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi baru wajib diisi"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi kata sandi baru tidak cocok",
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ["newPassword"],
    message: "Kata sandi baru harus berbeda dari kata sandi lama",
  });

export type PasswordCriterion = {
  key: string;
  label: string;
  met: boolean;
};

export type PasswordStrengthResult = {
  score: number; // 0..5
  percentage: number; // 0..100
  label: "Belum diisi" | "Sangat Lemah" | "Lemah" | "Cukup" | "Kuat" | "Sangat Kuat";
  colorClass: string;
  textColorClass: string;
  criteria: PasswordCriterion[];
  isValid: boolean;
};

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const criteria: PasswordCriterion[] = [
    {
      key: "length",
      label: "Minimal 10 karakter",
      met: password.length >= 10,
    },
    {
      key: "uppercase",
      label: "Huruf besar (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      key: "lowercase",
      label: "Huruf kecil (a-z)",
      met: /[a-z]/.test(password),
    },
    {
      key: "number",
      label: "Angka (0-9)",
      met: /\d/.test(password),
    },
    {
      key: "symbol",
      label: "Simbol (!@#$%^&*)",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  if (!password) {
    return {
      score: 0,
      percentage: 0,
      label: "Belum diisi",
      colorClass: "bg-default-300",
      textColorClass: "text-foreground/50",
      criteria,
      isValid: false,
    };
  }

  const metCount = criteria.filter((c) => c.met).length;
  const bonusLength = password.length >= 14 && metCount === 5;
  const percentage = Math.round((metCount / 5) * 100);

  if (metCount <= 2) {
    return {
      score: metCount,
      percentage,
      label: metCount <= 1 ? "Sangat Lemah" : "Lemah",
      colorClass: "bg-rose-500",
      textColorClass: "text-rose-500",
      criteria,
      isValid: false,
    };
  }

  if (metCount <= 4) {
    return {
      score: metCount,
      percentage,
      label: "Cukup",
      colorClass: "bg-amber-500",
      textColorClass: "text-amber-500",
      criteria,
      isValid: false,
    };
  }

  return {
    score: 5,
    percentage: 100,
    label: bonusLength ? "Sangat Kuat" : "Kuat",
    colorClass: "bg-emerald-500",
    textColorClass: "text-emerald-500",
    criteria,
    isValid: true,
  };
}

/**
 * Prevents Open Redirect vulnerabilities by ensuring callbackUrl is strictly
 * a relative internal path starting with a single '/' and pointing to a valid page.
 */
export function sanitizeCallbackUrl(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw || typeof raw !== "string") return fallback;

  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return fallback;

  try {
    const base = "http://localhost";
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return fallback;

    const pathname = parsed.pathname;
    if (
      pathname === "/" ||
      pathname.startsWith("/api/") ||
      pathname.startsWith("/verify-email")
    ) {
      return fallback;
    }

    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}
