import { formatTanggalPendek } from "@/lib/format";
import { hitungLemburJam, type DataAksi } from "@/lib/kontrak/hp";
import { ambilBinding } from "@/lib/cloudflare/env";
import { hitungJarakMeter } from "@/lib/lokasi";
import { tanggalLokal } from "@/lib/salat";
import { kodeProyekBerikut, zonaDariTitik } from "@/lib/tempat";
import { kabari, OFFSET } from "@/lib/server/aksi-hp";
import { galatDb, GalatApi, punyaPeran, wajibPeran, type Konteks } from "@/lib/server/konteks";
import { punyaGlobal, proyekSaya } from "@/lib/server/kantor";

/**
 * Absen di tempat yang belum dimasukkan manajemen. Orang lapangan mengisi nama tempat dan pekerjaannya, titiknya dari HP.
 * Absennya disimpan terpisah dan baru masuk ke catatan kehadiran setelah lokasinya disetujui. Bila ditolak, tidak tercatat.
 */

type Baris = Record<string, unknown>;
type Absen = DataAksi<"absen">;
type Hasil = Record<string, unknown>;

/** Laporan dari orang yang sama dalam jarak ini dianggap tempat yang sama. */
const JARAK_SAMA = 500;
/** Site yang sudah ada dalam jarak ini disarankan kepada penyetuju. */
const JARAK_SARAN = 1500;
const RADIUS_BARU = 200;

const awalHari = (tanggal: string, zona: string) => new Date(`${tanggal}T00:00:00${OFFSET[zona] ?? "+07:00"}`).getTime();

/** Absen hari itu yang masih menunggu persetujuan lokasinya. */
export async function absenTunda(ctx: Konteks, employeeId: string, tanggal: string) {
  const { data } = await ctx.admin
    .from("lokasi_baru")
    .select("id, nama, lokasi_baru_absen(jenis, tanggal, waktu_server)")
    .eq("employee_id", employeeId)
    .eq("status", "menunggu");
  return ((data ?? []) as Baris[])
    .flatMap((l) => ((l.lokasi_baru_absen as Baris[] | null) ?? []).filter((a) => a.tanggal === tanggal).map((a) => ({ lokasi_id: l.id as string, nama: l.nama as string, jenis: a.jenis as string, waktu_server: a.waktu_server as string })))
    .sort((a, b) => a.waktu_server.localeCompare(b.waktu_server));
}

