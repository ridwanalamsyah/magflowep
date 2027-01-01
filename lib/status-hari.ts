/** Status satu hari kerja, sama dengan huruf di lembar absen kantor. */
export const STATUS_HARI = {
  H: "Hadir",
  E: "Hadir di lokasi lain",
  IT: "Menunggu pekerjaan (idle)",
  S: "Sakit",
  I: "Izin",
  A: "Tanpa kabar",
  L: "Libur",
} as const;
export type StatusHari = keyof typeof STATUS_HARI;
export const DAFTAR_STATUS_HARI = Object.keys(STATUS_HARI) as [StatusHari, ...StatusHari[]];

/** Alasan baris yang berasal dari lembar absen; diubah di "Isi absen", jadi tidak ikut daftar absen manual. */
export const ALASAN_LEMBAR = "Lembar absen harian";

export const statusHari = (v: unknown): StatusHari => (typeof v === "string" && v in STATUS_HARI ? (v as StatusHari) : "H");
/** Hadir bekerja: dapat upah, uang makan, dan tunjangan site. */
export const hadirKerja = (s: StatusHari) => s === "H" || s === "E";

export interface HitungHari {
  hadir: number;
  idle: number;
  sakit: number;
}

/** Upah pekerja harian: hadir dan menunggu pekerjaan dibayar penuh, sakit sesuai persen, sisanya tidak dibayar. */
export function upahHari(tarif: number, h: HitungHari, sakitPersen = 50) {
  const idle = tarif * h.idle;
  const sakit = Math.round((tarif * h.sakit * sakitPersen) / 100);
  return { hadir: tarif * h.hadir, idle, sakit, total: tarif * h.hadir + idle + sakit };
}
