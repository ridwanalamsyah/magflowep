import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { tanggalLokal } from "@/lib/salat";
import { cekBatasLajuPersisten } from "@/lib/server/batas-laju";
import { buatAdmin, GalatApi, tangani, type Konteks } from "@/lib/server/konteks";
import { kosongkanData, muatRingkasKosongkan } from "@/lib/server/kosongkan";
import { buatProyek, type OrangBaru } from "@/lib/server/siapkan";

export const dynamic = "force-dynamic";

/**
 * Sekali pakai atas permintaan pemilik: mengosongkan data percobaan lalu mengisi proyek asli pertama.
 * Datanya tidak ditulis di repositori; yang diterima hanya isi dengan sidik ini, yang memuat garam acak 256 bit.
 */
const SIDIK = "00d251ad08bbf5173608ea8ef21409d5e8e4c6a099ad06327a00c1a51507daef";

export const POST = tangani(async (req: Request) => {
  if (!(await cekBatasLajuPersisten("isi-awal", 30))) throw new GalatApi(429, "Terlalu banyak percobaan.", "batas_laju");
  const isi = (await req.text()).slice(0, 5000);
  if (createHash("sha256").update(isi).digest("hex") !== SIDIK) throw new GalatApi(404, "Tidak ditemukan.", "tidak_ada");
  const d = JSON.parse(isi) as { proyek: { nama: string; klien: string; lat: number; lng: number }; orang: { nama: string; noHp: string; jabatan?: string }[] };
  const admin = await buatAdmin(req);
  const { data: sudah } = await admin.from("projects").select("id").eq("nama", d.proyek.nama).limit(1);
  if (sudah?.length) throw new GalatApi(409, "Proyeknya sudah ada.", "duplikat");

  const { data: emp } = await admin.from("employees").select("id, nama, email, jenis, aktif, user_roles(role, project_id)");
  const semua = (emp ?? []) as unknown as { id: string; nama: string; email: string | null; jenis: string; aktif: boolean; user_roles: { role: string; project_id: string | null }[] | null }[];
  const cari = (p: RegExp) => semua.filter((e) => e.jenis === "internal" && p.test(`${e.nama} ${e.email ?? ""}`));
  const azhari = cari(/azhari/i);
  const imad = cari(/imad+ud+in/i);
  const direktur = semua.filter((e) => e.aktif && (e.user_roles ?? []).some((r) => r.role === "direktur" && r.project_id === null));
  const { count: kosong } = await admin.from("audit_log").select("id", { count: "exact", head: true }).eq("aksi", "KOSONGKAN_DATA");
  const pelaku = direktur.find((e) => azhari.includes(e)) ?? direktur[0];
  const siap = azhari.length >= 1 && imad.length === 1 && Boolean(pelaku);
  if (req.headers.get("x-periksa") === "ya" || !siap) {
    const ringkas = pelaku ? await muatRingkasKosongkan({ admin, pegawai: { id: pelaku.id } } as Konteks) : null;
    return NextResponse.json({ ok: siap, azhari: azhari.length, imadudin: imad.length, direktur: direktur.length, akun: semua.length, pernahDikosongkan: kosong ?? 0, isi: ringkas?.isi });
  }

  const ctx = { admin, sb: admin, pegawai: { id: pelaku.id, nama: pelaku.nama, jenis: "internal" }, peran: [{ role: "direktur", project_id: null }], perangkatId: null } as unknown as Konteks;
  const simpan = [...new Set([...azhari, ...imad, ...direktur].map((e) => e.id))];
  let hapus: { dihapus: number; cadangan: string } | null = null;
  // Bila pernah dikosongkan, isi yang ada sekarang bisa saja data asli; jangan dihapus lagi.
  if (!kosong) {
    const { env } = await getCloudflareContext({ async: true });
    hapus = await kosongkanData(env as CloudflareEnv, simpan);
    await admin.from("audit_log").insert({ aktor_id: pelaku.id, aksi: "KOSONGKAN_DATA", tabel: "semua_tabel", data_baru: { baris: hapus.dihapus, cadangan_sebelum: hapus.cadangan } });
  }
  const orang: OrangBaru[] = d.orang.map((o) => ({ ...o, statusKontrak: "pkwt", peran: "teknisi" }));
  const p = await buatProyek(ctx, { ...d.proyek, nilaiKontrak: 0, radius: 150, orang });
  const lead = imad[0].id;
  const [a, b] = [
    await admin.from("user_roles").insert({ employee_id: lead, role: "site_lead", project_id: p.id }),
    await admin.from("assignments").insert({ employee_id: lead, site_id: p.siteId, tanggal_mulai: tanggalLokal("Asia/Jakarta") }),
  ];
  return NextResponse.json({ ok: !a.error && !b.error, kode: p.nomor, orang: p.orang.length, tersisa: simpan.length, dihapus: hapus?.dihapus ?? 0, cadangan: Boolean(hapus) });
});
