/**
 * Mesin rekonsiliasi mutasi bank otomatis (Fase 4 — W-Akuntansi).
 * Membaca berkas CSV mutasi rekening dari internet banking lalu
 * mencocokkan otomatis dengan daftar piutang (invoice) dan hutang vendor.
 */

export interface MutasiBank {
  id: string;
  tanggal: string;
  keterangan: string;
  arah: "masuk" | "keluar";
  nominal: number;
  status: "Cocok" | "Perlu dicek";
  referensi?: string;
}

export interface ReferensiCocok {
  nomor: string;
  pihak: string;
  nominal: number;
  arah: "masuk" | "keluar";
  /** Nilai lain yang juga berarti lunas, misalnya setelah PPh dipotong. */
  alternatif?: number[];
}

/** Memecah satu baris CSV; tanda kutip ganda boleh membungkus isi yang memuat pemisah. */
function pecahBaris(baris: string, pemisah: string): string[] {
  const kolom: string[] = [];
  let isi = "";
  let kutip = false;
  for (let i = 0; i < baris.length; i++) {
    const c = baris[i];
    if (c === '"') {
      if (kutip && baris[i + 1] === '"') isi += baris[i++];
      else kutip = !kutip;
    } else if (c === pemisah && !kutip) {
      kolom.push(isi.trim());
      isi = "";
    } else isi += c;
  }
  kolom.push(isi.trim());
  return kolom;
}

