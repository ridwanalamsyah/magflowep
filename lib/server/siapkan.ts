import { rapikanHp } from "@/lib/nomor-hp";
import { tanggalLokal } from "@/lib/salat";
import { galatDb, GalatApi, wajibPeran, type Konteks } from "@/lib/server/konteks";
import { kodeProyekBerikut, zonaDariTitik } from "@/lib/tempat";

export interface OrangBaru {
  nama: string;
  noHp: string;
  jabatan?: string;
  statusKontrak: "tetap" | "pkwt" | "harian" | "eksternal";
  peran: "teknisi" | "site_lead" | "hse" | "pm";
  /** Diisi berarti akun aplikasinya langsung dibuat. */
  sandi?: string;
}

export interface ProyekBaru {
  kode?: string;
  nama: string;
  klien: string;
  nilaiKontrak: number;
  modalDisetor?: number | null;
  mulai?: string;
  selesai?: string;
  lat?: number;
  lng?: number;
  radius: number;
  orang?: OrangBaru[];
}

const audit = (ctx: Konteks, aksi: string, tabel: string, data: Record<string, unknown>) => ctx.admin.from("audit_log").insert({ aktor_id: ctx.pegawai.id, aksi, tabel, data_baru: data });

/** Yang sudah dibuat dalam satu permintaan, supaya bisa dibatalkan utuh bila satu bagian gagal. */
class Batal {
  private langkah: (() => PromiseLike<unknown>)[] = [];
  catat(f: () => PromiseLike<unknown>) {
    this.langkah.unshift(f);
  }
  async jalankan() {
    for (const f of this.langkah) await Promise.resolve(f()).catch((e) => console.error("[siapkan] batal", e));
  }
}

/** Data, akun aplikasi, peran, dan penugasan orang baru sekaligus. */
async function buatOrang(ctx: Konteks, batal: Batal, orang: OrangBaru[], tempat: { siteId: string; projectId: string; mulai: string } | null) {
  const nomor = orang.map((o) => rapikanHp(o.noHp));
  const kembar = nomor.findIndex((n, i) => nomor.indexOf(n) !== i);
  if (kembar >= 0) throw new GalatApi(422, `Nomor HP ${orang[kembar].nama} sama dengan ${orang[nomor.indexOf(nomor[kembar])].nama}.`, "duplikat");
  const { data: ada } = await ctx.admin.from("employees").select("nama, no_hp").in("no_hp", nomor);
  if (ada?.length) throw new GalatApi(409, `Nomor HP ini sudah dipakai ${ada[0].nama}.`, "duplikat");
  const hasil: { id: string; nama: string; noHp: string }[] = [];
  for (const [i, o] of orang.entries()) {
    const { data: e, error } = await ctx.admin
      .from("employees")
      .insert({ jenis: "internal", nama: o.nama, no_hp: nomor[i], jabatan: o.jabatan || null, status_kontrak: o.statusKontrak, sisa_cuti: 12 })
      .select("id")
      .single();
    if (error || !e) galatDb(error, `Data ${o.nama} gagal disimpan.`);
    const id = e.id as string;
    batal.catat(() => ctx.admin.from("employees").delete().eq("id", id));
    if (o.sandi) {
      const { data, error: ea } = await ctx.admin.auth.admin.createUser({
        email: `${nomor[i].replace(/\D/g, "")}@pegawai.magflow.co.id`, password: o.sandi, email_confirm: true, user_metadata: { nama: o.nama, employee_id: id },
      });
      if (ea || !data.user) throw new GalatApi(409, `Akun ${o.nama} gagal dibuat: nomornya sudah dipakai akun lain.`, "duplikat");
      const uid = data.user.id;
      batal.catat(() => ctx.admin.from("auth_users").delete().eq("id", uid));
      await ctx.admin.from("employees").update({ auth_user_id: uid }).eq("id", id);
    }
    // HSE bertugas di semua proyek; site lead dan teknisi per proyek.
    if (tempat || o.peran === "hse") {
      const { error: ep } = await ctx.admin.from("user_roles").insert({ employee_id: id, role: o.peran, project_id: o.peran === "hse" ? null : tempat!.projectId });
      if (ep) galatDb(ep, `Peran ${o.nama} gagal disimpan.`);
    }
    if (tempat) {
      const { error: et } = await ctx.admin.from("assignments").insert({ employee_id: id, site_id: tempat.siteId, tanggal_mulai: tempat.mulai });
      if (et) galatDb(et, `Penugasan ${o.nama} gagal disimpan.`);
    }
    hasil.push({ id, nama: o.nama, noHp: nomor[i] });
  }
  return hasil;
}

