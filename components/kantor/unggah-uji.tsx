"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { kabari } from "@/components/kantor/kabar";
import { Lembar } from "@/components/kantor/lembar";

/** Laporan hasil uji dari lembar asli yang sudah ditandatangani semua pihak. */
export function UnggahUji({ lokasi, template, hariIni }: { lokasi: { id: string; nama: string }[]; template: { id: string; nama: string }[]; hariIni: string }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [jenis, setJenis] = useState(template[0]?.id ?? "");
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const kelas = "h-11 w-full rounded-lg border border-garis bg-kartu px-3 text-isi focus:border-aksen focus:outline-none";

  async function kirim(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("tujuan", "uji");
    setSibuk(true);
    setGalat(null);
    const res = await fetch("/api/kantor/unggah", { method: "POST", body: fd }).catch(() => null);
    const d = (await res?.json().catch(() => null)) as { ok?: boolean; galat?: string } | null;
    setSibuk(false);
    if (!d?.ok) return setGalat(d?.galat ?? "Unggah gagal. Coba lagi.");
    setBuka(false);
    kabari("Laporan uji tersimpan");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setGalat(null); setBuka(true); }} className="tombol tombol-utama !min-h-10 !px-4 text-label">Unggah laporan uji</button>
      {buka && (
        <Lembar judul="Laporan hasil uji" ket="Unggah lembar asli setelah pengujian selesai dan semua pihak menandatangani." tutup={() => setBuka(false)}>
          <form onSubmit={kirim} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-label text-teks-2">Jenis uji</span>
                <select name="templateId" value={jenis} onChange={(e) => setJenis(e.target.value)} className={kelas}>
                  {template.map((t) => <option key={t.id} value={t.id}>{t.nama}</option>)}
                  <option value="">Lainnya</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-label text-teks-2">Tanggal uji</span>
                <input name="tanggal" type="date" required max={hariIni} defaultValue={hariIni} className={kelas} />
              </label>
              {!jenis && (
                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-label text-teks-2">Nama pengujian</span>
                  <input name="judul" required minLength={3} maxLength={160} placeholder="Contoh: Uji tahanan isolasi kabel 20 kV" className={kelas} />
                </label>
              )}
              <label className="block space-y-1.5">
                <span className="text-label text-teks-2">Lokasi</span>
                <select name="siteId" required className={kelas}>{lokasi.map((l) => <option key={l.id} value={l.id}>{l.nama}</option>)}</select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-label text-teks-2">Kesimpulan di lembar</span>
                <select name="lulus" required defaultValue="" className={kelas}>
                  <option value="" disabled>Pilih</option>
                  <option value="ya">Lulus</option>
                  <option value="tidak">Perlu tindak lanjut</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-label text-teks-2">Lembar asli, PDF, JPG, atau PNG (maks. 15 MB)</span>
              <input name="berkas" type="file" required accept="application/pdf,image/jpeg,image/png" className="block w-full text-label text-teks-2 file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-garis file:bg-kartu file:px-3 file:text-label file:text-teks" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-label text-teks-2">Catatan (opsional)</span>
              <textarea name="catatan" maxLength={2000} rows={3} className="w-full rounded-lg border border-garis bg-kartu px-3 py-2.5 text-isi focus:border-aksen focus:outline-none" />
            </label>
            {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
            <button type="submit" disabled={sibuk} className="tombol tombol-utama">{sibuk ? "Mengunggah…" : "Simpan"}</button>
          </form>
        </Lembar>
      )}
    </>
  );
}
