import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ekstrakBindingDariEnv } from "@/lib/cloudflare/env";
import { cekBatasLajuPersisten } from "@/lib/server/batas-laju";
import { kosongkanData } from "@/lib/server/kosongkan";
import { bacaKonteks, GalatApi, punyaPeranGlobal, tangani, wajibInternal, type Konteks } from "@/lib/server/konteks";
import { cocokkanKode } from "@/lib/server/totp";

export const dynamic = "force-dynamic";

const Isi = z.object({ simpan: z.array(z.guid()).max(200), kode: z.string().max(12), konfirmasi: z.literal("HAPUS", { error: "Ketik HAPUS untuk melanjutkan." }) });

function khususDirektur(ctx: Konteks) {
  wajibInternal(ctx);
  if (!punyaPeranGlobal(ctx, ["direktur"])) throw new GalatApi(403, "Khusus direktur.", "tanpa_hak");
}

/** POST: menghapus data kerja dan akun selain yang dipilih. Cadangan penuh disimpan lebih dulu dan tidak kedaluwarsa. */
export const POST = tangani(async (req: Request) => {
  const ctx = await bacaKonteks(req);
  khususDirektur(ctx);
  if (!(await cekBatasLajuPersisten(`kosongkan:${ctx.pegawai.id}`, 5))) throw new GalatApi(429, "Terlalu banyak percobaan. Tunggu 10 menit.", "batas_laju");
  const p = Isi.safeParse(await req.json().catch(() => null));
  if (!p.success) throw new GalatApi(422, p.error.issues[0].message, "data_tidak_valid");
  const { data: t } = await ctx.admin.from("employee_totp").select("rahasia, aktif, dipakai_terakhir").eq("employee_id", ctx.pegawai.id).maybeSingle();
  const langkah = t?.aktif ? await cocokkanKode(t.rahasia as string, p.data.kode) : null;
  if (langkah === null || (t?.dipakai_terakhir != null && langkah <= Number(t.dipakai_terakhir))) throw new GalatApi(422, "Kode dua langkah salah atau sudah dipakai. Tunggu kode berikutnya.", "data_tidak_valid");
  await ctx.admin.from("employee_totp").update({ dipakai_terakhir: langkah }).eq("employee_id", ctx.pegawai.id);
  const { env } = await getCloudflareContext({ async: true });
  // Akun yang sedang dipakai selalu tersisa, supaya panel tidak terkunci.
  const hasil = await kosongkanData(env as CloudflareEnv, [...new Set([ctx.pegawai.id, ...p.data.simpan])]);
  await ctx.admin.from("audit_log").insert({ aktor_id: ctx.pegawai.id, aksi: "KOSONGKAN_DATA", tabel: "semua_tabel", data_baru: { baris: hasil.dihapus, cadangan_sebelum: hasil.cadangan } });
  return NextResponse.json({ ok: true, ...hasil });
});

/** GET ?berkas=: unduh cadangan yang dibuat sesaat sebelum pengosongan. */
export const GET = tangani(async (req: Request) => {
  const ctx = await bacaKonteks(req);
  khususDirektur(ctx);
  const berkas = new URL(req.url).searchParams.get("berkas") ?? "";
  if (!/^backup\/sebelum-kosong-[\dTZ-]+\.json\.gz$/.test(berkas)) throw new GalatApi(404, "Cadangan tidak ditemukan.", "tidak_ada");
  const { env } = await getCloudflareContext({ async: true });
  const o = await ekstrakBindingDariEnv(env as CloudflareEnv).media.get(berkas);
  if (!o) throw new GalatApi(404, "Cadangan tidak ditemukan.", "tidak_ada");
  return new NextResponse(await o.arrayBuffer(), {
    headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="magflow-${berkas.slice(7)}"`, "Cache-Control": "no-store" },
  });
});
