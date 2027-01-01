import assert from "node:assert/strict";
import { test } from "node:test";
import { hadirKerja, statusHari, upahHari } from "../lib/status-hari.ts";

test("upah harian: hadir dan idle penuh, sakit separuh", () => {
  assert.deepEqual(upahHari(200_000, { hadir: 20, idle: 3, sakit: 1 }), { hadir: 4_000_000, idle: 600_000, sakit: 100_000, total: 4_700_000 });
  assert.equal(upahHari(275_000, { hadir: 0, idle: 0, sakit: 1 }).total, 137_500);
  assert.equal(upahHari(275_000, { hadir: 0, idle: 0, sakit: 1 }, 100).total, 275_000);
});

test("status tak dikenal dianggap hadir, seperti absen manual lama", () => {
  assert.equal(statusHari(undefined), "H");
  assert.equal(statusHari("IT"), "IT");
  assert.ok(hadirKerja("E") && !hadirKerja("IT") && !hadirKerja("L"));
});
