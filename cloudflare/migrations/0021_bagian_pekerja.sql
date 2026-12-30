-- Persen dari laba yang diambil dari bagian investor untuk bonus pekerja, sesuai perjanjiannya.
ALTER TABLE investors ADD COLUMN persen_pekerja REAL NOT NULL DEFAULT 0 CHECK (persen_pekerja >= 0 AND persen_pekerja < 100);
UPDATE investors SET persen_pekerja = 20 WHERE id = 'c0640000-2026-4000-8000-000000000003' AND skema = 'laba_proyek' AND persen = 20;