/** Mencatat absen di lokasi baru, atau mengembalikan site bila tempatnya ternyata sudah terdaftar untuk orang ini. */
export async function absenLokasiBaru(ctx: Konteks, d: Absen, siteTugas: string | null): Promise<{ hasil: Hasil } | { siteId: string }> {
  const saya = ctx.pegawai.id;
  let lok: Baris | null = null;
  if (d.lokasiBaruId) {
    const { data } = await ctx.admin.from("lokasi_baru").select("*").eq("id", d.lokasiBaruId).eq("employee_id", saya).maybeSingle();
    if (!data) throw new GalatApi(404, "Lokasi ini tidak ditemukan. Muat ulang aplikasi lalu coba lagi.", "tidak_ada");
    if (data.status === "disetujui" && data.site_id) return { siteId: data.site_id as string };
    if (data.status === "ditolak") throw new GalatApi(409, `Lokasi ${data.nama} tidak disetujui${data.catatan ? `: ${data.catatan}` : ""}. Hubungi kantor.`, "lokasi_ditolak");
    lok = data;
  } else {
    if (siteTugas) return { siteId: siteTugas };
    const { data } = await ctx.admin.from("lokasi_baru").select("*").eq("employee_id", saya).eq("status", "menunggu");
    lok = ((data ?? []) as Baris[]).find((l) => hitungJarakMeter(Number(l.lat), Number(l.lng), d.lat, d.lng) <= JARAK_SAMA) ?? null;
  }

  if (d.jenis !== "pulang" && !d.apd.every((a) => a.ok)) throw new GalatApi(422, "APD belum lengkap. Lengkapi dulu sebelum absen.", "apd_kurang");
  if (!d.offline && d.akurasi > 100) throw new GalatApi(422, "Sinyal GPS lemah. Pindah ke tempat terbuka lalu coba lagi.", "akurasi_buruk");

  const zona = zonaDariTitik(d);
  const hari = tanggalLokal(zona, new Date(d.offline ? d.waktuHp : Date.now()));
  const [{ data: resmi }, tunda] = await Promise.all([
    ctx.admin.from("attendance").select("jenis").eq("employee_id", saya).gte("waktu_server", new Date(awalHari(hari, zona)).toISOString()),
    absenTunda(ctx, saya, hari),
  ]);
  const ada = [...((resmi ?? []) as Baris[]), ...tunda];
  if (d.jenis === "pindah" ? tunda.some((a) => a.lokasi_id === lok?.id) : ada.some((a) => a.jenis === d.jenis)) {
    throw new GalatApi(409, d.jenis === "pindah" ? "Lokasi ini sudah Anda laporkan hari ini." : `Absen ${d.jenis} hari ini sudah tercatat.`, "duplikat");
  }
  if (d.jenis !== "masuk" && !ada.length) throw new GalatApi(422, "Belum ada absen masuk hari ini.", "belum_masuk");

  const baru = !lok;
  if (!lok) {
    const { data, error } = await ctx.admin
      .from("lokasi_baru")
      .insert({ employee_id: saya, nama: d.lokasiBaru!.nama, klien: d.lokasiBaru!.klien || null, pekerjaan: d.lokasiBaru!.pekerjaan, lat: d.lat, lng: d.lng })
      .select("*")
      .single();
    if (error || !data) galatDb(error, "Lokasi baru gagal disimpan.");
    lok = data as Baris;
  }
  const { data: a, error } = await ctx.admin
    .from("lokasi_baru_absen")
    .insert({
      lokasi_id: lok.id, employee_id: saya, tanggal: hari, jenis: d.jenis, waktu_server: new Date().toISOString(),
      isi: { waktuHp: d.waktuHp, lat: d.lat, lng: d.lng, akurasi: d.akurasi, offline: d.offline, apd: d.apd, wajahCocok: d.wajahCocok, skorWajah: d.skorWajah, fotoPath: d.fotoPath ?? null },
    })
    .select("id, waktu_server")
    .single();
  if (error || !a) galatDb(error, "Absen gagal disimpan.");

  if (baru) {
    const { data: atasan } = await ctx.admin.from("user_roles").select("employee_id").in("role", ["pm", "hr", "direktur"]);
    await kabari(ctx, [...new Set((atasan ?? []).map((r) => r.employee_id as string))], "persetujuan", "Lokasi baru perlu disetujui", `${ctx.pegawai.nama} bekerja di ${lok.nama}: ${lok.pekerjaan}. Putuskan di panel, halaman Hari ini.`);
  }
  return { hasil: { id: a.id, status: "menunggu", lokasiBaruId: lok.id, siteNama: lok.nama, waktuServer: a.waktu_server, lemburJam: 0 } };
}

export interface LokasiMenunggu {
  id: string;
  employeeId: string;
  nama: string;
  klien: string | null;
  pekerjaan: string;
  lat: number;
  lng: number;
  waktu: string;
  absen: { jenis: string; waktu: string; wajahCocok: boolean }[];
  /** Pilihan tujuan untuk penyetuju; yang terdekat paling atas. */
  opsi: { nilai: string; label: string }[];
  bawaan?: string;
}

/** Laporan lokasi baru yang menunggu keputusan, beserta pilihan tujuannya. */
export async function muatLokasiMenunggu(ctx: Konteks): Promise<LokasiMenunggu[]> {
  const { data } = await ctx.sb
    .from("lokasi_baru")
    .select("id, employee_id, nama, klien, pekerjaan, lat, lng, created_at, lokasi_baru_absen(jenis, waktu_server, isi)")
    .eq("status", "menunggu")
    .order("created_at");
  if (!data?.length) return [];
  // HR melihat semua proyek walau juga memegang satu proyek sebagai PM.
  const pegang = punyaGlobal(ctx, ["hr", "direktur"]) ? null : proyekSaya(ctx);
  const [{ data: proyek }, { data: sites }] = await Promise.all([
    ctx.admin.from("projects").select("id, kode, nama, status").neq("status", "selesai").order("kode", { ascending: false }),
    ctx.admin.from("sites").select("id, nama, lat, lng, project_id"),
  ]);
  const boleh = ((proyek ?? []) as Baris[]).filter((p) => !pegang || pegang.includes(p.id as string));
  const namaProyek = new Map(boleh.map((p) => [p.id as string, p.nama as string]));
  return (data as Baris[]).map((l) => {
    const titik = { lat: Number(l.lat), lng: Number(l.lng) };
    const dekat = ((sites ?? []) as Baris[])
      .filter((s) => namaProyek.has(s.project_id as string))
      .map((s) => ({ s, j: hitungJarakMeter(titik.lat, titik.lng, Number(s.lat), Number(s.lng)) }))
      .filter((x) => x.j <= JARAK_SARAN)
      .sort((a, b) => a.j - b.j)
      .slice(0, 3);
    return {
      id: l.id as string,
      employeeId: l.employee_id as string,
      nama: l.nama as string,
      klien: (l.klien as string) ?? null,
      pekerjaan: l.pekerjaan as string,
      ...titik,
      waktu: l.created_at as string,
      absen: ((l.lokasi_baru_absen as Baris[] | null) ?? [])
        .map((a) => ({ jenis: a.jenis as string, waktu: a.waktu_server as string, wajahCocok: (a.isi as Baris)?.wajahCocok !== false }))
        .sort((a, b) => a.waktu.localeCompare(b.waktu)),
      opsi: [
        ...dekat.map(({ s, j }) => ({ nilai: `site:${s.id}`, label: `${s.nama}, sudah terdaftar (${Math.round(j)} m dari titiknya)` })),
        ...(punyaGlobal(ctx, ["direktur"]) ? [{ nilai: "baru", label: `Buat proyek baru: ${l.nama}` }] : []),
        ...boleh.map((p) => ({ nilai: `proyek:${p.id}`, label: `Lokasi baru di proyek ${p.nama}` })),
      ],
      ...(dekat.length ? { bawaan: `site:${dekat[0].s.id}` } : {}),
    };
  });
}

