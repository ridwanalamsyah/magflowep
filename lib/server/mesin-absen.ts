import type { D1Database } from "@cloudflare/workers-types";
import { hitungLemburJam } from "@/lib/kontrak/hp";
import { bacaPindai, dariLaptop, hariKerja, masukPulang, namaDiMesin, type Pindai } from "@/lib/mesin-absen";

/**
 * Penghubung mesin sidik jari (cara kirim "ADMS" / "Cloud Server" yang dipakai ZKTeco, Solution, dan sejenisnya).
 * Mesin yang memulai sambungan: mengirim jam absen, lalu bertanya apakah ada nama orang yang perlu disimpan.
 */

type Db = D1Database;
type Mesin = { id: string; sn: string; site_id: string | null; status: string; stempel: string; terakhir: string | null; catatan: string | null; zona: string | null; lokasi: string | null };

const JAM_ZONA: Record<string, number> = { "Asia/Jakarta": 7, "Asia/Makassar": 8, "Asia/Jayapura": 9 };
const jamZona = (z: string | null) => JAM_ZONA[z ?? ""] ?? 7;
const HARI = 86_400_000;
/** Mesin asing boleh memperkenalkan diri, tetapi tidak sampai memenuhi daftar. */
const MAKS_MENUNGGU = 10;
const BATAS_ISI = 2 * 1024 * 1024;

