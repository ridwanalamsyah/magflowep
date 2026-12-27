/** Versi Aplikasi Android yang sedang dibagikan. Naikkan `kode` bersamaan dengan versionCode setiap rilis. */
export const VERSI_APLIKASI = {
  kode: 419,
  nama: "3.5.79",
  catatan: "Ikon notifikasi memakai logo Magflow yang benar.",
  unduh: "/unduh/magflow-fieldops.apk",
  /** Jumlah potongan dan ukuran berkas (byte); diisi oleh `npm run pecah-apk`. */
  bagian: 2,
  ukuran: 27673399,
  /** Versi di bawah ini tidak lagi didukung server dan wajib diperbarui. */
  kodeMinimal: 0,
} as const;