async function ambilMenunggu(ctx: Konteks, id: string): Promise<Baris> {
  const { data: l } = await ctx.admin.from("lokasi_baru").select("*").eq("id", id).maybeSingle();
  if (!l) throw new GalatApi(404, "Laporan lokasi tidak ditemukan.", "tidak_ada");
  if (l.status !== "menunggu") throw new GalatApi(409, "Lokasi ini sudah diputuskan.", "sudah_diputuskan");
  if (l.employee_id === ctx.pegawai.id && !punyaPeran(ctx, ["direktur"])) throw new GalatApi(403, "Laporan Anda sendiri diputuskan oleh atasan lain.", "tanpa_hak");
  return l as Baris;
}

/** Hanya satu orang yang bisa memutuskan: keputusan kedua tidak menemukan baris yang masih menunggu. */
async function putus(ctx: Konteks, id: string, nilai: Baris) {
  const { data } = await ctx.admin
    .from("lokasi_baru")
    .update({ ...nilai, diputuskan_oleh: ctx.pegawai.id, diputuskan_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "menunggu")
    .select("id");
  if (!data?.length) throw new GalatApi(409, "Lokasi ini sudah diputuskan.", "sudah_diputuskan");
}

const audit = (ctx: Konteks, aksi: string, data: unknown) => ctx.admin.from("audit_log").insert({ aktor_id: ctx.pegawai.id, aksi, tabel: "lokasi_baru", data_baru: data });

export async function tolakLokasiBaru(ctx: Konteks, d: { id: string; alasan: string }) {
  wajibPeran(ctx, ["pm", "hr", "direktur"]);
  const l = await ambilMenunggu(ctx, d.id);
  await putus(ctx, d.id, { status: "ditolak", catatan: d.alasan });
  await audit(ctx, "LOKASI_BARU_TOLAK", d);
  await kabari(ctx, [l.employee_id as string], "persetujuan", "Lokasi tidak disetujui", `${l.nama}: ${d.alasan}. Absen di lokasi ini tidak tercatat.`);
  return { id: d.id };
}

export async function setujuiLokasiBaru(ctx: Konteks, d: { id: string; tujuan: string; nama: string; klien?: string }) {
  wajibPeran(ctx, ["pm", "hr", "direktur"]);
  const l = await ambilMenunggu(ctx, d.id);
  // Persetujuan yang sempat terputus dilanjutkan di lokasi yang sudah dibuat, bukan membuat yang kedua.
  const [jenis, tujuanId] = l.site_id ? ["site", l.site_id as string] : d.tujuan.split(":");
  let site: Baris | null = null;
  let projectId: string;
  if (jenis === "site") {
    const { data } = await ctx.admin.from("sites").select("id, nama, project_id, lat, lng, radius_m, zona_waktu").eq("id", tujuanId).maybeSingle();
    if (!data) throw new GalatApi(404, "Lokasi yang dipilih tidak ditemukan.", "tidak_ada");
    site = data;
    projectId = data.project_id as string;
  } else if (jenis === "proyek") {
    const { data } = await ctx.admin.from("projects").select("id").eq("id", tujuanId).maybeSingle();
    if (!data) throw new GalatApi(404, "Proyek yang dipilih tidak ditemukan.", "tidak_ada");
    projectId = data.id as string;
  } else projectId = "";
  if (projectId) wajibPeran(ctx, ["pm", "hr", "direktur"], projectId);
  else wajibPeran(ctx, ["direktur"]);

  await putus(ctx, d.id, { status: "disetujui" });
  let proyekBuatan: string | null = null;
  let siteBuatan: string | null = null;
  try {
    if (!projectId) {
      const { data: semua } = await ctx.admin.from("projects").select("kode").order("created_at");
      const hari = tanggalLokal("Asia/Jakarta");
      const { data: p, error } = await ctx.admin
        .from("projects")
        .insert({ kode: kodeProyekBerikut((semua ?? []).map((x) => x.kode as string), Number(hari.slice(0, 4))), nama: d.nama, klien: d.klien || (l.klien as string) || null, mulai: tanggalLokal("Asia/Jakarta", new Date(l.created_at as string)), status: "berjalan" })
        .select("id")
        .single();
      if (error || !p) galatDb(error, "Proyek gagal dibuat.");
      projectId = proyekBuatan = p.id as string;
    }
    if (!site) {
      const titik = { lat: Number(l.lat), lng: Number(l.lng) };
      const { data: s, error } = await ctx.admin
        .from("sites")
        .insert({ project_id: projectId, nama: d.nama, ...titik, radius_m: RADIUS_BARU, zona_waktu: zonaDariTitik(titik) })
        .select("id, nama, project_id, lat, lng, radius_m, zona_waktu")
        .single();
      if (error || !s) galatDb(error, "Lokasi gagal dibuat.");
      site = s as Baris;
      siteBuatan = s.id as string;
    }
    await catatResmi(ctx, l, site);
    const { error } = await ctx.admin.from("lokasi_baru").update({ site_id: site.id }).eq("id", d.id);
    if (error) galatDb(error, "Lokasi gagal disetujui.");
  } catch (e) {
    // Tidak ada yang setengah jadi: keputusannya dibuka lagi. Absen yang sudah tersalin tidak disalin dua kali.
    await ctx.admin.from("lokasi_baru").update({ status: "menunggu", diputuskan_oleh: null, diputuskan_at: null }).eq("id", d.id);
    const { count } = siteBuatan ? await ctx.admin.from("attendance").select("id", { count: "exact", head: true }).eq("site_id", siteBuatan) : { count: 0 };
    if (!count) {
      if (siteBuatan) await ctx.admin.from("sites").delete().eq("id", siteBuatan);
      if (proyekBuatan) await ctx.admin.from("projects").delete().eq("id", proyekBuatan);
    } else await ctx.admin.from("lokasi_baru").update({ site_id: siteBuatan }).eq("id", d.id);
    throw e;
  }
  await audit(ctx, "LOKASI_BARU_SETUJU", { ...d, siteId: site.id, projectId });
  await kabari(ctx, [l.employee_id as string], "persetujuan", "Lokasi disetujui", `${site.nama} sudah terdaftar dan absen Anda di sana tercatat.`);
  return { id: d.id, projectId, siteId: site.id };
}

/** Menugaskan orangnya, lalu menyalin absen yang menunggu ke catatan kehadiran dengan jam aslinya. */
async function catatResmi(ctx: Konteks, l: Baris, site: Baris) {
  const orang = l.employee_id as string;
  const zona = (site.zona_waktu as string) ?? "Asia/Jakarta";
  const { data: absen } = await ctx.admin.from("lokasi_baru_absen").select("*").eq("lokasi_id", l.id as string).order("waktu_server");
  const daftar = (absen ?? []) as Baris[];
  const mulai = daftar.map((a) => a.tanggal as string).sort()[0] ?? tanggalLokal(zona);

  const { data: tugas } = await ctx.admin.from("assignments").select("tanggal_mulai, tanggal_selesai").eq("employee_id", orang).eq("site_id", site.id as string).order("tanggal_mulai");
  const kini = tanggalLokal(zona);
  if (!((tugas ?? []) as Baris[]).some((t) => String(t.tanggal_mulai) <= kini && (!t.tanggal_selesai || String(t.tanggal_selesai) >= kini))) {
    const akhirLama = ((tugas ?? []) as Baris[]).map((t) => String(t.tanggal_selesai ?? "")).filter((t) => t && t < kini).sort().at(-1);
    const depan = ((tugas ?? []) as Baris[]).map((t) => String(t.tanggal_mulai)).filter((t) => t > kini).sort()[0];
    const geser = (t: string, n: number) => new Date(Date.parse(`${t}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const { error } = await ctx.admin.from("assignments").insert({
      employee_id: orang, site_id: site.id,
      tanggal_mulai: akhirLama && akhirLama >= mulai ? geser(akhirLama, 1) : mulai,
      tanggal_selesai: depan ? geser(depan, -1) : null,
    });
    if (error) galatDb(error, "Penugasan gagal disimpan.");
  }

  const { db } = await ambilBinding();
  for (const a of daftar) {
    if (a.jenis === "pindah" || a.attendance_id) continue;
    const isi = a.isi as { waktuHp: string; lat: number; lng: number; akurasi: number; offline: boolean; apd: { item: string; ok: boolean }[]; wajahCocok: boolean; skorWajah: number; fotoPath: string | null };
    const awal = awalHari(a.tanggal as string, zona);
    const rentang = [new Date(awal).toISOString(), new Date(awal + 86_400_000).toISOString()];
    const { data: sudah } = await ctx.admin.from("attendance").select("id").eq("employee_id", orang).eq("jenis", a.jenis as string).gte("waktu_server", rentang[0]).lt("waktu_server", rentang[1]).limit(1);
    if (sudah?.length) continue;
    const jarak = hitungJarakMeter(Number(site.lat), Number(site.lng), isi.lat, isi.lng);
    const dalam = jarak <= Number(site.radius_m) && isi.akurasi <= 100;
    // Jam absen terkunci begitu tersimpan, jadi jam aslinya ditulis sejak awal. Nomornya sama dengan laporannya
    // supaya absen yang sama tidak pernah tersalin dua kali.
    await db
      .prepare(
        `INSERT INTO attendance (id, employee_id, site_id, jenis, waktu_server, waktu_hp, lat, lng, akurasi, jarak_m, dalam_area, wajah_cocok, skor_wajah, foto_url, apd_ok, alasan_luar_area, perlu_periksa_hr, status, disetujui_oleh, offline)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, 'disetujui', ?18, ?19) ON CONFLICT (id) DO NOTHING`,
      )
      .bind(
        a.id, orang, site.id, a.jenis, a.waktu_server, isi.waktuHp, isi.lat, isi.lng, isi.akurasi, Math.round(jarak * 100) / 100, dalam ? 1 : 0, isi.wajahCocok ? 1 : 0, isi.skorWajah,
        isi.fotoPath, isi.apd.every((x) => x.ok) ? 1 : 0, dalam ? null : `Lokasi baru: ${l.pekerjaan}`, isi.wajahCocok ? 0 : 1, ctx.pegawai.id, isi.offline ? 1 : 0,
      )
      .run();
    await ctx.admin.from("lokasi_baru_absen").update({ attendance_id: a.id }).eq("id", a.id as string);
    await ctx.admin.from("apd_checks").insert(isi.apd.map((x) => ({ attendance_id: a.id, item: x.item, ok: x.ok })));
  }
  for (const t of new Set(daftar.map((a) => a.tanggal as string))) await ajukanLembur(ctx, orang, t, zona, site.nama as string);
}

/** Lembur hari itu, dengan aturan yang sama seperti absen pulang biasa. */
async function ajukanLembur(ctx: Konteks, orang: string, tanggal: string, zona: string, namaSite: string) {
  const awal = awalHari(tanggal, zona);
  const { data } = await ctx.admin
    .from("attendance")
    .select("jenis, waktu_server, waktu_hp, offline")
    .eq("employee_id", orang)
    .eq("status", "disetujui")
    .gte("waktu_server", new Date(awal).toISOString())
    .lt("waktu_server", new Date(awal + 86_400_000).toISOString())
    .order("waktu_server");
  const jam = (j: string) => {
    const a = ((data ?? []) as Baris[]).find((x) => x.jenis === j);
    return a ? String(a.offline && a.waktu_hp ? a.waktu_hp : a.waktu_server) : null;
  };
  const masuk = jam("masuk");
  const pulang = jam("pulang");
  const lembur = masuk && pulang ? hitungLemburJam(masuk, pulang) : 0;
  if (!lembur) return;
  const { data: ada } = await ctx.admin.from("requests").select("id").eq("employee_id", orang).eq("jenis", "lembur").eq("mulai", masuk!).limit(1);
  if (ada?.length) return;
  await ctx.admin.from("requests").insert({ employee_id: orang, jenis: "lembur", mulai: masuk, selesai: pulang, jam: lembur, alasan: `Otomatis dari absen ${namaSite}, ${formatTanggalPendek(tanggal)}`, status: "menunggu" });
}
