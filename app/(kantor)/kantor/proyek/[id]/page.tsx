import { Kelola } from "@/components/kantor/kelola";
import { bolehKelola } from "@/lib/server/kelola-data";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormAksi, TombolAksi } from "@/components/kantor/aksi";
import { Bagian, Kepala, Kosong, Lencana, Sel, Sub, Tab, Tabel, TanpaAkses } from "@/components/kantor/ui";
import { ProgresMiring } from "@/components/ui-moments";
import { formatRupiah, formatRupiahRingkas, formatTanggalPendek, statusTagihan, rapikanTanggal } from "@/lib/format";
import { kalimatTugas, keadaanTugas } from "@/lib/penugasan";
import { terbukaDanTerbaru } from "@/lib/server/daftar";
import { persenSerapan, tingkatAnggaran } from "@/lib/anggaran";
import { muatAnggaran } from "@/lib/server/anggaran";
import { konteksKantor, proyekSaya, punya, punyaGlobal } from "@/lib/server/kantor";
import { punyaPeran } from "@/lib/server/konteks";
import { LABEL_STATUS_PROYEK, progresProyek } from "@/lib/server/proyek";
import { FotoProyek } from "@/components/kantor/foto-proyek";
import { saranKlien, saranVendor } from "@/lib/server/klien-tersimpan";
import { AksiTagihan } from "../../keuangan/aksi-tagihan";
import { TombolUnduh } from "@/components/kantor/unduh";
import { Biaya, Jadwal, Rapat } from "./lanjutan";
import { tanggalLokal } from "@/lib/salat";
import { UnggahUji } from "@/components/kantor/unggah-uji";
import { BacaUlang, IsiTimesheet, UnggahTimesheet } from "@/components/kantor/unggah-timesheet";
import { statusBaca } from "@/lib/server/timesheet-berkas";
import { rapikanBaris, ringkasTimesheet } from "@/lib/timesheet";
import { isianLokasi } from "./isian-lokasi";

export const dynamic = "force-dynamic";

const TAB = ["ringkasan", "jadwal", "tim", "laporan", "mutu", "rapat", "biaya", "keuangan"] as const;
type TabId = (typeof TAB)[number];

const LABEL_LAPORAN = { dikirim: ["Menunggu diperiksa", "peringatan"], diterima: ["Diterima", "baik"], dikembalikan: ["Dikembalikan", "bahaya"] } as const;
const LABEL_ITP = { belum: ["Belum", "netral"], menunggu_saksi: ["Menunggu saksi", "peringatan"], lulus: ["Lulus", "baik"], gagal: ["Gagal", "bahaya"] } as const;
const LABEL_TEMUAN: Record<string, string> = { ncr: "NCR", pengajuan: "Pengajuan", rfi: "RFI", punch_list: "Punch list", hambatan: "Hambatan" };
const LABEL_INV = { draf: ["Draf", "netral"], terkirim: ["Terkirim", "aksen"], lunas: ["Lunas", "baik"], lewat_tempo: ["Lewat tempo", "bahaya"] } as const;
const LABEL_PO = { menunggu: ["Menunggu finance", "peringatan"], menunggu_direktur: ["Menunggu direktur", "peringatan"], disetujui: ["Disetujui", "baik"], ditolak: ["Ditolak", "bahaya"] } as const;

type R = Record<string, unknown>;
const L = <T extends Record<string, readonly [string, string]>>(m: T, k: unknown) =>
  (m[k as keyof T] ?? [String(k), "netral"]) as readonly [string, "netral" | "baik" | "peringatan" | "bahaya" | "aksen"];

