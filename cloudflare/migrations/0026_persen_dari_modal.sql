-- Bagi hasil "paling banyak sekian persen dari modal": skema tetap laba_proyek, tetapi persennya dihitung dari modal.
ALTER TABLE investors ADD COLUMN persen_dari TEXT NOT NULL DEFAULT 'laba' CHECK (persen_dari IN ('laba', 'modal'));
