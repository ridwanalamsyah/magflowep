import Link from "next/link";
import { LembarAbsen } from "@/components/kantor/lembar-absen";
import { Bagian, Kosong, Saring } from "@/components/kantor/ui";
import type { Konteks } from "@/lib/server/konteks";
import { muatLembar } from "@/lib/server/lembar-absen";

/** Satu lokasi, satu tanggal, semua orang: pengganti lembar absen Excel. */
export async function IsiAbsen({ ctx, tanggal, siteId, hariIni }: { ctx: Konteks; tanggal: string; siteId?: string; hariIni: string }) {
  const [{ data: sites }, { data: tugas }] = await Promise.all([
    ctx.admin.from("sites").select("id, nama").order("nama"),
    ctx.admin.from("assignments").select("site_id").lte("tanggal_mulai", tanggal).or(`tanggal_selesai.is.null,tanggal_selesai.gte.${tanggal}`),
  ]);
  const jumlah = new Map<string, number>();
  for (const t of tugas ?? []) jumlah.set(t.site_id as string, (jumlah.get(t.site_id as string) ?? 0) + 1);
  // Yang ditampilkan hanya lokasi yang ada orangnya, dari yang terbanyak.
  const daftar = (sites ?? []).filter((s) => jumlah.has(s.id as string) || s.id === siteId).sort((a, b) => (jumlah.get(b.id as string) ?? 0) - (jumlah.get(a.id as string) ?? 0));
  const pilih = daftar.find((s) => s.id === siteId) ?? daftar[0];
  const q = (x: { tanggal?: string; site?: string }) => `/kantor/tim/absensi?${new URLSearchParams({ tab: "isi", tanggal, ...(pilih ? { site: pilih.id as string } : {}), ...x })}`;
  const geser = (n: number) => new Date(Date.parse(`${tanggal}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${tanggal}T12:00:00Z`));
  const orang = pilih ? await muatLembar(ctx.admin, pilih.id as string, tanggal) : [];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link prefetch={false} href={q({ tanggal: geser(-1) })} className="tombol tombol-kedua !min-h-10 !px-3.5 text-label" aria-label="Hari sebelumnya">
          ‹
        </Link>
        <p className="min-w-52 text-center text-isi-lg font-semibold text-teks">{label}</p>
        {tanggal < hariIni && (
          <Link prefetch={false} href={q({ tanggal: geser(1) })} className="tombol tombol-kedua !min-h-10 !px-3.5 text-label" aria-label="Hari berikutnya">
            ›
          </Link>
        )}
      </div>
      {daftar.length > 1 && pilih && (
        <Saring label="Pilih lokasi" aktif={pilih.id as string} item={daftar.map((s) => ({ id: s.id as string, href: q({ site: s.id as string }), label: `${s.nama} · ${jumlah.get(s.id as string) ?? 0} orang` }))} />
      )}
      {orang.length ? (
        <Bagian rapat judul={pilih!.nama as string} keterangan="Semua dianggap hadir. Ubah yang tidak hadir saja, isi jam lemburnya, lalu simpan.">
          <LembarAbsen key={`${pilih!.id}${tanggal}${JSON.stringify(orang)}`} siteId={pilih!.id as string} tanggal={tanggal} orang={orang} />
        </Bagian>
      ) : (
        <Kosong>Belum ada orang yang ditugaskan di lokasi pada tanggal ini.</Kosong>
      )}
    </div>
  );
}
