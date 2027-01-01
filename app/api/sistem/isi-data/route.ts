import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { ekstrakBindingDariEnv } from "@/lib/cloudflare/env";
import { naikkanVersiMutasi } from "@/lib/cloudflare/bindings";
import { kodeProyekBerikut } from "@/lib/tempat";
import { hpKosong } from "@/lib/mesin-absen";
import { buatDanSimpanBackup } from "@/lib/server/backup-db";
import { cekBatasLajuPersisten } from "@/lib/server/batas-laju";
import { buatAdmin, GalatApi, tangani } from "@/lib/server/konteks";
import { nomorBerikut } from "@/lib/server/mesin-absen";

export const dynamic = "force-dynamic";

/**
 * Sekali pakai atas permintaan pemilik: memasukkan data karyawan, absen, kasbon, dan payroll dari berkas HR.
 * Datanya tidak ditulis di repositori; yang diterima hanya isi dengan sidik ini, yang memuat garam acak 256 bit.
 */
const SIDIK = "e53960e6c83453bd4dc7978144452b1144d543c837be8d7703d03cf1da8d1bc7";

type Orang = { n: string; nama: string; jabatan: string | null; hp?: string | null; ktp?: string | null; rek?: string | null; mulai?: string | null; berhenti?: string; ckl?: string | null; email?: string; ada?: 1; aktif: 0 | 1; gaji: Record<string, number | string> | null };
type Site = { hadir: number; idle: number; sakit: number; upah: number; idleRp: number; sakitRp: number; makan: number; tun: number; jam: number; lembur: number };
type Gaji = { n: string; bulan: string; pokok: number; tunjJab: number; bonus: number; lain: number; kasbon: number; catatan: string[]; site: Record<string, Site>; net: number };
type Isi = {
  garam: string;
  orang: Orang[];
  proyek: { k: string; nama: string; mulai: string }[];
  lokasi: { k: string; p: string; nama: string; lat: number; lng: number; r: number }[];
  absen: [string, string, string, string][];
  lembur: [string, string, number][];
  kasbon: [string, string, number, string][];
  gaji: Gaji[];
  total: Record<string, number>;
};

