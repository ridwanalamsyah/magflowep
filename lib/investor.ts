/** Aturan hitung Portal Investor. Murni, tanpa database, supaya bisa diuji sendiri. */

export type SkemaBagi = "laba_proyek" | "maks_modal" | "tetap_tahunan" | "lainnya";
export type PeriodeBagi = "bulanan" | "triwulan" | "semester" | "tahunan" | "akhir_proyek";

export const LABEL_PERIODE: Record<PeriodeBagi, string> = {
  bulanan: "setiap bulan",
  triwulan: "setiap tiga bulan",
  semester: "setiap enam bulan",
  tahunan: "setiap tahun",
  akhir_proyek: "setelah proyek selesai",
};
export const LABEL_KELOMPOK_UMUM: Record<string, string> = {
  material: "Material",
  alat: "Alat",
  upah: "Upah",
  operasional: "Operasional",
  kantor: "Kantor",
  lainnya: "Lainnya",
};

/** Di database, "paling banyak persen dari modal" disimpan sebagai laba_proyek dengan persen_dari = modal. */
export const skemaDari = (i: Record<string, unknown>): SkemaBagi => (i.skema === "laba_proyek" && i.persen_dari === "modal" ? "maks_modal" : (i.skema as SkemaBagi));

export const persenTeks = (p: number) => `${p.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

export function kalimatBagiHasil(i: { skema: SkemaBagi; persen: number | null; periode: PeriodeBagi }): string {
  const kapan = `dibayar ${LABEL_PERIODE[i.periode]}`;
  if (i.skema === "laba_proyek") return `${persenTeks(i.persen ?? 0)} dari laba proyek yang didanai, ${kapan}`;
  if (i.skema === "maks_modal") return `Hingga ${persenTeks(i.persen ?? 0)} dari modal yang disetor, ${kapan}`;
  if (i.skema === "tetap_tahunan") return `${persenTeks(i.persen ?? 0)} per tahun dari modal, ${kapan}`;
  return `Mengikuti ketentuan di perjanjian, ${kapan}`;
}

export interface Penempatan {
  project_id: string | null;
  nominal: number;
}
export interface Pindah {
  dari_project: string | null;
  ke_project: string | null;
  nominal: number;
}

export const UMUM = "umum";

/** Posisi modal per proyek (kunci `umum` untuk perusahaan) setelah semua perpindahan yang selesai. */
export function posisiModal(alokasi: Penempatan[], pindah: Pindah[]): Map<string, number> {
  const m = new Map<string, number>();
  const tambah = (p: string | null, n: number) => m.set(p ?? UMUM, (m.get(p ?? UMUM) ?? 0) + n);
  for (const a of alokasi) tambah(a.project_id, a.nominal);
  for (const p of pindah) {
    tambah(p.dari_project, -p.nominal);
    tambah(p.ke_project, p.nominal);
  }
  for (const [k, v] of m) if (v <= 0) m.delete(k);
  return m;
}

/**
 * Perkiraan laba akhir. Selama proyek berjalan, tiap kelompok biaya memakai angka terbesar antara rencana dan
 * yang sudah terpakai, jadi kelebihan biaya langsung terlihat dan sisa anggaran belum dianggap untung.
 * Tanpa rencana biaya, laba tidak bisa diperkirakan.
 */
export function perkiraanLaba(o: { kontrak: number; selesai: boolean; biaya: { rencana: number; terpakai: number }[] }): { rencana: number | null; sekarang: number | null } {
  const rencana = o.biaya.reduce((s, b) => s + b.rencana, 0);
  const terpakai = o.biaya.reduce((s, b) => s + b.terpakai, 0);
  if (!o.kontrak) return { rencana: null, sekarang: null };
  if (o.selesai) return { rencana: rencana ? o.kontrak - rencana : null, sekarang: terpakai ? o.kontrak - terpakai : null };
  if (!rencana) return { rencana: null, sekarang: null };
  return { rencana: o.kontrak - rencana, sekarang: o.kontrak - o.biaya.reduce((s, b) => s + Math.max(b.rencana, b.terpakai), 0) };
}

const HARI = 86_400_000;

/** Bagi hasil tetap yang sudah terkumpul sejak tanggal tiap setoran sampai `sampai` (365 hari setahun). */
export function hasilTetap(setoran: { tanggal: string; nominal: number }[], persen: number, sampai: string): number {
  const akhir = Date.parse(`${sampai}T00:00:00Z`);
  return Math.round(
    setoran.reduce((s, d) => s + (d.nominal * persen * Math.max(0, (akhir - Date.parse(`${d.tanggal}T00:00:00Z`)) / HARI)) / 36_500, 0),
  );
}

/** Bagian investor dari laba; rugi tidak menjadi tagihan ke investor. */
export const bagianLaba = (laba: number | null, persen: number): number | null => (laba === null ? null : Math.max(0, Math.round((laba * persen) / 100)));

/**
 * Bagian investor yang dibatasi persen dari modalnya. Kenaikan biaya ditanggung perusahaan lebih dulu, jadi
 * bagian ini baru turun bila laba proyek tidak cukup untuk `semua` jatah serupa; saat itu dibagi sebanding.
 */
export function bagianMaksModal(o: { laba: number | null; modal: number; persen: number; semua?: number }): number | null {
  if (o.laba === null) return null;
  const penuh = Math.round((o.modal * o.persen) / 100);
  const semua = Math.max(penuh, o.semua ?? penuh);
  return o.laba >= semua ? penuh : Math.max(0, Math.floor((o.laba * penuh) / semua));
}

export interface PendanaProyek {
  id: string;
  nama: string;
  modal: number;
  skema: SkemaBagi;
  /** Persen dari laba yang diterima bersih oleh investor. */
  persen: number | null;
  /** Persen dari laba yang diambil dari bagian investor untuk bonus pekerja. */
  persenPekerja: number;
}
export interface BarisBagi {
  /** Id investor, hanya untuk mengenali baris miliknya. */
  id?: string;
  pihak: "perusahaan" | "investor" | "pekerja";
  nama: string;
  modal: number | null;
  persenModal: number | null;
  persenLaba: number | null;
  /** Menggantikan persen laba di tabel bila bagiannya bukan persen dari laba. */
  bagian?: string;
  labaRencana: number | null;
  laba: number | null;
  ket?: string;
}
export interface BagiProyek {
  baris: BarisBagi[];
  /** Modal yang disetor semua pihak. */
  kebutuhan: number | null;
  labaRencana: number | null;
  laba: number | null;
  /** Jatah semua investor dan pekerja lebih dari 100% laba, jadi perjanjiannya perlu diperiksa. */
  lebih: boolean;
}

const bulat2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Siapa menanggung modal dan siapa menerima laba di satu proyek. Modal perusahaan adalah modal proyek
 * dikurangi modal investor; laba perusahaan adalah sisa setelah jatah investor dan pekerja.
 */
export function susunBagiProyek(o: { kebutuhan: number; labaRencana?: number | null; laba: number | null; pendana: PendanaProyek[] }): BagiProyek {
  const investor = o.pendana.reduce((a, x) => a + x.modal, 0);
  const kebutuhan = o.kebutuhan > 0 ? Math.max(o.kebutuhan, investor) : null;
  const persenModal = (x: number) => (kebutuhan ? bulat2((x / kebutuhan) * 100) : null);
  const labaRencana = o.labaRencana ?? null;
  const baris: BarisBagi[] = [];
  let pekerja = 0;
  const semua = o.pendana.reduce((a, x) => a + (x.skema === "maks_modal" && x.persen !== null ? Math.round((x.modal * x.persen) / 100) : 0), 0);
  for (const x of o.pendana) {
    if (x.skema === "maks_modal" && x.persen !== null) {
      const hitung = (l: number | null) => bagianMaksModal({ laba: l, modal: x.modal, persen: x.persen!, semua });
      const dapat = hitung(o.laba);
      baris.push({
        id: x.id,
        pihak: "investor",
        nama: x.nama,
        modal: x.modal,
        persenModal: persenModal(x.modal),
        persenLaba: dapat !== null && o.laba! > 0 ? bulat2((dapat / o.laba!) * 100) : null,
        bagian: `Hingga ${persenTeks(x.persen)} dari modal`,
        labaRencana: hitung(labaRencana),
        laba: dapat,
        ket: "Tetap penuh selama untung proyek cukup",
      });
      continue;
    }
    const dariLaba = x.skema === "laba_proyek" && x.persen !== null;
    const jatah = dariLaba ? x.persenPekerja : 0;
    pekerja += jatah;
    baris.push({
      id: x.id,
      pihak: "investor",
      nama: x.nama,
      modal: x.modal,
      persenModal: persenModal(x.modal),
      persenLaba: dariLaba ? x.persen : null,
      labaRencana: dariLaba ? bagianLaba(labaRencana, x.persen!) : null,
      laba: dariLaba ? bagianLaba(o.laba, x.persen!) : null,
      ket: !dariLaba ? "Dibayar menurut perjanjian, bukan dari persen laba" : jatah ? `Jatah ${persenTeks(x.persen! + jatah)}, lalu ${persenTeks(jatah)} diberikan ke pekerja` : undefined,
    });
  }
  if (pekerja) baris.push({ pihak: "pekerja", nama: "Bonus pekerja", modal: null, persenModal: null, persenLaba: bulat2(pekerja), labaRencana: bagianLaba(labaRencana, pekerja), laba: bagianLaba(o.laba, pekerja), ket: "Diambil dari jatah investor" });
  const terpakai = bulat2(baris.reduce((a, b) => a + (b.persenLaba ?? 0), 0));
  const sisaLaba = (laba: number | null, kunci: "laba" | "labaRencana") => (laba === null ? null : Math.max(0, Math.max(0, laba) - baris.reduce((a, b) => a + (b[kunci] ?? 0), 0)));
  baris.unshift({
    pihak: "perusahaan",
    nama: "Magflow",
    modal: kebutuhan === null ? null : kebutuhan - investor,
    persenModal: kebutuhan === null ? null : bulat2(100 - (persenModal(investor) ?? 0)),
    persenLaba: Math.max(0, bulat2(100 - terpakai)),
    ...(o.pendana.some((x) => x.skema === "maks_modal") ? { bagian: "Sisa untung" } : {}),
    labaRencana: sisaLaba(labaRencana, "labaRencana"),
    laba: sisaLaba(o.laba, "laba"),
    ...(semua ? { ket: "Mengerjakan proyek dan menanggung kenaikan biaya" } : kebutuhan !== null && investor === kebutuhan ? { ket: "Mengerjakan proyek, modal seluruhnya dari investor" } : {}),
  });
  return { baris, kebutuhan, labaRencana, laba: o.laba, lebih: terpakai > 100 };
}

/** Untuk Portal Investor: nama dan perjanjian investor lain tidak ikut keluar, hanya jumlahnya. */
export function samarkanPendana(d: BagiProyek, sendiri: string): BagiProyek {
  const lain = d.baris.filter((b) => b.pihak === "investor" && b.id !== sendiri);
  const jumlah = (f: (b: BarisBagi) => number | null) => (lain.every((b) => f(b) === null) ? null : bulat2(lain.reduce((a, b) => a + (f(b) ?? 0), 0)));
  const gabung: BarisBagi[] = lain.length
    ? [{ pihak: "investor", nama: "Investor lain", modal: jumlah((b) => b.modal), persenModal: jumlah((b) => b.persenModal), persenLaba: jumlah((b) => b.persenLaba), labaRencana: jumlah((b) => b.labaRencana), laba: jumlah((b) => b.laba) }]
    : [];
  const punya = (p: BarisBagi["pihak"]) => d.baris.filter((b) => b.pihak === p);
  return { ...d, baris: [...punya("perusahaan"), ...d.baris.filter((b) => b.pihak === "investor" && b.id === sendiri).map((b) => ({ ...b, nama: "Anda" })), ...gabung, ...punya("pekerja")] };
}

/** Kelompok biaya yang membuat laba turun, dari yang terbesar. */
export const biayaNaik = (biaya: { label: string; rencana: number; terpakai: number }[]) =>
  biaya.flatMap((b) => (b.terpakai > b.rencana ? [{ label: b.label, naik: b.terpakai - b.rencana, rencana: b.rencana, terpakai: b.terpakai }] : [])).sort((a, b) => b.naik - a.naik);
