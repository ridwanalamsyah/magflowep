"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ambilTautan, tautanPeta, type TitikPeta } from "@/lib/tempat";

interface Tempat extends TitikPeta {
  nama: string;
  tepat: boolean;
  perkiraan?: boolean;
}

const UBIN = 256;
const keX = (lng: number, z: number) => ((lng + 180) / 360) * UBIN * 2 ** z;
const keY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * UBIN * 2 ** z;
};
const dariX = (x: number, z: number) => (x / (UBIN * 2 ** z)) * 360 - 180;
const dariY = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (UBIN * 2 ** z)))) * 180) / Math.PI;
const jepit = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const bulat = (t: TitikPeta): TitikPeta => ({ lat: Math.round(jepit(t.lat, -11, 6.5) * 1e6) / 1e6, lng: Math.round(jepit(t.lng, 94, 141.5) * 1e6) / 1e6 });

export const bacaNilaiTitik = (v: string): TitikPeta | null => {
  const [lat, lng] = v.split(",").map(Number);
  return v && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

/** Peta yang digeser di bawah pin tetap, seperti memilih titik jemput. */
function Peta({ titik, radius, ubah }: { titik: TitikPeta; radius: number; ubah: (t: TitikPeta) => void }) {
  const kotak = useRef<HTMLDivElement>(null);
  const [lebar, setLebar] = useState(0);
  const [z, setZ] = useState(17);
  const [geser, setGeser] = useState({ x: 0, y: 0 });
  const [gagal, setGagal] = useState(false);
  const pegang = useRef<{ id: number; x: number; y: number } | null>(null);
  const tinggi = 280;

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setLebar(e.contentRect.width));
    o.observe(kotak.current!);
    return () => o.disconnect();
  }, []);

  const px = keX(titik.lng, z) - geser.x;
  const py = keY(titik.lat, z) - geser.y;
  const pindah = useCallback((dx: number, dy: number) => ubah(bulat({ lat: dariY(keY(titik.lat, z) - dy, z), lng: dariX(keX(titik.lng, z) - dx, z) })), [titik, z, ubah]);
  const lepas = (e: React.PointerEvent) => {
    if (pegang.current?.id !== e.pointerId) return;
    pegang.current = null;
    if (geser.x || geser.y) pindah(geser.x, geser.y);
    setGeser({ x: 0, y: 0 });
  };

  const ubin: { k: string; url: string; l: number; t: number }[] = [];
  if (lebar) {
    const kiri = px - lebar / 2;
    const atas = py - tinggi / 2;
    for (let x = Math.floor(kiri / UBIN); x * UBIN < kiri + lebar; x++)
      for (let y = Math.floor(atas / UBIN); y * UBIN < atas + tinggi; y++) ubin.push({ k: `${z}/${x}/${y}`, url: `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, l: x * UBIN - kiri, t: y * UBIN - atas });
  }
  const mPerPx = (156543.03392 * Math.cos((titik.lat * Math.PI) / 180)) / 2 ** z;
  const r = radius / mPerPx;

  return (
    <div className="relative overflow-hidden rounded-lg border border-garis">
      <div
        ref={kotak}
        role="application"
        aria-label="Peta lokasi. Geser peta sampai pin tepat di tempatnya, atau pakai tombol panah."
        tabIndex={0}
        style={{ height: tinggi, touchAction: "none" }}
        className="relative cursor-grab overflow-hidden bg-latar select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-aksen active:cursor-grabbing"
        onPointerDown={(e) => {
          if (pegang.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pegang.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => pegang.current?.id === e.pointerId && setGeser({ x: e.clientX - pegang.current.x, y: e.clientY - pegang.current.y })}
        onPointerUp={lepas}
        onPointerCancel={lepas}
        onKeyDown={(e) => {
          const g = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
          if (!g) return;
          e.preventDefault();
          pindah(g[0], g[1]);
        }}
      >
        {ubin.map((u) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={u.k} src={u.url} alt="" draggable={false} onError={() => setGagal(true)} onLoad={() => setGagal(false)} className="pointer-events-none absolute max-w-none" style={{ width: UBIN, height: UBIN, left: u.l, top: u.t }} />
        ))}
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 rounded-full border-2 border-[#0549A4] bg-[#0549A4]/12" style={{ width: r * 2, height: r * 2, transform: "translate(-50%, -50%)" }} />
        <svg aria-hidden viewBox="0 0 32 42" className="pointer-events-none absolute top-1/2 left-1/2 w-8 -translate-x-1/2 -translate-y-full drop-shadow">
          <path d="M16 41C16 41 30 25.5 30 15A14 14 0 0 0 2 15C2 25.5 16 41 16 41Z" fill="#B6302A" stroke="#fff" strokeWidth="2" />
          <circle cx="16" cy="15" r="5" fill="#fff" />
        </svg>
        {gagal && <p className="absolute inset-x-3 top-3 rounded-lg bg-kartu px-3 py-2 text-[12px] text-teks-2">Gambar peta belum termuat. Titiknya tetap bisa disimpan.</p>}
      </div>
      <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-lg border border-garis bg-kartu shadow-sm">
        {([["Perbesar peta", 1, "M3 8h10M8 3v10"], ["Perkecil peta", -1, "M3 8h10"]] as const).map(([label, n, d]) => (
          <button key={label} type="button" aria-label={label} disabled={n > 0 ? z >= 19 : z <= 5} onClick={() => setZ((v) => v + n)} className="grid size-11 place-items-center text-teks hover:bg-latar disabled:opacity-40">
            <svg viewBox="0 0 16 16" aria-hidden className="size-4"><path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        ))}
      </div>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="absolute right-0 bottom-0 bg-white/85 px-1.5 py-0.5 text-[10px] text-[#333]">© OpenStreetMap</a>
    </div>
  );
}

/** Memilih titik lokasi tanpa mengetik koordinat: cari alamat, tempel tautan Google Maps, pakai lokasi sekarang, atau geser peta. */
export function PilihTitik({ nilai, ubah, radius }: { nilai: string; ubah: (v: string) => void; radius: number }) {
  const titik = bacaNilaiTitik(nilai);
  const [q, setQ] = useState("");
  const [hasil, setHasil] = useState<Tempat[] | null>(null);
  const [nama, setNama] = useState("");
  const [sibuk, setSibuk] = useState<"cari" | "sini" | null>(null);
  const [galat, setGalat] = useState("");
  const pasang = useCallback((t: TitikPeta) => ubah(`${t.lat},${t.lng}`), [ubah]);
  const pilih = (t: Tempat) => {
    pasang(bulat(t));
    setNama(t.nama);
    setHasil(null);
  };

  async function cari(teks: string) {
    if (teks.trim().length < 3 || sibuk) return;
    setSibuk("cari");
    setGalat("");
    setHasil(null);
    const res = await fetch(`/api/kantor/tempat?q=${encodeURIComponent(teks.trim())}`).catch(() => null);
    const d = (await res?.json().catch(() => null)) as { tempat?: Tempat[]; galat?: string } | null;
    setSibuk(null);
    if (!res?.ok || !d?.tempat) return setGalat(d?.galat ?? "Sambungan terputus. Coba lagi.");
    if (!d.tempat.length) return setGalat("Alamat tidak ditemukan. Coba nama jalan atau kecamatannya saja, tempel tautan Google Maps, atau pilih di peta.");
    if (d.tempat[0].perkiraan) setGalat("Tempat persisnya tidak ada di peta. Pilih daerahnya, lalu geser peta ke tempatnya.");
    if (d.tempat.length === 1) pilih(d.tempat[0]);
    else setHasil(d.tempat);
  }

  function sini() {
    setGalat("");
    if (!navigator.geolocation) return setGalat("Peramban ini tidak bisa membaca lokasi. Cari alamatnya saja.");
    setSibuk("sini");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setSibuk(null);
        pilih({ ...bulat({ lat: p.coords.latitude, lng: p.coords.longitude }), nama: "Lokasi Anda sekarang", tepat: true });
      },
      (e) => {
        setSibuk(null);
        setGalat(e.code === 1 ? "Izin lokasi belum diberikan di peramban. Izinkan dulu, atau cari alamatnya." : "Lokasi tidak didapat. Coba lagi, atau cari alamatnya.");
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        <input
          type="text"
          value={q}
          aria-label="Alamat, nama tempat, atau tautan Google Maps"
          placeholder="Alamat atau tautan Google Maps"
          onChange={(e) => setQ(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            // Tautan yang ditempel langsung dibuka, tanpa menekan Cari.
            if (/https?:\/\//i.test(t)) {
              e.preventDefault();
              setQ(ambilTautan(t) ?? t.trim());
              void cari(t);
            }
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void cari(q);
          }}
          className="h-11 min-w-0 flex-1 rounded-lg border border-garis px-3 text-isi focus:border-aksen focus:outline-none"
        />
        <button type="button" onClick={() => void cari(q)} disabled={q.trim().length < 3 || sibuk !== null} className="tombol tombol-utama !min-h-11 !px-4 text-label">
          {sibuk === "cari" ? "Mencari…" : "Cari"}
        </button>
      </div>
      <div className="flex flex-wrap gap-x-5">
        <button type="button" onClick={sini} disabled={sibuk !== null} className="min-h-11 text-label font-medium text-aksen hover:underline disabled:opacity-60">
          {sibuk === "sini" ? "Membaca lokasi…" : "Pakai lokasi saya sekarang"}
        </button>
        {!titik && (
          <button type="button" onClick={() => pilih({ lat: -6.9175, lng: 107.6191, nama: "Geser peta ke tempatnya", tepat: false })} className="min-h-11 text-label font-medium text-aksen hover:underline">
            Pilih di peta
          </button>
        )}
      </div>
      {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
      {hasil && (
        <ul aria-label="Hasil pencarian" className="divide-y divide-garis rounded-lg border border-garis">
          {hasil.map((h) => (
            <li key={`${h.lat},${h.lng}`}>
              <button type="button" onClick={() => pilih(h)} className="block min-h-11 w-full px-3 py-2.5 text-left text-label text-teks hover:bg-latar">{h.nama}</button>
            </li>
          ))}
        </ul>
      )}
      {titik && (
        <>
          <Peta titik={titik} radius={radius} ubah={pasang} />
          <p className="text-label text-teks-2">
            {nama ? `${nama}. ` : ""}Geser peta sampai pin tepat di tempatnya. Lingkaran biru adalah area absen.{" "}
            <a href={tautanPeta(titik)} target="_blank" rel="noopener noreferrer" className="font-medium text-aksen hover:underline">Cek di Google Maps</a>
          </p>
        </>
      )}
    </div>
  );
}
