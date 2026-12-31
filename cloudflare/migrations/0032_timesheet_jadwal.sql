-- Timesheet klien sebagai berkas. Format tiap perusahaan berbeda, jadi berkasnya yang disimpan; isinya dibaca otomatis dan bisa dibetulkan.
CREATE TABLE IF NOT EXISTS timesheet_berkas (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  site_id     TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  berkas      TEXT NOT NULL CHECK (json_valid(berkas)),
  teks        TEXT,
  status      TEXT NOT NULL DEFAULT 'membaca' CHECK (status IN ('membaca', 'terbaca', 'belum_terbaca')),
  percobaan   INTEGER NOT NULL DEFAULT 0,
  baris       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(baris)),
  pengawas    TEXT,
  diperiksa_oleh TEXT REFERENCES employees(id),
  dibuat_oleh TEXT NOT NULL REFERENCES employees(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_timesheet_berkas_site ON timesheet_berkas(site_id, created_at);
-- Perubahan jadwal: pindah lokasi, jam kerja lain, atau libur, untuk tanggal tertentu.
CREATE TABLE IF NOT EXISTS jadwal_ubah (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  employee_id    TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id        TEXT REFERENCES sites(id) ON DELETE SET NULL,
  jenis          TEXT NOT NULL CHECK (jenis IN ('pindah', 'jam', 'libur')),
  mulai          TEXT NOT NULL,
  selesai        TEXT NOT NULL CHECK (selesai >= mulai),
  site_tujuan_id TEXT REFERENCES sites(id) ON DELETE CASCADE,
  jam_masuk      TEXT,
  jam_pulang     TEXT,
  alasan         TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak', 'dibatalkan')),
  assignment_id  TEXT REFERENCES assignments(id) ON DELETE SET NULL,
  diajukan_oleh  TEXT NOT NULL REFERENCES employees(id),
  penyetuju_id   TEXT REFERENCES employees(id),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_jadwal_ubah_orang ON jadwal_ubah(employee_id, status, selesai);
CREATE INDEX IF NOT EXISTS idx_jadwal_ubah_status ON jadwal_ubah(status, created_at);
-- Laporan hasil uji berupa lembar asli yang sudah ditandatangani; angka pengukuran boleh menyusul atau tidak diisi.
ALTER TABLE test_records ADD COLUMN halaman TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(halaman));
ALTER TABLE test_records ADD COLUMN catatan TEXT;
