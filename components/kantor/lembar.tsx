"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Lembar isian di atas halaman; di ponsel naik dari bawah. */
export function Lembar({ judul, ket, tutup, children }: { judul: string; ket?: string; tutup: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const awal = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && tutup();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = awal;
      window.removeEventListener("keydown", esc);
    };
  }, [tutup]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={judul} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 sm:items-center sm:p-4" onClick={tutup}>
      <div className="animasi-masuk flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl bg-kartu text-left whitespace-normal sm:rounded-kartu" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-garis px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-isi-lg font-semibold text-teks">{judul}</h2>
            {ket && <p className="text-label text-teks-2">{ket}</p>}
          </div>
          <button type="button" onClick={tutup} aria-label="Tutup" className="-mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-teks-2 hover:bg-latar">
            <svg viewBox="0 0 16 16" aria-hidden className="size-4">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
