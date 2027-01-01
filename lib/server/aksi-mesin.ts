import type { D1Database } from "@cloudflare/workers-types";
import { z } from "zod";
import { ambilBinding } from "@/lib/cloudflare/env";
import { bacaPindai, hpKosong } from "@/lib/mesin-absen";
import { rapikanHp } from "@/lib/nomor-hp";
import { tanggalLokal } from "@/lib/salat";
import { galatDb, GalatApi, wajibPeran, type Konteks } from "@/lib/server/konteks";
import { muatMesin, nomorBerikut, orangTanpaUpah, simpanPindai, susunNomor, titipNama } from "@/lib/server/mesin-absen";

const uuid = z.guid();
const nama = z.string().trim().min(2, "Isi namanya").max(120);

export const SKEMA_MESIN = {
  mesin_simpan: z.object({ id: uuid.optional(), sn: z.string().trim().regex(/^[A-Za-z0-9_-]{5,40}$/, "Nomor seri mesin tidak valid").optional(), nama: z.string().trim().min(2).max(80), siteId: uuid }).refine((d) => d.id || d.sn, { message: "Isi nomor seri mesinnya", path: ["sn"] }),
  mesin_status: z.object({ id: uuid, aktif: z.boolean() }),
  mesin_lepas: z.object({ id: uuid }),
  mesin_nama_ulang: z.object({ id: uuid }),
  mesin_nomor: z.object({ employeeId: uuid, nomor: z.number().int().min(1).max(59_999).optional() }),
  mesin_berkas: z.object({ id: uuid, teks: z.string().min(1).max(2_000_000) }),
  mesin_upah: z.object({ orang: z.array(z.object({ employeeId: uuid, upah: z.number().int().min(1000, "Upah per hari terlalu kecil").max(10_000_000) })).min(1).max(200) }),
  pekerja_lepas_tambah: z.object({
    siteId: uuid,
    jabatan: z.string().trim().max(120).optional(),
    upah: z.number().int().min(0).max(10_000_000),
    orang: z.array(z.object({ nama, upah: z.number().int().min(0).max(10_000_000).optional(), noHp: z.string().trim().regex(/^$|^[+\d][\d\s-]{8,19}$/, "Nomor HP tidak valid").optional() })).min(1).max(50),
  }),
} as const;

type D<K extends keyof typeof SKEMA_MESIN> = z.infer<(typeof SKEMA_MESIN)[K]>;
const audit = (ctx: Konteks, aksi: string, tabel: string, data: unknown) => ctx.admin.from("audit_log").insert({ aktor_id: ctx.pegawai.id, aksi, tabel, data_baru: data });

