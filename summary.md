# MyBrand Auth: Ringkasan

**MyBrand Auth** adalah template aplikasi web berupa halaman login dan dashboard admin untuk bisnis ritel/penjualan. Dibangun dengan Next.js 15 (App Router), React 18, HeroUI, Tailwind CSS v4, Recharts, dan Zod. Firebase sudah terpasang tetapi belum dipakai.

## Yang sudah ada

- **Halaman auth (`/`):** form login, daftar, reset password, dan ubah password, dengan validasi Zod dan notifikasi toast.
- **Dashboard (`/dashboard`):** kartu metrik (Revenue, Active Users, Bounce Rate, Growth), tabel Top Customers, dan bagian grafik serta aktivitas yang masih ditutup label "Coming Soon".
- **Navigasi:** sidebar ikon di desktop dan drawer hamburger di mobile. Menunya Home, POS, Products, Customers, Sales, Reports, dan Team. Selain Home, halaman-halaman itu belum ada; semuanya menampilkan halaman "We are Building!".
- **Tampilan:** tema gelap/terang (default gelap) dengan efek kaca (glassmorphism).
- **Penjaga rute:** halaman di bawah `(protected)` hanya bisa dibuka kalau ada sesi.

## Yang masih tiruan

- Login belum asli. Sesi hanya berupa flag `mock_session` di `localStorage`, tanpa backend. Form login sudah terisi akun demo.
- Angka di dashboard adalah data contoh.
- Firebase sudah diinisialisasi di `lib/firebase.ts`, tetapi belum ada kode yang memakainya.

## Arah rancangannya

Dari menu (POS, Products, Customers, Sales, Reports, Team) dan tombol aksi (New Report, Add Customer, Export), tampaknya ini disiapkan jadi dasbor point-of-sale dan manajemen toko.

Langkah berikutnya:

1. Ganti login tiruan dengan Firebase Auth.
2. Buat halaman-halaman menu dengan data nyata.