const teks = (isi: string, status = 200) => new Response(isi, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

const muatMesin = (db: Db, kolom: "sn" | "id", nilai: string) =>
  db.prepare(`SELECT m.id, m.sn, m.site_id, m.status, m.stempel, m.terakhir, m.catatan, s.zona_waktu AS zona, s.nama AS lokasi FROM mesin_absen m LEFT JOIN sites s ON s.id = m.site_id WHERE m.${kolom} = ?`).bind(nilai).first<Mesin>();

/** Semua permintaan ke /iclock/*. */
export async function layaniMesin(req: Request, db: Db): Promise<Response> {
  const url = new URL(req.url);
  const jalur = url.pathname.replace(/\/+$/, "").toLowerCase();
  const sn = (url.searchParams.get("SN") ?? url.searchParams.get("sn") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(sn)) return teks("ERROR", 400);

  let m = await muatMesin(db, "sn", sn);
  if (!m) {
    // Perkenalan yang tidak pernah kembali dibuang, supaya mesin yang benar selalu dapat tempat.
    await db.prepare("DELETE FROM mesin_absen WHERE status = 'menunggu' AND terakhir < ?").bind(new Date(Date.now() - 30 * 60_000).toISOString()).run();
    const n = await db.prepare("SELECT count(*) AS n FROM mesin_absen WHERE status = 'menunggu'").first<{ n: number }>();
    if (Number(n?.n ?? 0) >= MAKS_MENUNGGU) return teks("ERROR", 403);
    await db.prepare("INSERT INTO mesin_absen (sn, terakhir) VALUES (?, ?) ON CONFLICT (sn) DO NOTHING").bind(sn, new Date().toISOString()).run();
    m = await muatMesin(db, "sn", sn);
    if (!m) return teks("ERROR", 500);
  }
  // Mesin menyapa tiap menit; jamnya cukup dicatat tiap lima menit.
  if (!m.terakhir || Date.now() - Date.parse(m.terakhir) > 5 * 60_000) await db.prepare("UPDATE mesin_absen SET terakhir = ? WHERE id = ?").bind(new Date().toISOString(), m.id).run();
  const aktif = m.status === "aktif" && Boolean(m.site_id);

  if (jalur === "/iclock/cdata" && req.method === "GET") {
    // Hanya catatan absen yang diminta. Sidik jari, foto, dan daftar orang tidak ikut dikirim keluar dari mesin.
    return teks(
      [
        `GET OPTION FROM: ${m.sn}`, `Stamp=${m.stempel}`, `ATTLOGStamp=${m.stempel}`, "OpStamp=9999", "OPERLOGStamp=9999", "PhotoStamp=9999", "ATTPHOTOStamp=9999", "ErrorDelay=60", "Delay=60",
        "TransTimes=00:00;12:00", "TransInterval=1", "TransFlag=1000000000", `TimeZone=${jamZona(m.zona)}`, "Realtime=1", "Encrypt=0",
        // Program Absen Magflow di laptop menampilkan lokasi dan keadaannya; mesin biasa tidak dikirimi baris tambahan.
        ...(dariLaptop(m.sn) ? [`Status=${aktif ? "aktif" : m.status}`, `Lokasi=${(m.lokasi ?? "").replace(/\s+/g, " ")}`] : []), "",
      ].join("\r\n"),
    );
  }
  if (jalur === "/iclock/cdata" && req.method === "POST") {
    if (Number(req.headers.get("content-length") ?? 0) > BATAS_ISI) return teks("ERROR", 413);
    // Jawaban gagal membuat mesin menyimpan catatannya dan mengirim lagi setelah disetujui di panel.
    if (!aktif) return teks("ERROR", 403);
    if ((url.searchParams.get("table") ?? "").toUpperCase() !== "ATTLOG") {
      await req.body?.cancel().catch(() => undefined);
      return teks("OK");
    }
    const isi = await req.text();
    if (isi.length > BATAS_ISI) return teks("ERROR", 413);
    const { pindai } = bacaPindai(isi);
    await simpanPindai(db, m, pindai);
    const stempel = url.searchParams.get("Stamp") ?? "";
    if (/^\d{1,20}$/.test(stempel)) await db.prepare("UPDATE mesin_absen SET stempel = ? WHERE id = ?").bind(stempel, m.id).run();
    return teks(`OK: ${pindai.length}`);
  }
  if (jalur === "/iclock/getrequest") {
    if (!aktif) return teks("OK");
    const lama = new Date(Date.now() - 10 * 60_000).toISOString();
    const { results } = await db.prepare("SELECT id, isi FROM mesin_perintah WHERE mesin_id = ? AND (status = 'antre' OR (status = 'terkirim' AND dikirim_at < ?)) ORDER BY id LIMIT 20").bind(m.id, lama).all<{ id: number; isi: string }>();
    if (!results?.length) return teks("OK");
    const kini = new Date().toISOString();
    await Promise.all(results.map((p) => db.prepare("UPDATE mesin_perintah SET status = 'terkirim', dikirim_at = ? WHERE id = ?").bind(kini, p.id).run()));
    return teks(results.map((p) => `C:${p.id}:${p.isi}\n`).join(""));
  }
  if (jalur === "/iclock/devicecmd" && req.method === "POST") {
    if (Number(req.headers.get("content-length") ?? 0) > 100_000) return teks("ERROR", 413);
    for (const b of (await req.text()).slice(0, 100_000).split(/\r\n|\n/)) {
      const p = new URLSearchParams(b);
      const id = Number(p.get("ID"));
      if (Number.isInteger(id) && id > 0) await db.prepare("UPDATE mesin_perintah SET status = ? WHERE id = ? AND mesin_id = ?").bind(Number(p.get("Return")) < 0 ? "gagal" : "selesai", id, m.id).run();
    }
    return teks("OK");
  }
  return teks("OK");
}

/** Menyimpan pindai yang belum ada, lalu menyusun ulang jam masuk dan pulang hari-hari yang berubah. */
export async function simpanPindai(db: Db, m: Pick<Mesin, "id" | "site_id" | "zona">, pindai: Pindai[]): Promise<{ baru: number; dikenal: number }> {
  if (!m.site_id) return { baru: 0, dikenal: 0 };
  const geser = jamZona(m.zona) * 3_600_000;
  const kini = Date.now();
  let baru = 0;
  let jamSalah = 0;
  const berubah = new Map<string, { nomor: number; hari: string }>();
  for (let i = 0; i < pindai.length; i += 50) {
    await Promise.all(
      pindai.slice(i, i + 50).map(async (p) => {
        const ms = Date.parse(`${p.waktu.replace(" ", "T")}Z`) - geser;
        if (ms > kini + 10 * 60_000) return void jamSalah++;
        // Mesin bekas bisa membawa catatan bertahun-tahun.
        if (ms < kini - 100 * HARI) return;
        const hari = hariKerja(p.waktu);
        const r = await db.prepare("INSERT INTO mesin_absen_log (mesin_id, site_id, nomor, waktu, hari) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING").bind(m.id, m.site_id, p.nomor, new Date(ms).toISOString(), hari).run();
        if (r.meta?.changes) baru++;
        // Pindai lama ikut disusun ulang: pengiriman sebelumnya bisa terputus di tengah.
        berubah.set(`${p.nomor}|${hari}`, { nomor: p.nomor, hari });
      }),
    );
  }
  const catatan = jamSalah ? "Jam di mesin lebih cepat dari jam sebenarnya. Betulkan jamnya di menu mesin." : null;
  await db.prepare("UPDATE mesin_absen SET catatan = ? WHERE id = ? AND catatan IS NOT ?").bind(catatan, m.id, catatan).run();
  let dikenal = 0;
  for (const x of berubah.values()) if (await susunHari(db, x.nomor, x.hari)) dikenal++;
  return { baru, dikenal };
}

/** Satu orang satu hari: pindai pertama masuk, terakhir pulang. Absen dari aplikasi dan keputusan HR tidak ditimpa. */
export async function susunHari(db: Db, nomor: number, hari: string): Promise<boolean> {
  const e = await db.prepare("SELECT id FROM employees WHERE nomor_mesin = ? AND jenis = 'internal'").bind(nomor).first<{ id: string }>();
  if (!e) return false;
  const { results: log } = await db
    .prepare("SELECT l.id, l.mesin_id, l.site_id, l.waktu, s.lat, s.lng, s.zona_waktu AS zona FROM mesin_absen_log l JOIN sites s ON s.id = l.site_id WHERE l.nomor = ? AND l.hari = ? ORDER BY l.waktu")
    .bind(nomor, hari)
    .all<{ id: string; mesin_id: string; site_id: string; waktu: string; lat: number; lng: number; zona: string }>();
  if (!log?.length) return true;
  // Hari kerja: pukul 04.00 sampai 04.00 berikutnya, waktu setempat.
  const awal = Date.parse(`${hari}T04:00:00Z`) - jamZona(log[0].zona) * 3_600_000;
  const rentang = [new Date(awal).toISOString(), new Date(awal + HARI).toISOString()];
  const { results: absen } = await db
    .prepare("SELECT id, jenis, waktu_server, status, mesin_id FROM attendance WHERE employee_id = ? AND waktu_server >= ? AND waktu_server < ? ORDER BY waktu_server")
    .bind(e.id, ...rentang)
    .all<{ id: string; jenis: string; waktu_server: string; status: string; mesin_id: string | null }>();
  const dariHp = (j: string) => (absen ?? []).find((a) => a.jenis === j && !a.mesin_id && ["disetujui", "menunggu"].includes(a.status));
  const hpMasuk = dariHp("masuk");
  const pilih = masukPulang(log.map((l) => ({ ...l, ms: Date.parse(l.waktu) })), hpMasuk ? Date.parse(hpMasuk.waktu_server) : null);
  for (const jenis of ["masuk", "pulang"] as const) {
    const mau = dariHp(jenis) ? null : pilih[jenis];
    const ada = (absen ?? []).filter((a) => a.jenis === jenis && a.mesin_id);
    if (ada.some((a) => a.status !== "disetujui") || (mau && ada.length === 1 && ada[0].id === mau.id)) continue;
    // Jam absen terkunci setelah tersimpan, jadi yang bergeser diganti, bukan diubah.
    for (const a of ada) await db.prepare("DELETE FROM attendance WHERE id = ? AND mesin_id IS NOT NULL").bind(a.id).run();
    if (mau) {
      await db
        .prepare("INSERT INTO attendance (id, employee_id, site_id, jenis, waktu_server, lat, lng, jarak_m, dalam_area, apd_ok, status, mesin_id) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 0, 'disetujui', ?) ON CONFLICT (id) DO NOTHING")
        .bind(mau.id, e.id, mau.site_id, jenis, mau.waktu, mau.lat, mau.lng, mau.mesin_id)
        .run();
    }
  }
  await susunLembur(db, e.id, hari, rentang);
  return true;
}

/** Lembur otomatis seperti di aplikasi, mengikuti jam pulang terakhir selama belum diputuskan. */
async function susunLembur(db: Db, orang: string, hari: string, rentang: string[]) {
  const { results } = await db
    .prepare("SELECT a.jenis, a.waktu_server, a.mesin_id, s.nama FROM attendance a JOIN sites s ON s.id = a.site_id WHERE a.employee_id = ? AND a.status = 'disetujui' AND a.waktu_server >= ? AND a.waktu_server < ? ORDER BY a.waktu_server")
    .bind(orang, ...rentang)
    .all<{ jenis: string; waktu_server: string; mesin_id: string | null; nama: string }>();
  const masuk = results?.find((a) => a.jenis === "masuk");
  const pulang = results?.findLast((a) => a.jenis === "pulang");
  if (!pulang?.mesin_id && !masuk?.mesin_id) return;
  const jam = masuk && pulang ? hitungLemburJam(masuk.waktu_server, pulang.waktu_server) : 0;
  const ada = await db.prepare("SELECT id, status, alasan FROM requests WHERE employee_id = ? AND jenis = 'lembur' AND mulai >= ? AND mulai < ? LIMIT 1").bind(orang, ...rentang).first<{ id: string; status: string; alasan: string | null }>();
  if (ada) {
    if (ada.status !== "menunggu" || !ada.alasan?.startsWith("Otomatis dari mesin")) return;
    if (!jam) await db.prepare("DELETE FROM requests WHERE id = ?").bind(ada.id).run();
    else await db.prepare("UPDATE requests SET mulai = ?, selesai = ?, jam = ? WHERE id = ?").bind(masuk!.waktu_server, pulang!.waktu_server, jam, ada.id).run();
  } else if (jam) {
    await db
      .prepare("INSERT INTO requests (employee_id, jenis, mulai, selesai, jam, alasan, status) VALUES (?, 'lembur', ?, ?, ?, ?, 'menunggu')")
      .bind(orang, masuk!.waktu_server, pulang!.waktu_server, jam, `Otomatis dari mesin absen ${pulang!.nama}, ${hari}`)
      .run();
  }
}

/** Semua pindai sebuah nomor, misalnya setelah nomornya baru dikenali. */
export async function susunNomor(db: Db, nomor: number): Promise<number> {
  const { results } = await db.prepare("SELECT DISTINCT hari FROM mesin_absen_log WHERE nomor = ? ORDER BY hari").bind(nomor).all<{ hari: string }>();
  for (const h of results ?? []) await susunHari(db, nomor, h.hari);
  return results?.length ?? 0;
}

/** Menitipkan nama ke mesin supaya di sana tinggal menempelkan jari. Tanpa `mesinId`, ke semua mesin yang aktif. */
export async function titipNama(db: Db, orang: { nomor: number; nama: string }[], mesinId?: string) {
  const { results: mesin } = mesinId ? { results: [{ id: mesinId }] } : await db.prepare("SELECT id FROM mesin_absen WHERE status = 'aktif'").all<{ id: string }>();
  for (const m of mesin ?? []) for (const o of orang) await perintah(db, m.id, o.nomor, `DATA UPDATE USERINFO PIN=${o.nomor}\tName=${namaDiMesin(o.nama)}\tPri=0`);
}

export async function hapusDariMesin(db: Db, nomor: number) {
  const { results } = await db.prepare("SELECT id FROM mesin_absen WHERE status = 'aktif'").all<{ id: string }>();
  for (const m of results ?? []) await perintah(db, m.id, nomor, `DATA DELETE USERINFO PIN=${nomor}`);
}

async function perintah(db: Db, mesinId: string, nomor: number, isi: string) {
  await db.prepare("DELETE FROM mesin_perintah WHERE mesin_id = ? AND nomor = ? AND status IN ('antre', 'terkirim')").bind(mesinId, nomor).run();
  await db.prepare("INSERT INTO mesin_perintah (mesin_id, nomor, isi) VALUES (?, ?, ?)").bind(mesinId, nomor, isi).run();
}

/** Nomor bebas berikutnya; nomor yang sudah pernah dipakai di mesin tidak diberikan ke orang lain. */
export async function nomorBerikut(db: Db): Promise<number> {
  const r = await db.prepare("SELECT max(coalesce((SELECT max(nomor_mesin) FROM employees), 0), coalesce((SELECT max(nomor) FROM mesin_absen_log WHERE nomor < 60000), 0), coalesce((SELECT max(nomor) FROM mesin_perintah), 0)) AS n").first<{ n: number }>();
  return Number(r?.n ?? 0) + 1;
}

export { muatMesin };
