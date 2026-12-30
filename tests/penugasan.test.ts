import assert from "node:assert/strict";
import { test } from "node:test";
import { bertumpuk, keadaanTugas, siteDiTitik } from "../lib/penugasan.ts";

test("pindah A ke B ke C lalu kembali ke A tidak dianggap bertumpuk", () => {
  const a1 = { mulai: "2026-03-01", selesai: "2026-03-05" };
  assert.equal(bertumpuk(a1, { mulai: "2026-03-10", selesai: null }), false);
  assert.equal(bertumpuk(a1, { mulai: "2026-03-05", selesai: "2026-03-09" }), true);
  assert.equal(bertumpuk({ mulai: "2026-03-01", selesai: null }, { mulai: "2027-01-01", selesai: "2027-01-02" }), true);
  assert.equal(bertumpuk({ mulai: "2026-03-01", selesai: null }, { mulai: "2026-02-01", selesai: "2026-02-28" }), false);
});

test("keadaan tugas mengikuti tanggal, hari terakhir masih bertugas", () => {
  const t = { mulai: "2026-03-02", selesai: "2026-03-05" };
  assert.deepEqual(["2026-03-01", "2026-03-02", "2026-03-05", "2026-03-06"].map((h) => keadaanTugas(t, h)), ["mendatang", "berjalan", "berjalan", "selesai"]);
});

test("site dipilih dari area yang memuat titik, terdekat bila dua area bersinggungan", () => {
  const s = [
    { id: "A", lat: -6.2, lng: 106.8, radius_m: 200 },
    { id: "B", lat: -6.201, lng: 106.8, radius_m: 200 },
    { id: "C", lat: -6.9, lng: 107.6, radius_m: 150 },
  ];
  assert.equal(siteDiTitik(s, -6.9005, 107.6)?.id, "C");
  assert.equal(siteDiTitik(s, -6.2007, 106.8)?.id, "B");
  assert.equal(siteDiTitik(s, -7.5, 110)?.id, undefined);
});
