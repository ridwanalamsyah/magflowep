"use client";

import { useState } from "react";

interface Orang {
  id: string;
  nama: string;
  ket: string;
  saya: boolean;
  tetap: boolean;
}

/** Menghapus data percobaan supaya panel bisa dipakai dengan data asli. Akun yang dicentang tetap ada. */
export function Kosongkan({ orang, isi }: { orang: Orang[]; isi: { label: string; n: number }[] }) {
  const [buka, setBuka] = useState(false);
  const [simpan, setSimpan] = useState(() => new Set(orang.filter((o) => o.tetap).map((o) => o.id)));
  const [kode, setKode] = useState("");
  const [kata, setKata] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [selesai, setSelesai] = useState<{ dihapus: number; cadangan: string } | null>(null);
  const hapus = orang.filter((o) => !simpan.has(o.id));

  async function jalankan() {
    setSibuk(true);
    setGalat(null);
    const r = await fetch("/api/kantor/kosongkan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ simpan: [...simpan], kode, konfirmasi: kata }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { galat?: string; dihapus?: number; cadangan?: string } | null;
    setSibuk(false);
    if (!r?.ok || !j?.cadangan) return setGalat(j?.galat ?? "Jawaban server tidak sampai. Muat ulang halaman ini untuk melihat hasilnya sebelum mencoba lagi.");
    setSelesai({ dihapus: j.dihapus ?? 0, cadangan: j.cadangan });
  }

  if (selesai)
    return (
      <div className="space-y-4">
        <p role="status" className="text-isi text-teks">{selesai.dihapus.toLocaleString("id-ID")} baris data sudah dihapus. Unduh cadangan data lamanya dan simpan, untuk berjaga-jaga bila masih dibutuhkan.</p>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/kantor/kosongkan?berkas=${encodeURIComponent(selesai.cadangan)}`} download className="tombol tombol-kedua">Unduh data lama</a>
          <button type="button" className="tombol tombol-utama" onClick={() => window.location.assign("/kantor/proyek")}>Isi proyek pertama</button>
        </div>
      </div>
    );
  if (!buka)
    return <button type="button" className="tombol tombol-kedua" onClick={() => setBuka(true)}>Pilih yang dipertahankan</button>;

  const kelas = "mt-1 block h-11 w-full max-w-60 rounded-tombol border border-garis bg-kartu px-3 text-isi text-teks focus:border-aksen focus:outline-none";
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-isi font-medium text-teks">Akun yang tetap ada</legend>
        <ul className="pl-0.5 mt-1 max-h-96 divide-y divide-garis overflow-y-auto">
          {orang.map((o) => (
            <li key={o.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={simpan.has(o.id)}
                  disabled={o.saya || sibuk}
                  onChange={(e) => {
                    const b = new Set(simpan);
                    if (e.target.checked) b.add(o.id);
                    else b.delete(o.id);
                    setSimpan(b);
                  }}
                  className="size-5 shrink-0 accent-aksen"
                />
                <span className="min-w-0">
                  <span className="block text-isi text-teks">{o.nama}{o.saya ? " (akun yang sedang dipakai)" : ""}</span>
                  <span className="block truncate text-label text-teks-2">{o.ket}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div>
        <p className="text-isi font-medium text-teks">Yang dihapus</p>
        <p className="mt-1 max-w-xl text-label text-teks-2">
          {[hapus.length ? `${hapus.length} akun` : "", ...isi.map((x) => `${x.n.toLocaleString("id-ID")} ${x.label}`)].filter(Boolean).join(", ") || "Tidak ada data kerja"}, beserta semua catatan di dalamnya.
        </p>
        <p className="mt-2 max-w-xl text-label text-teks-2">Alamat, NPWP, rekening, cap, isi situs web, dan pesan dari pengunjung situs tidak ikut dihapus.</p>
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="text-label text-teks-2">
          Kode 6 angka terbaru dari HP
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={kode} onChange={(e) => setKode(e.target.value.replace(/\D/g, ""))} className={kelas} />
        </label>
        <label className="text-label text-teks-2">
          Ketik HAPUS
          <input value={kata} onChange={(e) => setKata(e.target.value.toUpperCase())} autoComplete="off" className={kelas} />
        </label>
      </div>
      {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tombol border border-bahaya/30 bg-kartu text-bahaya" disabled={sibuk || kode.length !== 6 || kata !== "HAPUS"} onClick={() => void jalankan()}>{sibuk ? "Mencadangkan lalu menghapus…" : "Hapus data"}</button>
        <button type="button" className="tombol tombol-kedua" disabled={sibuk} onClick={() => setBuka(false)}>Batal</button>
      </div>
    </div>
  );
}
