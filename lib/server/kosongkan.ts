import { hpTampil } from "@/lib/mesin-absen";
import { naikkanVersiMutasi } from "@/lib/cloudflare/bindings";
import { ekstrakBindingDariEnv } from "@/lib/cloudflare/env";
import { buatDanSimpanBackup } from "@/lib/server/backup-db";
import { GalatApi, type Konteks } from "@/lib/server/konteks";

/** Yang tidak ikut dikosongkan: pengaturan perusahaan, isi situs, pesan pengunjung situs, dan riwayat perubahan. */
export const TABEL_TETAP = [
  "profil_perusahaan", "role_permissions", "test_templates", "site_content", "site_projects", "site_isi", "prospects",
  "drive_arsip", "drive_folder", "cadangan_luar", "galat_log", "audit_log",
];

/** Milik orang yang dipertahankan ikut tersisa. */
export const TABEL_ORANG = ["user_roles", "employee_totp", "devices", "face_templates", "employee_pins", "certificates", "salary_components", "bpjs_peserta"];

const HITUNG = [
  ["projects", "proyek"], ["sites", "lokasi"], ["daily_reports", "laporan harian"], ["attendance", "absen"], ["requests", "pengajuan"],
  ["invoices", "invoice"], ["vendor_bills", "tagihan vendor"], ["purchase_orders", "purchase order"], ["bank_transactions", "mutasi bank"],
  ["investors", "investor"], ["equipment_assets", "alat ukur"], ["company_documents", "dokumen perusahaan"], ["quotations", "penawaran"],
] as const;

export async function muatRingkasKosongkan(ctx: Konteks) {
  const [emp, ...n] = await Promise.all([
    ctx.admin.from("employees").select("id, nama, jabatan, jenis, email, no_hp, auth_user_id").order("nama"),
    ...HITUNG.map(([t]) => ctx.admin.from(t).select("id", { count: "exact", head: true })),
  ]);
  return {
    orang: ((emp.data ?? []) as Record<string, unknown>[]).map((e) => ({
      id: e.id as string, nama: e.nama as string, ket: [e.jenis === "klien" ? "Klien atau investor" : e.jabatan, e.email ?? hpTampil(e.no_hp)].filter(Boolean).join(" · "),
      saya: e.id === ctx.pegawai.id, tetap: e.id === ctx.pegawai.id || /azhari/i.test(`${e.nama} ${e.email ?? ""}`),
    })),
    isi: HITUNG.map(([, label], i) => ({ label, n: n[i].count ?? 0 })).filter((x) => x.n > 0),
  };
}

export async function kosongkanData(env: CloudflareEnv, simpan: string[]): Promise<{ dihapus: number; cadangan: string }> {
  if (!env.SQLITE_DO) throw new GalatApi(503, "Database tidak siap.", "layanan_tidak_siap");
  const aman = await buatDanSimpanBackup(env, "sebelum-kosong").catch(() => null);
  // Dibaca ulang: tanpa cadangan yang benar-benar tersimpan, tidak ada yang dihapus.
  const cek = aman ? await ekstrakBindingDariEnv(env).media.get(aman.ringkasan.key).catch(() => null) : null;
  if (!aman || !cek || (await cek.arrayBuffer()).byteLength !== aman.ringkasan.ukuranByte) throw new GalatApi(503, "Cadangan gagal dibuat, jadi tidak ada yang dihapus. Coba lagi.", "backup_gagal");
  const stub = env.SQLITE_DO.get(env.SQLITE_DO.idFromName("magflow-apac-v1"), { locationHint: "apac" });
  const r = await stub.fetch("http://sqlite-do/kosongkan", {
    method: "POST",
    headers: { "X-Magflow-Target": "apac-v1", "Content-Type": "application/json" },
    body: JSON.stringify({ simpan, tetap: TABEL_TETAP, milik: TABEL_ORANG }),
  });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; dihapus?: number; error?: string };
  naikkanVersiMutasi();
  if (!j.ok) {
    console.error("[kosongkan]", j.error);
    throw new GalatApi(500, "Penghapusan gagal dan dibatalkan. Data tidak berubah.", "kosongkan_gagal");
  }
  return { dihapus: j.dihapus ?? 0, cadangan: aman.ringkasan.key };
}
