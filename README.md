# MyBrand Auth — Defense-in-Depth Web Authentication & Security Demo

Aplikasi demo autentikasi dan keamanan web berlapis (*defense-in-depth*) menggunakan **Next.js 15 (App Router)**, **HeroUI v2**, **Tailwind CSS v4**, **Zod v4**, **Firebase Auth Client SDK**, dan **Firebase Admin SDK (`HttpOnly` Session Cookies)**.

## Arsitektur Keamanan Utama

1. **HttpOnly Server Session Cookie (`mybrand_session`)**
   - Menggantikan `localStorage` dengan session cookie kriptografis yang diterbitkan oleh `adminAuth.createSessionCookie()` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`).
   - Kebal terhadap pencurian token melalui skrip XSS (`document.cookie`).
2. **Proteksi Rute Sisi Server Berlapis**
   - **Lapis 1 (`middleware.ts`):** Memeriksa struktur & masa berlaku cookie di Edge; langsung me-*redirect* `307` ke `/` pada *forced browsing* ke `/dashboard`.
   - **Lapis 2 (`app/(protected)/layout.tsx`):** Server Component yang memverifikasi tanda tangan kriptografi dan status pencabutan sesi via `adminAuth.verifySessionCookie(cookie, true)`.
   - **Anti-Open Redirect:** Validasi ketat parameter `callbackUrl` agar hanya mengizinkan path internal relatif.
3. **Penguatan Pintu Masuk (*Auth Hardening*)**
   - **Email Verification Gate (`/verify-email`):** Akun dengan `email_verified === false` ditahan di gerbang verifikasi (dengan tombol kirim ulang ber-*cooldown* 60 detik) sebelum cookie sesi diterbitkan.
   - **Kebijakan Kata Sandi Ketat & Strength Meter:** Minimal 10 karakter dengan huruf besar, huruf kecil, angka, dan simbol (Zod) disertai indikator kekuatan *real-time*.
   - **Rate Limiting (`429 Too Many Requests`):** Maksimal 5 percobaan login gagal per IP/email dalam jendela 15 menit pada `/api/auth/session`.
   - **Anti-User Enumeration:** Pesan kegagalan login diseragamkan (*"Email atau kata sandi tidak valid"*) dan pesan *reset password* bersifat netral.
   - **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`.
4. **Security Inspector Dashboard (`/dashboard`)**
   - **Security Overview (`/dashboard`):** Kartu bukti validitas sesi server, status verifikasi email, atribut cookie, serta simulator uji baca XSS langsung (`document.cookie` & `localStorage`).
   - **Session & Token (`/dashboard/session`):** Inspeksi klaim token server (`uid`, `auth_time`, `iat`, `exp`, `tokensValidAfterTime`) & matriks atribut keamanan cookie.
   - **Account Security (`/dashboard/security`):** Ubah kata sandi yang mewajibkan *re-authentication* kata sandi lama serta tombol **Logout Semua Perangkat** (`adminAuth.revokeRefreshTokens(uid)`).

## Persiapan & Menjalankan Proyek

1. Instal dependensi:

   ```bash
   npm install
   ```

2. Salin `.env.example` menjadi `.env.local` dan isi kredensial dari **Firebase Console**:
   - **Client SDK (`NEXT_PUBLIC_FIREBASE_*`):** *Project settings > General > Your apps (Web)*. Pastikan metode Sign-in **Email/Password** telah diaktifkan di *Firebase Console > Authentication > Sign-in method*.
   - **Admin SDK (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`):** *Project settings > Service accounts > Generate new private key*.

3. Jalankan server pengembangan:

   ```bash
   npm run dev
   ```

   Buka <http://localhost:3000>.

## Skenario Demo Keamanan (Checklist Presentasi)

1. **Uji Akses Paksa (*Forced Browsing*):** Buka `/dashboard` di jendela Incognito → server langsung me-*redirect* `307` ke `/` sebelum UI terlindungi dirender.
2. **Uji Anti-Enumeration & Rate Limit:** Masukkan kata sandi salah berulang kali → pesan error tetap generik (*"Email atau kata sandi tidak valid"*) dan pada percobaan gagal ke-5 server memblokir sementara dengan status `429 Too Many Requests`.
3. **Uji Validasi & Gerbang Verifikasi Email:** Daftar dengan kata sandi lemah (ditolak Zod + Strength Meter), lalu daftar dengan kata sandi kuat → pengguna tertahan di `/verify-email` sampai tautan verifikasi diklik.
4. **Uji Anti-XSS (`HttpOnly` Cookie):** Setelah masuk ke `/dashboard`, jalankan simulator XSS di halaman atau cek `document.cookie` & `localStorage` di DevTools Console → token sesi tidak terlihat oleh JavaScript.
5. **Uji Revoke Sesi Global:** Klik **Logout Semua Perangkat** (atau hapus cookie di DevTools) lalu muat ulang `/dashboard` → sesi langsung ditolak oleh server dan dikembalikan ke halaman login.
