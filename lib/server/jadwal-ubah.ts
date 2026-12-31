import { formatTanggalPendek } from "@/lib/format";
import { bertumpuk } from "@/lib/penugasan";
import type { Peran } from "@/lib/peran";
import { kabari, penyetujuUntuk } from "@/lib/server/aksi-hp";
import { galatDb, GalatApi, punyaPeran, type Konteks } from "@/lib/server/konteks";

/** Peran yang perubahan jadwalnya langsung berlaku dan yang boleh memutuskan pengajuan timnya. */
export const PENGATUR_JADWAL: Peran[] = ["site_lead", "pm", "hr", "direktur"];

export interface UsulJadwal {
  employeeIds?: string[];
  siteId?: string;
  jenis: "pindah" | "jam" | "libur";
  mulai: string;
  selesai: string;
  siteTujuanId?: string;
  jamMasuk?: string;
  jamPulang?: string;
  alasan: string;
}
type Baris = Record<string, unknown>;

export const rentangKalimat = (mulai: string, selesai: string) => (mulai === selesai ? formatTanggalPendek(mulai) : `${formatTanggalPendek(mulai)} sampai ${formatTanggalPendek(selesai)}`);

export const kalimatJadwal = (r: Baris, namaSite?: string) =>
  `${r.jenis === "pindah" ? `Pindah ke ${namaSite ?? "lokasi lain"}` : r.jenis === "jam" ? `Jam kerja ${String(r.jam_masuk).replace(":", ".")} sampai ${String(r.jam_pulang).replace(":", ".")}` : "Libur"}, ${rentangKalimat(String(r.mulai), String(r.selesai))}`;

async function namaSite(ctx: Konteks, id: unknown): Promise<{ nama: string; project_id: string } | null> {
  if (!id) return null;
  const { data } = await ctx.admin.from("sites").select("nama, project_id").eq("id", id as string).maybeSingle();
  return (data as { nama: string; project_id: string } | null) ?? null;
}

/** Penugasan sementara di lokasi tujuan. Penugasan lama dibiarkan, jadi orangnya otomatis kembali setelah tanggal selesai. */
async function pindahkan(ctx: Konteks, r: { employee_id: string; site_tujuan_id: string; mulai: string; selesai: string }): Promise<string | null> {
  const { data } = await ctx.admin.from("assignments").select("id, tanggal_mulai, tanggal_selesai").eq("employee_id", r.employee_id).eq("site_id", r.site_tujuan_id);
  const ada = (data ?? []).filter((a) => bertumpuk(r, { mulai: String(a.tanggal_mulai), selesai: (a.tanggal_selesai as string | null) ?? null }));
  // Sudah bertugas di sana selama tanggal itu: tidak perlu penugasan kedua.
  if (ada.some((a) => String(a.tanggal_mulai) <= r.mulai && (!a.tanggal_selesai || String(a.tanggal_selesai) >= r.selesai))) return null;
  if (ada.length) throw new GalatApi(409, "Sebagian tanggal itu sudah ditugaskan di lokasi tujuan. Pilih tanggal lain.", "duplikat");
  const { data: baru, error } = await ctx.admin.from("assignments").insert({ employee_id: r.employee_id, site_id: r.site_tujuan_id, tanggal_mulai: r.mulai, tanggal_selesai: r.selesai }).select("id").single();
  if (error || !baru) galatDb(error, "Penugasan sementara gagal disimpan.");
  return baru!.id as string;
}

