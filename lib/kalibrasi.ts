/** Alat yang tanggal kalibrasinya belum diketahui disimpan dengan tanggal ini, sehingga tetap dihitung lewat kalibrasi dan tidak bisa dipinjam. */
export const KALIBRASI_BELUM = "1900-01-01";
export const kalibrasiTerisi = (t: unknown) => (t && String(t).slice(0, 10) !== KALIBRASI_BELUM ? String(t) : null);
