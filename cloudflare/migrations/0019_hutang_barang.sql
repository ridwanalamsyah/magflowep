-- Hutang otomatis dari barang PO yang datang. `menunggu_invoice` = invoice dari vendor belum diisi Finance.
ALTER TABLE vendor_bills ADD COLUMN menunggu_invoice INTEGER NOT NULL DEFAULT 0;
-- `nilai_hutang` = bagian hutang dari penerimaan ini; jurnalnya memakai tanggal barang datang.
ALTER TABLE po_terima ADD COLUMN bill_id TEXT REFERENCES vendor_bills(id) ON DELETE SET NULL;
ALTER TABLE po_terima ADD COLUMN nilai_hutang INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_po_terima_bill ON po_terima(bill_id);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_po ON vendor_bills(po_id);
