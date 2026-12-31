import type { IsianForm } from "@/components/kantor/aksi";
import { bacaTitik, NAMA_ZONA, zonaDariTitik, type Zona } from "@/lib/tempat";

const LUAS: [number, string][] = [
  [100, "Satu bangunan (100 m)"],
  [150, "Gardu atau pabrik kecil (150 m)"],
  [300, "Pabrik besar (300 m)"],
  [500, "Kawasan (500 m)"],
  [1000, "Kawasan luas (1 km)"],
];

/** Isian lokasi absen dan jam kerja, dipakai saat menambah dan mengubah site. */
export function isianLokasi(b?: { titik: string; radius: number; zona: string; jamMasuk: string; jamPulang: string }): IsianForm[] {
  const luas = b && !LUAS.some(([m]) => m === b.radius) ? [...LUAS, [b.radius, `Seperti sekarang (${b.radius} m)`] as [number, string]].sort((x, y) => x[0] - y[0]) : LUAS;
  const t = b && bacaTitik(b.titik);
  const sesuai = !t || zonaDariTitik(t) === b.zona;
  return [
    { nama: "titik", label: "Lokasi", tipe: "titik", wajib: true, bawaan: b?.titik, luasDari: "radius" },
    { nama: "radius", label: "Luas area absen", tipe: "pilih", wajib: true, bawaan: String(b?.radius ?? 150), opsi: luas.map(([m, label]) => ({ nilai: String(m), label })) },
    {
      nama: "zona",
      label: "Zona waktu",
      tipe: "pilih",
      wajib: true,
      bawaan: sesuai ? "otomatis" : b!.zona,
      opsi: [{ nilai: "otomatis", label: "Otomatis dari lokasi" }, ...(Object.keys(NAMA_ZONA) as Zona[]).map((z) => ({ nilai: z, label: NAMA_ZONA[z] }))],
    },
    { nama: "jamMasuk", label: "Jam masuk", tipe: "jam", wajib: true, bawaan: b?.jamMasuk ?? "07:30" },
    { nama: "jamPulang", label: "Jam pulang", tipe: "jam", wajib: true, bawaan: b?.jamPulang ?? "16:30" },
  ];
}
