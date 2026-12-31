"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { kabari } from "@/components/kantor/kabar";
import { Lembar } from "@/components/kantor/lembar";
import { kirimMutasiDb } from "@/lib/db-mutasi";

const ISIAN = "h-11 w-full rounded-lg border border-garis bg-kartu px-3 text-isi text-teks focus:border-aksen focus:outline-none";
const rupiah = (v: string) => v.replace(/\D/g, "").slice(0, 8).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const angka = (v: string) => Number(v.replace(/\D/g, "") || 0);

interface Baris {
  kunci: string;
  nama: string;
  upah: string;
}
const barisBaru = (nama = ""): Baris => ({ kunci: crypto.randomUUID(), nama, upah: "" });

/** Isi cepat pekerja lepas: lokasi dan upah sekali untuk semua, lalu tinggal menulis nama. */
export function PekerjaLepas({ lokasi, label = "Tambah pekerja lepas" }: { lokasi: { id: string; nama: string }[]; label?: string }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [site, setSite] = useState("");
  const [upah, setUpah] = useState("");
  const [jabatan, setJabatan] = useState("");
  const [baris, setBaris] = useState<Baris[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<{ nama: string; nomor: number }[] | null>(null);
  const tutup = useCallback(() => setBuka(false), []);
  const isi = baris.filter((b) => b.nama.trim());
  const ganti = (i: number, x: Partial<Baris>) => setBaris((l) => l.map((b, n) => (n === i ? { ...b, ...x } : b)));

  function mulai() {
    setBaris([barisBaru(), barisBaru(), barisBaru()]);
    setSite(lokasi.length === 1 ? lokasi[0].id : "");
    setUpah("");
    setJabatan("");
    setGalat(null);
    setHasil(null);
    setBuka(true);
  }

  /** Daftar nama dari WhatsApp atau Excel bisa ditempel sekaligus. */
  function tempel(i: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const nama = e.clipboardData.getData("text").split(/\r?\n/).map((n) => n.replace(/^\s*\d+[.)]\s*/, "").split("\t")[0].trim()).filter(Boolean).slice(0, 50);
    if (nama.length < 2) return;
    e.preventDefault();
    setBaris((l) => [...l.slice(0, i), ...nama.map((n) => barisBaru(n)), ...l.slice(i + 1).filter((b) => b.nama.trim())].slice(0, 50));
  }

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    setGalat(null);
    const h = await kirimMutasiDb<{ orang: { nama: string; nomor: number }[] }>("pekerja_lepas_tambah", {
      siteId: site, upah: angka(upah), jabatan: jabatan.trim() || undefined,
      orang: isi.map((b) => ({ nama: b.nama.trim(), ...(b.upah ? { upah: angka(b.upah) } : {}) })),
    });
    setSibuk(false);
    if (!h.ok || !h.data) return setGalat(h.galat ?? "Gagal menyimpan. Coba lagi.");
    setHasil(h.data.orang);
    kabari(`${h.data.orang.length} orang tersimpan`);
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={mulai} className="tombol tombol-utama !min-h-9 !px-3.5 text-label whitespace-nowrap">{label}</button>
      {buka && (
        <Lembar judul={hasil ? "Tinggal daftarkan jarinya" : "Pekerja lepas"} ket={hasil ? "Cari nomor atau namanya di mesin atau laptop absen, lalu tempelkan jarinya." : "Tidak perlu nomor HP. Absennya lewat mesin sidik jari."} tutup={tutup}>
          {hasil ? (
            <div className="space-y-4">
              <ul className="divide-y divide-garis">
                {hasil.map((o) => (
                  <li key={o.nomor} className="flex items-center justify-between gap-4 py-3">
                    <span className="text-isi text-teks">{o.nama}</span>
                    <span className="text-judul-sm font-semibold text-teks tabular-nums">{o.nomor}</span>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={tutup} className="tombol tombol-utama">Selesai</button>
            </div>
          ) : (
            <form onSubmit={kirim} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="col-span-2 block space-y-1">
                  <span className="text-label text-teks-2">Bekerja di</span>
                  <select value={site} required onChange={(e) => setSite(e.target.value)} className={ISIAN}>
                    <option value="">Pilih lokasi</option>
                    {lokasi.map((l) => <option key={l.id} value={l.id}>{l.nama}</option>)}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-label text-teks-2">Upah per hari (Rp)</span>
                  <input inputMode="numeric" required value={upah} onChange={(e) => setUpah(rupiah(e.target.value))} placeholder="150.000" autoComplete="off" className={ISIAN} />
                </label>
                <label className="block space-y-1">
                  <span className="text-label text-teks-2">Pekerjaan <span className="text-samar">(opsional)</span></span>
                  <input value={jabatan} onChange={(e) => setJabatan(e.target.value)} placeholder="Helper" autoComplete="off" className={ISIAN} />
                </label>
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-[1fr_8rem] gap-3 text-label text-teks-2">
                  <span>Nama</span>
                  <span>Upah lain</span>
                </div>
                {baris.map((b, i) => (
                  <div key={b.kunci} className="grid grid-cols-[1fr_8rem] gap-3">
                    <input aria-label={`Nama orang ke-${i + 1}`} value={b.nama} onChange={(e) => ganti(i, { nama: e.target.value })} onPaste={(e) => tempel(i, e)} maxLength={120} autoComplete="off" className={ISIAN} />
                    <input aria-label={`Upah lain orang ke-${i + 1}`} inputMode="numeric" value={b.upah} placeholder={upah || "Sama"} onChange={(e) => ganti(i, { upah: rupiah(e.target.value) })} autoComplete="off" className={ISIAN} />
                  </div>
                ))}
                {baris.length < 50 && (
                  <button type="button" onClick={() => setBaris((l) => [...l, barisBaru()])} className="min-h-11 text-label font-medium text-aksen hover:underline">Tambah baris</button>
                )}
                <p className="text-label text-samar">Punya daftar nama? Salin lalu tempel di kolom nama pertama.</p>
              </div>
              {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
              <button type="submit" disabled={sibuk || !site || !upah || !isi.length} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : isi.length ? `Simpan ${isi.length} orang` : "Simpan"}</button>
            </form>
          )}
        </Lembar>
      )}
    </>
  );
}
