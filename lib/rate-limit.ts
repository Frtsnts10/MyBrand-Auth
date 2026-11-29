// lib/rate-limit.ts
// In-memory brute-force protection for authentication endpoints.
// Limits failed login attempts per IP+Email (5 attempts / 15 min) and per IP (10 attempts / 15 min).

import type { NextRequest } from "next/server";

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_FAILED_ATTEMPTS_PER_IDENTIFIER = 5;
export const MAX_FAILED_ATTEMPTS_PER_IP = 10;

type AttemptBucket = {
  count: number;
  firstAttemptAt: number;
  blockedUntil: number | null;
};

// Persist across hot reloads in dev mode
const globalForRateLimit = globalThis as unknown as {
  __mybrandAuthRateLimitStore?: Map<string, AttemptBucket>;
};

const store =
  globalForRateLimit.__mybrandAuthRateLimitStore ??
  (globalForRateLimit.__mybrandAuthRateLimitStore = new Map<string, AttemptBucket>());

function cleanupExpired(now: number) {
  if (store.size < 500) return;
  store.forEach((bucket, key) => {
    const expiredWindow = now - bucket.firstAttemptAt > RATE_LIMIT_WINDOW_MS;
    const expiredBlock = !bucket.blockedUntil || now > bucket.blockedUntil;
    if (expiredWindow && expiredBlock) {
      store.delete(key);
    }
  });
}

function getActiveBucket(key: string, now: number): AttemptBucket | null {
  const bucket = store.get(key);
  if (!bucket) return null;

  if (bucket.blockedUntil && now < bucket.blockedUntil) {
    return bucket;
  }

  if (now - bucket.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    store.delete(key);
    return null;
  }

  return bucket;
}

export function getClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

function buildKeys(ip: string, email?: string) {
  const normalizedEmail = email?.trim().toLowerCase() || "unknown";
  return {
    ipKey: `ip:${ip}`,
    identifierKey: `id:${ip}:${normalizedEmail}`,
  };
}

export type RateLimitStatus = {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
};

export function checkLoginRateLimit(ip: string, email?: string): RateLimitStatus {
  const now = Date.now();
  cleanupExpired(now);

  const { ipKey, identifierKey } = buildKeys(ip, email);
  const idBucket = getActiveBucket(identifierKey, now);
  const ipBucket = getActiveBucket(ipKey, now);

  const idRetry =
    idBucket?.blockedUntil && idBucket.blockedUntil > now
      ? Math.ceil((idBucket.blockedUntil - now) / 1000)
      : 0;
  const ipRetry =
    ipBucket?.blockedUntil && ipBucket.blockedUntil > now
      ? Math.ceil((ipBucket.blockedUntil - now) / 1000)
      : 0;

  const retryAfterSeconds = Math.max(idRetry, ipRetry);
  if (retryAfterSeconds > 0) {
    return {
      allowed: false,
      retryAfterSeconds,
      remainingAttempts: 0,
    };
  }

  const usedId = idBucket?.count ?? 0;
  const usedIp = ipBucket?.count ?? 0;
  const remainingAttempts = Math.max(
    0,
    Math.min(
      MAX_FAILED_ATTEMPTS_PER_IDENTIFIER - usedId,
      MAX_FAILED_ATTEMPTS_PER_IP - usedIp
    )
  );

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts,
  };
}

function incrementKey(key: string, maxAttempts: number, now: number): AttemptBucket {
  const current = getActiveBucket(key, now);
  if (!current) {
    const fresh: AttemptBucket = {
      count: 1,
      firstAttemptAt: now,
      blockedUntil: 1 >= maxAttempts ? now + RATE_LIMIT_WINDOW_MS : null,
    };
    store.set(key, fresh);
    return fresh;
  }

  current.count += 1;
  if (current.count >= maxAttempts && !current.blockedUntil) {
    current.blockedUntil = now + RATE_LIMIT_WINDOW_MS;
  }
  store.set(key, current);
  return current;
}

export function recordFailedLoginAttempt(ip: string, email?: string): RateLimitStatus {
  const now = Date.now();
  const { ipKey, identifierKey } = buildKeys(ip, email);

  incrementKey(identifierKey, MAX_FAILED_ATTEMPTS_PER_IDENTIFIER, now);
  incrementKey(ipKey, MAX_FAILED_ATTEMPTS_PER_IP, now);

  return checkLoginRateLimit(ip, email);
}

export function clearLoginRateLimit(ip: string, email?: string): void {
  const { identifierKey } = buildKeys(ip, email);
  store.delete(identifierKey);
}

export function formatWaitTime(seconds: number): string {
  if (seconds <= 60) {
    return `${seconds} detik`;
  }
  const minutes = Math.floor(seconds / 60);
  const remSeconds = seconds % 60;
  return remSeconds > 0 ? `${minutes} menit ${remSeconds} detik` : `${minutes} menit`;
}
