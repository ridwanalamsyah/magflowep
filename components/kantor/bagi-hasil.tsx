import { Bagian, Sel, Sub, Tabel } from "@/components/kantor/ui";
import { formatRupiah, formatRupiahRingkas } from "@/lib/format";
import { biayaNaik, persenTeks, type BagiProyek, type BarisBagi } from "@/lib/investor";
import type { BagiProyekLengkap } from "@/lib/server/investor";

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

/** Tanpa isian modal, angkanya hanya kebutuhan biaya menurut RAB, bukan uang yang sudah disetor. */
export const labelModal = (diisi: boolean) => (diisi ? "Modal disetor" : "Kebutuhan biaya");
const persenDariModal = (laba: number, modal: number | null) => (modal && laba <= modal ? `${persenTeks(Math.round((laba / modal) * 1000) / 10)} dari modal` : undefined);

/** Empat angka yang menjawab: berapa nilai proyeknya, berapa modalnya, dan berapa untungnya. */
export function AngkaLaba({ kontrak, modal, modalDiisi, rencanaBiaya, labaRencana, laba, selesai }: { kontrak: number; modal: number | null; modalDiisi: boolean; rencanaBiaya: number; labaRencana: number | null; laba: number | null; selesai: boolean }) {
  const putar = modalDiisi && modal ? Math.max(0, rencanaBiaya - modal) : 0;
  const beda = labaRencana !== null && laba !== null ? laba - labaRencana : 0;
  const isi: { label: string; nilai: number | null; ket?: string; nada?: string }[] = [
    { label: "Nilai proyek", nilai: kontrak || null },
    { label: labelModal(modalDiisi), nilai: modal, ket: putar ? `Ditambah ${formatRupiahRingkas(putar)} perputaran pembayaran klien, total biaya ${formatRupiahRingkas(rencanaBiaya)}` : undefined },
    { label: "Rencana untung", nilai: labaRencana, ket: labaRencana !== null ? persenDariModal(labaRencana, modal) : "Isi nilai kontrak dan RAB" },
    {
      label: selesai ? "Untung akhir" : "Perkiraan untung sekarang",
      nilai: laba,
      ket: laba !== null ? persenDariModal(laba, modal) : undefined,
      nada: laba === null ? undefined : laba < 0 ? "text-bahaya" : beda < 0 ? "text-peringatan" : "text-baik",
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-6 lg:grid-cols-4">
      {isi.map((x) => (
        <div key={x.label}>
          <dt className="text-label text-teks-2">{x.label}</dt>
          <dd className={`mt-1 text-[24px] leading-tight font-semibold tracking-[-0.02em] tabular-nums ${x.nada ?? "text-teks"}`}>{x.nilai === null ? "–" : formatRupiahRingkas(x.nilai)}</dd>
          {x.ket && <dd className="mt-0.5 text-label text-samar">{x.ket}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Kenapa untungnya berubah dari rencana, dalam kalimat. */
export function SebabLaba({ labaRencana, laba, biaya }: { labaRencana: number | null; laba: number | null; biaya: { label: string; rencana: number; terpakai: number }[] }) {
  if (labaRencana === null || laba === null || laba >= labaRencana) return null;
  const naik = biayaNaik(biaya);
  return (
    <div className="rounded-lg bg-lembut-waspada px-4 py-3 text-label text-teks">
      <p className="font-semibold">Untung turun {formatRupiah(labaRencana - laba)} dari rencana karena biaya naik.</p>
      <ul className="mt-1 space-y-0.5">
        {naik.map((x) => (
          <li key={x.label}>
            {x.label}: rencana {formatRupiahRingkas(x.rencana)}, sudah {formatRupiahRingkas(x.terpakai)}, naik {formatRupiahRingkas(x.naik)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Siapa menanggung modal proyek dan siapa menerima labanya, termasuk bagian perusahaan sendiri. */
export function IsiBagiHasil({ d, selesai, modalDiisi }: { d: BagiProyek; selesai: boolean; modalDiisi: boolean }) {
  const rupiah = (x: number | null) => (x === null ? "–" : formatRupiah(x));
  return (
    <>
      {d.lebih && <p role="alert" className="mb-4 rounded-lg bg-lembut-bahaya px-4 py-3 text-label text-teks">Jumlah jatah investor dan pekerja lebih dari 100% laba. Periksa perjanjiannya.</p>}
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        {d.kebutuhan !== null && <Batang judul={labelModal(modalDiisi)} total={d.kebutuhan} isi={d.baris.filter((b) => b.persenModal).map((b) => ({ b, persen: b.persenModal! }))} />}
        {!d.lebih && <Batang judul={selesai ? "Untung proyek" : "Perkiraan untung sekarang"} total={d.laba} isi={d.baris.filter((b) => b.persenLaba).map((b) => ({ b, persen: b.persenLaba! }))} />}
      </div>
      <div className="mt-6">
        <Tabel kepala={["Pihak", "Modal", "Bagian untung", "Menurut rencana", selesai ? "Untung akhir" : "Perkiraan sekarang"]} kanan={[1, 2, 3, 4]}>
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
              <Sel kanan>{b.bagian ?? (b.persenLaba === null ? "–" : persenTeks(b.persenLaba))}</Sel>
              <Sel kanan>{rupiah(b.labaRencana)}</Sel>
              <Sel kanan>
                <span className="font-semibold">{rupiah(b.laba)}</span>
              </Sel>
            </tr>
          ))}
        </Tabel>
      </div>
      <p className="mt-4 text-label text-pretty text-samar">
        {d.kebutuhan === null ? "Modal belum diisi. " : modalDiisi ? "" : "Modal disetor belum diisi di data proyek, jadi dihitung dari RAB. "}
        {d.laba === null
          ? "Untung belum bisa diperkirakan karena nilai kontrak atau RAB belum diisi."
          : d.laba <= 0
            ? "Proyek ini belum untung, jadi belum ada yang dibagi."
            : `Untung adalah nilai proyek dikurangi semua biaya.${selesai ? "" : " Biaya yang belum keluar dihitung sesuai rencana."}`}
      </p>
    </>
  );
}

export function ModalDanBagiHasil({ x, judul = "Modal dan bagi hasil", angka = false }: { x: BagiProyekLengkap; judul?: string; angka?: boolean }) {
  return (
    <Bagian judul={judul} keterangan="Untung dibagi menurut perjanjian investor. Sisanya milik Magflow.">
      {angka && (
        <div className="mb-7 space-y-5">
          <AngkaLaba rencanaBiaya={x.rencanaBiaya} kontrak={x.kontrak} modalDiisi={x.modalDiisi} modal={x.d.kebutuhan} labaRencana={x.d.labaRencana} laba={x.d.laba} selesai={x.selesai} />
          <SebabLaba labaRencana={x.d.labaRencana} laba={x.d.laba} biaya={x.biaya} />
        </div>
      )}
      <IsiBagiHasil modalDiisi={x.modalDiisi} d={x.d} selesai={x.selesai} />
    </Bagian>
  );
}
