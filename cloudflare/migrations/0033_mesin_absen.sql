-- Mesin sidik jari di lokasi, untuk pekerja yang tidak memakai aplikasi. Sidik jarinya tetap di mesin; di sini hanya nomor orang dan jamnya.
CREATE TABLE IF NOT EXISTS mesin_absen (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  sn         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nama       TEXT,
  site_id    TEXT REFERENCES sites(id) ON DELETE SET NULL,
  status     TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'aktif', 'mati')),
  stempel    TEXT NOT NULL DEFAULT '0',
  terakhir   TEXT,
  catatan    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS mesin_absen_log (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  mesin_id   TEXT NOT NULL REFERENCES mesin_absen(id) ON DELETE CASCADE,
  site_id    TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  nomor      INTEGER NOT NULL,
  waktu      TEXT NOT NULL,
  hari       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (mesin_id, nomor, waktu)
);
CREATE INDEX IF NOT EXISTS idx_mesin_absen_log_hari ON mesin_absen_log(nomor, hari);
CREATE TABLE IF NOT EXISTS mesin_perintah (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  mesin_id   TEXT NOT NULL REFERENCES mesin_absen(id) ON DELETE CASCADE,
  nomor      INTEGER NOT NULL,
  isi        TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'antre' CHECK (status IN ('antre', 'terkirim', 'selesai', 'gagal')),
  dikirim_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_mesin_perintah ON mesin_perintah(mesin_id, status);
ALTER TABLE attendance ADD COLUMN mesin_id TEXT REFERENCES mesin_absen(id) ON DELETE SET NULL;
ALTER TABLE employees ADD COLUMN nomor_mesin INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_nomor_mesin ON employees(nomor_mesin) WHERE nomor_mesin IS NOT NULL;
