# Audit Fase 0 — Struxa v1.2.3 → arjunactyl

*Tanggal audit: 7 Desember 2026 · Baseline upstream: `struxadotcloud/struxa` tag `v1.2.3` (`defcb18ac8a71a646e0ca0968b1233fc718a9cd9`)*

## 1. Laporan Arsitektur

### Struktur Monorepo
Dikelola menggunakan **Bun workspaces (`bun@1.3.5`)** dan **Turborepo (`turbo@2.8.12`)**:
- `apps/web`: Panel web & API utama berbasis **Next.js 16.2** (App Router, `output: "standalone"`, React 19.2, React Compiler), port `3001`.
- `apps/watchkeeper`: Layanan background daemon ditulis dalam **Go** untuk tugas berkala / sinkronisasi panel.
- `packages/ui`: Pustaka komponen UI berbasis **Tailwind CSS 4.1**, `@base-ui/react`, `class-variance-authority`, `lucide-react`, serta `dither-kit` (sparkline & avatar).
- `packages/api`: Router API type-safe menggunakan **oRPC (`@orpc/server`, `@orpc/openapi`, `@orpc/zod`)** dengan klien Wings (`packages/api/src/lib/wings-client.ts`).
- `packages/auth`: Autentikasi menggunakan **better-auth 1.6.9** dengan plugin `admin`, `twoFactor` (2FA TOTP), `captcha` (Cloudflare Turnstile), `@better-auth/api-key`, `@better-auth/i18n`, serta OAuth (GitHub, Discord).
- `packages/db`: Skema & migrasi database **MySQL 8.4** via **Drizzle ORM 0.45** (`mysql2`), termasuk `Dockerfile` migrator tersendiri.
- `packages/payments`: Modul adapter pembayaran (saat ini: `stripe`, `paypal`, `przelewy24`, `simpay`).
- `packages/env`: Validasi environment terpusat (`@t3-oss/env-core` / Zod).
- `packages/config`: Konfigurasi TypeScript bersama.

### Database & Skema
Database relasional **MySQL 8.4** dengan Drizzle ORM sudah mencakup 20+ tabel:
- Auth & akses: `user` (sudah memiliki kolom `locale`, `role`, `twoFactorEnabled`, alamat billing), `session`, `account`, `verification`, `apikey`, `subusers`.
- Infrastruktur: `locations`, `nodes`, `allocations`, `database-hosts`, `mounts`.
- Server & template: `nests`, `eggs`, `egg-variables`, `servers`, `server-variables`, `server-databases`, `server-mounts`, `schedules`, `backups`, `backup-destinations`, `user-google-drives`, `activity-logs`.
- Billing & storefront: `billing.ts` (konfigurasi billing, kategori/produk/plan, wallet/saldo, transaksi wallet, subscription, gateway pembayaran).
- Konfigurasi instance: `settings` (key-value untuk `app_name`, `logo_url`, SEO/OG, SMTP, OAuth, dll.).

### Protokol Panel ↔ Agent (Wings)
- Agent yang berjalan: `ghcr.io/struxadotcloud/wings:latest` (berbasis Calagopus / Wings-compatible).
- Panel berkomunikasi lewat REST (`POST /api/servers`, `/power`, `/reinstall`, `/sync`, `/backup`) memakai Bearer token node terenkripsi (`DATABASE_ENCRYPTION_KEY`) dan WebSocket console memakai JWT bertanda tangan RS256 (`JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY`).
- Callback dari Wings ke panel tersedia di `/api/remote/*` (install status, SFTP auth, backup, activity, schedule, JWKS).
- Format template menggunakan struktur **Nest / Egg / Egg Variable** yang kompatibel dengan format Pterodactyl Egg.

### Internasionalisasi (i18n)
- Sudah menggunakan **next-intl 4** (`apps/web/messages/*.json`, cookie `NEXT_LOCALE`, tersinkron ke kolom `user.locale` melalui `orpc.users.updateLocale`).
- Validasi backend `updateLocale` menerima `z.string().min(2).max(10)`, sehingga penambahan locale `id` tidak memerlukan migrasi database.

## 2. Daftar Isu Keamanan, Bug, dan Catatan Audit

1. **Bug subuser query di `packages/api/src/routers/servers.ts:69`**: Menggunakan `and(...subuserServerIds.map((id) => eq(servers.id, id)))` yang akan menghasilkan query kosong jika user menjadi subuser pada >1 server (seharusnya `inArray(servers.id, subuserServerIds)`).
2. **`allowedDevOrigins` hardcoded di `apps/web/next.config.ts:16`**: Memuat domain dev upstream (`tunnel.strikx.dev`) — perlu dibersihkan.
3. **Rate limiting tingkat aplikasi**: Selain Cloudflare Turnstile opsional, belum ada rate limiter terpusat untuk login/registrasi/API publik (target P0 Fase 1: `FR-X1`).
4. **Adapter pembayaran Indonesia**: Belum ada adapter QRIS; `packages/payments` saat ini hanya memuat Stripe, PayPal, Przelewy24, dan SimPay.
5. **Isolasi & anti-abuse**: Kontrol egress (blok SMTP keluar, deteksi miner, rule engine bertingkat) belum ada di lapisan panel maupun agent (target Fase 1–2).
6. **Admin Shell memaksa mode gelap**: `apps/web/src/components/admin-shell.tsx` memakai `forcedTheme="dark"`, sementara PRD menghendaki mode gelap (default) dan terang dapat dipilih di seluruh panel.
7. **Font & i18n**: Upstream memakai `Geist` + `Funnel Display` dan default locale `en`. Untuk arjunactyl (Tema Nusantara), diganti ke `Plus Jakarta Sans` + `JetBrains Mono` dengan default locale `id` (Bahasa Indonesia) dan opsi `en`.

## 3. Keputusan: Fork vs Tulis Ulang

**Keputusan: FORK Struxa v1.2.3.**

Alasan:
- Stack Struxa (Next.js 16, React 19, Tailwind CSS 4, Drizzle, better-auth, oRPC, next-intl, Wings) sangat modern, bersih, dan sudah menyediakan ~70% fondasi inti panel (termasuk 2FA, API keys, subuser, backups, schedules, billing/wallet schema, serta Wings integration).
- Menulis ulang dari nol akan menghabiskan waktu berbulan-bulan hanya untuk mencapai paritas dasar manajemen server dan protokol Wings.
- Struktur monorepo + package terpisah (`packages/ui`, `packages/payments`, `packages/api`) memudahkan penambahan fitur arjunactyl secara modular.

## 4. Ketersediaan Nama & Estimasi Biaya Merge Upstream

- **Ketersediaan nama `arjunactyl` (dicek 7 Desember 2026):**
  - GitHub (`github.com/arjunactyl`): **Tersedia (HTTP 404)**
  - npm (`registry.npmjs.org/arjunactyl`): **Tersedia (HTTP 404)**
  - Domain: perlu dicek di registrar sebelum rilis publik.
- **Strategi & biaya merge upstream:**
  - **Rendah** untuk `packages/db`, `packages/api`, `packages/auth`, dan `apps/watchkeeper` selama fitur baru arjunactyl ditaruh di file/modul terpisah (adapter pembayaran baru, dispatcher notifikasi, komponen Nusantara).
  - **Sedang** pada `apps/web` (layout & tema Nusantara) karena struktur halaman login, daftar server, detail server, dan shell mobile diubah mengikuti Panduan UI Nusantara. Semua perubahan dicatat di `DIVERGENCE.md`.
