/** Versi Aplikasi Android yang sedang dibagikan. Naikkan `kode` bersamaan dengan versionCode setiap rilis. */
export const VERSI_APLIKASI = {
  kode: 422,
  nama: "3.5.82",
  catatan: "Notifikasi muncul lebih cepat, timesheet dan laporan uji cukup dipindai.",
  unduh: "/unduh/magflow-fieldops.apk",
  /** Jumlah potongan dan ukuran berkas (byte); diisi oleh `npm run pecah-apk`. */
  bagian: 2,
  ukuran: 27699423,
  /** Versi di bawah ini tidak lagi didukung server dan wajib diperbarui. */
  kodeMinimal: 0,
} as const;
