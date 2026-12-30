-- Modal awal yang disetor perusahaan dan investor untuk satu proyek. Kosong berarti sama dengan RAB.
ALTER TABLE projects ADD COLUMN modal_disetor INTEGER CHECK (modal_disetor IS NULL OR modal_disetor > 0);
