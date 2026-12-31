/** Membaca titik lokasi dari tautan peta atau tulisan yang ditempel, dan menebak zona waktunya. Tanpa akses jaringan supaya mudah diuji. */

export interface TitikPeta {
  lat: number;
  lng: number;
}
export type Zona = "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura";
export const NAMA_ZONA: Record<Zona, string> = { "Asia/Jakarta": "WIB", "Asia/Makassar": "WITA", "Asia/Jayapura": "WIT" };

export const diIndonesia = (t: TitikPeta) => t.lat >= -11 && t.lat <= 6.5 && t.lng >= 94 && t.lng <= 141.5;

const jadiTitik = (a: string, b: string): TitikPeta | null => {
  const t = { lat: Number(a), lng: Number(b) };
  return Number.isFinite(t.lat) && Number.isFinite(t.lng) && diIndonesia(t) ? t : null;
};

const ANGKA = "(-?\\d{1,3}\\.\\d+)";
/** Urutan penting: titik tempat (!3d!4d) lebih tepat daripada pusat layar (@). */
const POLA = [
  new RegExp(`!3d${ANGKA}!4d${ANGKA}`),
  new RegExp(`[?&](?:q|query|ll|sll|destination|daddr|center|markers)=(?:loc:)?${ANGKA}\\s*,\\s*\\+?${ANGKA}`),
  new RegExp(`/(?:search|place|dir)/${ANGKA}\\s*,\\s*\\+?${ANGKA}`),
  new RegExp(`@${ANGKA},${ANGKA}`),
  new RegExp(`geo:${ANGKA},${ANGKA}`),
];

/** Titik dari tautan peta atau tulisan "-6.3051, 107.1524". Null bila tidak ada titiknya. */
export function bacaTitik(teks: string): TitikPeta | null {
  let t = teks.trim();
  try {
    t = decodeURIComponent(t);
  } catch {
    // Tanda persen yang bukan penyandian dibiarkan.
  }
  for (const p of POLA) {
    const m = p.exec(t);
    const h = m && jadiTitik(m[1], m[2]);
    if (h) return h;
  }
  const m = /^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(t);
  if (m) return jadiTitik(m[1], m[2]);
  // Bentuk derajat dari Google Maps: 6°18'18.4"S 107°09'08.6"E
  const d = /(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]\s*([NSUL])[\s,]+(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]\s*([EWTB])/i.exec(t);
  if (!d) return null;
  const nilai = (a: string, b: string, c: string) => Number(a) + Number(b) / 60 + Number(c) / 3600;
  const selatan = /[S]/i.test(d[4]);
  return jadiTitik(String((selatan ? -1 : 1) * nilai(d[1], d[2], d[3])), String(nilai(d[5], d[6], d[7])));
}

/** Tautan pertama di dalam tulisan yang ditempel (pesan WhatsApp sering berisi nama tempat dan tautan). */
export const ambilTautan = (teks: string): string | null => /https?:\/\/[^\s<>"]+/i.exec(teks)?.[0] ?? null;

/** Hanya layanan peta Google yang boleh dibuka server. */
export function tautanGoogle(teks: string): URL | null {
  try {
    const u = new URL(teks);
    const h = u.hostname.toLowerCase();
    const cocok = h === "maps.app.goo.gl" || h === "goo.gl" || /^(www\.|maps\.)?google\.(com|co\.id)$/.test(h);
    return u.protocol === "https:" && !u.port && !u.username && cocok ? u : null;
  } catch {
    return null;
  }
}

/** Nama tempat di tautan yang tidak membawa titik, untuk dicari sebagai alamat. */
export function namaDariTautan(u: URL): string | null {
  const mentah = /\/maps\/(?:place|search)\/([^/@]+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("q") ?? u.searchParams.get("query");
  if (!mentah) return null;
  try {
    return decodeURIComponent(mentah.replace(/\+/g, " ")).trim() || null;
  } catch {
    return null;
  }
}

/** Bagian alamat yang makin umum: "Gardu Induk Cikarang" menjadi "Induk Cikarang", lalu "Cikarang". */
export function daerahDari(q: string): string[] {
  const potong = q.split(",").map((x) => x.trim()).filter(Boolean);
  const kata = potong.at(-1)!.split(/\s+/);
  const calon = potong.length > 1 ? [potong.slice(1).join(", "), potong.at(-1)!] : [kata.slice(-2).join(" "), kata.at(-1)!];
  return [...new Set(calon)].filter((x) => x !== q.trim() && /[a-z]{4,}/i.test(x));
}

/**
 * Zona waktu dari titik. Batasnya mengikuti batas provinsi secara garis besar: WITA mulai dari Bali, Kalimantan
 * Selatan, dan Kalimantan Timur; WIT mulai dari Maluku. Bisa diganti di form bila lokasinya tepat di perbatasan.
 */
export function zonaDariTitik({ lat, lng }: TitikPeta): Zona {
  if (lng >= 127.2 || (lng >= 125.7 && lat < 3 && lat > -8.4) || (lng >= 124.2 && lat < -1.5 && lat > -2.7)) return "Asia/Jayapura";
  if (lng >= 115.9) return "Asia/Makassar";
  // Selat Bali: Ketapang di 114,40 dan Gilimanuk di 114,44.
  if (lat < -7.5) return lng >= 114.42 ? "Asia/Makassar" : "Asia/Jakarta";
  // Madura dan kepulauannya ikut Jawa Timur.
  if (lat < -5) return "Asia/Jakarta";
  // Kalimantan: Selatan ada di tenggara, Timur dan Utara di timur laut, sisanya WIB.
  if (lat < -1.3) return lng >= (lat < -2.9 ? 114.42 : lat < -2.3 ? 114.95 : 115.3) ? "Asia/Makassar" : "Asia/Jakarta";
  return lng >= (lat > 0.8 ? 114 : 115) ? "Asia/Makassar" : "Asia/Jakarta";
}

export const tautanPeta = (t: TitikPeta) => `https://www.google.com/maps?q=${t.lat},${t.lng}`;

/** Kode proyek berikutnya: awalan dan tahun yang paling baru dipakai, nomornya ditambah satu. */
export function kodeProyekBerikut(kode: string[], tahun: number): string {
  const awalan = kode.map((k) => /^([A-Z]+)-\d{4}-\d+$/.exec(k)?.[1]).filter(Boolean).at(-1) ?? "MEP";
  const nomor = kode.map((k) => new RegExp(`^${awalan}-${tahun}-(\\d+)$`).exec(k)).map((m) => (m ? Number(m[1]) : 0));
  return `${awalan}-${tahun}-${String(Math.max(0, ...nomor) + 1).padStart(3, "0")}`;
}
