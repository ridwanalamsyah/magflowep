import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { ekstrakBindingDariEnv } from "@/lib/cloudflare/env";
import { naikkanVersiMutasi } from "@/lib/cloudflare/bindings";
import { buatDanSimpanBackup } from "@/lib/server/backup-db";
import { cekBatasLajuPersisten } from "@/lib/server/batas-laju";
import { buatAdmin, GalatApi, tangani } from "@/lib/server/konteks";

export const dynamic = "force-dynamic";

/**
 * Sekali pakai atas permintaan pemilik: memasukkan kontrak, invoice, buku kas, gaji awal tahun, alat, dan dokumen dari berkas HR.
 * Datanya tidak ditulis di repositori; yang diterima hanya isi dengan sidik ini, yang memuat garam acak 256 bit.
 */
const SIDIK = "fd1096087d0cb90f6627dc7beedf64e190f4cfb9d4b9f5d1db4bcf214abcef1e";

type K = string | number | null;
type Kontrak = { kode: string; nama: string; alamat: string; npwp: string | null; kontak: string | null; po: string; tp: string; lang: 0 | 1; termin: number; pr: string | null; judul: string; ppn: number; status: string; item: [string, string, number][] };
type Invoice = { n: string; key: [string, string]; ke: number; ps: number; h: number; dpp: number | null; ppn: number; t: string; f: string | null; ket: string; nom: number; jt: string; st: string; pr: string | null };
type Gaji = { n: string; hadir: number; sakit: number; idle: number; pokok: number; idleRp: number; sakitRp: number; kasbon: number; net: number };
type Isi = {
  garam: string;
  kontrak: Kontrak[];
  invoice: Invoice[];
  /** nomor invoice, tanggal, dpp, nilai */
  pph: [string, string, number, number][];
  /** tanggal, keterangan, arah, nominal, jenis rujukan, nomor rujukan, status, akun, proyek */
  bank: [string, string, string, number, K, K, string, string, K][];
  /** kelompok, site, pengaju, tanggal, keperluan, rincian, nominal */
  dana: [string, string, string, string, string, unknown[], number][];
  /** tanggal, jenis, bukti, keterangan, baris [akun, debit, kredit] */
  jurnal: [string, string, string, string, [string, number, number][]][];
  gaji: Record<string, Gaji[]>;
  kasbon: Record<string, [string, string, number][]>;
  alat: [string, string, string, string | null][];
  sertifikat: [string, string, string, string][];
  dokumen: [string, string, string, string | null][];
  proyek: Record<string, [string, number, string | null]>;
  total: { invoice: number; masuk: number; keluar: number; dana: number };
};