export async function jalankanAksiMesin(ctx: Konteks, aksi: keyof typeof SKEMA_MESIN, data: unknown): Promise<Record<string, unknown>> {
  wajibPeran(ctx, ["hr", "direktur"]);
  const { db } = await ambilBinding();
  const mesin = async (id: string) => {
    const m = await muatMesin(db, "id", id);
    if (!m) throw new GalatApi(404, "Mesin tidak ditemukan.", "tidak_ada");
    return m;
  };

  switch (aksi) {
    case "mesin_simpan": {
      const d = data as D<"mesin_simpan">;
      const { data: s } = await ctx.admin.from("sites").select("id").eq("id", d.siteId).maybeSingle();
      if (!s) throw new GalatApi(404, "Lokasi yang dipilih tidak ditemukan.", "tidak_ada");
      const lama = d.id ? await mesin(d.id) : await muatMesin(db, "sn", d.sn!);
      if (!d.id && lama && lama.status !== "menunggu") throw new GalatApi(409, "Mesin dengan nomor seri ini sudah terdaftar.", "duplikat");
      if (lama) await db.prepare("UPDATE mesin_absen SET nama = ?, site_id = ?, status = 'aktif' WHERE id = ?").bind(d.nama, d.siteId, lama.id).run();
      else await db.prepare("INSERT INTO mesin_absen (sn, nama, site_id, status) VALUES (?, ?, ?, 'aktif')").bind(d.sn!, d.nama, d.siteId).run();
      const m = lama ?? (await muatMesin(db, "sn", d.sn!))!;
      if (lama?.status !== "aktif") await titipSemua(db, m.id);
      await audit(ctx, "MESIN_SIMPAN", "mesin_absen", { ...d, id: m.id });
      return { id: m.id };
    }

    case "mesin_status": {
      const d = data as D<"mesin_status">;
      const m = await mesin(d.id);
      if (d.aktif && !m.site_id) throw new GalatApi(422, "Pilih dulu lokasi mesinnya.", "isian_tidak_lengkap");
      await db.prepare("UPDATE mesin_absen SET status = ? WHERE id = ?").bind(d.aktif ? "aktif" : "mati", d.id).run();
      if (d.aktif) await titipSemua(db, d.id);
      await audit(ctx, d.aktif ? "MESIN_NYALA" : "MESIN_MATI", "mesin_absen", { id: d.id, sn: m.sn });
      return { id: d.id };
    }

    case "mesin_lepas": {
      const d = data as D<"mesin_lepas">;
      const m = await mesin(d.id);
      const pakai = await db.prepare("SELECT 1 AS ada FROM mesin_absen_log WHERE mesin_id = ? LIMIT 1").bind(d.id).first();
      if (pakai) throw new GalatApi(409, "Mesin ini sudah punya catatan absen. Matikan saja.", "terpakai");
      await db.prepare("DELETE FROM mesin_absen WHERE id = ?").bind(d.id).run();
      await audit(ctx, "MESIN_HAPUS", "mesin_absen", { sn: m.sn });
      return { id: d.id };
    }

    case "mesin_nama_ulang": {
      const d = data as D<"mesin_nama_ulang">;
      await mesin(d.id);
      return { jumlah: await titipSemua(db, d.id) };
    }

    case "mesin_nomor": {
      const d = data as D<"mesin_nomor">;
      const { data: e } = await ctx.admin.from("employees").select("id, nama, jenis, nomor_mesin").eq("id", d.employeeId).maybeSingle();
      if (!e || e.jenis !== "internal") throw new GalatApi(404, "Orangnya tidak ditemukan.", "tidak_ada");
      if (e.nomor_mesin) throw new GalatApi(409, `${e.nama} sudah memakai nomor ${e.nomor_mesin}.`, "duplikat");
      const nomor = d.nomor ?? (await nomorBerikut(db));
      const { error } = await ctx.admin.from("employees").update({ nomor_mesin: nomor }).eq("id", d.employeeId);
      if (error?.code === "23505") throw new GalatApi(409, `Nomor ${nomor} sudah dipakai orang lain.`, "duplikat");
      if (error) galatDb(error, "Nomor gagal disimpan.");
      const hari = await susunNomor(db, nomor);
      await titipNama(db, [{ nomor, nama: e.nama as string }]);
      await audit(ctx, "MESIN_NOMOR", "employees", { id: d.employeeId, nomor });
      return { id: d.employeeId, nomor, hari };
    }

    case "mesin_berkas": {
      const d = data as D<"mesin_berkas">;
      const m = await mesin(d.id);
      if (!m.site_id) throw new GalatApi(422, "Pilih dulu lokasi mesinnya.", "isian_tidak_lengkap");
      const { pindai } = bacaPindai(d.teks);
      if (!pindai.length) throw new GalatApi(422, "Berkas ini tidak berisi catatan absen. Ambil berkas berakhiran .dat atau .txt dari mesin lewat USB.", "data_tidak_valid");
      if (pindai.length > 5000) throw new GalatApi(422, "Berkasnya terlalu panjang. Unduh dari mesin untuk satu bulan saja.", "data_tidak_valid");
      const r = await simpanPindai(db, m, pindai);
      await audit(ctx, "MESIN_BERKAS", "mesin_absen", { id: d.id, baris: pindai.length, baru: r.baru });
      return { baris: pindai.length, baru: r.baru };
    }

    case "mesin_upah": {
      const d = data as D<"mesin_upah">;
      // Hanya mengisi yang masih kosong; upah yang sudah ada diubah lewat Payroll.
      const kosong = new Set((await orangTanpaUpah(db)).map((o) => o.id));
      const isi = d.orang.filter((o) => kosong.has(o.employeeId) && o.employeeId !== ctx.pegawai.id);
      if (!isi.length) throw new GalatApi(409, "Upahnya sudah diisi.", "sudah_diproses");
      for (const o of isi) {
        const { error } = await ctx.admin.from("salary_components").update({ upah_harian: o.upah, diperbarui: new Date().toISOString() }).eq("employee_id", o.employeeId);
        if (error) galatDb(error, "Upah gagal disimpan.");
      }
      await audit(ctx, "UPAH_PEKERJA_BARU", "salary_components", isi);
      return { jumlah: isi.length };
    }

    case "pekerja_lepas_tambah":
      return tambahPekerjaLepas(ctx, db, data as D<"pekerja_lepas_tambah">);
  }
}

