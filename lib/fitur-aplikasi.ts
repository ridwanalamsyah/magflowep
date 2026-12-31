/** Fitur aplikasi HP yang boleh dimatikan dari panel. Absen, laporan harian, insiden, dan SOS selalu menyala. */
export const FITUR_APLIKASI = [
  { kelompok: "Kerja harian", isi: [
    ["lokasi_baru", "Lokasi baru", "Lapor tempat yang belum terdaftar"],
    ["pengajuan", "Pengajuan", "Izin, cuti, lembur"],
    ["jadwal", "Jadwal", "Penugasan dan jam kerja"],
    ["temuan", "Temuan", "Punch list dan hambatan"],
    ["permintaan", "Minta barang", "Material dan alat untuk lokasi"],
    ["kartu", "Kartu karyawan", "QR untuk gerbang"],
  ] },
  { kelompok: "Tim", isi: [
    ["periksa", "Periksa laporan tim", "Site lead menerima atau mengembalikan laporan di HP. Bila mati, laporan diperiksa di panel"],
    ["absen_tim", "Absen tim", "Site lead mengabsenkan timnya"],
    ["persetujuan", "Persetujuan", "Atasan memutuskan pengajuan di HP. Bila mati, diputuskan di panel"],
    ["timesheet", "Timesheet", "Foto atau PDF timesheet klien"],
  ] },
  { kelompok: "Keselamatan", isi: [
    ["fit", "Siap kerja", "Cek kondisi badan sebelum bekerja"],
    ["izin_kerja", "Izin kerja", "Pasang dan cabut gembok"],
    ["inspeksi", "Inspeksi", "Inspeksi K3, tamu, limbah B3"],
    ["padam", "Jendela padam", "Hitung mundur dan cek sebelum energize"],
  ] },
  { kelompok: "Uang dan gaji", isi: [
    ["slip", "Slip gaji", "Dibuka dengan PIN"],
    ["reimburse", "Reimburse", "Foto struk"],
    ["kasbon", "Kasbon", "Pinjaman potong gaji"],
    ["dana", "Dana lokasi", "Pengajuan dana operasional"],
  ] },
  { kelompok: "Pengujian dan serah terima", isi: [
    ["uji", "Laporan uji", "Pindai lembar hasil uji yang sudah ditandatangani"],
    ["alat", "Alat uji", "Pinjam dan kembalikan"],
    ["survei", "Survei PLTS", "Atap dan beban listrik"],
    ["bast", "BAST", "Tanda tangan di lokasi"],
  ] },
] as const;

export const KUNCI_FITUR: ReadonlySet<string> = new Set(FITUR_APLIKASI.flatMap((k) => k.isi.map((f) => f[0] as string)));

/** Isi kolom fitur_mati bisa berupa teks JSON atau daftar yang sudah terbaca. */
export function bacaFiturMati(v: unknown): string[] {
  let d = v;
  if (typeof v === "string") {
    try {
      d = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return Array.isArray(d) ? d.filter((x): x is string => typeof x === "string" && KUNCI_FITUR.has(x)) : [];
}
