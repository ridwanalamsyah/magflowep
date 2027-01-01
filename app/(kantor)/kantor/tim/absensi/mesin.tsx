import { FormAksi, TombolAksi } from "@/components/kantor/aksi";
import { BerkasMesin } from "@/components/kantor/berkas-mesin";
import { UpahBaru } from "@/components/kantor/upah-baru";
import { Bagian, Kosong, Lencana, Sel, Sub, Tabel } from "@/components/kantor/ui";
import { ambilBinding } from "@/lib/cloudflare/env";
import { formatJam, formatTanggalPendek, type ZonaWaktu } from "@/lib/format";
import { ALAMAT_MESIN, dariLaptop, hariKerja, mesinTerhubung, tandaMesin } from "@/lib/mesin-absen";
import { orangTanpaUpah } from "@/lib/server/mesin-absen";
import type { Konteks } from "@/lib/server/konteks";

const jam = (iso: string, zona: string | null) => formatJam(iso, (zona ?? "Asia/Jakarta") as ZonaWaktu);

export async function lokasiAktif(ctx: Konteks) {
  const { data } = await ctx.admin.from("sites").select("id, nama, projects(status)").order("nama");
  return ((data ?? []) as { id: string; nama: string; projects: { status: string } | null }[]).filter((s) => s.projects?.status !== "selesai").map((s) => ({ id: s.id, nama: s.nama }));
}