export default async function DetailProyek({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, { tab: tabQ }] = await Promise.all([params, searchParams]);
  const ctx = await konteksKantor();
  if (!punya(ctx, ["hse", "pm", "finance", "direktur"])) return <TanpaAkses />;
  const ids = proyekSaya(ctx);
  if (ids && !ids.includes(id)) return <TanpaAkses />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: p } = await ctx.sb.from("projects").select("id, kode, nama, klien, nilai_kontrak, modal_disetor, mulai, selesai, status, foto").eq("id", id).maybeSingle();
  if (!p) notFound();
  const tab: TabId = (TAB as readonly string[]).includes(tabQ ?? "") ? (tabQ as TabId) : "ringkasan";
  const kelola = punyaPeran(ctx, ["pm", "direktur"], id);
  const bolehBast = punyaPeran(ctx, ["pm", "site_lead", "direktur"], id);
  const lihatUang = punya(ctx, ["pm", "finance", "direktur"]);

  const { data: sitesData } = await ctx.sb.from("sites").select("id, nama, lat, lng, radius_m, zona_waktu, jam_masuk, jam_pulang, project_id").eq("project_id", id).order("nama");
  const sites = (sitesData ?? []) as R[];
  const siteIds = sites.map((s) => s.id as string);
  const namaSite = new Map(sites.map((s) => [s.id as string, s.nama as string]));
  const { proyek: prog, site: progSite } = await progresProyek(ctx.sb, sites as { id: string; project_id: string }[]);
  const { data: emp } = await ctx.admin.from("employees").select("id, nama, jabatan, jenis, aktif").order("nama");
  const namaEmp = new Map((emp ?? []).map((e) => [e.id as string, e.nama as string]));
  const tanpaSite = siteIds.length ? siteIds : ["00000000-0000-0000-0000-000000000000"];

  const [ncr, bast] = await Promise.all([
    ctx.sb.from("quality_findings").select("id", { count: "exact", head: true }).eq("project_id", id).eq("status", "terbuka"),
    ctx.sb.from("bast_handovers").select("id, nomor, judul, termin_persen, nilai_termin, status, penandatangan, ditandatangani_at, diajukan_at, revisi_catatan, revisi_at").eq("project_id", id).order("diajukan_at", { ascending: false }),
  ]);
  const rab = lihatUang ? (await muatAnggaran(ctx.admin.db)).find((a) => a.id === id) : undefined;
  const terminTerpakai = (bast.data ?? []).reduce((n, b) => n + Number(b.termin_persen), 0);

  const tabItem = [
    { id: "ringkasan", label: "Ringkasan", href: `/kantor/proyek/${id}` },
    { id: "jadwal", label: "Jadwal", href: `/kantor/proyek/${id}?tab=jadwal` },
    { id: "tim", label: "Tim dan site", href: `/kantor/proyek/${id}?tab=tim` },
    { id: "laporan", label: "Laporan harian", href: `/kantor/proyek/${id}?tab=laporan` },
    { id: "mutu", label: "Mutu dan uji", href: `/kantor/proyek/${id}?tab=mutu`, jumlah: ncr.count ?? 0 },
    { id: "rapat", label: "Rapat, risiko, dokumen", href: `/kantor/proyek/${id}?tab=rapat` },
    ...(lihatUang ? [{ id: "biaya", label: "RAB dan laba rugi", href: `/kantor/proyek/${id}?tab=biaya` }] : []),
    ...(lihatUang || bolehBast ? [{ id: "keuangan", label: "BAST dan biaya", href: `/kantor/proyek/${id}?tab=keuangan` }] : []),
  ];

  return (
    <>
      <Kepala
        atas={
          <>
            <Link prefetch={false} href="/kantor/proyek">Proyek</Link>
            <span> / {p.kode as string}</span>
          </>
        }
        judul={p.nama as string}
        keterangan={[
          p.klien,
          LABEL_STATUS_PROYEK[p.status as string],
          lihatUang && p.nilai_kontrak ? `Kontrak ${formatRupiah(Number(p.nilai_kontrak))}` : null,
          p.mulai ? `Mulai ${formatTanggalPendek(p.mulai as string)}` : null,
          p.selesai ? `Target ${formatTanggalPendek(p.selesai as string)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        aksi={
          <>
            <TombolUnduh href={`/api/dokumen/proyek/${id}`} jenis="pdf" label="Laporan proyek" />
            {tab === "laporan" ? <TombolUnduh href={`/api/kantor/ekspor/laporan_harian?proyek=${id}`} label="Laporan harian" /> : null}
            {tab === "mutu" ? <TombolUnduh href={`/api/kantor/ekspor/mutu?proyek=${id}`} label="Mutu (Excel)" /> : null}
          {kelola ? (
            <>
              {p.status !== "berjalan" && p.status !== "selesai" && <TombolAksi aksi="proyek_status" payload={{ id, status: "berjalan" }} label="Mulai berjalan" />}
              {p.status === "berjalan" && <TombolAksi aksi="proyek_status" payload={{ id, status: "ditunda" }} label="Tunda" />}
              {p.status === "berjalan" && <TombolAksi aksi="proyek_status" payload={{ id, status: "selesai" }} label="Tandai selesai" tahan />}
              {p.status === "selesai" && <TombolAksi aksi="proyek_status" payload={{ id, status: "berjalan" }} label="Buka kembali" tahan />}
            </>
          ) : null}
          </>
        }
      />
      <Tab item={tabItem} aktif={tab} />
      {rab && tingkatAnggaran(rab) !== "aman" && (
        <p role="alert" className={`mb-5 rounded-xl px-4 py-3 text-label text-teks ${tingkatAnggaran(rab) === "lewat" ? "bg-lembut-bahaya" : "bg-lembut-waspada"}`}>
          {tingkatAnggaran(rab) === "lewat" ? "Biaya sudah melewati RAB" : "Biaya mendekati batas RAB"}: {persenSerapan(rab)}% terpakai, {formatRupiah(rab.biaya)} dari {formatRupiah(rab.rab)}.
          {tab !== "biaya" && <> <Link prefetch={false} href={`/kantor/proyek/${id}?tab=biaya`} className="font-medium text-aksen hover:underline">Periksa biaya</Link></>}
        </p>
      )}

      {tab === "ringkasan" && <Ringkasan ctx={ctx} id={id} sites={sites} prog={prog.get(id)} progSite={progSite} siteIds={tanpaSite} namaSite={namaSite} namaEmp={namaEmp} />}
      {tab === "ringkasan" && (kelola || bolehBast || ((p.foto as string[] | null) ?? []).length > 0) && (
        <div className="mt-5">
          <Bagian judul="Foto proyek" keterangan="Dilihat tim kantor. Foto untuk pengunjung situs diatur di Situs web, Proyek portofolio.">
            <FotoProyek id={id} foto={(p.foto as string[] | null) ?? []} kelola={kelola || bolehBast} />
          </Bagian>
        </div>
      )}
      {tab === "ringkasan" && kelola && (
        <div className="mt-5">
          <Bagian judul="Data proyek" keterangan="Kode, nama, klien, nilai kontrak, modal, dan jadwal. Nilai kontrak dan modal hanya dapat diubah direktur.">
            <FormAksi
              aksi="proyek_ubah"
              tetap={{ id }}
              bisaTutup="Ubah data proyek"
              tombol="Simpan perubahan"
              berhasil="Data proyek tersimpan"
              isian={[
                { nama: "kode", label: "Kode proyek", wajib: true, bawaan: p.kode as string },
                { nama: "klien", label: "Klien", wajib: true, saran: await saranKlien(ctx), bawaan: p.klien as string },
                { nama: "nama", label: "Nama proyek", wajib: true, bawaan: p.nama as string, lebar: "penuh" },
                { nama: "nilaiKontrak", label: "Nilai kontrak (Rp)", tipe: "rupiah", wajib: true, bawaan: String(p.nilai_kontrak ?? 0) },
                { nama: "modalDisetor", label: "Modal disetor (Rp)", tipe: "rupiah", bawaan: p.modal_disetor ? String(p.modal_disetor) : "", kosongNull: true, petunjuk: "Modal awal dari perusahaan dan investor. Kosongkan bila sama dengan RAB." },
                { nama: "mulai", label: "Mulai", tipe: "tanggal", bawaan: (p.mulai as string) ?? "", kosongNull: true },
                { nama: "selesai", label: "Target selesai", tipe: "tanggal", bawaan: (p.selesai as string) ?? "", kosongNull: true },
              ]}
            />
            {bolehKelola(ctx, "proyek") && (
              <div className="mt-4 border-t border-garis pt-4">
                <Kelola jenis="proyek" id={id} label="Hapus proyek" kembali="/kantor/proyek" />
              </div>
            )}
          </Bagian>
        </div>
      )}
      {tab === "jadwal" && <Jadwal ctx={ctx} id={id} siteIds={tanpaSite} kelola={kelola} isiLapangan={bolehBast} />}
      {tab === "rapat" && <Rapat ctx={ctx} id={id} kelola={kelola} bolehDok={bolehBast} />}
      {tab === "biaya" && (lihatUang ? <Biaya ctx={ctx} id={id} kelola={punyaPeran(ctx, ["pm", "finance", "direktur"], id)} /> : <TanpaAkses />)}
      {tab === "tim" && <Tim ctx={ctx} id={id} sites={sites} siteIds={tanpaSite} emp={(emp ?? []) as R[]} kelola={kelola} />}
      {tab === "laporan" && <Laporan ctx={ctx} projectId={id} siteIds={tanpaSite} namaSite={namaSite} namaEmp={namaEmp} />}
      {tab === "mutu" && <Mutu ctx={ctx} id={id} kelola={bolehBast} namaEmp={namaEmp} lokasi={sites.map((s) => ({ id: s.id as string, nama: s.nama as string }))} />}
      {tab === "keuangan" && (
        <Keuangan ctx={ctx} id={id} bast={(bast.data ?? []) as R[]} terminTerpakai={terminTerpakai} bolehBast={bolehBast} lihatUang={lihatUang} nilaiKontrak={Number(p.nilai_kontrak ?? 0)} />
      )}
    </>
  );
}

type Ctx = Awaited<ReturnType<typeof konteksKantor>>;

async function Ringkasan({
  ctx,
  id,
  sites,
  prog,
  progSite,
  siteIds,
  namaSite,
  namaEmp,
}: {
  ctx: Ctx;
  id: string;
  sites: R[];
  prog: number | undefined;
  progSite: Map<string, number>;
  siteIds: string[];
  namaSite: Map<string, string>;
  namaEmp: Map<string, string>;
}) {
  const [{ data: laporan }, { data: temuan }, { data: itp }] = await Promise.all([
    ctx.sb.from("daily_reports").select("id, employee_id, site_id, tanggal, progres_persen, uraian, status").in("site_id", siteIds).order("tanggal", { ascending: false }).limit(5),
    ctx.sb.from("quality_findings").select("id, nomor, judul, kategori, batas_waktu").eq("project_id", id).eq("status", "terbuka").order("batas_waktu").limit(5),
    ctx.sb.from("itp_items").select("id, butir, titik, status, saksi_jadwal").eq("project_id", id).in("status", ["menunggu_saksi", "belum"]).order("saksi_jadwal").limit(5),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <div className="space-y-5 lg:col-span-3">
        <Bagian judul="Progres" keterangan="Dari laporan harian yang sudah diterima.">
          <div className="flex items-center gap-4">
            <ProgresMiring persen={prog ?? 0} className="flex-1" />
            <span className="text-[26px] leading-none font-semibold text-teks tabular-nums">{prog === undefined ? "–" : `${prog}%`}</span>
          </div>
          {sites.length > 0 && (
            <ul className="mt-4 divide-y divide-garis">
              {sites.map((s) => (
                <li key={s.id as string} className="flex items-center justify-between py-2 text-label">
                  <span className="text-teks-2">{s.nama as string}</span>
                  <span className="font-medium text-teks tabular-nums">{progSite.has(s.id as string) ? `${progSite.get(s.id as string)}%` : "Belum ada laporan"}</span>
                </li>
              ))}
            </ul>
          )}
        </Bagian>
        <Bagian judul="Laporan terbaru" aksi={<Link prefetch={false} href={`/kantor/proyek/${id}?tab=laporan`} className="text-label font-medium text-aksen hover:underline">Semua laporan</Link>}>
          {(laporan ?? []).length === 0 ? (
            <Kosong>Belum ada laporan harian dari lapangan.</Kosong>
          ) : (
            <ul className="divide-y divide-garis">
              {(laporan ?? []).map((l) => {
                const [t, n] = L(LABEL_LAPORAN, l.status);
                return (
                  <li key={l.id as string} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-label text-teks">{l.uraian as string}</p>
                      <Lencana nada={n}>{t}</Lencana>
                    </div>
                    <p className="text-[12px] text-samar">
                      {formatTanggalPendek(l.tanggal as string, false)} · {namaSite.get(l.site_id as string)} · {namaEmp.get(l.employee_id as string)} · {l.progres_persen as number}%
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Bagian>
      </div>
      <div className="space-y-5 lg:col-span-2">
        <Bagian judul="Temuan terbuka">
          {(temuan ?? []).length === 0 ? (
            <Kosong>Tidak ada temuan terbuka.</Kosong>
          ) : (
            <ul className="divide-y divide-garis">
              {(temuan ?? []).map((t) => (
                <li key={t.id as string} className="py-2.5 first:pt-0 last:pb-0">
                  <p className="text-label text-teks">{t.judul as string}</p>
                  <p className="text-[12px] text-samar">
                    {t.nomor as string} · {LABEL_TEMUAN[t.kategori as string]}
                    {t.batas_waktu ? ` · batas ${formatTanggalPendek(t.batas_waktu as string, false)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Bagian>
        <Bagian judul="Titik uji berikutnya">
          {(itp ?? []).length === 0 ? (
            <Kosong>Semua butir ITP sudah diuji.</Kosong>
          ) : (
            <ul className="divide-y divide-garis">
              {(itp ?? []).map((t) => (
                <li key={t.id as string} className="py-2.5 first:pt-0 last:pb-0">
                  <p className="text-label text-teks">{t.butir as string}</p>
                  <p className="text-[12px] text-samar">
                    {t.titik === "H" ? "Hold point" : "Witness point"} · {L(LABEL_ITP, t.status)[0]}
                    {t.saksi_jadwal ? ` · ${formatTanggalPendek(t.saksi_jadwal as string, false)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Bagian>
      </div>
    </div>
  );
}

async function Tim({ ctx, id, sites, siteIds, emp, kelola }: { ctx: Ctx; id: string; sites: R[]; siteIds: string[]; emp: R[]; kelola: boolean }) {
  const hariIni = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const [{ data: tugas }, { data: hadir }] = await Promise.all([
    ctx.sb.from("assignments").select("id, employee_id, site_id, tanggal_mulai, tanggal_selesai, shift").in("site_id", siteIds).or(`tanggal_selesai.is.null,tanggal_selesai.gte.${hariIni}`).order("tanggal_mulai"),
    ctx.sb.from("attendance").select("employee_id, site_id, jenis, waktu_server").in("site_id", siteIds).gte("waktu_server", `${hariIni}T00:00:00+07:00`),
  ]);
  const empMap = new Map(emp.map((e) => [e.id as string, e]));
  const hadirSet = new Set((hadir ?? []).filter((h) => h.jenis === "masuk").map((h) => `${h.employee_id}|${h.site_id}`));
  const internal = emp.filter((e) => e.jenis === "internal" && e.aktif);
  return (
    <div className="space-y-5">
      {sites.length === 0 && <Kosong>Proyek ini belum punya site. Tambahkan site agar tim bisa absen dari aplikasi.</Kosong>}
      {sites.map((s) => {
        const tim = (tugas ?? []).filter((t) => t.site_id === s.id);
        return (
          <Bagian
            key={s.id as string}
            judul={s.nama as string}
            keterangan={`Radius absen ${s.radius_m} m · jam kerja ${String(s.jam_masuk).slice(0, 5)}–${String(s.jam_pulang).slice(0, 5)} · ${(s.zona_waktu as string).replace("Asia/", "")} · ${Number(s.lat).toFixed(5)}, ${Number(s.lng).toFixed(5)}`}
            rapat
          >
            {tim.length === 0 ? (
              <div className="px-5 pb-5">
                <Kosong>Belum ada yang ditugaskan di site ini.</Kosong>
              </div>
            ) : (
              <ul className="divide-y divide-garis border-t border-garis">
                {tim.map((t) => {
                  const e = empMap.get(t.employee_id as string);
                  const h = hadirSet.has(`${t.employee_id}|${t.site_id}`);
                  const rentang = { mulai: t.tanggal_mulai as string, selesai: (t.tanggal_selesai as string | null) ?? null };
                  const nanti = keadaanTugas(rentang, hariIni) === "mendatang";
                  return (
                    <li key={t.id as string} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                      <div>
                        <p className="text-label font-medium text-teks">{(e?.nama as string) ?? "Karyawan"}</p>
                        <p className="text-[12px] text-samar">
                          {e?.jabatan ? `${e.jabatan} · ` : ""}
                          {kalimatTugas(rentang, hariIni)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Lencana nada={h ? "baik" : nanti ? "aksen" : "netral"}>{h ? "Hadir hari ini" : nanti ? "Belum mulai" : "Belum absen"}</Lencana>
                        {kelola && rentang.selesai !== hariIni && <TombolAksi aksi="penugasan_akhiri" payload={{ id: t.id }} label={nanti ? "Batalkan" : "Akhiri hari ini"} />}
                      </div>
                      {kelola && (
                        <div className="w-full">
                          <FormAksi
                            aksi="penugasan_ubah"
                            tetap={{ id: t.id }}
                            bisaTutup="Ubah tanggal"
                            tombol="Simpan tanggal"
                            berhasil="Jadwal tersimpan, karyawan menerima kabar di aplikasi"
                            isian={[
                              { nama: "mulai", label: "Mulai", tipe: "tanggal", wajib: true, bawaan: rentang.mulai },
                              { nama: "selesai", label: "Selesai", tipe: "tanggal", bawaan: rentang.selesai ?? undefined, petunjuk: "Kosongkan bila belum tahu." },
                            ]}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {kelola && (
              <div className="border-t border-garis px-5 py-4">
                <FormAksi
                  aksi="site_ubah"
                  tetap={{ id: s.id }}
                  bisaTutup="Ubah lokasi dan jam kerja"
                  tombol="Simpan site"
                  berhasil="Site diperbarui"
                  isian={[
                    { nama: "nama", label: "Nama site", wajib: true, bawaan: s.nama as string, lebar: "penuh" },
                    ...isianLokasi({ titik: `${s.lat},${s.lng}`, radius: Number(s.radius_m), zona: s.zona_waktu as string, jamMasuk: String(s.jam_masuk).slice(0, 5), jamPulang: String(s.jam_pulang).slice(0, 5) }),
                  ]}
                />
                <div className="mt-3">
                  <Kelola jenis="site" id={s.id as string} label="Hapus site" />
                </div>
              </div>
            )}
          </Bagian>
        );
      })}
      {kelola && sites.length > 0 && (
        <Bagian judul="Tugaskan karyawan" keterangan="Orang yang sama boleh ditugaskan di beberapa proyek. Saat absen, aplikasi mengenali proyeknya dari lokasi. Kalau nanti kembali ke sini, tambahkan lagi dengan tanggal berikutnya.">
          <FormAksi
            aksi="penugasan_tambah"
            tombol="Tugaskan"
            berhasil="Penugasan tersimpan, karyawan menerima kabar di aplikasi"
            isian={[
              { nama: "employeeId", label: "Karyawan", tipe: "pilih", wajib: true, opsi: internal.map((e) => ({ nilai: e.id as string, label: `${e.nama}${e.jabatan ? ` · ${e.jabatan}` : ""}` })) },
              { nama: "siteId", label: "Site", tipe: "pilih", wajib: true, opsi: sites.map((s) => ({ nilai: s.id as string, label: s.nama as string })) },
              { nama: "mulai", label: "Mulai", tipe: "tanggal", wajib: true, bawaan: hariIni },
              { nama: "selesai", label: "Selesai", tipe: "tanggal", petunjuk: "Kosongkan bila belum tahu." },
            ]}
          />
        </Bagian>
      )}
      {kelola && (
        <Bagian judul="Site baru" keterangan="Cari alamatnya atau tempel tautan Google Maps. Aplikasi memakainya untuk memeriksa lokasi absen.">
          <FormAksi
            aksi="site_buat"
            tetap={{ projectId: id }}
            bisaTutup="Tambah site"
            tombol="Simpan site"
            berhasil="Site tersimpan"
            isian={[
              { nama: "nama", label: "Nama site", wajib: true, lebar: "penuh" },
              ...isianLokasi(),
            ]}
          />
        </Bagian>
      )}
    </div>
  );
}

async function Laporan({ ctx, projectId, siteIds, namaSite, namaEmp }: { ctx: Ctx; projectId: string; siteIds: string[]; namaSite: Map<string, string>; namaEmp: Map<string, string> }) {
  const { data } = await terbukaDanTerbaru(() => ctx.sb
    .from("daily_reports")
    .select("id, employee_id, site_id, tanggal, progres_persen, uraian, status, alasan, foto_sebelum, foto_progres, foto_sesudah")
    .in("site_id", siteIds)
    .order("tanggal", { ascending: false })
    .order("created_at", { ascending: false }), (q) => q.eq("status", "dikirim"), 60);
  const daftar = data;
  const timesheet = <Timesheet ctx={ctx} projectId={projectId} siteIds={siteIds} namaSite={namaSite} namaEmp={namaEmp} />;
  if (!daftar.length)
    return (
      <div className="space-y-5">
        <Kosong>Belum ada laporan harian dari lapangan.</Kosong>
        {timesheet}
      </div>
    );
  return (
    <div className="space-y-5">
    <Bagian rapat>
      <ul className="divide-y divide-garis">
        {daftar.map((l) => {
          const [t, n] = L(LABEL_LAPORAN, l.status);
          const foto = [...((l.foto_sebelum as string[]) ?? []), ...((l.foto_progres as string[]) ?? []), ...((l.foto_sesudah as string[]) ?? [])];
          return (
            <li key={l.id as string} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-isi text-teks">{l.uraian as string}</p>
                <p className="text-[12px] text-samar">
                  {formatTanggalPendek(l.tanggal as string)} · {namaSite.get(l.site_id as string)} · {namaEmp.get(l.employee_id as string)} · progres {l.progres_persen as number}%
                  {foto.length ? " · " : ""}
                  {foto.map((f, i) => (
                    <span key={f}>
                      {i > 0 ? ", " : ""}
                      <a href={`/api/kantor/berkas?path=${encodeURIComponent(f)}`} target="_blank" rel="noreferrer" className="text-aksen hover:underline">
                        foto {i + 1}
                      </a>
                    </span>
                  ))}
                </p>
                {l.status === "dikembalikan" && l.alasan ? <p className="text-[12px] text-bahaya">Perlu diperbaiki: {l.alasan as string}</p> : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Lencana nada={n}>{t}</Lencana>
                {l.status === "dikirim" && (
                  <>
                    <TombolAksi aksi="laporan_periksa" payload={{ id: l.id, keputusan: "diterima" }} label="Terima" varian="utama" />
                    <TombolAksi aksi="laporan_periksa" payload={{ id: l.id, keputusan: "dikembalikan" }} label="Kembalikan" alasan={{ label: "Yang perlu diperbaiki", wajib: true }} />
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Bagian>
    {timesheet}
    </div>
  );
}

async function Mutu({ ctx, id, kelola, namaEmp, lokasi }: { ctx: Ctx; id: string; kelola: boolean; lokasi: { id: string; nama: string }[]; namaEmp: Map<string, string> }) {
  const [{ data: itp }, { data: temuan }, { data: uji }, { data: template }] = await Promise.all([
    ctx.sb.from("itp_items").select("id, butir, standar, titik, kriteria, status, saksi_jadwal").eq("project_id", id).order("saksi_jadwal"),
    ctx.sb.from("quality_findings").select("id, nomor, kategori, judul, lokasi_bay, penanggung_jawab, batas_waktu, status").eq("project_id", id).order("status").order("batas_waktu"),
    ctx.sb.from("test_records").select("id, kode_verif, judul, alat_ukur, lulus, teknisi_id, saksi_klien, tanggal, ditinjau_at, halaman").eq("project_id", id).order("tanggal", { ascending: false }),
    ctx.sb.from("test_templates").select("id, nama").eq("status", "aktif").order("nama"),
  ]);
  return (
    <div className="space-y-5">
      <Bagian judul="Rencana inspeksi dan uji (ITP)">
        {(itp ?? []).length === 0 ? (
          <Kosong>Belum ada butir ITP untuk proyek ini.</Kosong>
        ) : (
          <Tabel kepala={["Butir", "Titik", "Kriteria", "Status", ""]}>
            {(itp ?? []).map((t) => {
              const [lb, n] = L(LABEL_ITP, t.status);
              return (
                <tr key={t.id as string}>
                  <Sel>
                    {t.butir as string}
                    <Sub>{(t.standar as string) ?? ""}</Sub>
                  </Sel>
                  <Sel>
                    {t.titik === "H" ? "Hold" : "Witness"}
                    {t.saksi_jadwal ? <Sub>Saksi {formatTanggalPendek(t.saksi_jadwal as string, false)}</Sub> : null}
                  </Sel>
                  <Sel>{t.kriteria as string}</Sel>
                  <Sel>
                    <Lencana nada={n}>{lb}</Lencana>
                  </Sel>
                  <Sel kanan>
                    {kelola && (
                      <span className="inline-flex flex-wrap justify-end gap-2">
                        {t.status === "belum" && (
                          <TombolAksi
                            aksi="itp_status"
                            payload={{ id: t.id, status: "menunggu_saksi" }}
                            label="Jadwalkan saksi"
                            alasan={{ label: "Jadwal kehadiran saksi (WIB)", wajib: true, tipe: "waktu" }}
                            kunciAlasan="jadwal"
                          />
                        )}
                        <Kelola jenis="itp" id={t.id as string} terkunci={t.status === "lulus" || t.status === "gagal"} />
                        {(t.status === "menunggu_saksi" || t.status === "gagal") && <TombolAksi aksi="itp_status" payload={{ id: t.id, status: "lulus" }} label="Lulus" tahan />}
                        {t.status === "menunggu_saksi" && <TombolAksi aksi="itp_status" payload={{ id: t.id, status: "gagal" }} label="Gagal" varian="bahaya" />}
                      </span>
                    )}
                  </Sel>
                </tr>
              );
            })}
          </Tabel>
        )}
      </Bagian>
      {kelola && (
        <Bagian judul="Butir ITP baru" keterangan="Hold: pekerjaan berhenti sampai saksi hadir. Witness: saksi diundang, pekerjaan boleh lanjut.">
          <FormAksi
            aksi="itp_buat"
            tetap={{ projectId: id }}
            bisaTutup="Tambah butir ITP"
            tombol="Simpan butir"
            berhasil="Butir ITP tersimpan"
            isian={[
              { nama: "butir", label: "Butir pemeriksaan", wajib: true, lebar: "penuh", petunjuk: "Contoh: Uji tahanan isolasi trafo 60 MVA" },
              { nama: "standar", label: "Acuan standar", petunjuk: "Contoh: IEC 60076-1" },
              {
                nama: "titik",
                label: "Titik",
                tipe: "pilih",
                wajib: true,
                bawaan: "W",
                opsi: [
                  { nilai: "H", label: "Hold" },
                  { nilai: "W", label: "Witness" },
                ],
              },
              { nama: "kriteria", label: "Kriteria lulus", wajib: true, lebar: "penuh" },
            ]}
          />
        </Bagian>
      )}
      <Bagian judul="Temuan mutu" keterangan="NCR, punch list, RFI, dan hambatan di proyek ini." aksi={bolehKelola(ctx, "temuan", id) ? <Kelola jenis="temuan" tetap={{ project_id: id }} label="Catat temuan" utama /> : undefined}>
        {(temuan ?? []).length === 0 ? (
          <Kosong>Belum ada temuan untuk proyek ini.</Kosong>
        ) : (
          <Tabel kepala={["Temuan", "Lokasi", "Penanggung jawab", "Batas", ""]}>
            {(temuan ?? []).map((t) => (
              <tr key={t.id as string}>
                <Sel>
                  {t.judul as string}
                  <Sub>
                    {t.nomor as string} · {LABEL_TEMUAN[t.kategori as string]}
                  </Sub>
                </Sel>
                <Sel>{(t.lokasi_bay as string) ?? "–"}</Sel>
                <Sel>{(t.penanggung_jawab as string) ?? "–"}</Sel>
                <Sel>{t.batas_waktu ? formatTanggalPendek(t.batas_waktu as string) : "–"}</Sel>
                <Sel kanan>
                  {t.status === "selesai" ? <span className="inline-flex flex-wrap items-center justify-end gap-2"><Lencana nada="baik">Selesai</Lencana>{kelola && <Kelola jenis="temuan" id={t.id as string} terkunci />}</span> : kelola ? <span className="inline-flex flex-wrap justify-end gap-2"><TombolAksi aksi="ncr_tutup" payload={{ id: t.id }} label="Tutup temuan" tahan /><Kelola jenis="temuan" id={t.id as string} /></span> : <Lencana nada="peringatan">Terbuka</Lencana>}
                </Sel>
              </tr>
            ))}
          </Tabel>
        )}
      </Bagian>
      <Bagian judul="Laporan uji" keterangan="Lembar asli yang sudah ditandatangani, dari aplikasi atau panel. Klien melihatnya di portal setelah Anda bagikan." aksi={lokasi.length > 0 && punyaPeran(ctx, ["pm", "site_lead", "direktur"], id) ? <UnggahUji lokasi={lokasi} template={(template ?? []) as { id: string; nama: string }[]} hariIni={tanggalLokal("Asia/Jakarta")} /> : undefined}>
        {(uji ?? []).length === 0 ? (
          <Kosong>Belum ada laporan uji.</Kosong>
        ) : (
          <Tabel kepala={["Laporan", "Alat ukur", "Dikirim oleh", "Hasil", ""]}>
            {(uji ?? []).map((u) => (
              <tr key={u.id as string}>
                <Sel>
                  {u.judul as string}
                  <Sub>
                    {u.kode_verif as string} · {formatTanggalPendek(u.tanggal as string)}
                  </Sub>
                </Sel>
                <Sel>{rapikanTanggal((u.alat_ukur as string) ?? "–")}</Sel>
                <Sel>
                  {namaEmp.get(u.teknisi_id as string) ?? "–"}
                  {u.saksi_klien ? <Sub>Saksi: {u.saksi_klien as string}</Sub> : null}
                </Sel>
                <Sel>
                  <Lencana nada={u.lulus ? "baik" : "bahaya"}>{u.lulus ? "Lulus" : "Perlu tindak lanjut"}</Lencana>
                  <Sub>{u.ditinjau_at ? "Sudah dibagikan ke klien" : "Belum terlihat klien"}</Sub>
                </Sel>
                <Sel kanan>
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {((u.halaman as string[] | null) ?? []).length > 0 && <a href={`/api/pdf/sertifikat/${encodeURIComponent(u.kode_verif as string)}`} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label">Unduh</a>}
                    <Link prefetch={false} href={`/verifikasi/${encodeURIComponent(u.kode_verif as string)}`} className="tombol tombol-kedua !min-h-9 !px-3.5 text-label">
                      Buka
                    </Link>
                    {kelola && !u.ditinjau_at && <TombolAksi aksi="uji_tinjau" payload={{ id: u.id }} label="Bagikan ke klien" tahan />}
                    {bolehKelola(ctx, "laporan_uji", id) && <Kelola jenis="laporan_uji" id={u.id as string} />}
                  </span>
                </Sel>
              </tr>
            ))}
          </Tabel>
        )}
      </Bagian>
    </div>
  );
}

async function Keuangan({
  ctx,
  id,
  bast,
  terminTerpakai,
  bolehBast,
  lihatUang,
  nilaiKontrak,
}: {
  ctx: Ctx;
  id: string;
  bast: R[];
  terminTerpakai: number;
  bolehBast: boolean;
  lihatUang: boolean;
  nilaiKontrak: number;
}) {
  const [{ data: nilai }, { data: inv }, { data: po }] = await Promise.all([
    ctx.admin.from("klien_nilai").select("bast_id, skor, komentar").eq("project_id", id),
    lihatUang ? ctx.sb.from("invoices").select("id, nomor, keterangan, nominal, jatuh_tempo, status, batal_at, kontrak_id, kontrak_klien(langsung)").eq("project_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    lihatUang ? ctx.sb.from("purchase_orders").select("id, nomor, vendor, uraian, nominal, status, created_at").eq("project_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  const uangPusat = punyaGlobal(ctx, ["finance", "direktur"]);
  const sisa = 100 - terminTerpakai;
  const nilaiKlien = new Map((nilai ?? []).map((x) => [x.bast_id as string, x as R]));
  return (
    <div className="space-y-5">
      <Bagian judul="Berita acara serah terima (BAST)" keterangan={`Termin terpakai ${terminTerpakai}% dari kontrak ${formatRupiahRingkas(nilaiKontrak)}. Tagihan terbit otomatis setelah klien menandatangani.`}>
        {bast.length === 0 ? (
          <Kosong>Belum ada BAST untuk proyek ini.</Kosong>
        ) : (
          <Tabel kepala={["BAST", "Termin", "Nilai", "Status", ""]} kanan={[1, 2]}>
            {bast.map((b) => (
              <tr key={b.id as string}>
                <Sel>
                  {b.judul as string}
                  <Sub>{b.nomor as string}</Sub>
                </Sel>
                <Sel kanan>{b.termin_persen as number}%</Sel>
                <Sel kanan>{formatRupiah(Number(b.nilai_termin))}</Sel>
                <Sel>
                  {b.status === "ditandatangani" ? (
                    <>
                      <Lencana nada="baik">Ditandatangani</Lencana>
                      <Sub>
                        {b.penandatangan as string}
                        {b.ditandatangani_at ? ` · ${formatTanggalPendek(b.ditandatangani_at as string)}` : ""}
                      </Sub>
                      {nilaiKlien.has(b.id as string) && (
                        <Sub>
                          Nilai dari klien {Number(nilaiKlien.get(b.id as string)!.skor)} dari 5{nilaiKlien.get(b.id as string)!.komentar ? `: ${nilaiKlien.get(b.id as string)!.komentar}` : ""}
                        </Sub>
                      )}
                    </>
                  ) : (
                    b.revisi_at ? (
                      <>
                        <Lencana nada="bahaya">Minta diperbaiki</Lencana>
                        <Sub>{b.revisi_catatan as string}</Sub>
                      </>
                    ) : (
                    <>
                      <Lencana nada="peringatan">Menunggu klien</Lencana>
                      <Sub>Diajukan {formatTanggalPendek(b.diajukan_at as string)}</Sub>
                    </>
                    )
                  )}
                </Sel>
                <Sel kanan>
                  <TombolUnduh href={`/api/dokumen/bast/${b.id}`} jenis="pdf" label="PDF" />
                  {b.status !== "ditandatangani" && bolehKelola(ctx, "bast", id) && <>{" "}<Kelola jenis="bast" id={b.id as string} label="Tarik" /></>}
                </Sel>
              </tr>
            ))}
          </Tabel>
        )}
        {bolehBast &&
          bast
            .filter((b) => b.revisi_at && b.status === "menunggu_ttd")
            .map((b) => (
              <div key={b.id as string} className="mt-5 border-t border-garis pt-5">
                <p className="text-isi font-medium text-teks">Perbaiki {b.nomor as string}</p>
                <p className="mt-0.5 mb-3 text-label text-teks-2">Catatan klien: {b.revisi_catatan as string}</p>
                <FormAksi
                  aksi="bast_perbaiki"
                  tetap={{ id: b.id }}
                  bisaTutup="Perbaiki dan kirim ulang"
                  tombol="Tahan untuk mengirim ulang"
                  tahan
                  berhasil="BAST dikirim ulang ke klien"
                  isian={[
                    { nama: "judul", label: "Judul BAST", wajib: true, lebar: "penuh", bawaan: b.judul as string },
                    { nama: "terminPersen", label: "Termin (%)", tipe: "angka", wajib: true, bawaan: String(b.termin_persen) },
                  ]}
                />
              </div>
            ))}
        {bolehBast && sisa > 0 && (
          <div className="mt-5 border-t border-garis pt-5">
            <FormAksi
              aksi="bast_ajukan"
              tetap={{ projectId: id }}
              bisaTutup="Ajukan BAST ke klien"
              tombol="Tahan untuk mengajukan"
              tahan
              berhasil="BAST diajukan. Klien menerima kabar di Portal Klien"
              isian={[
                { nama: "judul", label: "Judul BAST", wajib: true, lebar: "penuh", petunjuk: "Contoh: BAST Termin 2, pengujian sekunder bay trafo" },
                { nama: "terminPersen", label: "Termin (%)", tipe: "angka", wajib: true, petunjuk: `Sisa termin ${sisa}%` },
              ]}
            />
          </div>
        )}
      </Bagian>
      {lihatUang && (
        <>
          <Bagian judul="Tagihan proyek">
            {(inv ?? []).length === 0 ? (
              <Kosong>Belum ada tagihan.</Kosong>
            ) : (
              <Tabel kepala={["Tagihan", "Nominal", "Jatuh tempo", "Status", ""]} kanan={[1]}>
                {(inv ?? []).map((i) => {
                  const [t, n] = i.batal_at ? (["Dibatalkan", "netral"] as const) : L(LABEL_INV, statusTagihan(i.status as string, i.jatuh_tempo as string));
                  return (
                    <tr key={i.id as string}>
                      <Sel>
                        {i.kontrak_id && uangPusat ? <Link prefetch={false} href={`/kantor/keuangan/kontrak/${i.kontrak_id}`} className="font-medium hover:text-aksen">{i.nomor as string}</Link> : (i.nomor as string)}
                        <Sub>{i.keterangan as string}</Sub>
                      </Sel>
                      <Sel kanan>{formatRupiah(Number(i.nominal))}</Sel>
                      <Sel>{formatTanggalPendek(i.jatuh_tempo as string)}</Sel>
                      <Sel>
                        <Lencana nada={n}>{t}</Lencana>
                      </Sel>
                      <Sel kanan>
                        {uangPusat && (
                          <span className="inline-flex flex-wrap justify-end gap-2">
                            <AksiTagihan t={{ id: i.id as string, status: i.status as string, batal: Boolean(i.batal_at), kontrakId: i.kontrak_id as string | null, langsung: Boolean((i.kontrak_klien as unknown as { langsung?: boolean } | null)?.langsung) }} />
                          </span>
                        )}
                      </Sel>
                    </tr>
                  );
                })}
              </Tabel>
            )}
          </Bagian>
          <Bagian judul="Purchase order proyek">
            {(po ?? []).length > 0 && (
              <Tabel kepala={["PO", "Nominal", "Status", ""]} kanan={[1]}>
                {(po ?? []).map((o) => {
                  const [t, n] = L(LABEL_PO, o.status);
                  return (
                    <tr key={o.id as string}>
                      <Sel>
                        {o.nomor as string} · {o.vendor as string}
                        <Sub>{(o.uraian as string) ?? ""}</Sub>
                      </Sel>
                      <Sel kanan>{formatRupiah(Number(o.nominal))}</Sel>
                      <Sel>
                        <Lencana nada={n}>{t}</Lencana>
                      </Sel>
                      <Sel kanan>{bolehKelola(ctx, "po", id) && <Kelola jenis="po" id={o.id as string} terkunci={o.status !== "menunggu" && o.status !== "menunggu_direktur"} />}</Sel>
                    </tr>
                  );
                })}
              </Tabel>
            )}
            <div className={(po ?? []).length ? "mt-5 border-t border-garis pt-5" : ""}>
              <FormAksi
                aksi="po_buat"
                tetap={{ projectId: id }}
                bisaTutup="Buat purchase order"
                tombol="Kirim untuk persetujuan"
                berhasil="PO dibuat dan menunggu persetujuan"
                isian={[
                  { nama: "vendor", label: "Vendor", wajib: true, saran: await saranVendor(ctx) },
                  { nama: "nominal", label: "Nominal (Rp)", tipe: "rupiah", wajib: true, petunjuk: "Di atas Rp200 juta perlu persetujuan direktur." },
                  { nama: "uraian", label: "Uraian barang atau jasa", tipe: "panjang", wajib: true },
                ]}
              />
            </div>
          </Bagian>
        </>
      )}
    </div>
  );
}

/** Timesheet dari klien: cukup berkasnya, isinya dibaca otomatis. Yang lama (bertanda tangan di aplikasi) tetap terbaca di bawahnya. */
async function Timesheet({ ctx, projectId, siteIds, namaSite, namaEmp }: { ctx: Ctx; projectId: string; siteIds: string[]; namaSite: Map<string, string>; namaEmp: Map<string, string> }) {
  const [{ data: baru }, { data: lama }] = await Promise.all([
    // batas-ok: riwayat timesheet terbaru
    ctx.sb.from("timesheet_berkas").select("id, site_id, berkas, status, baris, pengawas, diperiksa_oleh, dibuat_oleh, created_at").in("site_id", siteIds).order("created_at", { ascending: false }).limit(60),
    // batas-ok: riwayat timesheet terbaru
    ctx.sb.from("timesheets").select("id, site_id, tanggal, uraian, jam_mulai, jam_selesai, jumlah_personel, pengawas_nama, ttd_url").in("site_id", siteIds).order("tanggal", { ascending: false }).limit(60),
  ]);
  const daftar = baru ?? [];
  const boleh = punyaPeran(ctx, ["pm", "site_lead", "direktur"], projectId);
  const angka = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  return (
    <Bagian
      judul="Timesheet"
      keterangan="Foto atau PDF dari klien mana pun. Nama, tanggal, dan jamnya dibaca otomatis."
      rapat={daftar.length > 0 || (lama ?? []).length > 0}
      aksi={boleh ? <UnggahTimesheet lokasi={siteIds.map((x) => ({ id: x, nama: namaSite.get(x) ?? "Lokasi" }))} /> : undefined}
    >
      {!daftar.length && !(lama ?? []).length ? (
        <Kosong>Belum ada timesheet.</Kosong>
      ) : (
        <div className="px-5">
          <Tabel kepala={["Diterima", "Isi", "Status", ""]} ringkas={2}>
            {daftar.map((t) => {
              const baris = rapikanBaris(t.baris);
              const status = statusBaca(t as { status: unknown; created_at: unknown });
              const berkas = t.berkas as string[];
              const tgl = baris.map((b) => b.tanggal).filter(Boolean).sort();
              return (
                <tr key={t.id as string}>
                  <Sel>
                    {formatTanggalPendek(t.created_at as string)}
                    <Sub>{namaSite.get(t.site_id as string)} · {namaEmp.get(t.dibuat_oleh as string) ?? "Kantor"}</Sub>
                  </Sel>
                  <Sel>
                    {baris.length ? ringkasTimesheet(baris).map((r) => <p key={r.nama}>{r.nama || "Tanpa nama"}: {r.hari} hari, {angka(r.jam)} jam</p>) : status === "membaca" ? "Sedang dibaca" : "Isinya belum terbaca, berkasnya aman"}
                    {tgl.length > 0 && <Sub>{formatTanggalPendek(tgl[0])}{tgl.at(-1) !== tgl[0] ? ` sampai ${formatTanggalPendek(tgl.at(-1)!)}` : ""}{t.pengawas ? ` · ${t.pengawas as string}` : ""}</Sub>}
                    <Sub>
                      <span className="flex flex-wrap gap-x-3">
                        {berkas.map((b, i) => (
                          <a key={b} href={`/api/kantor/berkas?path=${encodeURIComponent(b)}`} target="_blank" rel="noreferrer" className="text-aksen hover:underline">{berkas.length > 1 ? `Halaman ${i + 1}` : "Lihat berkas"}</a>
                        ))}
                      </span>
                    </Sub>
                  </Sel>
                  <Sel>
                    <Lencana nada={status === "terbaca" ? "baik" : status === "membaca" ? "netral" : "peringatan"}>{status === "membaca" ? "Sedang dibaca" : status === "belum_terbaca" ? "Perlu diisi" : t.diperiksa_oleh ? "Sudah dicek" : "Terbaca"}</Lencana>
                  </Sel>
                  <Sel kanan>
                    {boleh && (
                      <span className="inline-flex flex-wrap justify-end gap-2">
                        {status === "belum_terbaca" && <BacaUlang id={t.id as string} />}
                        {status !== "membaca" && <IsiTimesheet id={t.id as string} berkas={berkas} baris={baris} pengawas={(t.pengawas as string | null) ?? null} terbaca={baris.length > 0} />}
                        <Kelola jenis="timesheet_berkas" id={t.id as string} label="Hapus" />
                      </span>
                    )}
                  </Sel>
                </tr>
              );
            })}
            {(lama ?? []).map((t) => (
              <tr key={t.id as string}>
                <Sel>
                  {formatTanggalPendek(t.tanggal as string)}
                  <Sub>{namaSite.get(t.site_id as string)}</Sub>
                </Sel>
                <Sel>
                  {t.uraian as string}
                  <Sub>{t.jumlah_personel as number} orang, {String(t.jam_mulai).slice(0, 5)}–{String(t.jam_selesai).slice(0, 5)} · {t.pengawas_nama as string}</Sub>
                </Sel>
                <Sel>
                  <a href={`/api/kantor/berkas?path=${encodeURIComponent(t.ttd_url as string)}`} target="_blank" rel="noreferrer" className="text-aksen hover:underline">Lihat tanda tangan</a>
                </Sel>
                <Sel kanan>{null}</Sel>
              </tr>
            ))}
          </Tabel>
        </div>
      )}
    </Bagian>
  );
}