export async function tambahOrang(ctx: Konteks, d: { siteId?: string | null; orang: OrangBaru[] }) {
  wajibPeran(ctx, ["hr", "direktur"]);
  let tempat: { siteId: string; projectId: string; mulai: string } | null = null;
  if (d.siteId) {
    const { data } = await ctx.admin.from("sites").select("id, project_id, zona_waktu").eq("id", d.siteId).maybeSingle();
    if (!data) throw new GalatApi(404, "Lokasi yang dipilih tidak ditemukan.", "tidak_ada");
    tempat = { siteId: data.id as string, projectId: data.project_id as string, mulai: tanggalLokal((data.zona_waktu as string) ?? "Asia/Jakarta") };
  }
  const batal = new Batal();
  try {
    const orang = await buatOrang(ctx, batal, d.orang, tempat);
    for (const o of orang) await audit(ctx, "KARYAWAN_TAMBAH", "employees", { id: o.id, nama: o.nama, jenis: "internal" });
    return { id: orang[0].id, orang };
  } catch (e) {
    await batal.jalankan();
    throw e;
  }
}

/** Proyek baru; bila lokasinya diisi, tempat absen dan orangnya ikut dibuat dan proyeknya langsung berjalan. */
export async function buatProyek(ctx: Konteks, d: ProyekBaru) {
  wajibPeran(ctx, ["direktur"]);
  if (d.mulai && d.selesai && d.selesai < d.mulai) throw new GalatApi(422, "Tanggal selesai sebelum tanggal mulai.", "data_tidak_valid");
  const titik = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null;
  if (d.orang?.length && !titik) throw new GalatApi(422, "Pilih lokasi proyek dulu supaya orangnya bisa ditugaskan.", "isian_tidak_lengkap");
  const zona = titik ? zonaDariTitik(titik) : "Asia/Jakarta";
  const hari = tanggalLokal(zona);
  let kode = d.kode?.toUpperCase();
  if (!kode) {
    const { data } = await ctx.admin.from("projects").select("kode").order("created_at");
    kode = kodeProyekBerikut((data ?? []).map((x) => x.kode as string), Number(hari.slice(0, 4)));
  }
  const batal = new Batal();
  try {
    const { data: p, error } = await ctx.admin
      .from("projects")
      .insert({
        kode, nama: d.nama, klien: d.klien, nilai_kontrak: d.nilaiKontrak, modal_disetor: d.modalDisetor || null,
        mulai: d.mulai ?? (titik ? hari : null), selesai: d.selesai ?? null, status: titik && (!d.mulai || d.mulai <= hari) ? "berjalan" : "rencana",
      })
      .select("id, kode")
      .single();
    if (error || !p) galatDb(error, "Proyek gagal dibuat.");
    const projectId = p.id as string;
    batal.catat(() => ctx.admin.from("projects").delete().eq("id", projectId));
    let siteId: string | null = null;
    let orang: { id: string; nama: string; noHp: string }[] = [];
    if (titik) {
      const { data: s, error: es } = await ctx.admin.from("sites").insert({ project_id: projectId, nama: d.nama.slice(0, 160), ...titik, radius_m: d.radius, zona_waktu: zona }).select("id").single();
      if (es || !s) galatDb(es, "Lokasi gagal dibuat.");
      const id = (siteId = s.id as string);
      batal.catat(() => ctx.admin.from("sites").delete().eq("id", id));
      if (d.orang?.length) orang = await buatOrang(ctx, batal, d.orang, { siteId: id, projectId, mulai: d.mulai && d.mulai > hari ? d.mulai : hari });
    }
    await audit(ctx, "PROYEK_BUAT", "projects", { id: projectId, kode: p.kode, siteId });
    for (const o of orang) await audit(ctx, "KARYAWAN_TAMBAH", "employees", { id: o.id, nama: o.nama, jenis: "internal" });
    return { id: projectId, nomor: p.kode, siteId, orang };
  } catch (e) {
    await batal.jalankan();
    throw e;
  }
}
