"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TombolAksi } from "@/components/kantor/aksi";
import { kabari } from "@/components/kantor/kabar";
import { Lembar } from "@/components/kantor/lembar";
import { kirimMutasiDb } from "@/lib/db-mutasi";
import { jamBaris, type BarisTimesheet } from "@/lib/timesheet";

/** Pilih berkas timesheet dari klien mana pun; isinya dibaca otomatis setelah terunggah. */
export function UnggahTimesheet({ lokasi }: { lokasi: { id: string; nama: string }[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [site, setSite] = useState(lokasi[0]?.id ?? "");
  const [sibuk, setSibuk] = useState<string | null>(null);

  async function kirim(berkas: File[]) {
    let gagal = "";
    for (const [i, f] of berkas.entries()) {
      setSibuk(berkas.length > 1 ? `Mengunggah ${i + 1} dari ${berkas.length}…` : "Mengunggah…");
      const fd = new FormData();
      fd.set("tujuan", "timesheet");
      fd.set("siteId", site);
      fd.set("berkas", f);
      const res = await fetch("/api/kantor/unggah", { method: "POST", body: fd }).catch(() => null);
      const d = (await res?.json().catch(() => null)) as { ok?: boolean; galat?: string } | null;
      if (!d?.ok) gagal = `${f.name}: ${d?.galat ?? "unggah gagal. Coba lagi."}`;
    }
    setSibuk(null);
    if (input.current) input.current.value = "";
    kabari(gagal || "Timesheet tersimpan, isinya sedang dibaca", gagal ? "bahaya" : undefined);
    router.refresh();
    // Bacaan selesai di belakang; halaman menyusul sendiri.
    for (const s of [12, 28]) setTimeout(() => router.refresh(), s * 1000);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {lokasi.length > 1 && (
        <select aria-label="Lokasi" value={site} onChange={(e) => setSite(e.target.value)} className="h-10 max-w-56 rounded-lg border border-garis bg-kartu px-3 text-isi">
          {lokasi.map((l) => <option key={l.id} value={l.id}>{l.nama}</option>)}
        </select>
      )}
      <button type="button" disabled={sibuk !== null} onClick={() => input.current?.click()} className="tombol tombol-utama !min-h-10 !px-4 text-label">{sibuk ?? "Unggah timesheet"}</button>
      <input ref={input} type="file" multiple hidden aria-label="Berkas timesheet" accept="application/pdf,image/jpeg,image/png" onChange={(e) => e.target.files?.length && void kirim([...e.target.files])} />
    </div>
  );
}

const KOSONG: BarisTimesheet = { nama: "", tanggal: "", mulai: "", selesai: "", uraian: "" };

/** Isi hasil bacaan, bisa dibetulkan sambil melihat berkasnya. */
export function IsiTimesheet({ id, berkas, baris: awal, pengawas: pengawasAwal, terbaca }: { id: string; berkas: string[]; baris: BarisTimesheet[]; pengawas: string | null; terbaca: boolean }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [baris, setBaris] = useState<BarisTimesheet[]>(awal);
  const [pengawas, setPengawas] = useState(pengawasAwal ?? "");
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const kelas = "h-10 w-full rounded-lg border border-garis bg-kartu px-2.5 text-isi focus:border-aksen focus:outline-none";
  const ubah = (i: number, x: Partial<BarisTimesheet>) => setBaris((b) => b.map((r, j) => (j === i ? { ...r, ...x } : r)));

  async function simpan() {
    if (baris.some((b) => !b.tanggal)) return setGalat("Ada baris yang belum punya tanggal.");
    setSibuk(true);
    const h = await kirimMutasiDb("timesheet_isi", { id, pengawas, baris });
    setSibuk(false);
    if (!h.ok) return setGalat(h.galat ?? "Timesheet gagal disimpan.");
    setBuka(false);
    kabari("Timesheet tersimpan");
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setBaris(awal.length ? awal : [KOSONG]); setPengawas(pengawasAwal ?? ""); setGalat(null); setBuka(true); }} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label whitespace-nowrap">{terbaca ? "Lihat isi" : "Isi"}</button>
      {buka && (
        <Lembar judul="Isi timesheet" ket="Cocokkan dengan berkasnya, betulkan bila ada yang salah baca." tutup={() => setBuka(false)}>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-label">
            {berkas.map((b, i) => <a key={b} href={`/api/kantor/berkas?path=${encodeURIComponent(b)}`} target="_blank" rel="noreferrer" className="text-aksen hover:underline">{berkas.length > 1 ? `Halaman ${i + 1}` : "Buka berkas"}</a>)}
          </p>
          <ul className="divide-y divide-garis">
            {baris.map((b, i) => (
              <li key={i} className="space-y-2 py-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <input aria-label={`Nama baris ${i + 1}`} placeholder="Nama" value={b.nama} onChange={(e) => ubah(i, { nama: e.target.value })} className={`${kelas} sm:col-span-3`} />
                  <input aria-label={`Tanggal baris ${i + 1}`} type="date" value={b.tanggal} onChange={(e) => ubah(i, { tanggal: e.target.value })} className={kelas} />
                  <input aria-label={`Jam mulai baris ${i + 1}`} type="time" value={b.mulai} onChange={(e) => ubah(i, { mulai: e.target.value })} className={kelas} />
                  <input aria-label={`Jam selesai baris ${i + 1}`} type="time" value={b.selesai} onChange={(e) => ubah(i, { selesai: e.target.value })} className={kelas} />
                </div>
                <div className="flex items-center gap-2">
                  <input aria-label={`Pekerjaan baris ${i + 1}`} placeholder="Pekerjaan" value={b.uraian} onChange={(e) => ubah(i, { uraian: e.target.value })} className={kelas} />
                  <button type="button" onClick={() => setBaris((x) => x.filter((_, j) => j !== i))} className="shrink-0 px-2 py-2.5 text-label text-teks-2 hover:text-bahaya">Hapus</button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setBaris((b) => [...b, { ...KOSONG, nama: b.at(-1)?.nama ?? "" }])} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label">Tambah baris</button>
          <label className="block space-y-1">
            <span className="text-label text-teks-2">Penanda tangan dari klien (opsional)</span>
            <input value={pengawas} maxLength={120} onChange={(e) => setPengawas(e.target.value)} className={kelas} />
          </label>
          <p className="text-label text-teks-2">Total {(Math.round(baris.reduce((n, b) => n + jamBaris(b), 0) * 100) / 100).toLocaleString("id-ID")} jam, termasuk waktu istirahat.</p>
          {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
          <button type="button" disabled={sibuk} onClick={() => void simpan()} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : "Simpan"}</button>
        </Lembar>
      )}
    </>
  );
}

export const BacaUlang = ({ id }: { id: string }) => <TombolAksi aksi="timesheet_baca" payload={{ id }} label="Baca otomatis" />;
