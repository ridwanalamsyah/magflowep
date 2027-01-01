-- Pengeluaran bank yang langsung untuk satu proyek ikut dihitung sebagai biaya proyek itu.
ALTER TABLE bank_transactions ADD COLUMN project_id TEXT REFERENCES projects(id);
CREATE INDEX IF NOT EXISTS idx_bank_transactions_project ON bank_transactions(project_id);
