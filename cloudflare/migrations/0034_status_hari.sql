-- Status hari kerja seperti di lembar absen kantor: H hadir, E di lokasi lain, IT menunggu pekerjaan, S sakit, I izin, A tanpa kabar, L libur.
ALTER TABLE absen_manual ADD COLUMN status TEXT NOT NULL DEFAULT 'H' CHECK (status IN ('H', 'E', 'IT', 'S', 'I', 'A', 'L'));
ALTER TABLE salary_components ADD COLUMN uang_makan_harian INTEGER NOT NULL DEFAULT 0;
ALTER TABLE salary_components ADD COLUMN sakit_persen INTEGER NOT NULL DEFAULT 50 CHECK (sakit_persen BETWEEN 0 AND 100);
ALTER TABLE payroll_lines ADD COLUMN hari_sakit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN hari_idle INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN upah_sakit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN upah_idle INTEGER NOT NULL DEFAULT 0;
