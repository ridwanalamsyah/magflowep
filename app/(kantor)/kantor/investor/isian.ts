import type { IsianForm } from "@/components/kantor/aksi";

/** Isian perjanjian, dipakai saat menambah investor dan saat mengubah perjanjiannya. */
export function isianPerjanjian(b: Partial<Record<"nomor" | "tanggal" | "skema" | "persen" | "persenPekerja" | "periode" | "ketentuan", string>> = {}): IsianForm[] {
  return [
    { nama: "nomorPerjanjian", label: "Nomor perjanjian", wajib: true, bawaan: b.nomor },
    { nama: "tanggalPerjanjian", label: "Tanggal perjanjian", tipe: "tanggal", wajib: true, bawaan: b.tanggal },
    {
      nama: "skema",
      label: "Cara bagi hasil",
      tipe: "pilih",
      wajib: true,
      bawaan: b.skema,
      opsi: [
        { nilai: "laba_proyek", label: "Persen dari laba proyek" },
        { nilai: "maks_modal", label: "Paling banyak persen dari modal" },
        { nilai: "tetap_tahunan", label: "Persen tetap per tahun dari modal" },
        { nilai: "lainnya", label: "Ketentuan lain" },
      ],
    },
    { nama: "persen", label: "Persen untuk investor", bawaan: b.persen, petunjuk: "Yang diterima bersih oleh investor, contoh 12,5. Kosongkan untuk ketentuan lain." },
    { nama: "persenPekerja", label: "Persen laba untuk bonus pekerja", bawaan: b.persenPekerja, petunjuk: "Dari jatah investor, di luar persen di atas. Hanya untuk persen dari laba proyek. Kosongkan bila tidak ada." },
    {
      nama: "periode",
      label: "Dibayar",
      tipe: "pilih",
      wajib: true,
      bawaan: b.periode,
      opsi: [
        { nilai: "bulanan", label: "Setiap bulan" },
        { nilai: "triwulan", label: "Setiap tiga bulan" },
        { nilai: "semester", label: "Setiap enam bulan" },
        { nilai: "tahunan", label: "Setiap tahun" },
        { nilai: "akhir_proyek", label: "Setelah proyek selesai" },
      ],
    },
    { nama: "ketentuan", label: "Ketentuan tambahan", tipe: "panjang", bawaan: b.ketentuan, petunjuk: "Terlihat oleh investor ini." },
  ];
}