async function titipSemua(db: D1Database, mesinId: string): Promise<number> {
  const { results } = await db.prepare("SELECT nomor_mesin AS nomor, nama FROM employees WHERE nomor_mesin IS NOT NULL AND aktif = 1 ORDER BY nomor_mesin").all<{ nomor: number; nama: string }>();
  await titipNama(db, results ?? [], mesinId);
  return results?.length ?? 0;
}

/** Pekerja lepas: cukup nama. Upah, penugasan, dan nomor di mesin dibuat bersamaan, tanpa akun aplikasi. */
async function tambahPekerjaLepas(ctx: Konteks, db: D1Database, d: D<"pekerja_lepas_tambah">) {
  const { data: site } = await ctx.admin.from("sites").select("id, zona_waktu").eq("id", d.siteId).maybeSingle();
  if (!site) throw new GalatApi(404, "Lokasi yang dipilih tidak ditemukan.", "tidak_ada");
  const rapi = d.orang.map((o) => o.nama.toLowerCase().replace(/\s+/g, " "));
  const kembar = rapi.findIndex((n, i) => rapi.indexOf(n) !== i);
  if (kembar >= 0) throw new GalatApi(422, `${d.orang[kembar].nama} tertulis dua kali.`, "duplikat");
  const hp = d.orang.map((o) => (o.noHp ? rapikanHp(o.noHp) : null));
  const isi = hp.filter((x): x is string => Boolean(x));
  if (new Set(isi).size !== isi.length) throw new GalatApi(422, "Ada nomor HP yang sama.", "duplikat");
  if (isi.length) {
    const { data: ada } = await ctx.admin.from("employees").select("nama").in("no_hp", isi);
    if (ada?.length) throw new GalatApi(409, `Nomor HP ini sudah dipakai ${ada[0].nama}.`, "duplikat");
  }
  const mulai = tanggalLokal((site.zona_waktu as string) ?? "Asia/Jakarta");
  const awal = await nomorBerikut(db);
  const hasil: { id: string; nama: string; nomor: number }[] = [];
  try {
    for (const [i, o] of d.orang.entries()) {
      const nomor = awal + i;
      const { data: e, error } = await ctx.admin
        .from("employees")
        .insert({ jenis: "internal", nama: o.nama, no_hp: hp[i] ?? hpKosong(nomor), jabatan: d.jabatan || "Pekerja lepas", status_kontrak: "harian", sisa_cuti: 0, nomor_mesin: nomor, mulai_kerja: mulai })
        .select("id")
        .single();
      if (error || !e) galatDb(error, `Data ${o.nama} gagal disimpan.`);
      hasil.push({ id: e.id as string, nama: o.nama, nomor });
      const { error: g } = await ctx.admin.from("salary_components").insert({ employee_id: e.id, skema: "harian", upah_harian: o.upah ?? d.upah });
      if (g) galatDb(g, `Upah ${o.nama} gagal disimpan.`);
      const { error: t } = await ctx.admin.from("assignments").insert({ employee_id: e.id, site_id: d.siteId, tanggal_mulai: mulai });
      if (t) galatDb(t, `Penugasan ${o.nama} gagal disimpan.`);
    }
  } catch (e) {
    // Semua atau tidak sama sekali, supaya mengulang tidak membuat orang yang sama dua kali.
    for (const o of hasil) for (const [tabel, kolom] of [["assignments", "employee_id"], ["salary_components", "employee_id"], ["employees", "id"]]) await ctx.admin.from(tabel).delete().eq(kolom, o.id);
    throw e;
  }
  await titipNama(db, hasil);
  await audit(ctx, "PEKERJA_LEPAS_TAMBAH", "employees", { siteId: d.siteId, orang: hasil });
  return { id: hasil[0].id, orang: hasil };
}
