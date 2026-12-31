import assert from "node:assert/strict";
import test from "node:test";
import { jamBaris, rapikanBaris, ringkasTimesheet, uraiTimesheet } from "../lib/timesheet.ts";

test("lembar mingguan per orang", () => {
  const b = uraiTimesheet(`ACTIVITY REPORT
PERSON INCHARGE : Budi Contoh DATE : 06 May 2024 - 12 May 2024
DATE TIME FROM UNTIL DESCRIPTION OF WORK RESULT
06/05/24 Monday 8:00 19:00 Install cable and test relay
07/05/24 Tuesday 8:00 19.00 Test CT
08/05/24 Wednesday
12/05/24 Sunday Holiday`);
  assert.deepEqual(b.map((x) => [x.nama, x.tanggal, x.mulai, x.selesai, x.uraian]), [
    ["Budi Contoh", "2024-05-06", "08:00", "19:00", "Install cable and test relay"],
    ["Budi Contoh", "2024-05-07", "08:00", "19:00", "Test CT"],
  ]);
  assert.deepEqual(ringkasTimesheet(b), [{ nama: "Budi Contoh", hari: 2, jam: 22, awal: "2024-05-06", akhir: "2024-05-07" }]);
});

test("format lain: nama bulan, jam bertitik, tanpa nama", () => {
  const b = uraiTimesheet("Senin, 3 Agustus 2026 | 07.30 - 16.30 | Uji trafo\n2026-08-04 07:30 AM 04:30 PM Megger");
  assert.deepEqual(b.map((x) => [x.tanggal, x.mulai, x.selesai, x.uraian]), [
    ["2026-08-03", "07:30", "16:30", "Uji trafo"],
    ["2026-08-04", "07:30", "16:30", "Megger"],
  ]);
});

test("tanggal mustahil dan baris tanpa jam dilewati", () => {
  assert.equal(uraiTimesheet("31/02/2026 08:00 17:00 x\nTotal 08:00\nTelp 021.12.34").length, 0);
});

test("hasil bacaan dirapikan sebelum disimpan", () => {
  const b = rapikanBaris([{ nama: " A ", tanggal: "2026-01-02", mulai: "8:00", selesai: "24:00", uraian: null }, { tanggal: "ngawur", mulai: "08:00" }, { tanggal: "2026-02-31", mulai: "08:00" }, null, "x"]);
  assert.deepEqual(b, [{ nama: "A", tanggal: "2026-01-02", mulai: "08:00", selesai: "00:00", uraian: "" }]);
  assert.equal(jamBaris(b[0]), 16);
  assert.equal(jamBaris({ mulai: "22:00", selesai: "06:00" }), 8);
  assert.equal(jamBaris({ mulai: "", selesai: "06:00" }), 0);
  assert.deepEqual(rapikanBaris("x"), []);
});
