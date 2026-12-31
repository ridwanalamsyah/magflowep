"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { unggahFotoProyek } from "@/components/kantor/foto-proyek";
import { kabari } from "@/components/kantor/kabar";
import { Lembar } from "@/components/kantor/lembar";
import { bacaNilaiTitik, PilihTitik } from "@/components/kantor/pilih-titik";
import { kirimMutasiDb } from "@/lib/db-mutasi";
import { sandiAcak } from "@/lib/sandi-acak";

const ISIAN = "h-11 w-full rounded-lg border border-garis bg-kartu px-3 text-isi text-teks focus:border-aksen focus:outline-none";
const TUGAS = [["teknisi", "Engineer atau teknisi"], ["site_lead", "Site lead"], ["hse", "HSE"], ["pm", "Project manager"]] as const;
const STATUS = [["pkwt", "Kontrak (PKWT)"], ["tetap", "Tetap"], ["harian", "Harian"]] as const;

interface Orang {
  kunci: string;
  nama: string;
  noHp: string;
  jabatan: string;
  peran: string;
  statusKontrak: string;
}
const orangBaru = (o: Partial<Orang> = {}): Orang => ({ nama: "", noHp: "", jabatan: "", peran: "teknisi", statusKontrak: "pkwt", ...o, kunci: crypto.randomUUID() });
const terisi = (o: Orang) => Boolean(o.nama.trim() || o.noHp.trim());
const siap = (o: Orang) => o.nama.trim().length >= 2 && o.noHp.replace(/\D/g, "").length >= 9;

interface Akun {
  nama: string;
  noHp: string;
  sandi: string;
}
const pesanAkun = (a: Akun) => `Halo ${a.nama}, akun aplikasi Magflow FieldOps Anda sudah siap.\n\nUnduh: https://magflow.co.id/aplikasi\nNomor HP: 0${a.noHp.replace(/^\+62/, "")}\nKata sandi: ${a.sandi}`;

function Isian({ label, opsional, children }: { label: string; opsional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-label text-teks-2">
        {label}
        {opsional && <span className="text-samar"> (opsional)</span>}
      </span>
      {children}
    </label>
  );
}

