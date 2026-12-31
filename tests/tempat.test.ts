import test from "node:test";
import assert from "node:assert/strict";
import { ambilTautan, bacaTitik, daerahDari, kodeProyekBerikut, namaDariTautan, tautanGoogle, zonaDariTitik } from "../lib/tempat.ts";
import { parseMutasiCsv } from "../lib/rekonsiliasi.ts";

test("titik dibaca dari berbagai bentuk tautan dan tulisan", () => {
  const sama = (t: string, lat: number, lng: number) => assert.deepEqual(bacaTitik(t), { lat, lng }, t);
  sama("https://www.google.com/maps/place/PLTU/@-6.1,106.7,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d-6.11234!4d106.78901", -6.11234, 106.78901);
  sama("https://www.google.com/maps/@-6.305100,107.152400,17z", -6.3051, 107.1524);
  sama("https://maps.google.com/?q=-6.3051,107.1524", -6.3051, 107.1524);
  sama("https://www.google.com/maps/search/-6.3051,+107.1524?entry=tts", -6.3051, 107.1524);
  sama("https://www.google.com/maps?q=-6.3051%2C107.1524", -6.3051, 107.1524);
  sama("-6.3051, 107.1524", -6.3051, 107.1524);
  sama("(-6.3051 107.1524)", -6.3051, 107.1524);
  const d = bacaTitik(`6°18'18.4"S 107°09'08.6"E`)!;
  assert.ok(Math.abs(d.lat + 6.30511) < 1e-4 && Math.abs(d.lng - 107.15239) < 1e-4);
  for (const t of ["Jl. Raya Bekasi KM 22", "https://maps.app.goo.gl/AbC123", "40.7128, -74.0060", "", "Blok 12, 14"]) assert.equal(bacaTitik(t), null, t);
});

test("server hanya membuka layanan peta Google", () => {
  for (const t of ["https://maps.app.goo.gl/x", "https://www.google.com/maps/x", "https://maps.google.co.id/?q=x", "https://goo.gl/maps/x"]) assert.ok(tautanGoogle(t), t);
  for (const t of ["http://maps.app.goo.gl/x", "https://google.com.jahat.id/x", "https://jahat.id/maps.app.goo.gl", "https://user@www.google.com/x", "https://www.google.com:8443/x", "https://127.0.0.1/", "https://drive.google.com/x", "bukan tautan"]) assert.equal(tautanGoogle(t), null, t);
  assert.equal(ambilTautan("Gardu Induk\nhttps://maps.app.goo.gl/x terima kasih"), "https://maps.app.goo.gl/x");
  assert.equal(namaDariTautan(new URL("https://www.google.com/maps/place/Gardu+Induk+Cikarang/data=x")), "Gardu Induk Cikarang");
});

test("zona waktu mengikuti kota", () => {
  const kota: [string, number, number, string][] = [
    ["Jakarta", -6.2, 106.8, "Jakarta"], ["Banda Aceh", 5.55, 95.32, "Jakarta"], ["Banyuwangi", -8.22, 114.37, "Jakarta"], ["Sumenep", -7.0, 113.86, "Jakarta"], ["Pontianak", -0.03, 109.33, "Jakarta"],
    ["Palangka Raya", -2.21, 113.92, "Jakarta"], ["Kuala Kapuas", -3.01, 114.39, "Jakarta"], ["Muara Teweh", -0.95, 114.9, "Jakarta"], ["Natuna", 3.9, 108.38, "Jakarta"],
    ["Banjarmasin", -3.32, 114.59, "Makassar"], ["Denpasar", -8.65, 115.22, "Makassar"], ["Gilimanuk", -8.17, 114.44, "Makassar"], ["Balikpapan", -1.27, 116.83, "Makassar"], ["Tarakan", 3.3, 117.63, "Makassar"],
    ["Makassar", -5.15, 119.43, "Makassar"], ["Kupang", -10.17, 123.6, "Makassar"], ["Manado", 1.49, 124.84, "Makassar"], ["Bitung", 1.44, 125.19, "Makassar"], ["Mataram", -8.58, 116.12, "Makassar"],
    ["Ternate", 0.79, 127.38, "Jayapura"], ["Ambon", -3.7, 128.18, "Jayapura"], ["Jayapura", -2.53, 140.72, "Jayapura"], ["Sorong", -0.86, 131.25, "Jayapura"],
  ];
  for (const [nama, lat, lng, zona] of kota) assert.equal(zonaDariTitik({ lat, lng }), `Asia/${zona}`, nama);
});

test("daerah dari nama tempat", () => {
  assert.deepEqual(daerahDari("Gardu Induk Cikarang"), ["Induk Cikarang", "Cikarang"]);
  assert.deepEqual(daerahDari("PT Maju, Jl. Raya 5, Cikupa"), ["Jl. Raya 5, Cikupa", "Cikupa"]);
  assert.deepEqual(daerahDari("Karawang"), []);
});

test("kode proyek berikutnya", () => {
  assert.equal(kodeProyekBerikut([], 2027), "MEP-2027-001");
  assert.equal(kodeProyekBerikut(["MEP-2026-013", "MEP-2026-014"], 2026), "MEP-2026-015");
  assert.equal(kodeProyekBerikut(["MEP-2026-013", "LAMA 1"], 2027), "MEP-2027-001");
  assert.equal(kodeProyekBerikut(["MEP-2026-999"], 2026), "MEP-2026-1000");
});

test("mutasi rekening dari internet banking terbaca apa adanya", () => {
  const bca = parseMutasiCsv(['No. Rekening : ,1234567890', 'Periode : ,01/12/2026 - 31/12/2026', 'Tanggal Transaksi,Keterangan,Cabang,Jumlah,,Saldo', `'02/12,"TRSF E-BANKING CR  PT MAJU",'0000,"1,212,500,000.00",CR,"1,300,000,000.00"`, `'05/12,"BIAYA ADM",'0000,"30,000.00 DB",,"1,299,970,000.00"`, 'Saldo Awal,:,"87,500,000.00"'].join("\n"));
  assert.deepEqual([...bca], [
    { tanggal: "2026-12-02", keterangan: "TRSF E-BANKING CR PT MAJU", arah: "masuk", nominal: 1_212_500_000 },
    { tanggal: "2026-12-05", keterangan: "BIAYA ADM", arah: "keluar", nominal: 30_000 },
  ]);
  const dua = parseMutasiCsv("Date;Description;Debit;Credit;Balance\n03/12/2026 10:22:01;Bayar vendor;48.600.000,00;0,00;1.000,00\n04/12/26;Termin 2;;864.000.000,00;2.000,00\n05/12/2026;Rusak;;;1");
  assert.deepEqual(dua.map((x) => [x.tanggal, x.arah, x.nominal]), [["2026-12-03", "keluar", 48_600_000], ["2026-12-04", "masuk", 864_000_000]]);
  assert.equal(dua.dilewati, 1);
  assert.equal(parseMutasiCsv("tanggal,keterangan,arah,nominal\n2026-11-28,PLN,masuk,1270000000")[0].nominal, 1_270_000_000);
});
