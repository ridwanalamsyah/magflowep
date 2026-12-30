import { formatTanggalPendek } from "./format.ts";
import { hitungJarakMeter } from "./lokasi.ts";

/** Aturan jadwal penugasan dan pemilihan site dari lokasi. Tanpa akses data supaya mudah diuji. */

export interface Rentang {
  mulai: string;
  /** Kosong berarti sampai ada perubahan. */
  selesai: string | null;
}

export const bertumpuk = (a: Rentang, b: Rentang) => a.mulai <= (b.selesai ?? "9999-12-31") && b.mulai <= (a.selesai ?? "9999-12-31");

export type KeadaanTugas = "berjalan" | "mendatang" | "selesai";
export const keadaanTugas = (r: Rentang, hari: string): KeadaanTugas => (r.mulai > hari ? "mendatang" : r.selesai && r.selesai < hari ? "selesai" : "berjalan");

/** Contoh: "sejak 1 Mar 2026", "1 Mar 2026 sampai 5 Mar 2026", "mulai 10 Mar 2026". */
export const kalimatTugas = (r: Rentang, hari: string) =>
  r.selesai ? `${formatTanggalPendek(r.mulai)} sampai ${formatTanggalPendek(r.selesai)}` : `${r.mulai > hari ? "mulai" : "sejak"} ${formatTanggalPendek(r.mulai)}`;

/** Site terdekat yang areanya memuat titik ini, atau null bila di luar semuanya. */
export function siteDiTitik<T extends { lat: number; lng: number; radius_m: number }>(daftar: T[], lat: number, lng: number): T | null {
  let pilih: { s: T; j: number } | null = null;
  for (const s of daftar) {
    const j = hitungJarakMeter(lat, lng, Number(s.lat), Number(s.lng));
    if (j <= Number(s.radius_m) && (!pilih || j < pilih.j)) pilih = { s, j };
  }
  return pilih?.s ?? null;
}