/** Daftar orang: cukup nama dan nomor HP. Akun aplikasinya dibuat bersamaan. */
function IsianOrang({ orang, ubah, minimal }: { orang: Orang[]; ubah: (o: Orang[]) => void; minimal: number }) {
  const id = useId();
  const ganti = (i: number, x: Partial<Orang>) => ubah(orang.map((o, n) => (n === i ? { ...o, ...x } : o)));
  return (
    <div>
      <ul className="divide-y divide-garis">
        {orang.map((o, i) => (
          <li key={o.kunci} className="grid grid-cols-2 gap-x-3 gap-y-2.5 py-4 first:pt-0">
            <Isian label="Nama">
              <input value={o.nama} onChange={(e) => ganti(i, { nama: e.target.value })} autoComplete="off" className={ISIAN} />
            </Isian>
            <Isian label="Nomor HP">
              <input type="tel" value={o.noHp} onChange={(e) => ganti(i, { noHp: e.target.value })} autoComplete="off" placeholder="0812…" className={ISIAN} />
            </Isian>
            <Isian label="Jabatan" opsional>
              <input value={o.jabatan} list={`${id}-jabatan`} onChange={(e) => ganti(i, { jabatan: e.target.value })} autoComplete="off" className={ISIAN} />
            </Isian>
            <Isian label="Tugas di aplikasi">
              <select value={o.peran} onChange={(e) => ganti(i, { peran: e.target.value })} className={ISIAN}>
                {TUGAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Isian>
            <Isian label="Status kerja">
              <select value={o.statusKontrak} onChange={(e) => ganti(i, { statusKontrak: e.target.value })} className={ISIAN}>
                {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Isian>
            {orang.length > minimal && (
              <button type="button" onClick={() => ubah(orang.filter((_, n) => n !== i))} className="min-h-11 self-end justify-self-end text-label text-teks-2 hover:text-bahaya">
                Hapus baris
              </button>
            )}
          </li>
        ))}
      </ul>
      <datalist id={`${id}-jabatan`}>
        {["Engineer", "Teknisi", "Site Lead", "HSE Officer", "Project Manager", "Admin", "Helper", "Driver"].map((j) => <option key={j} value={j} />)}
      </datalist>
      <button type="button" onClick={() => ubah([...orang, orangBaru()])} className="min-h-11 text-label font-medium text-aksen hover:underline">
        {orang.length ? "Tambah orang lagi" : "Tambah orang"}
      </button>
    </div>
  );
}

function AkunSiap({ akun, tutup }: { akun: Akun[]; tutup: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-isi text-teks">Kata sandi hanya tampil sekali. Kirim ke orangnya sekarang.</p>
      <ul className="divide-y divide-garis">
        {akun.map((a) => (
          <li key={a.noHp} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <p className="text-isi font-medium text-teks">{a.nama}</p>
              <p className="font-mono text-isi text-teks-2 select-all">{a.sandi}</p>
            </div>
            <span className="flex gap-2">
              <button type="button" className="tombol tombol-kedua !px-3.5 text-label" onClick={() => void navigator.clipboard.writeText(pesanAkun(a)).then(() => kabari("Tersalin"), () => kabari("Tidak bisa menyalin. Tandai kata sandinya lalu salin.", "bahaya"))}>
                Salin
              </button>
              <a className="tombol tombol-utama !px-3.5 text-label" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${a.noHp.replace(/\D/g, "")}?text=${encodeURIComponent(pesanAkun(a))}`}>
                Kirim WhatsApp
              </a>
            </span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={tutup} className="tombol tombol-kedua">Selesai</button>
    </div>
  );
}

/** Mengirim daftar orang beserta kata sandi yang dibuat di sini, lalu mengembalikan akun yang siap diserahkan. */
async function simpan(aksi: string, isi: Record<string, unknown>, orang: Orang[]) {
  const daftar = orang.filter(terisi).map((o) => ({ nama: o.nama.trim(), noHp: o.noHp, jabatan: o.jabatan.trim() || undefined, peran: o.peran, statusKontrak: o.statusKontrak, sandi: sandiAcak() }));
  const h = await kirimMutasiDb<{ id: string; orang?: { nama: string; noHp: string }[] }>(aksi, { ...isi, ...(daftar.length ? { orang: daftar } : {}) });
  if (!h.ok || !h.data) return { galat: h.galat ?? "Gagal disimpan. Coba lagi.", id: "", akun: [] };
  return { galat: null, id: h.data.id, akun: (h.data.orang ?? []).map((o, i) => ({ ...o, sandi: daftar[i].sandi })) };
}

export function TambahOrang({ lokasi }: { lokasi: { id: string; nama: string }[] }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [orang, setOrang] = useState<Orang[]>([]);
  const [siteId, setSiteId] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [akun, setAkun] = useState<Akun[] | null>(null);
  const tutup = useCallback(() => setBuka(false), []);
  const isi = orang.filter(terisi);

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    setGalat(null);
    const h = await simpan("orang_tambah", { siteId: siteId || null }, orang);
    setSibuk(false);
    if (h.galat) return setGalat(h.galat);
    setAkun(h.akun);
    kabari(`${h.akun.length} orang tersimpan`);
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setOrang([orangBaru()]); setSiteId(""); setGalat(null); setAkun(null); setBuka(true); }} className="tombol tombol-utama !min-h-9 !px-3.5 text-label whitespace-nowrap">
        Tambah karyawan
      </button>
      {buka && (
        <Lembar judul={akun ? "Akun sudah siap" : "Karyawan baru"} ket={akun ? undefined : "Akun aplikasinya langsung dibuat."} tutup={tutup}>
          {akun ? <AkunSiap akun={akun} tutup={tutup} /> : (
            <form onSubmit={kirim} className="space-y-4">
              <IsianOrang orang={orang} ubah={setOrang} minimal={1} />
              {lokasi.length > 0 && (
                <Isian label="Tugaskan ke" opsional>
                  <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className={ISIAN}>
                    <option value="">Belum ditugaskan</option>
                    {lokasi.map((l) => <option key={l.id} value={l.id}>{l.nama}</option>)}
                  </select>
                </Isian>
              )}
              {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
              <button type="submit" disabled={sibuk || !isi.length || !isi.every(siap)} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : "Simpan"}</button>
            </form>
          )}
        </Lembar>
      )}
    </>
  );
}

interface Awal {
  nama?: string;
  klien?: string;
  titik?: string;
  orang?: Partial<Orang>[];
}

/** Isian dari tautan (`#isi=…`). Bagian setelah # tidak pernah dikirim peramban ke server. */
function bacaTautan(): Awal | null {
  const m = /^#isi=([\w-]+)$/.exec(window.location.hash);
  if (!m) return null;
  try {
    const b = Uint8Array.from(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const d = JSON.parse(new TextDecoder().decode(b)) as Record<string, unknown>;
    const t = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");
    const orang = Array.isArray(d.orang) ? (d.orang as Record<string, unknown>[]).slice(0, 30) : [];
    return { nama: t(d.nama), klien: t(d.klien), titik: bacaNilaiTitik(t(d.titik)) ? t(d.titik) : "", orang: orang.map((o) => ({ nama: t(o?.nama), noHp: t(o?.noHp), jabatan: t(o?.jabatan) })) };
  } catch {
    return null;
  }
}

/** Proyek, lokasi absen, dan orangnya dalam satu isian. Yang wajib hanya nama proyek dan klien. */
export function TambahProyek({ kode, klien: saran }: { kode: string; klien: string[] }) {
  const router = useRouter();
  const id = useId();
  const [buka, setBuka] = useState(false);
  const [f, setF] = useState({ nama: "", klien: "", titik: "", radius: "150", kode: "", nilai: "", modal: "", mulai: "", selesai: "" });
  const [orang, setOrang] = useState<Orang[]>([]);
  const [foto, setFoto] = useState<File[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [akun, setAkun] = useState<Akun[] | null>(null);
  const tutup = useCallback(() => setBuka(false), []);
  const isi = (x: Partial<typeof f>) => setF((v) => ({ ...v, ...x }));
  const setTitik = useCallback((titik: string) => setF((v) => ({ ...v, titik })), []);

  const mulaiIsi = useCallback((a: Awal) => {
    setF({ nama: a.nama ?? "", klien: a.klien ?? "", titik: a.titik ?? "", radius: "150", kode, nilai: "", modal: "", mulai: "", selesai: "" });
    setOrang((a.orang ?? []).map(orangBaru));
    setFoto([]);
    setGalat(null);
    setAkun(null);
    setBuka(true);
  }, [kode]);

  useEffect(() => {
    const a = bacaTautan();
    if (!a) return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    mulaiIsi(a);
  }, [mulaiIsi]);

  const angka = (v: string) => Number(v.replace(/\D/g, "") || 0);
  const rupiah = (v: string) => (v ? angka(v).toLocaleString("id-ID") : "");
  const orangIsi = orang.filter(terisi);
  const titik = bacaNilaiTitik(f.titik);
  const kurang = f.nama.trim().length < 2 ? "Isi nama proyek." : f.klien.trim().length < 2 ? "Isi nama klien." : !orangIsi.every(siap) ? "Lengkapi nama dan nomor HP setiap orang." : orangIsi.length && !titik ? "Pilih lokasinya dulu supaya orangnya bisa ditugaskan." : null;

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    if (sibuk || kurang) return;
    setSibuk(true);
    setGalat(null);
    const h = await simpan("proyek_buat", {
      nama: f.nama.trim(), klien: f.klien.trim(), nilaiKontrak: angka(f.nilai), radius: Number(f.radius) || 150,
      ...(f.kode.trim() && f.kode !== kode ? { kode: f.kode.trim() } : {}), ...(f.modal ? { modalDisetor: angka(f.modal) } : {}), ...(f.mulai ? { mulai: f.mulai } : {}), ...(f.selesai ? { selesai: f.selesai } : {}), ...(titik ?? {}),
    }, orang);
    if (h.galat) {
      setSibuk(false);
      return setGalat(h.galat);
    }
    if (foto.length) {
      const gagal = await unggahFotoProyek(h.id, foto);
      if (gagal) kabari(`Proyek tersimpan, tetapi foto belum: ${gagal}`, "bahaya");
    }
    setSibuk(false);
    kabari("Proyek tersimpan");
    router.refresh();
    if (h.akun.length) setAkun(h.akun);
    else setBuka(false);
  }

  return (
    <>
      <button type="button" onClick={() => mulaiIsi({})} className="tombol tombol-utama !min-h-9 !px-3.5 text-label whitespace-nowrap">Tambah proyek</button>
      {buka && (
        <Lembar judul={akun ? "Akun sudah siap" : "Proyek baru"} tutup={tutup}>
          {akun ? <AkunSiap akun={akun} tutup={tutup} /> : (
            <form onSubmit={kirim} className="space-y-5">
              <Isian label="Nama proyek">
                <input value={f.nama} onChange={(e) => isi({ nama: e.target.value })} className={ISIAN} />
              </Isian>
              <Isian label="Klien">
                <input value={f.klien} list={`${id}-klien`} onChange={(e) => isi({ klien: e.target.value })} autoComplete="off" className={ISIAN} />
                <datalist id={`${id}-klien`}>{saran.map((s) => <option key={s} value={s} />)}</datalist>
              </Isian>
              <fieldset>
                <legend className="mb-1 text-label text-teks-2">Lokasi untuk absen<span className="text-samar"> (opsional)</span></legend>
                <PilihTitik nilai={f.titik} ubah={setTitik} radius={Number(f.radius) || 150} />
                {titik && (
                  <div className="mt-3 max-w-56">
                    <Isian label="Luas area absen">
                      <select value={f.radius} onChange={(e) => isi({ radius: e.target.value })} className={ISIAN}>
                        {[["100", "Kecil, 100 m"], ["150", "Sedang, 150 m"], ["300", "Luas, 300 m"], ["500", "Sangat luas, 500 m"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </Isian>
                  </div>
                )}
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-isi font-medium text-teks">Orang yang bertugas</legend>
                <IsianOrang orang={orang} ubah={setOrang} minimal={0} />
              </fieldset>
              <details className="border-t border-garis pt-3">
                <summary className="min-h-11 cursor-pointer py-2.5 text-label font-medium text-aksen">Nilai kontrak, tanggal, dan foto</summary>
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  <Isian label="Nilai kontrak (Rp)" opsional><input inputMode="numeric" value={rupiah(f.nilai)} onChange={(e) => isi({ nilai: e.target.value.replace(/\D/g, "") })} className={ISIAN} /></Isian>
                  <Isian label="Modal disetor (Rp)" opsional><input inputMode="numeric" value={rupiah(f.modal)} onChange={(e) => isi({ modal: e.target.value.replace(/\D/g, "") })} className={ISIAN} /></Isian>
                  <Isian label="Mulai" opsional><input type="date" value={f.mulai} onChange={(e) => isi({ mulai: e.target.value })} className={ISIAN} /></Isian>
                  <Isian label="Target selesai" opsional><input type="date" value={f.selesai} onChange={(e) => isi({ selesai: e.target.value })} className={ISIAN} /></Isian>
                  <Isian label="Kode proyek"><input value={f.kode} onChange={(e) => isi({ kode: e.target.value })} className={ISIAN} /></Isian>
                  <Isian label="Foto proyek" opsional><input type="file" accept="image/*" multiple onChange={(e) => setFoto([...(e.target.files ?? [])])} className="block w-full text-label text-teks-2 file:mr-3 file:rounded-lg file:border file:border-garis file:bg-kartu file:px-3 file:py-2 file:text-label file:text-teks" /></Isian>
                </div>
              </details>
              {galat && <p role="alert" className="text-label text-bahaya">{galat}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={sibuk || Boolean(kurang)} className="tombol tombol-utama">{sibuk ? "Menyimpan…" : "Simpan"}</button>
                {kurang && (f.nama || f.klien || orangIsi.length > 0) && <span className="text-label text-teks-2">{kurang}</span>}
              </div>
            </form>
          )}
        </Lembar>
      )}
    </>
  );
}
