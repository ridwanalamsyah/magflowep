/** Aturan mesin sidik jari: membaca kiriman mesin dan menentukan jam masuk dan pulang. Tanpa akses database supaya mudah diuji. */

export interface Pindai {
  nomor: number;
  /** Jam di mesin, "YYYY-MM-DD HH:MM:SS", mengikuti jam setempat lokasi. */
  waktu: string;
}

/** Satu baris satu pindai: nomor, jam, lalu kolom lain yang tidak dipakai. Bentuknya sama untuk kiriman langsung dan berkas dari USB. */
export function bacaPindai(teks: string): { pindai: Pindai[]; dilewati: number } {
  const pindai: Pindai[] = [];
  let dilewati = 0;
  for (const b of teks.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    if (!b.trim()) continue;
    const m = /^\s*(\d{1,9})[\t,; ]+(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?=[\t,; ]|$)/.exec(b);
    const waktu = m ? `${m[2]}-${m[3]}-${m[4]} ${m[5]}:${m[6]}:${m[7] ?? "00"}` : "";
    if (!m || Number(m[1]) < 1 || !tanggalSah(waktu)) {
      dilewati++;
      continue;
    }
    pindai.push({ nomor: Number(m[1]), waktu });
  }
  return { pindai, dilewati };
}

const tanggalSah = (w: string) => {
  const t = Date.parse(`${w.replace(" ", "T")}Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === w.replace(" ", "T");
};

/** Hari kerja berganti pukul 04.00, jadi yang lembur lewat tengah malam tetap tercatat pulang di hari yang sama. */
export function hariKerja(waktu: string): string {
  return new Date(Date.parse(`${waktu.replace(" ", "T")}Z`) - 4 * 3_600_000).toISOString().slice(0, 10);
}

/** Pindai kedua yang terlalu cepat dianggap jari yang ditempel dua kali, bukan pulang. */
export const JEDA_PULANG = 60 * 60_000;

/** Pindai pertama menjadi jam masuk, yang terakhir menjadi jam pulang. */
export function masukPulang<T extends { ms: number }>(urut: T[], masukLain?: number | null): { masuk: T | null; pulang: T | null } {
  const s = [...urut].sort((a, b) => a.ms - b.ms);
  if (!s.length) return { masuk: null, pulang: null };
  const akhir = s[s.length - 1];
  const awal = masukLain ?? s[0].ms;
  return { masuk: masukLain == null ? s[0] : null, pulang: akhir.ms - awal >= JEDA_PULANG ? akhir : null };
}

/** Layar mesin kecil dan hanya mengenal huruf biasa. */
export function namaDiMesin(nama: string): string {
  return nama.replace(/\s+/g, " ").normalize("NFKD").replace(/[^\x20-\x7e]/g, "").trim().slice(0, 24) || "Pekerja";
}

/** Nama yang diketik di laptop absen: dirapikan, atau null bila bukan nama. */
export function namaDiketik(teks: string): string | null {
  const n = teks.replace(/\s+/g, " ").trim();
  return n.length >= 2 && n.length <= 60 && /^\p{L}[\p{L}\p{M} .,'’()-]*$/u.test(n) ? n : null;
}

/** Penanda untuk pekerja tanpa HP; kolomnya wajib terisi dan tidak boleh kembar. */
const AWALAN_TANPA_HP = "tanpa-hp-";
export const hpKosong = (nomor: number) => `${AWALAN_TANPA_HP}${nomor}`;
/** Nomor HP untuk ditampilkan; kosong bila orangnya tidak punya HP. */
export const hpTampil = (v: unknown): string | null => (typeof v === "string" && v && !v.startsWith(AWALAN_TANPA_HP) ? v : null);

/** Alamat yang diisikan di menu mesin. Banyak mesin belum bisa memakai https, jadi bukan alamat situs yang selalu dialihkan. */
export const ALAMAT_MESIN = { server: "magflow.ridwanalamsyah122.workers.dev", port: "80" };

/** Mesin yang tidak melapor selama ini dianggap terputus. */
export const mesinTerhubung = (terakhir: string | null, kini = Date.now()) => Boolean(terakhir && kini - Date.parse(terakhir) < 15 * 60_000);

/** Laptop dengan program Absen Magflow memperkenalkan diri dengan nomor "LAPTOP-<kode>-<acak>". Yang tampil di panel cukup kodenya. */
export const dariLaptop = (sn: string) => /^LAPTOP-[A-Z2-9]{6}-[A-Z2-9]{24}$/.test(sn);
export const tandaMesin = (sn: string) => (dariLaptop(sn) ? `Laptop, kode ${sn.split("-")[1]}` : sn);
