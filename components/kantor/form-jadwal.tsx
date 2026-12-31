"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { kabari } from "@/components/kantor/kabar";
import { Lembar } from "@/components/kantor/lembar";
import { kirimMutasiDb } from "@/lib/db-mutasi";

const JENIS = [["pindah", "Pindah lokasi"], ["jam", "Jam lain"], ["libur", "Libur"]] as const;

/** Mengubah jadwal satu orang untuk tanggal tertentu. Setelah tanggal selesai, jadwalnya kembali sendiri. */
export function UbahJadwal({ orang, lokasi }: { orang: { id: string; nama: string }[]; lokasi: { id: string; nama: string }[] }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [jenis, setJenis] = useState<(typeof JENIS)[number][0]>("pindah");
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const kelas = "h-11 w-full rounded-lg border border-garis bg-kartu px-3 text-isi focus:border-aksen focus:outline-none";

  async function simpan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()])) as Record<string, string>;
    setSibuk(true);
    setGalat(null);
    const h = await kirimMutasiDb("jadwal_ubah", {
      employeeIds: [f.orang], jenis, mulai: f.mulai, selesai: f.selesai || f.mulai, alasan: f.alasan,
      ...(jenis === "pindah" ? { siteTujuanId: f.tujuan } : {}),
      ...(jenis === "jam" ? { jamMasuk: f.masuk, jamPulang: f.pulang } : {}),
    });
    setSibuk(false);
    if (!h.ok) return setGalat(h.galat ?? "Jadwal gagal disimpan.");
    setBuka(false);
    kabari("Jadwal diubah, orangnya sudah diberi tahu");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setGalat(null); setBuka(true); }} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label">Ubah jadwal</button>
      {buka && (
        <Lembar judul="Ubah jadwal" ket="Setelah tanggal selesai, jadwalnya kembali seperti semula." tutup={() => setBuka(false)}>
          <form onSubmit={simpan} className="space-y-4">
            <label className="block space-y-1"><span className="text-label text-teks-2">Karyawan</span>
              <select name="orang" required defaultValue="" className={kelas}><option value="" disabled>Pilih orang</option>{orang.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</select>
            </label>
            <fieldset><legend className="text-label text-teks-2">Perubahan</legend>
              <div className="mt-1 flex rounded-lg bg-latar p-1">
                {JENIS.map(([k, l]) => <button key={k} type="button" aria-pressed={jenis === k} onClick={() => setJenis(k)} className={`h-10 flex-1 rounded-md text-label ${jenis === k ? "bg-kartu font-medium text-teks shadow-sm" : "text-teks-2"}`}>{l}</button>)}
              </div>
            </fieldset>
            {jenis === "pindah" && <label className="block space-y-1"><span className="text-label text-teks-2">Pindah ke</span>
              <select name="tujuan" required defaultValue="" className={kelas}><option value="" disabled>Pilih lokasi</option>{lokasi.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</select>
            </label>}
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1"><span className="text-label text-teks-2">Mulai</span><input name="mulai" type="date" required className={kelas} /></label>
              <label className="space-y-1"><span className="text-label text-teks-2">Sampai (opsional)</span><input name="selesai" type="date" className={kelas} /></label>
              {jenis === "jam" && <>
                <label className="space-y-1"><span className="text-label text-teks-2">Jam masuk</span><input name="masuk" type="time" required className={kelas} /></label>
                <label className="space-y-1"><span className="text-label text-teks-2">Jam pulang</span><input name="pulang" type="time" required className={kelas} /></label>
              </>}
            </div>
            <label className="block space-y-1"><span className="text-label text-teks-2">Alasan</span><input name="alasan" required maxLength={300} className={kelas} /></label>
            {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
            <button disabled={sibuk} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : "Simpan"}</button>
          </form>
        </Lembar>
      )}
    </>
  );
}
