-- Dua proyek contoh sebelumnya memang bermodal Rp500 juta, sama dengan RAB-nya.
UPDATE projects SET modal_disetor = 500000000 WHERE id IN ('c0640000-2026-4000-8000-000000000001', 'c0630000-2026-4000-8000-000000000001') AND modal_disetor IS NULL;
-- Koreksi pemilik: modal Rp1 miliar proyek MEP-2026-011 seluruhnya dari investor, Magflow sebagai pelaksana.
UPDATE investor_deposits SET nominal = 1000000000, keterangan = 'Modal proyek Rp1 miliar, seluruhnya dari investor' WHERE id = 'c0620000-2026-4000-8000-000000000500' AND nominal = 400000000;
UPDATE bank_transactions SET nominal = 1000000000 WHERE id = 'c0620000-2026-4000-8000-000000000501' AND nominal = 400000000;
UPDATE investor_allocations SET nominal = 1000000000 WHERE id = 'c0620000-2026-4000-8000-000000000502' AND nominal = 400000000;
UPDATE investors SET ketentuan = 'Modal proyek Rp1 miliar seluruhnya dari investor. Magflow mengerjakan proyek. Untung dibagi 60% untuk Magflow dan 40% untuk investor. Separuh bagian untung investor menjadi bonus pekerja. Modal kembali setelah proyek selesai dan pembayaran klien diterima.' WHERE id = 'c0620000-2026-4000-8000-000000000003' AND ketentuan LIKE 'Modal disetor Rp1 miliar: perusahaan Rp600 juta%';