/** "1.270.000,00", "1,270,000.00", "Rp1.270.000", dan "1270000.00" semuanya menjadi 1270000. Bentuk lain menjadi 0. */
export function bacaNominal(teks: string): number {
  const s = teks.replace(/^(rp|idr)\.?\s*/i, "").replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return 0;
  const m = /^(.*\d)[.,](\d{1,2})$/.exec(s);
  const n = Number(`${(m ? m[1] : s).replace(/[.,]/g, "")}.${m?.[2] ?? "0"}`);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** YYYY-MM-DD atau DD/MM/YYYY menjadi YYYY-MM-DD; tanggal yang tidak ada menjadi null. */
export function bacaTanggal(teks: string): string | null {
  const a = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(teks);
  const b = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(teks);
  const [y, m, d] = a ? [a[1], a[2], a[3]] : b ? [b[3], b[2], b[1]] : [];
  if (!y) return null;
  const iso = `${y}-${m!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : null;
}

type BarisMutasi = Omit<MutasiBank, "id" | "status" | "referensi">;
type HasilMutasi = BarisMutasi[] & { dilewati?: number };

const KELUAR = /^(keluar|db|dr|debit|debet|d)$/i;
const MASUK = /^(masuk|cr|kredit|credit|k|c)$/i;

/** Letak kolom di berkas bank, dibaca dari judul kolomnya. */
interface Kolom {
  pemisah: string;
  tanggal: number;
  ket: number[];
  debit: number;
  kredit: number;
  nominal: number;
  arah: number;
}

function bacaJudul(baris: string): Kolom | null {
  for (const pemisah of [";", "\t", ",", "|"]) {
    const k = pecahBaris(baris, pemisah).map((x) => x.toLowerCase().replace(/["'().]/g, "").trim());
    const cari = (p: RegExp) => k.findIndex((x) => p.test(x));
    const tanggal = cari(/^(tanggal|tgl|date|posting date|transaction date|post date|trx date)/);
    if (k.length < 3 || tanggal < 0) continue;
    const debit = cari(/^(mutasi )?(debit|debet|db|withdrawal|keluar)( amount| idr| rp)?$/);
    const kredit = cari(/^(mutasi )?(kredit|credit|cr|deposit|masuk)( amount| idr| rp)?$/);
    const nominal = cari(/^(nominal|jumlah|amount|mutasi|nilai)/);
    const arah = cari(/^(arah|jenis|tipe|type|db\/cr|d\/k|d\/c|dbcr|debit\/kredit|debet\/kredit|debit\/credit)/);
    if (!(debit >= 0 && kredit >= 0) && nominal < 0) continue;
    const ket = k.flatMap((x, i) => (/(keterangan|uraian|deskripsi|description|remark|berita|narasi|transaksi$)/.test(x) && i !== tanggal && i !== arah && i !== nominal ? [i] : []));
    return { pemisah, tanggal, ket, debit, kredit, nominal, arah };
  }
  return null;
}

/** Tanggal di berkas bank: juga menerima jam di belakangnya, tahun dua angka, dan "02/12" tanpa tahun. */
function tanggalBank(teks: string, tahun: number | null): string | null {
  const t = teks.replace(/^'/, "").trim().split(/[ T]/)[0];
  const pendek = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}))?$/.exec(t);
  if (!pendek) return bacaTanggal(t);
  const y = pendek[3] ? 2000 + Number(pendek[3]) : tahun;
  return y ? bacaTanggal(`${pendek[1]}/${pendek[2]}/${y}`) : null;
}

/** Nominal yang mungkin membawa penanda arah: "1.270.000,00 CR", "-50.000". */
function nominalBank(teks: string): { nilai: number; arah: "masuk" | "keluar" | null } {
  const m = /^([-+(]?)\s*(.*?)\)?\s*(CR|DB|DR|K|D|C)?$/i.exec(teks.trim())!;
  const arah = m[3] ? (KELUAR.test(m[3]) ? "keluar" : "masuk") : /[-(]/.test(m[1]) ? "keluar" : null;
  return { nilai: bacaNominal(m[2]), arah };
}

/**
 * Membaca CSV mutasi rekening apa adanya dari internet banking: pemisah koma, titik koma, tab, atau garis tegak;
 * baris pembuka bank dilewati; arah boleh berupa kolom debit dan kredit, kolom DB/CR, atau penanda di belakang nominal.
 * Bentuk sederhana `2026-11-28,Transfer masuk PLN UIT,masuk,1270000000` tetap diterima.
 * Baris transaksi yang tidak terbaca dihitung di `dilewati`.
 */
export function parseMutasiCsv(teks: string) {
  const baris = teks.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Berkas bank memuat nomor rekening dan periode sebelum judul kolomnya.
  const letak = baris.findIndex((b) => bacaJudul(b));
  const kolom = letak >= 0 ? bacaJudul(baris[letak]) : null;
  if (!kolom || (kolom.debit < 0 && kolom.kredit < 0 && kolom.nominal === 3 && kolom.arah === 2)) return bacaSederhana(baris);

  const tahun = Number(/\b(20\d{2})\b/.exec(baris.slice(0, letak).filter((b) => /period|tanggal|date/i.test(b)).join(" "))?.[1]) || null;
  const hasil: HasilMutasi = [];
  hasil.dilewati = 0;
  for (const line of baris.slice(letak + 1)) {
    const isi = pecahBaris(line, kolom.pemisah);
    const tgl = isi[kolom.tanggal] ?? "";
    // Baris saldo dan total di bawah tabel bukan transaksi.
    if (!/^'?\d/.test(tgl)) continue;
    const tanggal = tanggalBank(tgl, tahun);
    const keterangan = kolom.ket.map((i) => isi[i]).filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "Tanpa keterangan";
    let nominal = 0;
    let arah: "masuk" | "keluar" | null = null;
    if (kolom.debit >= 0 && kolom.kredit >= 0) {
      const d = nominalBank(isi[kolom.debit] ?? "").nilai;
      const k = nominalBank(isi[kolom.kredit] ?? "").nilai;
      nominal = d || k;
      arah = d && !k ? "keluar" : k && !d ? "masuk" : null;
    } else {
      // Penanda DB atau CR sering berada di kolom tanpa judul tepat setelah nominal.
      const n = nominalBank(isi[kolom.nominal] ?? "");
      const tanda = [isi[kolom.arah] ?? "", isi[kolom.nominal + 1] ?? ""].map((x) => (KELUAR.test(x) ? "keluar" : MASUK.test(x) ? "masuk" : null));
      nominal = n.nilai;
      arah = tanda[0] ?? n.arah ?? (tanda[1] as "masuk" | "keluar" | null);
    }
    if (!tanggal || !arah || nominal <= 0) hasil.dilewati++;
    else hasil.push({ tanggal, keterangan: keterangan.slice(0, 300), arah, nominal });
  }
  return hasil;
}

function bacaSederhana(baris: string[]) {
  const hasil: HasilMutasi = [];
  hasil.dilewati = 0;
  for (const line of baris) {
    if (/^"?tanggal/i.test(line)) continue; // judul kolom
    const kolom = pecahBaris(line, /^"?[\d/.-]+"?;/.test(line) ? ";" : ",");
    // Nominal berpemisah koma tanpa tanda kutip terpecah ke beberapa kolom; satukan lagi.
    const [tanggalRaw, keterangan, arahRaw] = kolom;
    const tanggal = bacaTanggal(tanggalRaw ?? "");
    const nominal = bacaNominal(kolom.slice(3).join(",").replace(/,+$/, ""));
    const arah = KELUAR.test(arahRaw ?? "") ? "keluar" : MASUK.test(arahRaw ?? "") ? "masuk" : null;
    if (!tanggal || !keterangan || !arah || nominal <= 0) {
      hasil.dilewati++;
      continue;
    }
    hasil.push({ tanggal, keterangan, arah, nominal });
  }
  return hasil;
}

const sebutPihak = (ket: string, pihak: string) =>
  pihak.toLowerCase().split(/\s+/).filter((w) => w.length >= 4).some((w) => ket.includes(w));

/**
 * Cocokkan satu mutasi terhadap daftar invoice (masuk) & hutang vendor (keluar).
 * Aturan cocok otomatis:
 * 1. Biaya administrasi bank (< Rp500.000 & mengandung "admin"/"biaya bank") -> Cocok otomatis.
 * 2. Nominal tepat sama + arah sama -> Cocok otomatis ke nomor referensi.
 * 3. Nama pihak cocok & selisih nominal <= 2% (mis. potongan PPh 23 2%) -> Cocok otomatis.
 */
export function cocokkanMutasi(
  mutasi: Omit<MutasiBank, "id" | "status" | "referensi">,
  referensi: ReferensiCocok[],
): Pick<MutasiBank, "status" | "referensi"> {
  const ket = mutasi.keterangan.toLowerCase();

  if (mutasi.arah === "keluar" && mutasi.nominal <= 500_000 && /(admin|biaya bank|materai)/.test(ket)) {
    return { status: "Cocok", referensi: "Biaya bank (6109)" };
  }

  const persis = referensi.filter((r) => r.arah === mutasi.arah && r.nominal === mutasi.nominal);
  const samaNominal = persis.length ? persis : referensi.filter((r) => r.arah === mutasi.arah && r.alternatif?.includes(mutasi.nominal));
  if (samaNominal.length) {
    // Beberapa tagihan bernilai sama: yang nama pihaknya disebut di keterangan bank didahulukan.
    const pilih = samaNominal.find((r) => sebutPihak(ket, r.pihak)) ?? samaNominal[0];
    return { status: "Cocok", referensi: `${pilih.nomor} · ${pilih.pihak}` };
  }

  for (const ref of referensi) {
    if (ref.arah !== mutasi.arah) continue;
    const namaCocok = sebutPihak(ket, ref.pihak);
    const selisihPersen = Math.abs(ref.nominal - mutasi.nominal) / Math.max(1, ref.nominal);
    if (namaCocok && selisihPersen <= 0.025) {
      return { status: "Cocok", referensi: `${ref.nomor} (selisih PPh ${(selisihPersen * 100).toFixed(1)}%)` };
    }
  }

  return { status: "Perlu dicek" };
}
