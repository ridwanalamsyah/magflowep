"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { kabari } from "@/components/kantor/kabar";
import { kirimMutasiDb } from "@/lib/db-mutasi";

/** Catatan absen dari USB, untuk lokasi yang mesinnya tidak tersambung internet. */
export function BerkasMesin({ id }: { id: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [sibuk, setSibuk] = useState(false);

  async function kirim(f: File) {
    if (f.size > 1_900_000) return kabari("Berkasnya terlalu besar. Unduh dari mesin untuk satu bulan saja.", "bahaya");
    setSibuk(true);
    const h = await kirimMutasiDb<{ baris: number; baru: number }>("mesin_berkas", { id, teks: await f.text() });
    setSibuk(false);
    if (input.current) input.current.value = "";
    if (!h.ok || !h.data) return kabari(h.galat ?? "Berkas gagal dibaca. Coba lagi.", "bahaya");
    kabari(h.data.baru ? `${h.data.baru} catatan absen masuk` : "Semua catatan di berkas ini sudah masuk sebelumnya");
    router.refresh();
  }

  return (
    <>
      <button type="button" disabled={sibuk} onClick={() => input.current?.click()} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label whitespace-nowrap">{sibuk ? "Membaca…" : "Unggah dari USB"}</button>
      <input ref={input} type="file" hidden aria-label="Berkas absen dari mesin" accept=".dat,.txt,.csv,text/plain" onChange={(e) => e.target.files?.[0] && void kirim(e.target.files[0])} />
    </>
  );
}