export async function MesinSidikJari({ ctx }: { ctx: Konteks }) {
  const { db } = await ambilBinding();
  const hari = hariKerja(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19).replace("T", " "));
  const [lokasi, mesin, orang, asing, tanpaNomor, tanpaUpah] = await Promise.all([
    lokasiAktif(ctx),
    db
      .prepare(
        `SELECT m.id, m.sn, m.nama, m.site_id, m.status, m.terakhir, m.catatan, s.nama AS lokasi, s.zona_waktu AS zona,
                (SELECT count(DISTINCT nomor) FROM mesin_absen_log l WHERE l.mesin_id = m.id AND l.hari = ?1) AS hari_ini,
                (SELECT count(*) FROM mesin_perintah p WHERE p.mesin_id = m.id AND p.status IN ('antre', 'terkirim')) AS antre,
                (SELECT count(*) FROM mesin_perintah p WHERE p.mesin_id = m.id AND p.status = 'gagal') AS gagal,
                EXISTS (SELECT 1 FROM mesin_absen_log l WHERE l.mesin_id = m.id) AS terpakai
         FROM mesin_absen m LEFT JOIN sites s ON s.id = m.site_id ORDER BY m.status = 'menunggu' DESC, m.status = 'mati', m.nama`,
      )
      .bind(hari)
      .all<{ id: string; sn: string; nama: string | null; site_id: string | null; status: string; terakhir: string | null; catatan: string | null; lokasi: string | null; zona: string | null; hari_ini: number; antre: number; gagal: number; terpakai: number }>(),
    db
      .prepare(
        `SELECT e.id, e.nama, e.jabatan, e.nomor_mesin AS nomor, min(l.waktu) AS awal, max(l.waktu) AS akhir, s.nama AS lokasi, s.zona_waktu AS zona,
                (SELECT max(hari) FROM mesin_absen_log x WHERE x.nomor = e.nomor_mesin) AS terakhir
         FROM employees e LEFT JOIN mesin_absen_log l ON l.nomor = e.nomor_mesin AND l.hari = ?1 LEFT JOIN sites s ON s.id = l.site_id
         WHERE e.nomor_mesin IS NOT NULL AND e.aktif = 1 GROUP BY e.id ORDER BY e.nomor_mesin`,
      )
      .bind(hari)
      .all<{ id: string; nama: string; jabatan: string | null; nomor: number; awal: string | null; akhir: string | null; lokasi: string | null; zona: string | null; terakhir: string | null }>(),
    db
      .prepare(
        `SELECT l.nomor, count(DISTINCT l.hari) AS hari, max(l.waktu) AS akhir, s.nama AS lokasi, s.zona_waktu AS zona FROM mesin_absen_log l JOIN sites s ON s.id = l.site_id
         WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.nomor_mesin = l.nomor) GROUP BY l.nomor ORDER BY akhir DESC LIMIT 50`,
      )
      .all<{ nomor: number; hari: number; akhir: string; lokasi: string; zona: string }>(),
    db.prepare("SELECT id, nama FROM employees WHERE nomor_mesin IS NULL AND aktif = 1 AND jenis = 'internal' ORDER BY nama").all<{ id: string; nama: string }>(),
    orangTanpaUpah(db),
  ]);
  const semua = mesin.results ?? [];
  const baru = semua.filter((m) => m.status === "menunggu");
  const dipakai = semua.filter((m) => m.status !== "menunggu");
  const pekerja = orang.results ?? [];
  const opsiLokasi = lokasi.map((l) => ({ nilai: l.id, label: l.nama }));
  const opsiOrang = (tanpaNomor.results ?? []).map((e) => ({ nilai: e.id, label: e.nama }));
  const isianMesin = [
    { nama: "nama", label: "Nama mesin", wajib: true, petunjuk: "Contoh: Pos satpam" },
    { nama: "siteId", label: "Dipasang di", tipe: "pilih" as const, wajib: true, opsi: opsiLokasi },
  ];

  return (
    <div className="space-y-5">
      {baru.map((m) => (
        <Bagian key={m.id} judul={dariLaptop(m.sn) ? "Laptop baru terhubung" : "Mesin baru terhubung"} keterangan={dariLaptop(m.sn) ? `Kode ${m.sn.split("-")[1]}. Cocokkan dengan kode di layar laptop, lalu pilih lokasinya.` : `Nomor seri ${m.sn}. Cocokkan dengan stiker di belakang mesin, lalu pilih lokasinya.`}>
          <FormAksi aksi="mesin_simpan" tetap={{ id: m.id }} tombol={dariLaptop(m.sn) ? "Pakai laptop ini" : "Pakai mesin ini"} berhasil="Siap dipakai" isian={isianMesin} />
          <div className="mt-3">
            <TombolAksi aksi="mesin_lepas" payload={{ id: m.id }} label="Bukan milik kami" />
          </div>
        </Bagian>
      ))}

      {tanpaUpah.length > 0 && (
        <Bagian judul="Upah belum diisi" keterangan="Mereka sudah bisa absen. Isi upahnya supaya gajinya terhitung.">
          <UpahBaru orang={tanpaUpah} />
        </Bagian>
      )}

      <Bagian judul="Mesin dan laptop" rapat={dipakai.length > 0}>
        {dipakai.length === 0 ? (
          <Kosong>Belum ada mesin. Pakai laptop atau sambungkan mesin, caranya di bawah.</Kosong>
        ) : (
          <div className="px-5">
            <Tabel kepala={["Nama", "Sambungan", "Absen hari ini", ""]} ringkas={1}>
              {dipakai.map((m) => {
                const sambung = mesinTerhubung(m.terakhir);
                return (
                  <tr key={m.id}>
                    <Sel>
                      <span className="font-medium text-teks">{m.nama}</span>
                      <Sub>{m.lokasi ?? "Belum ada lokasi"} · {tandaMesin(m.sn)}</Sub>
                    </Sel>
                    <Sel>
                      {m.status === "mati" ? <Lencana>Dimatikan</Lencana> : sambung ? <Lencana nada="baik">Terhubung</Lencana> : <Lencana nada="peringatan">{m.terakhir ? "Terputus" : "Belum tersambung"}</Lencana>}
                      {!sambung && m.terakhir && <Sub>Terakhir {formatTanggalPendek(m.terakhir)}, {jam(m.terakhir, m.zona)}</Sub>}
                      {sambung && m.antre > 0 && <Sub>{m.antre} nama sedang dikirim</Sub>}
                      {m.gagal > 0 && <Sub>{m.gagal} nama ditolak mesin, tambahkan langsung di mesinnya</Sub>}
                      {m.catatan && <Sub>{m.catatan}</Sub>}
                    </Sel>
                    <Sel>{m.hari_ini} orang</Sel>
                    <Sel kanan>
                      <span className="inline-flex flex-wrap items-center justify-end gap-2">
                        {m.status === "aktif" && !dariLaptop(m.sn) && <BerkasMesin id={m.id} />}
                        {m.status === "aktif" && <TombolAksi aksi="mesin_nama_ulang" payload={{ id: m.id }} label="Kirim ulang nama" />}
                        <TombolAksi aksi="mesin_status" payload={{ id: m.id, aktif: m.status !== "aktif" }} label={m.status === "aktif" ? "Matikan" : "Nyalakan"} tahan={m.status === "aktif"} />
                        {!m.terpakai && <TombolAksi aksi="mesin_lepas" payload={{ id: m.id }} label="Hapus" varian="bahaya" tahan />}
                      </span>
                    </Sel>
                  </tr>
                );
              })}
            </Tabel>
          </div>
        )}
      </Bagian>

      {(asing.results ?? []).length > 0 && (
        <Bagian judul="Nomor yang belum dikenal" keterangan="Sudah absen di mesin, tetapi belum diketahui orangnya. Setelah dipilih, absennya langsung tercatat.">
          <div className="space-y-5">
            {(asing.results ?? []).map((a) => (
              <div key={a.nomor}>
                <p className="mb-2 text-isi text-teks">
                  Nomor <b>{a.nomor}</b> di {a.lokasi}, {a.hari} hari, terakhir {formatTanggalPendek(a.akhir)} pukul {jam(a.akhir, a.zona)}
                </p>
                <FormAksi aksi="mesin_nomor" tetap={{ nomor: a.nomor }} tombol="Simpan" berhasil="Absennya sudah tercatat" isian={[{ nama: "employeeId", label: "Milik siapa", tipe: "pilih", wajib: true, opsi: opsiOrang }]} />
              </div>
            ))}
          </div>
        </Bagian>
      )}

      <Bagian judul="Yang absen di mesin" keterangan="Tempelan jari pertama menjadi jam masuk, yang terakhir menjadi jam pulang." rapat={pekerja.length > 0}>
        {pekerja.length === 0 ? (
          <Kosong>Belum ada. Tekan Tambah pekerja lepas di atas.</Kosong>
        ) : (
          <div className="px-5">
            <Tabel kepala={["Nomor", "Nama", "Hari ini"]} ringkas={2}>
              {pekerja.map((e) => (
                <tr key={e.id}>
                  <Sel><span className="font-semibold tabular-nums">{e.nomor}</span></Sel>
                  <Sel>
                    {e.nama}
                    <Sub>{e.jabatan}</Sub>
                  </Sel>
                  <Sel>
                    {e.awal ? `${jam(e.awal, e.zona)}${e.akhir && Date.parse(e.akhir) - Date.parse(e.awal) >= 3_600_000 ? ` sampai ${jam(e.akhir, e.zona)}` : ""}` : <span className="text-samar">Belum absen</span>}
                    {e.awal ? <Sub>{e.lokasi}</Sub> : e.terakhir ? <Sub>Terakhir {formatTanggalPendek(e.terakhir)}</Sub> : <Sub>Jarinya belum pernah terbaca</Sub>}
                  </Sel>
                </tr>
              ))}
            </Tabel>
          </div>
        )}
        {opsiOrang.length > 0 && (
          <div className={pekerja.length ? "border-t border-garis p-5" : "mt-4"}>
            <FormAksi aksi="mesin_nomor" tombol="Beri nomor" berhasil="Nomor dibuat dan namanya dikirim ke mesin" isian={[{ nama: "employeeId", label: "Karyawan lain yang juga absen di mesin", tipe: "pilih", wajib: true, opsi: opsiOrang }]} />
          </div>
        )}
      </Bagian>

      <Bagian judul="Pakai laptop" keterangan="Untuk alat sidik jari kecil yang dicolok ke USB, yaitu ZKTeco ZK9500 atau Live10R.">
        <ol className="list-decimal space-y-2 pl-5 text-isi text-teks">
          <li>Pasang driver alatnya di laptop Windows. Buka berkas unduhannya, lalu jalankan setup.exe. Di Windows 10, berkasnya dibuka dengan 7-Zip.</li>
          <li>Buka program Absen Magflow, lalu colokkan alatnya.</li>
          <li>Laptopnya muncul sendiri di halaman ini. Cocokkan kodenya, lalu pilih lokasinya.</li>
          <li>Di laptop, tekan Daftarkan jari, pilih namanya, lalu tempelkan jarinya tiga kali. Kalau orangnya baru, ketik namanya lalu tekan Tambah; upahnya diisi di halaman ini.</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href="/unduh/AbsenMagflow.exe" download className="tombol tombol-utama">Unduh Absen Magflow</a>
          <a href="/unduh/driver-sidik-jari" className="tombol tombol-kedua">Unduh driver alat</a>
        </div>
        <p className="mt-3 text-label text-samar">Sidik jari hanya disimpan di laptop itu, tidak dikirim ke panel.</p>
      </Bagian>

      <Bagian judul="Cara menyambungkan mesin">
        <ol className="list-decimal space-y-2 pl-5 text-isi text-teks">
          <li>Sambungkan mesin ke internet, lalu buka menu Komunikasi dan pilih Server Cloud atau ADMS.</li>
          <li>
            Alamat server: <span className="font-mono text-label break-all select-all">{ALAMAT_MESIN.server}</span>
            <br />
            Port: <span className="font-mono text-label select-all">{ALAMAT_MESIN.port}</span>. Nyalakan pilihan nama domain bila ada.
          </li>
          <li>Tunggu satu sampai dua menit. Mesinnya muncul sendiri di halaman ini, lalu pilih lokasinya.</li>
          <li>Tekan Tambah pekerja lepas. Namanya masuk ke mesin, tinggal tempelkan jari orangnya.</li>
        </ol>
        <details className="mt-5">
          <summary className="min-h-11 cursor-pointer text-label font-medium text-aksen">Lokasi tanpa internet</summary>
          <p className="mb-4 text-label text-teks-2">Daftarkan mesinnya di sini, lalu unggah berkas absen dari USB seminggu atau sebulan sekali.</p>
          <FormAksi aksi="mesin_simpan" tombol="Daftarkan mesin" berhasil="Mesin terdaftar" isian={[{ nama: "sn", label: "Nomor seri di stiker mesin", wajib: true }, ...isianMesin]} />
        </details>
      </Bagian>
    </div>
  );
}
