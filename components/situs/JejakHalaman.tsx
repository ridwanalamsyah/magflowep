"use client";

import { usePathname } from "next/navigation";

const NAMA: Record<string, string> = {
  layanan: "Layanan",
  tc: "Pengujian dan komisioning",
  kalkulator: "Kalkulator PLTS",
  proyek: "Proyek",
  tentang: "Tentang kami",
  kontak: "Kontak",
  karier: "Karier",
  panduan: "Panduan",
  sektor: "Sektor",
  unduhan: "Unduhan",
  "tanya-jawab": "Tanya jawab",
  "perjalanan-listrik": "Perjalanan listrik",
  "di-dalam-trafo": "Di dalam trafo",
};

/** Susunan halaman untuk mesin pencari, dasar tautan bawah dan alamat rapi di hasil Google. */
export function JejakHalaman({ situs, anak }: { situs: string; anak: Record<string, string> }) {
  const bagian = usePathname().split("/").filter(Boolean);
  const nama = bagian.map((b, i) => (i === 0 ? NAMA[b] : anak[bagian.slice(0, i + 1).join("/")]));
  const putus = nama.findIndex((n) => !n);
  const urut = putus < 0 ? nama : nama.slice(0, putus);
  if (!urut.length) return null;
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Beranda", item: `${situs}/` },
      ...urut.map((n, i) => ({ "@type": "ListItem", position: i + 2, name: n, item: `${situs}/${bagian.slice(0, i + 1).join("/")}` })),
    ],
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />;
}
