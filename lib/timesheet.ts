/** Isi timesheet hasil bacaan. Yang tidak yakin dibiarkan kosong supaya diisi orang, bukan ditebak. */
export interface BarisTimesheet {
  nama: string;
  tanggal: string;
  mulai: string;
  selesai: string;
  uraian: string;
}

export const MAKS_BARIS = 400;

const BULAN = ["jan", "feb", "mar", "apr", "mei|may", "jun", "jul", "agu|ags|aug", "sep", "okt|oct", "nov", "des|dec"].map((b) => new RegExp(`^(${b})`, "i"));
const dua = (n: number) => String(n).padStart(2, "0");

function tanggalSah(t: number, b: number, h: number): string | null {
  const tahun = t < 100 ? 2000 + t : t;
  const d = new Date(Date.UTC(tahun, b - 1, h));
  return tahun >= 2000 && tahun <= 2100 && d.getUTCMonth() === b - 1 && d.getUTCDate() === h ? `${tahun}-${dua(b)}-${dua(h)}` : null;
}

/** Tanggal pertama di sebuah baris beserta teks aslinya: 06/05/19, 6-5-2019, 2019-05-06, 6 Mei 2019. */
function cariTanggal(s: string): { iso: string; asli: string } | null {
  for (const m of s.matchAll(/(?<!\d)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/g)) {
    const iso = tanggalSah(+m[1], +m[2], +m[3]);
    if (iso) return { iso, asli: m[0] };
  }
  for (const m of s.matchAll(/(?<!\d)(\d{1,2}) ?([/.-]) ?(\d{1,2}) ?\2 ?(\d{4}|\d{2})(?!\d)/g)) {
    // Di Indonesia hari di depan; dibalik hanya bila angka kedua tidak mungkin bulan.
    const iso = tanggalSah(+m[4], +m[3], +m[1]) ?? tanggalSah(+m[4], +m[1], +m[3]);
    if (iso) return { iso, asli: m[0] };
  }
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})[ .-]*([a-z]{3,9})[ .,'-]*(\d{4}|\d{2})(?!\d)/gi)) {
    const b = BULAN.findIndex((x) => x.test(m[2])) + 1;
    const iso = b ? tanggalSah(+m[3], b, +m[1]) : null;
    if (iso) return { iso, asli: m[0] };
  }
  return null;
}

const JAM = /(?<![\d/.:-])([01]?\d|2[0-4])[:.]([0-5]\d)(?![\d/]|[.:-]\d)\s*(am|pm)?/gi;
const NAMA = /\b(person ?in ?charge|nama ?(?:karyawan|pekerja|personel)?|employee ?name|name|engineer ?name|teknisi)\s*[:;]\s*(.+)$/i;

/** Membaca teks dari HP tanpa bantuan layanan luar: satu baris berisi tanggal dan dua jam dianggap satu hari kerja. */
export function uraiTimesheet(teks: string): BarisTimesheet[] {
  const hasil: BarisTimesheet[] = [];
  let nama = "";
  for (const asli of teks.split(/\r?\n/)) {
    const b = asli.replace(/\s+/g, " ").trim();
    const n = NAMA.exec(b)?.[2]?.replace(/\b(date|tanggal|periode?|period)\b.*$/i, "").replace(/[:;.\s]+$/, "").trim();
    if (n && /[a-z]{3}/i.test(n) && !/\d{3}/.test(n)) nama = n.slice(0, 120);
    const t = cariTanggal(b);
    if (!t) continue;
    const sisa = b.replace(t.asli, " ");
    const jam = [...sisa.matchAll(JAM)];
    if (jam.length < 2) continue;
    const baca = (m: RegExpMatchArray) => `${dua(((+m[1] % 12) + (m[3]?.toLowerCase() === "pm" ? 12 : 0)) * (m[3] ? 1 : 0) + (m[3] ? 0 : +m[1] % 24))}:${m[2]}`;
    let uraian = sisa;
    for (const m of jam.slice(0, 2)) uraian = uraian.replace(m[0], " ");
    uraian = uraian.replace(/\b(senin|selasa|rabu|kamis|jum'?at|sabtu|minggu|(mon|tues|wednes|thurs|fri|satur|sun)day)\b/gi, " ").replace(/\s+/g, " ").replace(/^[\s|,;:–-]+|[\s|,;:–-]+$/g, "");
    if (hasil.length < MAKS_BARIS) hasil.push({ nama, tanggal: t.iso, mulai: baca(jam[0]), selesai: baca(jam[1]), uraian: uraian.slice(0, 500) });
  }
  return hasil;
}

const TGL = /^\d{4}-\d{2}-\d{2}$/;
const PUKUL = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Membersihkan hasil bacaan dari mana pun sebelum disimpan. */
export function rapikanBaris(v: unknown): BarisTimesheet[] {
  if (!Array.isArray(v)) return [];
  const teks = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const pukul = (x: unknown) => {
    const m = /^(\d{1,2})[:.](\d{2})/.exec(teks(x, 8));
    const s = m ? `${dua(+m[1] % 24)}:${m[2]}` : "";
    return PUKUL.test(s) ? s : "";
  };
  return v
    .slice(0, MAKS_BARIS)
    .map((r) => (r ?? {}) as Record<string, unknown>)
    .map((r) => ({ nama: teks(r.nama, 120), tanggal: teks(r.tanggal, 10), mulai: pukul(r.mulai), selesai: pukul(r.selesai), uraian: teks(r.uraian, 500) }))
    .filter((r) => TGL.test(r.tanggal) && tanggalSah(+r.tanggal.slice(0, 4), +r.tanggal.slice(5, 7), +r.tanggal.slice(8)) !== null && (r.mulai || r.selesai || r.uraian))
    .sort((a, b) => a.nama.localeCompare(b.nama) || a.tanggal.localeCompare(b.tanggal));
}

/** Lama kerja sebaris dalam jam; lewat tengah malam dihitung ke hari berikutnya. */
export function jamBaris(r: Pick<BarisTimesheet, "mulai" | "selesai">): number {
  if (!PUKUL.test(r.mulai) || !PUKUL.test(r.selesai)) return 0;
  const m = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3);
  const d = m(r.selesai) - m(r.mulai);
  return (d > 0 ? d : d < 0 ? d + 1440 : 0) / 60;
}

export interface RingkasTimesheet {
  nama: string;
  hari: number;
  jam: number;
  awal: string;
  akhir: string;
}

/** Jumlah hari dan jam per orang. */
export function ringkasTimesheet(baris: BarisTimesheet[]): RingkasTimesheet[] {
  const per = new Map<string, BarisTimesheet[]>();
  for (const b of baris) per.set(b.nama, [...(per.get(b.nama) ?? []), b]);
  return [...per].map(([nama, isi]) => {
    const kerja = isi.filter((b) => jamBaris(b) > 0);
    const tgl = isi.map((b) => b.tanggal).sort();
    return { nama: nama || "Tanpa nama", hari: new Set(kerja.map((b) => b.tanggal)).size, jam: Math.round(kerja.reduce((n, b) => n + jamBaris(b), 0) * 100) / 100, awal: tgl[0], akhir: tgl[tgl.length - 1] };
  });
}
