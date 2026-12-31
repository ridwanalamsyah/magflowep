-- Fitur aplikasi HP yang sedang dimatikan (daftar JSON). Datanya tidak ikut terhapus dan bisa dinyalakan lagi kapan saja.
ALTER TABLE profil_perusahaan ADD COLUMN fitur_mati TEXT NOT NULL DEFAULT '["periksa"]' CHECK (json_valid(fitur_mati));
