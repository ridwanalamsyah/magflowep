import type { KlienCloudflare } from "@/lib/cloudflare/client";
import { GalatApi, type Konteks } from "@/lib/server/konteks";
import { ALASAN_LEMBAR, hadirKerja, statusHari, type StatusHari } from "@/lib/status-hari";

/** Penanda lembur yang diketik di lembar absen, supaya mengisi ulang hari yang sama mengganti, bukan menambah. */
const ALASAN_LEMBUR = "Lembur dari lembar absen";

const rentangHari = (tanggal: string) => [new Date(`${tanggal}T00:00:00+07:00`).toISOString(), new Date(Date.parse(`${tanggal}T00:00:00+07:00`) + 86_400_000).toISOString()] as const;

export interface BarisLembar {
  id: string;
  nama: string;
  jabatan: string | null;
  status: StatusHari | null;
  jam: number;
  /** Alasan baris ini tidak bisa diubah di sini, mis. sudah absen lewat aplikasi. */
  kunci: string | null;
  /** Lembur dari pengajuan aplikasi; diputuskan di halaman pengajuan. */
  lemburLain: boolean;
}

export async function muatLembar(admin: KlienCloudflare, siteId: string, tanggal: string): Promise<BarisLembar[]> {
  const [dari, sampai] = rentangHari(tanggal);
  const [{ data: tugas }, { data: manual }, { data: absen }, { data: lembur }, { data: emp }, { data: sites }] = await Promise.all([
    admin.from("assignments").select("employee_id").eq("site_id", siteId).lte("tanggal_mulai", tanggal).or(`tanggal_selesai.is.null,tanggal_selesai.gte.${tanggal}`),
    admin.from("absen_manual").select("employee_id, site_id, status").eq("tanggal", tanggal),
    admin.from("attendance").select("employee_id, site_id, mesin_id").eq("jenis", "masuk").eq("status", "disetujui").gte("waktu_server", dari).lt("waktu_server", sampai),
    admin.from("requests").select("employee_id, jam, alasan, status").eq("jenis", "lembur").in("status", ["menunggu", "disetujui"]).gte("mulai", dari).lt("mulai", sampai),
    admin.from("employees").select("id, nama, jabatan, aktif").eq("jenis", "internal").order("nama"),
    admin.from("sites").select("id, nama"),
  ]);
  const namaSite = new Map((sites ?? []).map((s) => [s.id as string, s.nama as string]));
  const isiManual = new Map((manual ?? []).map((m) => [m.employee_id as string, m]));
  const hadir = new Map((absen ?? []).map((a) => [a.employee_id as string, a]));
  const ikut = new Set([...(tugas ?? []).map((t) => t.employee_id as string), ...(manual ?? []).filter((m) => m.site_id === siteId).map((m) => m.employee_id as string)]);
  return (emp ?? [])
    .filter((e) => ikut.has(e.id as string) && (e.aktif || isiManual.has(e.id as string)))
    .map((e) => {
      const id = e.id as string;
      const m = isiManual.get(id);
      const a = hadir.get(id);
      const l = (lembur ?? []).filter((x) => x.employee_id === id);
      const punyaLembar = l.find((x) => x.alasan === ALASAN_LEMBUR);
      return {
        id,
        nama: e.nama as string,
        jabatan: (e.jabatan as string) ?? null,
        status: a ? "H" : m ? statusHari(m.status) : null,
        jam: Number(punyaLembar?.jam ?? l[0]?.jam ?? 0),
        kunci: a
          ? `Sudah absen ${a.mesin_id ? "sidik jari" : "lewat aplikasi"}${a.site_id !== siteId ? ` di ${namaSite.get(a.site_id as string) ?? "lokasi lain"}` : ""}`
          : m && m.site_id !== siteId
            ? `Sudah tercatat di ${namaSite.get(m.site_id as string) ?? "lokasi lain"}`
            : null,
        lemburLain: l.length > 0 && !punyaLembar,
      };
    });
}

export async function simpanLembarAbsen(ctx: Konteks, d: { siteId: string; tanggal: string; orang: { employeeId: string; status: StatusHari; jam: number }[] }) {
  const { data: kunci } = await ctx.admin.from("payroll_periods").select("bulan").eq("status", "dikunci").lte("mulai", d.tanggal).gt("sampai", d.tanggal).limit(1);
  if (kunci?.length) throw new GalatApi(409, "Gaji bulan ini sudah dikunci, jadi absennya tidak bisa diubah.", "periode_dikunci");
  const hariIni = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  if (d.tanggal > hariIni) throw new GalatApi(422, "Tanggalnya belum terjadi.", "data_tidak_valid");
  const daftar = new Map((await muatLembar(ctx.admin, d.siteId, d.tanggal)).map((b) => [b.id, b]));
  const sah = d.orang.filter((o) => daftar.has(o.employeeId));
  if (sah.length !== d.orang.length) throw new GalatApi(409, "Daftar orangnya sudah berubah. Muat ulang halaman ini.", "data_berubah");
  const direktur = ctx.peran.some((p) => p.role === "direktur");
  if (!direktur && sah.some((o) => o.employeeId === ctx.pegawai.id)) throw new GalatApi(403, "Absen Anda sendiri diisi orang lain.", "tanpa_hak");

  const isi = sah.filter((o) => !daftar.get(o.employeeId)!.kunci);
  if (isi.length) {
    const { error } = await ctx.admin.from("absen_manual").upsert(
      isi.map((o) => ({ employee_id: o.employeeId, site_id: d.siteId, tanggal: d.tanggal, status: o.status, alasan: ALASAN_LEMBAR, dibuat_oleh: ctx.pegawai.id })),
      { onConflict: "employee_id,tanggal" },
    );
    if (error) throw new GalatApi(500, "Absen gagal disimpan. Coba lagi.", "gagal_simpan");
  }
  const [dari, sampai] = rentangHari(d.tanggal);
  // Lembur dari pengajuan aplikasi tidak disentuh; yang diketik di lembar ini diganti dengan angka terbaru.
  const lembur = sah.filter((o) => !daftar.get(o.employeeId)!.lemburLain);
  const berubah = lembur.filter((o) => daftar.get(o.employeeId)!.jam !== (hadirKerja(o.status) ? o.jam : 0));
  if (berubah.length) {
    await ctx.admin.from("requests").delete().eq("jenis", "lembur").eq("alasan", ALASAN_LEMBUR).gte("mulai", dari).lt("mulai", sampai).in("employee_id", berubah.map((o) => o.employeeId));
    const baru = berubah.filter((o) => hadirKerja(o.status) && o.jam > 0);
    if (baru.length) {
      const { error } = await ctx.admin.from("requests").insert(
        baru.map((o) => ({ employee_id: o.employeeId, jenis: "lembur", mulai: `${d.tanggal}T17:00:00+07:00`, selesai: new Date(Date.parse(`${d.tanggal}T17:00:00+07:00`) + o.jam * 3_600_000).toISOString(), jam: o.jam, alasan: ALASAN_LEMBUR, status: "disetujui", penyetuju_id: ctx.pegawai.id })),
      );
      if (error) throw new GalatApi(500, "Absen tersimpan, tetapi jam lemburnya belum. Simpan sekali lagi.", "gagal_simpan");
    }
  }
  return { jumlah: isi.length };
}
