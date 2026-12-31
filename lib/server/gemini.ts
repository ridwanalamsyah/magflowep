import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Kirim } from "@/lib/server/asisten-agen";

const KUNCI_JALUR = "sistem/jalur-ai";
const MODEL_BAWAAN = "gemini-helium";

/** Google menolak permintaan dari sebagian lokasi server Cloudflare di Asia. Bila itu terjadi, permintaan dilewatkan wilayah lain. */
function jalurGoogle(ns: CloudflareEnv["SQLITE_DO"]): Kirim[] {
  const lewat = (locationHint: "wnam" | "enam"): Kirim => async (url, init) => {
    const stub = ns!.get(ns!.idFromName(`magflow-penerus-ai-${locationHint}`), { locationHint });
    return (await stub.fetch("http://penerus/", { method: "POST", headers: { ...init.headers, "x-tujuan-ai": url }, body: init.body, signal: init.signal } as never)) as unknown as Response;
  };
  return [(url, init) => fetch(url, { method: "POST", ...init }), ...(ns ? [lewat("wnam"), lewat("enam")] : [])];
}

/** Sambungan ke Gemini untuk asisten panel dan pembaca timesheet. Null bila kuncinya belum dipasang. */
export async function sambunganGemini() {
  const { env } = await getCloudflareContext({ async: true });
  const vars = env as unknown as Record<string, string | undefined>;
  // Kunci sering tertempel bersama spasi, baris baru, atau tanda kutip.
  const kunci = (vars.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? "").replace(/[\s"']/g, "");
  if (!kunci) return null;
  // Bisa diganti lewat variabel GEMINI_MODEL tanpa mengubah kode.
  const rawModel = vars.GEMINI_MODEL ?? process.env.GEMINI_MODEL ?? "";
  const kv = (env as CloudflareEnv).MEDIA_KV;
  return {
    // Alamat lain hanya bila perusahaan memakai gerbang AI sendiri.
    alamat: (vars.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com").replace(/\/+$/, ""),
    kunci,
    model: /^[\w.-]+$/.test(rawModel) && !/flash/.test(rawModel) ? rawModel : MODEL_BAWAAN,
    cadangan: [MODEL_BAWAAN, "gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    jalur: jalurGoogle((env as CloudflareEnv).SQLITE_DO),
    jalurAwal: Number(await kv?.get(KUNCI_JALUR).catch(() => null)) || 0,
    simpanJalur: (j: number) => void kv?.put(KUNCI_JALUR, String(j), { expirationTtl: 12 * 3600 }).catch(() => undefined),
  };
}
