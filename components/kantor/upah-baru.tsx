"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { kabari } from "@/components/kantor/kabar";
import { kirimMutasiDb } from "@/lib/db-mutasi";

const ISIAN = "h-11 w-full rounded-lg border border-garis bg-kartu px-3 text-isi text-teks tabular-nums focus:border-aksen focus:outline-none";
const rupiah = (v: string) => v.replace(/\D/g, "").slice(0, 8).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const angka = (v: string) => Number(v.replace(/\D/g, "") || 0);

/** Upah pekerja yang namanya ditambahkan dari laptop absen. Yang dikosongkan boleh diisi lain waktu. */
export function UpahBaru({ orang }: { orang: { id: string; nama: string; lokasi: string | null }[] }) {
  const router = useRouter();
  const [upah, setUpah] = useState<Record<string, string>>({});
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const isi = orang.filter((o) => angka(upah[o.id] ?? "") > 0);
  const pertama = isi[0] ? upah[isi[0].id] : "";

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    if (sibuk || !isi.length) return;
    setSibuk(true);
    setGalat(null);
    const h = await kirimMutasiDb<{ jumlah: number }>("mesin_upah", { orang: isi.map((o) => ({ employeeId: o.id, upah: angka(upah[o.id]) })) });
    setSibuk(false);
    if (!h.ok) return setGalat(h.galat ?? "Gagal menyimpan. Coba lagi.");
    setUpah({});
    kabari(`Upah ${h.data?.jumlah ?? isi.length} orang tersimpan`);
    router.refresh();
  }

  return (
    <form onSubmit={kirim}>
      <ul className="divide-y divide-garis">
        {orang.map((o) => (
          <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-4 py-3">
            <span className="min-w-0">
              <Link href={`/kantor/tim/${o.id}`} className="block truncate text-isi font-medium text-teks hover:underline">{o.nama}</Link>
              <span className="block truncate text-label text-samar">{o.lokasi ?? "Belum ada lokasi"}</span>
            </span>
            <input inputMode="numeric" aria-label={`Upah per hari ${o.nama} (Rp)`} placeholder="Rp per hari" value={upah[o.id] ?? ""} onChange={(e) => setUpah((u) => ({ ...u, [o.id]: rupiah(e.target.value) }))} autoComplete="off" className={ISIAN} />
          </li>
        ))}
      </ul>
      {galat && <p role="alert" className="mt-2 text-label text-bahaya">{galat}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={sibuk || !isi.length} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : isi.length ? `Simpan upah ${isi.length} orang` : "Simpan upah"}</button>
        {pertama && isi.length < orang.length && (
          <button type="button" onClick={() => setUpah((u) => Object.fromEntries(orang.map((o) => [o.id, u[o.id] || pertama])))} className="tombol tombol-kedua">Samakan semua Rp{pertama}</button>
        )}
      </div>
    </form>
  );
}
