# Magflow FieldOps — PT. Magflow Elektrindo Persada

Aplikasi kerja lapangan (Android Native), Panel Kantor, Portal Klien, dan website resmi **PT. Magflow Elektrindo Persada**.
Acuan lengkap: [PRD.md](./PRD.md).

**Infrastruktur produksi (Cloudflare, Worker `magflow`):**
- **Web & API Next.js:** Cloudflare Workers lewat `@opennextjs/cloudflare`, pintu masuk `cloudflare/worker.ts`
- **Database:** SQLite di Durable Object `MagflowSqliteDO` (`cloudflare/sqlite-do.ts`). Skema di `cloudflare/migrations/`, diterapkan otomatis saat server pertama kali dibuka setelah rilis
- **Foto dan berkas:** Workers KV (`MEDIA_KV`), disajikan setelah izin diperiksa lewat `/api/media`
- **Akun dan sesi:** PBKDF2-SHA256, JWT HS256, dan kode dua langkah (TOTP)
- **Tugas terjadwal:** tiap jam (`0 * * * *`) dan harian 10.15 WIB (`15 3 * * *`: cadangan database, hapus foto absen lebih dari 90 hari)

## Ringkasan Rute

- **Website Perusahaan:** `/`, `/tentang`, `/layanan`, `/tc`, `/kalkulator`, `/proyek`, `/karier`, `/kontak`, `/aplikasi`, `/portal-masuk`
- **Portal Klien & Verifikasi QR Publik:** `/portal`, `/kartu/[nik]` (kartu identitas gardu), `/verifikasi/[kode]` (keaslian PDF/laporan uji)
- **Panel Kantor:** `/kantor`, `/kantor/proyek`, `/kantor/tim`, `/kantor/tim/absensi`, `/kantor/akses`, `/kantor/payroll`, `/kantor/rekrutmen`, `/kantor/keuangan`, `/kantor/dana`, `/kantor/penjualan`, `/kantor/layanan`, `/kantor/gudang`, `/kantor/k3`, `/kantor/dokumen`
- **API Aplikasi Android (`id.magflow.fieldops`):** `/api/hp/masuk`, `/api/hp/sesi`, `/api/hp/perangkat`, `/api/hp/beranda`, `/api/hp/kirim`, `/api/hp/foto`, `/api/hp/berkas`

## Pengembangan dan pengujian lokal

```bash
npm install
npx opennextjs-cloudflare build && npx wrangler dev --local --port 8787   # http://localhost:8787
npm test            # uji otomatis
npm run lint        # pemeriksaan gaya kode
npx tsc --noEmit    # pemeriksaan tipe
```

## Rilis

- **Situs, panel, portal, API:** dorong ke `main`. `.github/workflows/web.yml` memeriksa tipe, gaya kode, dan uji, lalu menayangkan bila semuanya lulus.
- **Aplikasi Android:** perubahan di `android/**` membuat APK bertanda tangan di GitHub Releases. Setelah itu jalankan `npm run pecah-apk -- <berkas.apk>` dan perbarui `lib/versi-aplikasi.ts`.
- **Perubahan database:** tambah `cloudflare/migrations/00NN_nama.sql`, lalu `node scripts/bangun-migrasi.mjs`. Jangan mengubah berkas migrasi yang sudah tayang.
- **Kunci rahasia:** disimpan sebagai secret Worker di Cloudflare, tidak pernah di repo.
