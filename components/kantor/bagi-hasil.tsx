import { Bagian, Sel, Sub, Tabel } from "@/components/kantor/ui";
import { formatRupiah, formatRupiahRingkas } from "@/lib/format";
import { persenTeks, type BagiProyek, type BarisBagi } from "@/lib/investor";

const WARNA: Record<BarisBagi["pihak"], string> = { perusahaan: "bg-aksen", investor: "bg-baik", pekerja: "bg-peringatan" };

function Batang({ judul, total, isi }: { judul: string; total: number | null; isi: { b: BarisBagi; persen: number }[] }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-label text-teks-2">
        <span>{judul}</span>
        {total !== null && <span className="text-isi font-semibold text-teks tabular-nums">{formatRupiah(total)}</span>}
      </p>
      <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-[4px]" role="img" aria-label={`${judul}: ${isi.map((x) => `${x.b.nama} ${persenTeks(x.persen)}`).join(", ")}`}>
        {isi.map((x, i) => (
          <span key={i} className={WARNA[x.b.pihak]} style={{ width: `${x.persen}%` }} />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-label text-teks-2">
        {isi.map((x, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-[2px] ${WARNA[x.b.pihak]}`} aria-hidden />
            {x.b.nama} <span className="font-semibold text-teks tabular-nums">{persenTeks(x.persen)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Siapa menanggung modal proyek dan siapa menerima labanya, termasuk bagian perusahaan sendiri. */
export function ModalDanBagiHasil({ d, selesai, judul = "Modal dan bagi hasil" }: { d: BagiProyek; selesai: boolean; judul?: string }) {
  const untung = d.laba !== null && d.laba > 0;
  const persen = (p: number | null) => (p === null ? "–" : persenTeks(p));
  const rupiah = (x: number | null) => (x === null ? "–" : formatRupiah(x));
  return (
    <Bagian judul={judul} keterangan="Laba dibagi menurut perjanjian investor. Sisanya milik Magflow.">
      {d.lebih && <p role="alert" className="mb-4 rounded-lg bg-lembut-bahaya px-4 py-3 text-label text-teks">Jumlah jatah investor dan pekerja lebih dari 100% laba. Periksa perjanjiannya.</p>}
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        {d.kebutuhan !== null && <Batang judul="Modal proyek" total={d.kebutuhan} isi={d.baris.filter((b) => b.persenModal).map((b) => ({ b, persen: b.persenModal! }))} />}
        {!d.lebih && <Batang judul={selesai ? "Laba proyek" : "Perkiraan laba proyek"} total={d.laba} isi={d.baris.filter((b) => b.persenLaba).map((b) => ({ b, persen: b.persenLaba! }))} />}
      </div>
      <div className="mt-6">
        <Tabel kepala={["Pihak", "Modal", "Bagian laba", "Laba diterima", "Modal dan laba"]} kanan={[1, 2, 3, 4]}>
          {d.baris.map((b, i) => (
            <tr key={i}>
              <Sel>
                <span className="font-medium">{b.nama}</span>
                {b.ket && <Sub>{b.ket}</Sub>}
              </Sel>
              <Sel kanan>
                {rupiah(b.modal)}
                {b.persenModal !== null && <Sub>{persenTeks(b.persenModal)} dari modal</Sub>}
              </Sel>
              <Sel kanan>{persen(b.persenLaba)}</Sel>
              <Sel kanan>{rupiah(b.laba)}</Sel>
              <Sel kanan>{untung && b.laba !== null && (b.modal !== null || b.pihak === "pekerja") ? formatRupiah((b.modal ?? 0) + b.laba) : "–"}</Sel>
            </tr>
          ))}
        </Tabel>
      </div>
      <p className="mt-4 text-label text-pretty text-samar">
        {d.kebutuhan === null ? "RAB belum diisi, jadi modal Magflow belum bisa dihitung. " : "Modal Magflow adalah RAB dikurangi modal investor. "}
        {d.laba === null
          ? "Laba belum bisa diperkirakan. Isi dulu nilai kontrak dan RAB."
          : !untung
            ? "Proyek ini belum untung, jadi belum ada laba yang dibagi."
            : `${selesai ? "Laba" : "Perkiraan laba"} ${formatRupiahRingkas(d.laba)} adalah nilai kontrak dikurangi biaya.`}
      </p>
    </Bagian>
  );
}