/** Perubahan jadwal dari aplikasi atau panel. Yang diajukan site lead, PM, HR, atau direktur langsung berlaku. */
export async function ajukanJadwal(ctx: Konteks, d: UsulJadwal): Promise<{ ids: string[]; status: "menunggu" | "disetujui" }> {
  const orang = [...new Set(d.employeeIds?.length ? d.employeeIds : [ctx.pegawai.id])];
  const asal = await namaSite(ctx, d.siteId);
  if (d.siteId && !asal) throw new GalatApi(404, "Lokasi tidak ditemukan.", "tidak_ada");
  const mengatur = punyaPeran(ctx, PENGATUR_JADWAL, asal?.project_id ?? null);
  const untukLain = orang.some((id) => id !== ctx.pegawai.id);
  if (untukLain && !mengatur) throw new GalatApi(403, "Anda hanya bisa mengajukan perubahan jadwal sendiri.", "tanpa_hak");
  if (d.siteId) {
    const { data } = await ctx.admin.from("assignments").select("employee_id").eq("site_id", d.siteId).in("employee_id", orang);
    const ada = new Set((data ?? []).map((a) => a.employee_id as string));
    if (orang.some((id) => !ada.has(id))) throw new GalatApi(422, "Ada orang yang tidak bertugas di lokasi ini.", "data_tidak_valid");
  }
  let tujuan: { nama: string; project_id: string } | null = null;
  if (d.jenis === "pindah") {
    tujuan = await namaSite(ctx, d.siteTujuanId);
    if (!tujuan) throw new GalatApi(422, "Pilih lokasi tujuan.", "isian_tidak_lengkap");
    if (d.siteTujuanId === d.siteId) throw new GalatApi(422, "Lokasi tujuan sama dengan lokasi sekarang.", "data_tidak_valid");
  }
  const dasar = {
    site_id: d.siteId ?? null,
    jenis: d.jenis,
    mulai: d.mulai,
    selesai: d.selesai,
    site_tujuan_id: d.jenis === "pindah" ? d.siteTujuanId! : null,
    jam_masuk: d.jenis === "jam" ? d.jamMasuk! : null,
    jam_pulang: d.jenis === "jam" ? d.jamPulang! : null,
    alasan: d.alasan,
    diajukan_oleh: ctx.pegawai.id,
  };
  const status = mengatur ? ("disetujui" as const) : ("menunggu" as const);
  const { data: kembar } = await ctx.admin.from("jadwal_ubah").select("employee_id, mulai, selesai").in("employee_id", orang).in("status", ["menunggu", "disetujui"]).eq("jenis", d.jenis).gte("selesai", d.mulai).lte("mulai", d.selesai);
  if (kembar?.length) throw new GalatApi(409, "Sudah ada perubahan yang sama pada tanggal itu. Batalkan yang lama dulu.", "duplikat");
  const ids: string[] = [];
  for (const id of orang) {
    const tugas = mengatur && d.jenis === "pindah" ? await pindahkan(ctx, { employee_id: id, site_tujuan_id: d.siteTujuanId!, mulai: d.mulai, selesai: d.selesai }) : null;
    const { data, error } = await ctx.admin.from("jadwal_ubah").insert({ ...dasar, employee_id: id, status, assignment_id: tugas, penyetuju_id: mengatur ? ctx.pegawai.id : null }).select("id").single();
    if (error || !data) galatDb(error, "Perubahan jadwal gagal disimpan.");
    ids.push(data!.id as string);
  }
  const isi = kalimatJadwal(dasar, tujuan?.nama);
  if (mengatur) {
    await kabari(ctx, orang, "tugas", "Jadwal Anda berubah", `${isi}. ${d.alasan}`);
    await kabari(ctx, (await penyetujuUntuk(ctx, asal?.project_id ?? null, ["pm"])).filter((x) => !orang.includes(x)), "tugas", "Perubahan jadwal", `${ctx.pegawai.nama} mengubah jadwal ${orang.length === 1 && orang[0] === ctx.pegawai.id ? "sendiri" : `${orang.length} orang`}: ${isi}.`, "/kantor/tim?tab=pengajuan");
  } else {
    await kabari(ctx, await penyetujuUntuk(ctx, asal?.project_id ?? null, ["site_lead", "pm"]), "persetujuan", "Perubahan jadwal", `${ctx.pegawai.nama}: ${isi}. ${d.alasan}`, "/kantor");
  }
  return { ids, status };
}

async function ambil(ctx: Konteks, id: string): Promise<Baris> {
  const { data } = await ctx.admin.from("jadwal_ubah").select("*").eq("id", id).maybeSingle();
  if (!data) throw new GalatApi(404, "Perubahan jadwal tidak ditemukan.", "tidak_ada");
  return data as Baris;
}

