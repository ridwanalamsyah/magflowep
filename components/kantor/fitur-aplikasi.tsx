"use client";

import { useState } from "react";
import { kabari } from "@/components/kantor/kabar";
import { kirimMutasiDb } from "@/lib/db-mutasi";
import { FITUR_APLIKASI } from "@/lib/fitur-aplikasi";

/** Sakelar fitur aplikasi HP. Yang dimatikan hilang dari menu HP; datanya tetap tersimpan. */
export function FiturAplikasi({ mati: awal }: { mati: string[] }) {
  const [mati, setMati] = useState(() => new Set(awal));
  const [sibuk, setSibuk] = useState<string | null>(null);

  async function ubah(kunci: string, label: string) {
    const nyala = mati.has(kunci);
    setSibuk(kunci);
    const h = await kirimMutasiDb("fitur_aplikasi", { kunci, nyala });
    setSibuk(null);
    if (!h.ok) return kabari(h.galat ?? "Pilihan gagal disimpan.", "bahaya");
    setMati((m) => {
      const b = new Set(m);
      if (nyala) b.delete(kunci);
      else b.add(kunci);
      return b;
    });
    kabari(`${label} ${nyala ? "dinyalakan" : "dimatikan"}`);
  }

  return (
    <div className="space-y-7">
      {FITUR_APLIKASI.map((k) => (
        <section key={k.kelompok}>
          <h3 className="text-isi font-semibold text-teks">{k.kelompok}</h3>
          <ul className="mt-1 divide-y divide-garis">
            {k.isi.map(([kunci, label, ket]) => {
              const nyala = !mati.has(kunci);
              return (
                <li key={kunci} className="flex items-center justify-between gap-6 py-3">
                  <div className="min-w-0">
                    <p className={`text-isi font-medium ${nyala ? "text-teks" : "text-samar"}`}>{label}</p>
                    <p className="text-label text-teks-2">{ket}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={nyala}
                    aria-label={label}
                    disabled={sibuk !== null}
                    onClick={() => void ubah(kunci, label)}
                    className="-m-2 flex shrink-0 items-center gap-2.5 p-2 text-label text-teks-2 disabled:opacity-60"
                  >
                    <span className="w-9 text-right">{nyala ? "Nyala" : "Mati"}</span>
                    <span aria-hidden className={`relative h-7 w-12 rounded-lg transition-colors ${nyala ? "bg-aksen" : "bg-samar/40"}`}>
                      <span className={`absolute top-1 left-1 size-5 rounded-[5px] bg-white transition-transform ${nyala ? "translate-x-5" : ""}`} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