export const POST = tangani(async (req: Request) => {
  if (!(await cekBatasLajuPersisten("isi-data", 30))) throw new GalatApi(429, "Terlalu banyak percobaan.", "batas_laju");
  const isi = (await req.text()).slice(0, 400_000);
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
  const jalan = (q: string, baris: unknown[]) => db.prepare(q).bind(JSON.stringify(baris)).run();

  const ada = await sql<{ id: string; nama: string; no_hp: string; email: string | null; nomor_mesin: number | null; aktif: number }>("SELECT id, nama, no_hp, email, nomor_mesin, aktif FROM employees WHERE jenis = 'internal'");
  const rapi = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();
  const sebelum = ada.filter((e) => !d.orang.some((o) => e.id === id("orang", o.n)));
  const cocok = new Map<string, (typeof ada)[number]>();
  for (const o of d.orang) {
    const depan = rapi(o.n).split(" ")[0];
    const k = sebelum.filter((e) => (o.hp && e.no_hp === o.hp) || rapi(e.nama) === rapi(o.n) || (o.ada && rapi(e.nama).startsWith(depan)));
    if (k.length > 1) throw new GalatApi(409, "Ada orang yang cocok dengan dua data.", "ganda");
    if (k[0]) cocok.set(o.n, k[0]);
  }
  const situs = await sql<{ id: string; project_id: string; kode: string; jam_masuk: string; jam_pulang: string }>("SELECT s.id, s.project_id, p.kode, s.jam_masuk, s.jam_pulang FROM sites s JOIN projects p ON p.id = s.project_id WHERE p.nama LIKE '%Cikarang Listri%ndo%'");
  const direktur = await sql<{ id: string; nama: string }>("SELECT e.id, e.nama FROM employees e JOIN user_roles r ON r.employee_id = e.id WHERE r.role = 'direktur' AND r.project_id IS NULL AND e.aktif = 1 AND e.jenis = 'internal'");
  // Akun direktur milik Azhari (kata pemilik), walau nama akunnya bisa berbeda.
  const akunLain = direktur.filter((e) => ![...cocok.values()].some((c) => c.id === e.id));
  if (!cocok.has("AZHARI") && akunLain.length === 1) cocok.set("AZHARI", ada.find((e) => e.id === akunLain[0].id)!);
  const pelaku = direktur.find((e) => e.id === cocok.get("AZHARI")?.id);
  const jumlah = async () => {
    const o: Record<string, number> = {};
    for (const t of ["employees", "projects", "sites", "absen_manual", "attendance", "requests", "kasbon", "payroll_periods", "payroll_lines", "payroll_line_sites", "salary_components", "assignments"]) o[t] = Number((await sql<{ n: number }>(`SELECT count(*) AS n FROM ${t}`))[0].n);
    return o;
  };
  const [profil] = await sql<{ n: number }>("SELECT payroll_mulai_tanggal AS n FROM profil_perusahaan WHERE id = 1");
  const periode = await sql<{ bulan: string; status: string; n: number }>("SELECT bulan, status, (SELECT count(*) FROM payroll_lines l WHERE l.period_id = p.id) AS n FROM payroll_periods p WHERE bulan BETWEEN '2026-09-01' AND '2026-12-01'");
  const milikKita = new Set(d.gaji.map((g) => id("periode", g.bulan)));
  const periodeLain = (await sql<{ id: string; status: string }>("SELECT id, status FROM payroll_periods WHERE bulan BETWEEN '2026-09-01' AND '2026-12-01'")).filter((p) => !milikKita.has(p.id));
  const wajibAda = d.orang.filter((o) => o.ada && !cocok.has(o.n)).map((o) => o.nama);
  const siap = Boolean(pelaku) && situs.length === 1 && !wajibAda.length && !periodeLain.some((p) => p.status === "dikunci");
  if (req.headers.get("x-periksa") === "ya" || !siap || !pelaku) {
    return NextResponse.json({ ok: siap, cocok: [...cocok].map(([n, e]) => [n, e.nama]), wajibAda, direktur: direktur.map((e) => e.nama), lainnya: sebelum.filter((e) => ![...cocok.values()].some((c) => c.id === e.id)).map((e) => e.nama), situs: situs.map((s) => [s.jam_masuk, s.jam_pulang]), pelaku: Boolean(pelaku), periode, tutupBuku: profil?.n, jumlah: await jumlah() });
  }

  const cadangan = await buatDanSimpanBackup(env as CloudflareEnv, "sebelum-kosong");

  const ckl = situs[0];
  const aktor = pelaku.id;
  const orangId = (n: string) => cocok.get(n)?.id ?? id("orang", n);
  const siteId = (k: string) => (k === "CKL" ? ckl.id : id("site", k));

  let nomor = await nomorBerikut(db);
  const sudah = new Map(ada.map((e) => [e.id, e.nomor_mesin]));
  const orang = d.orang.map((o) => {
    const eid = orangId(o.n);
    const no = sudah.get(eid) ?? (o.ada && !o.ckl ? null : nomor++);
    return { ...o, id: eid, no, hp: o.hp ?? (no ? hpKosong(no) : null), status: o.gaji?.skema === "bulanan" ? "pkwt" : "harian" };
  });
  await jalan(
    `INSERT INTO employees (id, jenis, nama, no_hp, email, jabatan, status_kontrak, rekening, mulai_kerja, berhenti, aktif, sisa_cuti, nomor_mesin)
     SELECT j.value->>'id', 'internal', j.value->>'nama', j.value->>'hp', j.value->>'email', j.value->>'jabatan', j.value->>'status', j.value->>'rek', j.value->>'mulai', j.value->>'berhenti', j.value->>'aktif', CASE j.value->>'status' WHEN 'pkwt' THEN 12 ELSE 0 END, j.value->>'no'
     FROM json_each(?) j WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.id = j.value->>'id')`,
    orang.filter((o) => !cocok.has(o.n)),
  );
  await jalan(
    `UPDATE employees SET jabatan = coalesce(j.value->>'jabatan', employees.jabatan), rekening = coalesce(j.value->>'rek', employees.rekening),
       mulai_kerja = CASE WHEN j.value->>'mulai' IS NULL THEN employees.mulai_kerja ELSE min(coalesce(employees.mulai_kerja, '9999'), j.value->>'mulai') END,
       nomor_mesin = coalesce(employees.nomor_mesin, j.value->>'no')
     FROM json_each(?) j WHERE employees.id = j.value->>'id'`,
    orang.filter((o) => cocok.has(o.n)),
  );
  // Nomor KTP disimpan di komponen gaji yang tertutup; kolom nik dipakai kartu identitas yang bisa dibuka umum.
  await jalan(
    `INSERT INTO salary_components (employee_id, skema, gaji_pokok, upah_harian, tunjangan_jabatan, tunjangan_site_harian, tarif_lembur_jam, uang_makan_harian, npwp)
     SELECT j.value->>'id', j.value->>'$.gaji.skema', j.value->>'$.gaji.gaji_pokok', j.value->>'$.gaji.upah_harian', j.value->>'$.gaji.tunjangan_jabatan', j.value->>'$.gaji.tunjangan_site_harian', j.value->>'$.gaji.tarif_lembur_jam', j.value->>'$.gaji.uang_makan_harian', j.value->>'ktp'
     FROM json_each(?) j WHERE true
     ON CONFLICT (employee_id) DO UPDATE SET skema = excluded.skema, gaji_pokok = excluded.gaji_pokok, upah_harian = excluded.upah_harian, tunjangan_jabatan = excluded.tunjangan_jabatan,
       tunjangan_site_harian = excluded.tunjangan_site_harian, tarif_lembur_jam = excluded.tarif_lembur_jam, uang_makan_harian = excluded.uang_makan_harian, npwp = coalesce(salary_components.npwp, excluded.npwp)`,
    orang.filter((o) => o.gaji),
  );
  await jalan(
    `INSERT INTO salary_components (employee_id, skema, npwp) SELECT j.value->>'id', j.value->>'skema', j.value->>'ktp' FROM json_each(?) j WHERE true
     ON CONFLICT (employee_id) DO UPDATE SET npwp = coalesce(salary_components.npwp, excluded.npwp)`,
    orang.filter((o) => !o.gaji && o.ktp).map((o) => ({ id: o.id, ktp: o.ktp, skema: o.ada ? "bulanan" : "harian" })),
  );

  for (const p of d.proyek) {
    const pid = id("proyek", p.k);
    if ((await sql("SELECT 1 FROM projects WHERE id = ?", pid)).length) continue;
    const kode = kodeProyekBerikut((await sql<{ kode: string }>("SELECT kode FROM projects")).map((x) => x.kode), 2026);
    await db.prepare("INSERT INTO projects (id, kode, nama, mulai, status) VALUES (?, ?, ?, ?, 'berjalan')").bind(pid, kode, p.nama, p.mulai).run();
  }
  await jalan(
    `INSERT OR IGNORE INTO sites (id, project_id, nama, lat, lng, radius_m, jam_masuk, jam_pulang)
     SELECT j.value->>'id', j.value->>'pid', j.value->>'nama', j.value->>'lat', j.value->>'lng', j.value->>'r', '08:00', '17:00' FROM json_each(?) j`,
    d.lokasi.map((l) => ({ ...l, id: siteId(l.k), pid: id("proyek", l.p) })),
  );
  await db.prepare("UPDATE sites SET jam_masuk = '08:00', jam_pulang = '17:00' WHERE id = ? AND jam_masuk = '07:30' AND jam_pulang = '16:30'").bind(ckl.id).run();

  const ditugaskan = orang.filter((o) => o.ckl && o.aktif).map((o) => ({ id: id("tugas", o.n), e: o.id, mulai: o.ckl, rid: id("peran", o.n) }));
  await jalan(
    `INSERT INTO assignments (id, employee_id, site_id, tanggal_mulai) SELECT j.value->>'id', j.value->>'e', '${ckl.id}', j.value->>'mulai' FROM json_each(?) j
     WHERE NOT EXISTS (SELECT 1 FROM assignments a WHERE a.employee_id = j.value->>'e' AND a.site_id = '${ckl.id}')`,
    ditugaskan,
  );
  await jalan(
    `INSERT INTO user_roles (id, employee_id, role, project_id) SELECT j.value->>'rid', j.value->>'e', 'teknisi', '${ckl.project_id}' FROM json_each(?) j
     WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.employee_id = j.value->>'e')`,
    ditugaskan,
  );

  await jalan(
    `INSERT OR IGNORE INTO absen_manual (id, employee_id, site_id, tanggal, status, alasan, dibuat_oleh)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, 'Lembar absen harian', '${aktor}' FROM json_each(?) j`,
    d.absen.map(([n, t, s, k]) => [id("absen", n, t), orangId(n), siteId(s), t, k]),
  );
  await jalan(
    `INSERT OR IGNORE INTO requests (id, employee_id, jenis, mulai, selesai, jam, alasan, status, penyetuju_id, created_at)
     SELECT j.value->>0, j.value->>1, 'lembur', j.value->>2, j.value->>3, j.value->>4, 'Lembur dari lembar absen', 'disetujui', '${aktor}', j.value->>3 FROM json_each(?) j`,
    d.lembur.map(([n, t, jam]) => {
      const mulai = `${t}T17:00:00+07:00`;
      return [id("lembur", n, t), orangId(n), mulai, new Date(Date.parse(mulai) + jam * 3_600_000).toISOString(), jam];
    }),
  );

  // Desember belum dikunci: HR masih bisa memeriksa dan mengunci sendiri di panel.
  const bulan = [...new Set(d.gaji.map((g) => g.bulan))].sort();
  const akhir = bulan[bulan.length - 1];
  const berikut = (b: string) => new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const kini = new Date().toISOString();
  // Rekap lama yang belum dikunci diganti dengan angka dari berkas HR.
  for (const p of periodeLain) await db.prepare("DELETE FROM payroll_periods WHERE id = ?").bind(p.id).run();
  await jalan(
    `INSERT OR IGNORE INTO payroll_periods (id, bulan, mulai, sampai, status)
     SELECT j.value->>0, j.value->>1, j.value->>1, j.value->>2, j.value->>3 FROM json_each(?) j`,
    bulan.map((b) => [id("periode", b), b, berikut(b), "direkap"]),
  );
  // Baris gaji tidak bisa masuk ke periode terkunci, jadi dikunci paling akhir. Saat diulang, yang sudah terkunci dilewati.
  const terbuka = new Set((await sql<{ id: string }>("SELECT id FROM payroll_periods WHERE status <> 'dikunci'")).map((p) => p.id));
  const gaji = d.gaji.filter((g) => terbuka.has(id("periode", g.bulan)));
  const kasbon = d.kasbon.map(([n, t, rp, b], i) => [id("kasbon", i), orangId(n), t, rp, b === akhir ? "disetujui" : "lunas", `${t}T10:00:00.000Z`, id("periode", b)]);
  await jalan(
    `INSERT OR IGNORE INTO kasbon (id, employee_id, tanggal, nominal, tenor_bulan, cicilan, alasan, status, penyetuju_id, diputus_at, dibuat_oleh, created_at)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, 1, j.value->>3, 'Kasbon dari berkas HR', j.value->>4, '${aktor}', j.value->>5, '${aktor}', j.value->>5 FROM json_each(?) j`,
    kasbon,
  );
  await jalan("INSERT OR IGNORE INTO kasbon_potongan (kasbon_id, period_id, nominal) SELECT j.value->>0, j.value->>6, j.value->>3 FROM json_each(?) j", kasbon);

  const j = (g: Gaji, k: keyof Site) => Object.values(g.site).reduce((a, s) => a + s[k], 0);
  await jalan(
    `INSERT OR IGNORE INTO payroll_lines (id, period_id, employee_id, hari_masuk, hari_di_site, lembur_jam, gaji_pokok, tunjangan, uang_makan, lembur, bonus, potongan_lain, potongan_kasbon, catatan, bersih, hari_idle, hari_sakit, upah_idle, upah_sakit)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8, j.value->>9, j.value->>10, j.value->>11, j.value->>12, j.value->>13, j.value->>14, j.value->>15, j.value->>16, j.value->>17 FROM json_each(?) j`,
    gaji.map((g) => [id("gaji", g.bulan, g.n), id("periode", g.bulan), orangId(g.n), j(g, "hadir"), j(g, "jam"), g.pokok + j(g, "upah"), g.tunjJab + j(g, "tun"), j(g, "makan"), j(g, "lembur"), g.bonus, g.lain, g.kasbon, g.catatan.join(". ") || null, g.net, j(g, "idle"), j(g, "sakit"), j(g, "idleRp"), j(g, "sakitRp")]),
  );
  await jalan(
    `INSERT OR IGNORE INTO payroll_line_sites (id, line_id, site_id, hari, upah, uang_makan, tunjangan_site, lembur_jam, lembur)
     SELECT j.value->>0, j.value->>1, j.value->>2, j.value->>3, j.value->>4, j.value->>5, j.value->>6, j.value->>7, j.value->>8 FROM json_each(?) j`,
    gaji.flatMap((g) => Object.entries(g.site).map(([k, s]) => [id("gajisite", g.bulan, g.n, k), id("gaji", g.bulan, g.n), siteId(k), s.hadir + s.idle, s.upah, s.makan, s.tun, s.jam, s.lembur])),
  );

  await db.prepare("UPDATE payroll_periods SET status = 'dikunci', dikunci_oleh = ?, dikunci_at = ? WHERE status = 'direkap' AND id IN (SELECT value FROM json_each(?))").bind(aktor, kini, JSON.stringify(bulan.filter((b) => b !== akhir).map((b) => id("periode", b)))).run();

  await admin.from("audit_log").insert({ aktor_id: aktor, aksi: "ISI_DATA_HR", tabel: "employees", data_baru: { orang: d.orang.length, absen: d.absen.length, kasbon: d.kasbon.length, gaji: d.gaji.length, cadangan_sebelum: cadangan.ringkasan.key } });
  naikkanVersiMutasi();
  const hasil = await sql<{ bulan: string; status: string; orang: number; bersih: number; kasbon: number }>("SELECT p.bulan, p.status, count(*) AS orang, sum(l.bersih) AS bersih, sum(l.potongan_kasbon) AS kasbon FROM payroll_periods p JOIN payroll_lines l ON l.period_id = p.id GROUP BY p.id ORDER BY p.bulan");
  return NextResponse.json({ ok: hasil.filter((h) => d.total[h.bulan.slice(0, 7)] === h.bersih).length === bulan.length, hasil, jumlah: await jumlah() });
});