async function wajibMengatur(ctx: Konteks, r: Baris) {
  const asal = (await namaSite(ctx, r.site_id)) ?? (await namaSite(ctx, r.site_tujuan_id));
  if (!punyaPeran(ctx, PENGATUR_JADWAL, asal?.project_id ?? null)) throw new GalatApi(403, "Anda tidak punya hak untuk tindakan ini.", "tanpa_hak");
}

export async function putuskanJadwal(ctx: Konteks, d: { id: string; keputusan: "disetujui" | "ditolak"; catatan?: string }) {
  const r = await ambil(ctx, d.id);
  await wajibMengatur(ctx, r);
  if (r.employee_id === ctx.pegawai.id && !punyaPeran(ctx, ["direktur"])) throw new GalatApi(403, "Pengajuan Anda sendiri diputuskan oleh atasan lain.", "tanpa_hak");
  const { data, error } = await ctx.admin.from("jadwal_ubah").update({ status: d.keputusan, penyetuju_id: ctx.pegawai.id }).eq("id", d.id).eq("status", "menunggu").select("id");
  if (error) galatDb(error, "Keputusan gagal disimpan.");
  if (!data?.length) throw new GalatApi(409, "Sudah diputuskan.", "sudah_diputuskan");
  if (d.keputusan === "disetujui" && r.jenis === "pindah") {
    try {
      const tugas = await pindahkan(ctx, { employee_id: r.employee_id as string, site_tujuan_id: r.site_tujuan_id as string, mulai: String(r.mulai), selesai: String(r.selesai) });
      if (tugas) await ctx.admin.from("jadwal_ubah").update({ assignment_id: tugas }).eq("id", d.id);
    } catch (e) {
      // Penugasan tidak jadi, jadi keputusannya pun belum berlaku.
      await ctx.admin.from("jadwal_ubah").update({ status: "menunggu", penyetuju_id: null }).eq("id", d.id);
      throw e;
    }
  }
  await ctx.admin.from("approvals").insert({ objek: "jadwal_ubah", objek_id: d.id, penyetuju_id: ctx.pegawai.id, keputusan: d.keputusan, catatan: d.catatan ?? null });
  const tujuan = await namaSite(ctx, r.site_tujuan_id);
  await kabari(ctx, [r.employee_id as string], "tugas", `Perubahan jadwal ${d.keputusan}`, `${kalimatJadwal(r, tujuan?.nama)}.${d.catatan ? ` ${d.catatan}` : ""}`);
  return { id: d.id };
}

/** Pemohon membatalkan yang belum diputuskan; yang sudah berlaku dibatalkan oleh pengatur jadwal. */
export async function batalkanJadwal(ctx: Konteks, id: string) {
  const r = await ambil(ctx, id);
  if (!(r.status === "menunggu" && r.diajukan_oleh === ctx.pegawai.id)) await wajibMengatur(ctx, r);
  const { data } = await ctx.admin.from("jadwal_ubah").update({ status: "dibatalkan" }).eq("id", id).in("status", ["menunggu", "disetujui"]).select("id");
  if (!data?.length) throw new GalatApi(409, "Perubahan ini sudah tidak berlaku.", "sudah_diputuskan");
  if (r.assignment_id) {
    const hari = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
    // Yang sudah berjalan diakhiri hari ini supaya absennya tetap punya penugasan.
    if (String(r.mulai) > hari) await ctx.admin.from("assignments").delete().eq("id", r.assignment_id as string);
    else if (String(r.selesai) > hari) await ctx.admin.from("assignments").update({ tanggal_selesai: hari }).eq("id", r.assignment_id as string);
  }
  if (r.status === "disetujui") await kabari(ctx, [r.employee_id as string], "tugas", "Perubahan jadwal dibatalkan", `${kalimatJadwal(r, (await namaSite(ctx, r.site_tujuan_id))?.nama)} dibatalkan. Jadwal kembali seperti semula.`);
  return { id };
}
