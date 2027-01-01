"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { kabari } from "@/components/kantor/kabar";
import { kirimMutasiDb } from "@/lib/db-mutasi";
import type { BarisLembar } from "@/lib/server/lembar-absen";
import { hadirKerja, type StatusHari } from "@/lib/status-hari";

const PILIHAN: [StatusHari, string, string][] = [
  ["H", "Hadir", "bg-baik text-kartu"],
  ["IT", "Idle", "bg-aksen text-kartu"],
  ["S", "Sakit", "bg-peringatan text-kartu"],
  ["I", "Izin", "bg-teks-2 text-kartu"],
  ["A", "Alfa", "bg-bahaya text-kartu"],
  ["L", "Libur", "bg-samar text-kartu"],
];

export function LembarAbsen({ siteId, tanggal, orang }: { siteId: string; tanggal: string; orang: BarisLembar[] }) {
  const router = useRouter();
  const [isi, setIsi] = useState(() => Object.fromEntries(orang.map((o) => [o.id, { status: (o.status ?? "H") as StatusHari, jam: o.jam ? String(o.jam).replace(".", ",") : "" }])));
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = (id: string, x: Partial<{ status: StatusHari; jam: string }>) => setIsi((v) => ({ ...v, [id]: { ...v[id], ...x } }));
  const hadir = orang.filter((o) => hadirKerja(isi[o.id].status)).length;
  const baru = orang.every((o) => !o.status);

  async function simpan() {
    const kirim = orang.map((o) => ({ employeeId: o.id, status: isi[o.id].status, jam: Number(isi[o.id].jam.replace(",", ".") || 0) }));
    const salah = orang.find((_, i) => !Number.isFinite(kirim[i].jam) || kirim[i].jam < 0 || kirim[i].jam > 16 || kirim[i].jam * 2 !== Math.round(kirim[i].jam * 2));
    if (salah) return setGalat(`Jam lembur ${salah.nama} belum benar. Isi misalnya 2 atau 2,5.`);
    setSibuk(true);
    setGalat(null);
    const h = await kirimMutasiDb("absen_lembar", { siteId, tanggal, orang: kirim });
    setSibuk(false);
    if (!h.ok) return setGalat(h.galat ?? "Gagal menyimpan. Coba lagi.");
    kabari(`Absen ${orang.length} orang tersimpan`);
    router.refresh();
  }

  return (
    <div>
      <ul className="divide-y divide-garis/70">
        {orang.map((o) => {
          const v = isi[o.id];
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-3">
              <div className="min-w-0 basis-full md:basis-0 md:grow">
                <p className="truncate text-isi text-teks">{o.nama}</p>
                <p className="truncate text-[12px] text-samar">{o.kunci ?? o.jabatan ?? ""}</p>
              </div>
              <div role="radiogroup" aria-label={`Status ${o.nama}`} className="flex overflow-hidden rounded-lg border border-garis">
                {PILIHAN.map(([s, label, kelas]) => {
                  const pilih = v.status === s || (s === "H" && v.status === "E");
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={pilih}
                      disabled={Boolean(o.kunci)}
                      onClick={() => ubah(o.id, { status: s })}
                      className={`h-10 min-w-11 px-2 text-label disabled:cursor-not-allowed ${pilih ? `${kelas} font-medium` : "text-teks-2 enabled:hover:bg-lembar disabled:opacity-40"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-label text-teks-2">
                Lembur
                <input
                  inputMode="decimal"
                  value={hadirKerja(v.status) ? v.jam : ""}
                  disabled={!hadirKerja(v.status) || o.lemburLain}
                  title={o.lemburLain ? "Diatur dari pengajuan lembur di aplikasi" : undefined}
                  onChange={(e) => ubah(o.id, { jam: e.target.value })}
                  aria-label={`Jam lembur ${o.nama}`}
                  className="h-10 w-14 rounded-lg border border-garis bg-kartu text-center tabular-nums focus:border-aksen focus:outline-none disabled:opacity-40"
                />
                jam
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-4 border-t border-garis px-5 py-4">
        <button type="button" onClick={() => void simpan()} disabled={sibuk} className="tombol tombol-utama">
          {sibuk ? "Menyimpan…" : baru ? "Simpan absen" : "Simpan perubahan"}
        </button>
        <p className="text-label text-teks-2">
          {hadir} dari {orang.length} hadir{baru ? ". Belum disimpan." : ""}
        </p>
        {galat && <p role="alert" className="basis-full text-label text-bahaya">{galat}</p>}
      </div>
    </div>
  );
}