export const POST = tangani(async (req: Request) => {
  if (!(await cekBatasLajuPersisten("isi-data", 30))) throw new GalatApi(429, "Terlalu banyak percobaan.", "batas_laju");
  const isi = (await req.text()).slice(0, 1_000_000);
  if (createHash("sha256").update(isi).digest("hex") !== SIDIK) throw new GalatApi(404, "Tidak ditemukan.", "tidak_ada");
  const d = JSON.parse(isi) as Isi;
  const admin = await buatAdmin(req);
  const { env } = await getCloudflareContext({ async: true });
  const db = ekstrakBindingDariEnv(env as CloudflareEnv).db;

  // Id tetap dari garam, supaya mengulang setelah gagal di tengah tidak menggandakan data.
  const id = (...k: (string | number)[]) => {
    const h = createHash("sha256").update([d.garam, ...k].join("|")).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
  const sql = async <T,>(q: string, ...p: unknown[]) => (await db.prepare(q).bind(...p).all<T>()).results ?? [];
  const jalan = async (q: string, baris: unknown[]) => {
    for (let i = 0; i < baris.length; i += 400) await db.prepare(q).bind(JSON.stringify(baris.slice(i, i + 400))).run();
  };
  const rapi = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();

  const orang = await sql<{ id: string; nama: string }>("SELECT id, nama FROM employees WHERE jenis = 'internal'");
  const perNama = new Map<string, string[]>();
  for (const o of orang) perNama.set(rapi(o.nama), [...(perNama.get(rapi(o.nama)) ?? []), o.id]);
  const dipakai = new Set([...Object.values(d.gaji).flat().map((g) => g.n), ...d.dana.map((x) => x[2]), ...d.sertifikat.map((x) => x[0])]);
  const orangKurang = [...dipakai].filter((n) => perNama.get(rapi(n))?.length !== 1);
  const orangId = (n: string) => perNama.get(rapi(n))![0];

  const proyek = {
    TJS: await sql<{ id: string; nama: string; klien: string | null; nilai_kontrak: number | null }>("SELECT id, nama, klien, nilai_kontrak FROM projects WHERE nama LIKE '%Tanjung Sauh%'"),
    CKL: await sql<{ id: string; nama: string; klien: string | null; nilai_kontrak: number | null }>("SELECT id, nama, klien, nilai_kontrak FROM projects WHERE nama LIKE '%Cikarang Listri%ndo%'"),
  };
  const site = {
    TJS: await sql<{ id: string }>("SELECT s.id FROM sites s JOIN projects p ON p.id = s.project_id WHERE p.nama LIKE '%Tanjung Sauh%'"),
    CKL: await sql<{ id: string }>("SELECT s.id FROM sites s JOIN projects p ON p.id = s.project_id WHERE p.nama LIKE '%Cikarang Listri%ndo%'"),
  };
  const pid = (k: K) => (k === "TJS" || k === "CKL" ? proyek[k][0].id : null);
  const direktur = await sql<{ id: string; nama: string }>("SELECT e.id, e.nama FROM employees e JOIN user_roles r ON r.employee_id = e.id WHERE r.role = 'direktur' AND r.project_id IS NULL AND e.aktif = 1 AND e.jenis = 'internal'");
  // Satu-satunya akun direktur adalah milik Azhari (kata pemilik), walau nama akunnya berbeda.
  const pelaku = direktur.find((e) => rapi(e.nama).startsWith("AZHARI")) ?? (direktur.length === 1 ? direktur[0] : undefined);

  const TABEL = ["kontrak_klien", "kontrak_item", "invoices", "pajak_potong", "bank_transactions", "dana_operasional", "jurnal_manual", "kasbon", "payroll_periods", "payroll_lines", "payroll_line_sites", "equipment_assets", "certificates", "company_documents"];
  const jumlah = async () => {
    const o: Record<string, number> = {};
    for (const t of TABEL) o[t] = Number((await sql<{ n: number }>(`SELECT count(*) AS n FROM ${t}`))[0].n);
    return o;
  };
  const bulan = Object.keys(d.gaji).sort();
  const milikPeriode = new Set(bulan.map((b) => id("periode", b)));
  const periode = await sql<{ id: string; bulan: string; status: string }>("SELECT id, bulan, status FROM payroll_periods ORDER BY bulan");
  const periodeLain = periode.filter((p) => bulan.includes(p.bulan) && !milikPeriode.has(p.id));
  const [profil] = await sql<{ buku_mulai: string | null; pajak_pkp: number }>("SELECT buku_mulai, pajak_pkp FROM profil_perusahaan");
  const tutup = await sql<{ bulan: string }>("SELECT bulan FROM buku_tutup");
  const milikInvoice = new Set(d.invoice.map((i) => id("invoice", i.n)));
  const invoiceLain = (await sql<{ id: string; nomor: string }>("SELECT id, nomor FROM invoices")).filter((i) => !milikInvoice.has(i.id) && d.invoice.some((x) => x.n === i.nomor)).map((i) => i.nomor);
  const siap = Boolean(pelaku) && !orangKurang.length && [proyek.TJS, proyek.CKL, site.TJS, site.CKL].every((x) => x.length === 1) && !periodeLain.length && !tutup.length && !invoiceLain.length;
  if (req.headers.get("x-periksa") === "ya" || !siap || !pelaku) {
    return NextResponse.json({ ok: siap, orangKurang, proyek, site: [site.TJS.length, site.CKL.length], direktur: direktur.map((e) => e.nama), periode: periode.map((p) => [p.bulan, p.status]), profil, tutup, invoiceLain, jumlah: await jumlah() });
  }

  const cadangan = await buatDanSimpanBackup(env as CloudflareEnv, "sebelum-kosong");
  const aktor = pelaku.id;

  await jalan(
    `INSERT OR IGNORE INTO kontrak_klien (id, project_id, klien_nama, klien_kode, klien_alamat, klien_npwp, kontak_nama, nomor_po, tanggal_po, judul, pekerjaan, ppn_persen, termin_hari, status, dibuat_oleh, langsung)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8, j.value->>9, j.value->>9, j.value->>10, j.value->>11, j.value->>12, '${aktor}', j.value->>13 FROM json_each(?) j`,
    d.kontrak.map((k) => [id("kontrak", k.kode, k.po), pid(k.pr), k.nama, k.kode, k.alamat, k.npwp, k.kontak, k.po, k.tp, k.judul, k.ppn, k.termin, k.status, k.lang]),
  );
  await jalan(
    `INSERT OR IGNORE INTO kontrak_item (id, kontrak_id, urut, judul, uraian, qty, satuan, harga_satuan)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, 1, 'Lot', j.value->>5 FROM json_each(?) j`,
    d.kontrak.flatMap((k) => k.item.map((x, i) => [id("item", k.kode, k.po, i), id("kontrak", k.kode, k.po), i + 1, x[0], x[1] || null, x[2]])),
  );
  await jalan(
    `INSERT OR IGNORE INTO invoices (id, nomor, project_id, kontrak_id, progres_ke, persen, nilai_progres, dpp, ppn, tanggal, nomor_faktur, keterangan, nominal, jatuh_tempo, status, created_at)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8, j.value->>9, j.value->>10, j.value->>11, j.value->>12, j.value->>13, j.value->>14, j.value->>9 || 'T03:00:00.000Z' FROM json_each(?) j`,
    d.invoice.map((i) => [id("invoice", i.n), i.n, pid(i.pr), id("kontrak", ...i.key), i.ke, i.ps, i.h, i.dpp, i.ppn, i.t, i.f, i.ket, i.nom, i.jt, i.st]),
  );
  await jalan(
    `INSERT OR IGNORE INTO pajak_potong (id, arah, jenis, invoice_id, tanggal, dpp, tarif, nilai, dibuat_oleh)
     SELECT j.value->>0, 'dipotong', 'pph23', j.value->>1, j.value->>2, j.value->>3, 2, j.value->>4, '${aktor}' FROM json_each(?) j`,
    d.pph.map((p) => [id("pph", p[0]), id("invoice", p[0]), p[1], p[2], p[3]]),
  );
  await jalan(
    `INSERT OR IGNORE INTO bank_transactions (id, tanggal, keterangan, arah, nominal, referensi_tipe, referensi_no, status, akun, project_id)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8, j.value->>9 FROM json_each(?) j`,
    d.bank.map((b, i) => [id("bank", i), ...b.slice(0, 8), pid(b[8])]),
  );
  await jalan(
    `INSERT OR IGNORE INTO dana_operasional (id, site_id, diajukan_oleh, tanggal, keperluan, rincian, nominal, status, penyetuju_id, diputus_at, dicairkan_at, realisasi, selesai_at, created_at)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, j.value->>6, 'selesai', '${aktor}', j.value->>7, j.value->>7, j.value->>6, j.value->>7, j.value->>7 FROM json_each(?) j`,
    d.dana.map((x, i) => [id("dana", i), site[x[1] as "TJS" | "CKL"][0].id, orangId(x[2]), x[3], x[4], JSON.stringify(x[5]), x[6], `${x[3]}T05:00:00.000Z`]),
  );
  await db.prepare("UPDATE profil_perusahaan SET buku_mulai = coalesce(buku_mulai, '2026-01-01')").bind().run();
  await jalan(
    `INSERT OR IGNORE INTO jurnal_manual (id, tanggal, jenis, bukti, keterangan, baris, dibuat_oleh)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, '${aktor}' FROM json_each(?) j`,
    d.jurnal.map((x, i) => [id("jurnal", i), x[0], x[1], x[2], x[3], JSON.stringify(x[4].map(([akun, debit, kredit]) => ({ akun, debit, kredit })))]),
  );

  const berikut = (b: string) => new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)), 1)).toISOString().slice(0, 10);
  await jalan(
    "INSERT OR IGNORE INTO payroll_periods (id, bulan, mulai, sampai, status) SELECT j.value->>0, j.value->>1, j.value->>1, j.value->>2, 'direkap' FROM json_each(?) j",
    bulan.map((b) => [id("periode", b), b, berikut(b)]),
  );
  // Baris gaji tidak bisa masuk ke periode terkunci, jadi dikunci paling akhir. Saat diulang, yang sudah terkunci dilewati.
  const terkunci = new Set((await sql<{ id: string }>("SELECT id FROM payroll_periods WHERE status = 'dikunci'")).map((p) => p.id));
  const gaji = bulan.filter((b) => !terkunci.has(id("periode", b))).flatMap((b) => d.gaji[b].map((g) => ({ ...g, b })));
  const kasbon = bulan.flatMap((b) => d.kasbon[b].map(([n, t, rp], i) => [id("kasbon", b, i), orangId(n), t, rp, `${t}T10:00:00.000Z`, id("periode", b)]));
  await jalan(
    `INSERT OR IGNORE INTO kasbon (id, employee_id, tanggal, nominal, tenor_bulan, cicilan, alasan, status, penyetuju_id, diputus_at, dibuat_oleh, created_at)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, 1, j.value->>3, 'Kasbon dari berkas HR', 'lunas', '${aktor}', j.value->>4, '${aktor}', j.value->>4 FROM json_each(?) j`,
    kasbon,
  );
  await jalan("INSERT OR IGNORE INTO kasbon_potongan (kasbon_id, period_id, nominal) SELECT j.value->>0, j.value->>5, j.value->>3 FROM json_each(?) j", kasbon);
  await jalan(
    `INSERT OR IGNORE INTO payroll_lines (id, period_id, employee_id, hari_masuk, hari_di_site, gaji_pokok, potongan_kasbon, bersih, hari_idle, hari_sakit, upah_idle, upah_sakit)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8, j.value->>9, j.value->>10 FROM json_each(?) j`,
    gaji.map((g) => [id("gaji", g.b, g.n), id("periode", g.b), orangId(g.n), g.hadir, g.pokok, g.kasbon, g.net, g.idle, g.sakit, g.idleRp, g.sakitRp]),
  );
  await jalan(
    "INSERT OR IGNORE INTO payroll_line_sites (id, line_id, site_id, hari, upah) SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4 FROM json_each(?) j",
    gaji.map((g) => [id("gajisite", g.b, g.n), id("gaji", g.b, g.n), site.TJS[0].id, g.hadir + g.idle, g.pokok]),
  );
  await db.prepare("UPDATE payroll_periods SET status = 'dikunci', dikunci_oleh = ?, dikunci_at = ? WHERE status = 'direkap' AND id IN (SELECT value FROM json_each(?))").bind(aktor, new Date().toISOString(), JSON.stringify([...milikPeriode])).run();

  await jalan(
    `INSERT INTO equipment_assets (id, kode_aset, nama, kalibrasi_sampai, lokasi, status)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5 FROM json_each(?) j WHERE NOT EXISTS (SELECT 1 FROM equipment_assets e WHERE e.kode_aset = j.value->>1)`,
    d.alat.map(([k, n, t, c]) => [id("alat", k), k, n, t, c ? `Gudang (${c[0].toLowerCase()}${c.slice(1)})` : "Gudang", c && !c.startsWith("Sedang disewa") ? "kalibrasi" : "tersedia"]),
  );
  await jalan(
    `INSERT INTO certificates (id, employee_id, jenis, nomor, berlaku_sampai) SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4 FROM json_each(?) j
     WHERE NOT EXISTS (SELECT 1 FROM certificates c WHERE c.employee_id = j.value->>1 AND (c.nomor = j.value->>3 OR c.id = j.value->>0))`,
    d.sertifikat.map(([n, jenis, no, t]) => [id("sertifikat", n, jenis), orangId(n), jenis, no, t]),
  );
  await jalan(
    `INSERT INTO company_documents (id, kategori, nama, nomor, berlaku_sampai) SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4 FROM json_each(?) j
     WHERE NOT EXISTS (SELECT 1 FROM company_documents c WHERE c.nomor = j.value->>3 OR c.id = j.value->>0)`,
    d.dokumen.map((x) => [id("dokumen", x[1]), ...x]),
  );
  for (const k of ["TJS", "CKL"] as const) {
    const [klien, nilai, mulai] = d.proyek[k];
    await db.prepare("UPDATE projects SET klien = coalesce(nullif(klien, ''), ?), nilai_kontrak = coalesce(nullif(nilai_kontrak, 0), ?), mulai = coalesce(?, mulai) WHERE id = ?").bind(klien, nilai, mulai, proyek[k][0].id).run();
  }

  await admin.from("audit_log").insert({ aktor_id: aktor, aksi: "ISI_DATA_KEUANGAN", tabel: "invoices", data_baru: { kontrak: d.kontrak.length, invoice: d.invoice.length, bank: d.bank.length, dana: d.dana.length, cadangan_sebelum: cadangan.ringkasan.key } });
  naikkanVersiMutasi();
  const [hasil] = await sql<Record<string, number>>(
    `SELECT (SELECT sum(nominal) FROM invoices) AS invoice, (SELECT sum(nominal) FROM bank_transactions WHERE arah = 'masuk') AS masuk,
       (SELECT sum(nominal) FROM bank_transactions WHERE arah = 'keluar') AS keluar, (SELECT sum(realisasi) FROM dana_operasional WHERE status = 'selesai') AS dana`,
  );
  return NextResponse.json({ ok: hasil.invoice === d.total.invoice && hasil.masuk === d.total.masuk && hasil.keluar === d.total.keluar && hasil.dana === d.total.dana, hasil, harap: d.total, jumlah: await jumlah() });
});
