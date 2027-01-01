import type { KlienCloudflare } from "@/lib/cloudflare/client";
import { ALASAN_LEMBAR, hadirKerja, statusHari, type StatusHari } from "@/lib/status-hari";

export interface HariRekap {
  site: string;
  manual: boolean;
  status: StatusHari;
}

export interface RekapAbsen {
  mulai: string;
  sampai: string; // eksklusif
  tanggal: string[];
  /** Yang paling banyak dipakai pada periode ini lebih dulu. */
  site: { id: string; nama: string; kode: string; hari: number }[];
  karyawan: { id: string; nama: string; jabatan: string | null; hari: Record<string, HariRekap>; perSite: Record<string, number>; total: number; idle: number; sakit: number; absen: number }[];
  manual: { id: string; employee_id: string; site_id: string; tanggal: string; alasan: string; status: StatusHari }[];
}

/** Tanpa I, L, dan S, karena huruf itu dipakai untuk izin, libur, dan sakit. */
const HURUF = "ABCDEFGHJKMNOPQRTUVWXYZ";
const tgl = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Rekap hari hadir per karyawan per tanggal untuk satu periode payroll. Akses `sb` membatasi yang terlihat. */
export async function muatRekapAbsen(sb: KlienCloudflare, admin: KlienCloudflare, bulan: string, siteId?: string): Promise<RekapAbsen> {
  const { data: rg } = await sb.rpc("periode_payroll", { p_bulan: `${bulan}-01` }).single();
  const r = rg as { mulai: string; sampai: string } | null;
  const mulai = r?.mulai ?? `${bulan}-01`;
  const sampai = r?.sampai ?? tgl(Date.UTC(Number(bulan.slice(0, 4)), Number(bulan.slice(5, 7)), 1));
  const [{ data: absen }, { data: manual }, { data: sites }, { data: emp }] = await Promise.all([
    sb
      .from("attendance")
      .select("employee_id, site_id, waktu_server")
      .eq("jenis", "masuk")
      .eq("status", "disetujui")
      .gte("waktu_server", `${mulai}T00:00:00+07:00`)
      .lt("waktu_server", `${sampai}T00:00:00+07:00`)
      .order("waktu_server")
      .limit(20000),
    sb.from("absen_manual").select("id, employee_id, site_id, tanggal, alasan, status").gte("tanggal", mulai).lt("tanggal", sampai).order("tanggal").limit(20000),
    sb.from("sites").select("id, nama").order("nama"),
    admin.from("employees").select("id, nama, jabatan, aktif").eq("jenis", "internal").order("nama"),
  ]);
  const tanggal: string[] = [];
  for (let t = Date.parse(`${mulai}T00:00:00Z`); t < Date.parse(`${sampai}T00:00:00Z`); t += 86_400_000) tanggal.push(tgl(t));
  const peta = new Map<string, Record<string, HariRekap>>();
  const lokal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(iso));
  for (const a of absen ?? []) {
    const h = peta.get(a.employee_id as string) ?? {};
    const d = lokal(a.waktu_server as string);
    if (!h[d]) h[d] = { site: a.site_id as string, manual: false, status: "H" };
    peta.set(a.employee_id as string, h);
  }
  for (const m of manual ?? []) {
    const h = peta.get(m.employee_id as string) ?? {};
    if (!h[m.tanggal as string]) h[m.tanggal as string] = { site: m.site_id as string, manual: m.alasan !== ALASAN_LEMBAR, status: statusHari(m.status) };
    peta.set(m.employee_id as string, h);
  }
  const ramai = new Map<string, number>();
  for (const h of peta.values()) for (const v of Object.values(h)) ramai.set(v.site, (ramai.get(v.site) ?? 0) + 1);
  const site = (sites ?? [])
    .map((s) => ({ id: s.id as string, nama: s.nama as string, hari: ramai.get(s.id as string) ?? 0 }))
    .sort((a, b) => b.hari - a.hari || a.nama.localeCompare(b.nama))
    .map((s, i) => ({ ...s, kode: HURUF[i % HURUF.length] }));
  // Yang sudah nonaktif tetap tampil di bulan ia masih bekerja.
  const karyawan = (emp ?? [])
    .filter((e) => e.aktif || peta.has(e.id as string))
    .map((e) => {
      const semua = peta.get(e.id as string) ?? {};
      const hari = Object.fromEntries(Object.entries(semua).filter(([, v]) => !siteId || v.site === siteId));
      const perSite: Record<string, number> = {};
      const semuaHari = Object.values(hari);
      const jumlah = (f: (s: StatusHari) => boolean) => semuaHari.filter((v) => f(v.status)).length;
      for (const v of semuaHari) if (hadirKerja(v.status)) perSite[v.site] = (perSite[v.site] ?? 0) + 1;
      return { id: e.id as string, nama: e.nama as string, jabatan: (e.jabatan as string) ?? null, hari, perSite, total: jumlah(hadirKerja), idle: jumlah((s) => s === "IT"), sakit: jumlah((s) => s === "S"), absen: jumlah((s) => s === "I" || s === "A") };
    })
    .filter((k) => !siteId || Object.keys(k.hari).length > 0);
  return { mulai, sampai, tanggal, site, karyawan, manual: (manual ?? []) as RekapAbsen["manual"] };
}
