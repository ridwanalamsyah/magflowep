-- Absen di tempat yang belum dimasukkan manajemen. Disimpan terpisah; baru masuk ke attendance setelah lokasinya disetujui.
CREATE TABLE IF NOT EXISTS lokasi_baru (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  employee_id     TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  nama            TEXT NOT NULL,
  klien           TEXT,
  pekerjaan       TEXT NOT NULL,
  lat             REAL NOT NULL,
  lng             REAL NOT NULL,
  status          TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
  site_id         TEXT REFERENCES sites(id) ON DELETE SET NULL,
  catatan         TEXT,
  diputuskan_oleh TEXT REFERENCES employees(id),
  diputuskan_at   TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_lokasi_baru_status ON lokasi_baru(status, created_at);
CREATE INDEX IF NOT EXISTS idx_lokasi_baru_orang ON lokasi_baru(employee_id, status);
CREATE TABLE IF NOT EXISTS lokasi_baru_absen (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))),
  lokasi_id     TEXT NOT NULL REFERENCES lokasi_baru(id) ON DELETE CASCADE,
  employee_id   TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  tanggal       TEXT NOT NULL,
  jenis         TEXT NOT NULL CHECK (jenis IN ('masuk', 'pindah', 'pulang')),
  waktu_server  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  isi           TEXT NOT NULL,
  attendance_id TEXT REFERENCES attendance(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_lokasi_baru_absen ON lokasi_baru_absen(employee_id, tanggal);
CREATE INDEX IF NOT EXISTS idx_lokasi_baru_absen_lokasi ON lokasi_baru_absen(lokasi_id);
