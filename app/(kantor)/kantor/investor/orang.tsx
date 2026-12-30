import Link from "next/link";
import { Bagian, Kosong, Lencana, Saring, Sel, Sub, Tabel, type Nada } from "@/components/kantor/ui";
import { formatRupiahRingkas, formatTanggalPendek } from "@/lib/format";
import { UMUM } from "@/lib/investor";
import { keadaanTugas, kalimatTugas } from "@/lib/penugasan";
import { konteksKantor } from "@/lib/server/kantor";
import { hariIniWib } from "@/lib/server/investor";

export interface ModalOrang {
  id: string;
  employeeId: string;
  modal: number;
  posisi: Map<string, number>;
  /** Bagi hasil yang sudah dibayar per tempat modal. */
  hasil: Map<string, number>;
  dibayar: number;
  terjadwal: { nominal: number; jadwal: string } | null;
}

type Kelompok = "pekerja" | "investor" | "keduanya" | "pengurus";
const LABEL: Record<Kelompok, [string, Nada]> = {
  pekerja: ["Pekerja", "netral"],
  investor: ["Investor", "baik"],
  keduanya: ["Pekerja dan investor", "aksen"],
  pengurus: ["Pengurus", "netral"],
};

/** Satu daftar untuk direktur: siapa bekerja di mana, modalnya di proyek mana, dan hasil yang sudah diterima. */
export async function Orang({ modal, namaProyek, pilih }: { modal: ModalOrang[]; namaProyek: Map<string, string>; pilih?: string }) {
  const ctx = await konteksKantor();
  const hari = hariIniWib();
  const [{ data: emp }, { data: tugas }] = await Promise.all([
    ctx.admin.from("employees").select("id, nama, jabatan, jenis, status_kontrak, aktif").order("nama"),
    ctx.admin.from("assignments").select("employee_id, tanggal_mulai, tanggal_selesai, sites(nama, projects(nama))").or(`tanggal_selesai.is.null,tanggal_selesai.gte.${hari}`).order("tanggal_mulai"),
  ]);
  const milik = new Map(modal.map((m) => [m.employeeId, m]));
  const semua = (emp ?? [])
    .filter((e) => milik.has(e.id as string) || (e.jenis === "internal" && e.aktif))
    .map((e) => {
      const m = milik.get(e.id as string) ?? null;
      const pengurus = e.jenis === "internal" && e.status_kontrak === "eksternal";
      return {
        id: e.id as string,
        nama: e.nama as string,
        jabatan: (e.jabatan as string) ?? "",
        aktif: Boolean(e.aktif),
        internal: e.jenis === "internal",
        kelompok: (e.jenis !== "internal" ? "investor" : m ? "keduanya" : pengurus ? "pengurus" : "pekerja") as Kelompok,
        label: m && pengurus ? "Pengurus dan investor" : null,
        m,
        tugas: (tugas ?? [])
          .filter((t) => t.employee_id === e.id)
          .map((t) => {
            const r = { mulai: t.tanggal_mulai as string, selesai: (t.tanggal_selesai as string | null) ?? null };
            const s = t.sites as unknown as { nama: string; projects: { nama: string } | null } | null;
            return { nama: s?.projects?.nama ?? s?.nama ?? "", ket: kalimatTugas(r, hari), nanti: keadaanTugas(r, hari) === "mendatang" };
          }),
      };
    });
  const jumlah = (k: Kelompok) => semua.filter((o) => o.kelompok === k).length;
  const aktif = pilih && pilih in LABEL ? (pilih as Kelompok) : null;
  const tampil = aktif ? semua.filter((o) => o.kelompok === aktif) : semua;
  const url = (k?: string) => `/kantor/investor?tab=orang${k ? `&siapa=${k}` : ""}`;

  return (
    <div>
      <Saring
        label="Tampilkan"
        aktif={aktif ?? "semua"}
        item={[
          { id: "semua", label: `Semua (${semua.length})`, href: url() },
          { id: "pekerja", label: `Pekerja saja (${jumlah("pekerja")})`, href: url("pekerja") },
          { id: "investor", label: `Investor saja (${jumlah("investor")})`, href: url("investor") },
          { id: "keduanya", label: `Bekerja dan investasi (${jumlah("keduanya")})`, href: url("keduanya") },
        ]}
      />
      <Bagian rapat keterangan="Gaji dan bagi hasil dicatat terpisah. Gajinya ada di Payroll.">
        {tampil.length === 0 ? (
          <div className="p-5">
            <Kosong>Belum ada orang di kelompok ini.</Kosong>
          </div>
        ) : (
          <div className="px-5">
            <Tabel kepala={["Orang", "Bekerja di", "Modal di", "Bagi hasil dibayar"]} kanan={[3]}>
              {tampil.map((o) => {
                const [label, nada] = LABEL[o.kelompok];
                return (
                  <tr key={o.id}>
                    <Sel>
                      <Link prefetch={false} href={o.internal ? `/kantor/tim/${o.id}` : `/kantor/investor/${o.m!.id}`} className="font-medium text-teks hover:text-aksen">
                        {o.nama}
                      </Link>
                      {o.internal && o.jabatan && <Sub>{o.jabatan}</Sub>}
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        <Lencana nada={nada}>{o.label ?? label}</Lencana>
                        {!o.aktif && <Lencana nada="netral">Nonaktif</Lencana>}
                      </span>
                    </Sel>
                    <Sel>
                      {o.tugas.length ? (
                        <ul className="space-y-1.5">
                          {o.tugas.map((t, i) => (
                            <li key={i} className={t.nanti ? "text-teks-2" : undefined}>
                              {t.nama}
                              <Sub>{t.ket}</Sub>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-samar">{o.internal ? "Kantor" : "Tidak bekerja"}</span>
                      )}
                    </Sel>
                    <Sel>
                      {o.m ? <Tempat m={o.m} namaProyek={namaProyek} /> : <span className="text-samar">Tidak ada</span>}
                    </Sel>
                    <Sel kanan>
                      {o.m ? (
                        <span className="block">
                          {formatRupiahRingkas(o.m.dibayar)}
                          {o.m.terjadwal && (
                            <Sub>
                              {formatRupiahRingkas(o.m.terjadwal.nominal)} lagi, {formatTanggalPendek(o.m.terjadwal.jadwal)}
                            </Sub>
                          )}
                          <Link prefetch={false} href={`/kantor/investor/${o.m.id}`} className="mt-1 block text-label font-medium text-aksen hover:underline">
                            Rincian modal
                          </Link>
                        </span>
                      ) : (
                        <span className="text-samar">–</span>
                      )}
                    </Sel>
                  </tr>
                );
              })}
            </Tabel>
          </div>
        )}
      </Bagian>
    </div>
  );
}

function Tempat({ m, namaProyek }: { m: ModalOrang; namaProyek: Map<string, string> }) {
  const nama = (t: string) => (t === UMUM ? "Perusahaan secara umum" : (namaProyek.get(t) ?? "Proyek"));
  // Modal yang sudah dipindah tetap ditampilkan bila pernah menghasilkan.
  const tempat = [...new Set([...m.posisi.keys(), ...m.hasil.keys()])];
  const ditempatkan = [...m.posisi.values()].reduce((a, x) => a + x, 0);
  const sisa = m.modal - ditempatkan;
  if (!tempat.length && sisa <= 0) return <span className="text-samar">Belum ada setoran</span>;
  return (
    <ul className="space-y-1.5">
      {tempat.map((t) => (
        <li key={t}>
          {nama(t)}
          <Sub>
            {m.posisi.get(t) ? `modal ${formatRupiahRingkas(m.posisi.get(t)!)}` : "modal sudah dipindah"}
            {m.hasil.get(t) ? `, hasil ${formatRupiahRingkas(m.hasil.get(t)!)}` : ""}
          </Sub>
        </li>
      ))}
      {sisa > 0 && (
        <li>
          Belum ditempatkan
          <Sub>{formatRupiahRingkas(sisa)}</Sub>
        </li>
      )}
    </ul>
  );
}
