"use client";

import { useCallback, useState } from "react";
import { FormAksi, type PropsForm } from "@/components/kantor/aksi";
import { Lembar } from "@/components/kantor/lembar";

const VARIAN = { utama: "tombol tombol-utama", kedua: "tombol tombol-kedua" } as const;

/** Tombol yang membuka form singkat di atas halaman; di ponsel naik dari bawah. Isi tambahan tampil di atas formnya. */
export function FormLembar({ label, judul, ket, varian = "kedua", children, ...form }: { label: string; judul: string; ket?: string; varian?: keyof typeof VARIAN; children?: React.ReactNode } & Omit<PropsForm, "bisaTutup" | "onSelesai">) {
  const [buka, setBuka] = useState(false);
  const tutup = useCallback(() => setBuka(false), []);
  return (
    <>
      <button type="button" onClick={() => setBuka(true)} className={`${VARIAN[varian]} !min-h-9 !px-3.5 text-label whitespace-nowrap`}>
        {label}
      </button>
      {buka && (
        <Lembar judul={judul} ket={ket} tutup={tutup}>
          {children}
          <FormAksi {...form} onSelesai={tutup} />
        </Lembar>
      )}
    </>
  );
}
