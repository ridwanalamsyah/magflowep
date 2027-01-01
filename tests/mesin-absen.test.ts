import test from "node:test";
import assert from "node:assert/strict";
import { bacaPindai, dariLaptop, hariKerja, hpKosong, hpTampil, masukPulang, mesinTerhubung, namaDiketik, namaDiMesin, tandaMesin } from "../lib/mesin-absen.ts";

test("kiriman langsung dan berkas USB dibaca sama", () => {
  const langsung = bacaPindai("7\t2026-12-31 07:01:09\t0\t1\t0\t0\r\n12\t2026-12-31 07:02:00\t0\t1\n");
  assert.deepEqual(langsung, { pindai: [{ nomor: 7, waktu: "2026-12-31 07:01:09" }, { nomor: 12, waktu: "2026-12-31 07:02:00" }], dilewati: 0 });
  assert.deepEqual(bacaPindai("\uFEFF        7\t2026-12-31 07:01:09\t1\t0\t1\t0\n").pindai, [langsung.pindai[0]]);
  assert.deepEqual(bacaPindai("7,2026/12/31 07:01,x").pindai, [{ nomor: 7, waktu: "2026-12-31 07:01:00" }]);
});

test("baris yang bukan catatan absen dilewati", () => {
  const r = bacaPindai("nama\tjam\n0\t2026-12-31 07:00:00\n7\t2026-02-30 07:00:00\n7\t2026-12-31 25:00:00\n\nPIN=7 Name=A");
  assert.equal(r.pindai.length, 0);
  assert.equal(r.dilewati, 5);
});

test("lembur lewat tengah malam tetap hari yang sama", () => {
  assert.equal(hariKerja("2027-01-01 01:30:00"), "2026-12-31");
  assert.equal(hariKerja("2027-01-01 03:59:59"), "2026-12-31");
  assert.equal(hariKerja("2027-01-01 04:00:00"), "2027-01-01");
});

test("pindai pertama masuk, terakhir pulang, tempel dua kali diabaikan", () => {
  const m = 60_000;
  const p = (...n: number[]) => n.map((x) => ({ ms: x * m }));
  assert.deepEqual(masukPulang(p(540, 0, 300)), { masuk: { ms: 0 }, pulang: { ms: 540 * m } });
  assert.deepEqual(masukPulang(p(0, 1)), { masuk: { ms: 0 }, pulang: null });
  assert.deepEqual(masukPulang([]), { masuk: null, pulang: null });
  // Masuk lewat aplikasi, pulang lewat mesin.
  assert.deepEqual(masukPulang(p(540), 0), { masuk: null, pulang: { ms: 540 * m } });
});

test("nama di mesin pendek dan hanya huruf biasa", () => {
  assert.equal(namaDiMesin("  Pak  Dédé\tSutisna  "), "Pak Dede Sutisna");
  assert.equal(namaDiMesin("Muhammad Abdurrahman Wijayakusuma").length, 24);
  assert.equal(namaDiMesin("山田"), "Pekerja");
});

test("pekerja tanpa HP tidak menampilkan penandanya", () => {
  assert.equal(hpTampil(hpKosong(3)), null);
  assert.equal(hpTampil("+62812"), "+62812");
  assert.equal(mesinTerhubung(new Date().toISOString()), true);
  assert.equal(mesinTerhubung(null), false);
});

test("laptop absen dikenali dari nomornya dan yang tampil cukup kodenya", () => {
  const sn = "LAPTOP-GUEMDY-ABCDEFGHJKLMNPQRSTUVWXYZ";
  assert.equal(sn.length <= 40, true);
  assert.equal(dariLaptop(sn), true);
  assert.equal(tandaMesin(sn), "Laptop, kode GUEMDY");
  for (const x of ["CKJF202260001", "LAPTOP-GUEMDY", "LAPTOP-guemdy-ABCDEFGHJKLMNPQRSTUVWXYZ"]) {
    assert.equal(dariLaptop(x), false);
    assert.equal(tandaMesin(x), x);
  }
});

test("nama yang diketik di laptop dirapikan, yang bukan nama ditolak", () => {
  assert.equal(namaDiketik("  Udin   Saepudin "), "Udin Saepudin");
  assert.equal(namaDiketik("H. Ma'mun (Ujang)"), "H. Ma'mun (Ujang)");
  assert.equal(namaDiketik("Dédé"), "Dédé");
  for (const x of ["", "A", "12", "<b>Udin</b>", "Udin=1", "a".repeat(61)]) assert.equal(namaDiketik(x), null, x);
});
