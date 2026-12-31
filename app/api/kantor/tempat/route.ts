import { NextResponse } from "next/server";
import { cekBatasLajuPersisten } from "@/lib/server/batas-laju";
import { bacaKonteks, GalatApi, PERAN_KANTOR, tangani, wajibInternal, wajibPeran } from "@/lib/server/konteks";
import { cariTempat } from "@/lib/server/tempat";

export const dynamic = "force-dynamic";

/** GET /api/kantor/tempat?q= — mencari titik dari alamat, nama tempat, atau tautan Google Maps. */
export const GET = tangani(async (req: Request) => {
  const ctx = await bacaKonteks(req);
  wajibInternal(ctx);
  wajibPeran(ctx, PERAN_KANTOR);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 3 || q.length > 1000) throw new GalatApi(422, "Tulis alamat atau tempel tautan Google Maps.", "data_tidak_valid");
  if (!(await cekBatasLajuPersisten(`tempat:${ctx.pegawai.id}`, 60))) throw new GalatApi(429, "Terlalu banyak pencarian. Coba lagi beberapa menit lagi.", "batas_laju");
  return NextResponse.json({ ok: true, tempat: await cariTempat(q) }, { headers: { "cache-control": "private, no-store" } });
});
