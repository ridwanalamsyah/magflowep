import test from "node:test";
import assert from "node:assert/strict";
import { bagianLaba, bagianMaksModal, hasilTetap, kalimatBagiHasil, perkiraanLaba, posisiModal, samarkanPendana, susunBagiProyek } from "../lib/investor.ts";

test("posisi modal mengikuti perpindahan dan totalnya tetap", () => {
  const m = posisiModal([{ project_id: "A", nominal: 500 }, { project_id: null, nominal: 200 }], [{ dari_project: "A", ke_project: "B", nominal: 500 }, { dari_project: null, ke_project: "B", nominal: 50 }]);
  assert.deepEqual([...m].sort(), [["B", 550], ["umum", 150]]);
});

test("perkiraan laba memakai angka terbesar tiap kelompok biaya", () => {
  const biaya = [{ rencana: 400, terpakai: 450 }, { rencana: 300, terpakai: 100 }];
  assert.deepEqual(perkiraanLaba({ kontrak: 1000, selesai: false, biaya }), { rencana: 300, sekarang: 250 });
  assert.deepEqual(perkiraanLaba({ kontrak: 1000, selesai: true, biaya }), { rencana: 300, sekarang: 450 });
});

test("tanpa rencana biaya atau nilai kontrak tidak ada perkiraan laba", () => {
  assert.deepEqual(perkiraanLaba({ kontrak: 1000, selesai: false, biaya: [{ rencana: 0, terpakai: 100 }] }), { rencana: null, sekarang: null });
  assert.deepEqual(perkiraanLaba({ kontrak: 0, selesai: false, biaya: [{ rencana: 10, terpakai: 0 }] }), { rencana: null, sekarang: null });
});

test("bagi hasil tetap dihitung harian sejak tiap setoran", () => {
  assert.equal(hasilTetap([{ tanggal: "2026-01-01", nominal: 100_000_000 }], 12, "2027-01-01"), 12_000_000);
  assert.equal(hasilTetap([{ tanggal: "2026-06-01", nominal: 100_000_000 }], 12, "2026-01-01"), 0);
});

test("rugi tidak menjadi bagian minus", () => {
  assert.equal(bagianLaba(-500, 20), 0);
  assert.equal(bagianLaba(1000, 20), 200);
  assert.equal(bagianLaba(null, 20), null);
});

test("kalimat perjanjian menyebut persen, dasar, dan waktu bayar yang benar", () => {
  assert.equal(kalimatBagiHasil({ skema: "laba_proyek", persen: 12.5, periode: "triwulan" }), "12,5% dari laba proyek yang didanai, dibayar setiap tiga bulan");
  assert.equal(kalimatBagiHasil({ skema: "tetap_tahunan", persen: 10, periode: "akhir_proyek" }), "10% per tahun dari modal, dibayar setelah proyek selesai");
  assert.equal(kalimatBagiHasil({ skema: "lainnya", persen: null, periode: "bulanan" }), "Mengikuti ketentuan di perjanjian, dibayar setiap bulan");
});

test("modal 300 dan 200, laba 60 banding 40, separuh jatah investor untuk pekerja", () => {
  const h = susunBagiProyek({ kebutuhan: 500, laba: 500, pendana: [{ id: "A", nama: "A", modal: 200, skema: "laba_proyek", persen: 20, persenPekerja: 20 }] });
  assert.deepEqual(h.baris.map((b) => [b.pihak, b.modal, b.persenModal, b.persenLaba, b.laba]), [
    ["perusahaan", 300, 60, 60, 300],
    ["investor", 200, 40, 20, 100],
    ["pekerja", null, null, 20, 100],
  ]);
  assert.equal(h.lebih, false);
});

test("pembagian laba selalu habis, dan rugi tidak dibagi", () => {
  const pendana = [
    { id: "A", nama: "A", modal: 100, skema: "laba_proyek" as const, persen: 33.33, persenPekerja: 11.11 },
    { id: "B", nama: "B", modal: 50, skema: "tetap_tahunan" as const, persen: 10, persenPekerja: 0 },
  ];
  const h = susunBagiProyek({ kebutuhan: 1000, laba: 1001, pendana });
  assert.equal(h.baris.reduce((a, b) => a + (b.laba ?? 0), 0), 1001);
  assert.equal(h.baris.reduce((a, b) => a + (b.modal ?? 0), 0), 1000);
  assert.ok(susunBagiProyek({ kebutuhan: 1000, laba: -5, pendana }).baris.every((b) => !b.laba));
  assert.equal(susunBagiProyek({ kebutuhan: 0, laba: null, pendana }).baris[0].modal, null);
  assert.equal(susunBagiProyek({ kebutuhan: 10, laba: 10, pendana: [{ ...pendana[0], persen: 80, persenPekerja: 30 }] }).lebih, true);
});

test("modal 1 miliar, untung turun dari 300 ke 200 dan bagian tiap pihak ikut turun", () => {
  const h = susunBagiProyek({ kebutuhan: 1000, labaRencana: 300, laba: 200, pendana: [{ id: "A", nama: "A", modal: 400, skema: "laba_proyek", persen: 20, persenPekerja: 20 }] });
  assert.deepEqual(h.baris.map((b) => [b.modal, b.labaRencana, b.laba]), [[600, 180, 120], [400, 60, 40], [null, 60, 40]]);
});

test("investor tidak melihat nama dan perjanjian investor lain", () => {
  const x = (nama: string, modal: number, persen: number) => ({ id: nama, nama, modal, skema: "laba_proyek" as const, persen, persenPekerja: 0 });
  const d = samarkanPendana(susunBagiProyek({ kebutuhan: 1000, laba: 100, pendana: [x("Ani", 100, 10), x("Budi", 200, 20), x("Cici", 50, 5)] }), "Budi");
  assert.deepEqual(d.baris.map((b) => [b.nama, b.modal, b.persenLaba, b.laba]), [["Magflow", 650, 65, 65], ["Anda", 200, 20, 20], ["Investor lain", 150, 15, 15]]);
  assert.ok(!JSON.stringify(d).match(/Ani|Cici/));
});

test("modal penuh dari investor: Magflow tanpa modal tetap menerima 60% untung", () => {
  const h = susunBagiProyek({ kebutuhan: 1000, labaRencana: 300, laba: 200, pendana: [{ id: "A", nama: "A", modal: 1000, skema: "laba_proyek", persen: 20, persenPekerja: 20 }] });
  assert.deepEqual(h.baris.map((b) => [b.modal, b.persenModal, b.labaRencana, b.laba]), [[0, 0, 180, 120], [1000, 100, 60, 40], [null, null, 60, 40]]);
});

test("paling banyak 30% dari modal: kenaikan biaya mengurangi bagian investor, sisanya milik Magflow", () => {
  const x = { id: "A", nama: "A", modal: 1000, skema: "maks_modal" as const, persen: 30, persenPekerja: 0 };
  const h = susunBagiProyek({ kebutuhan: 1000, labaRencana: 2000, laba: 1900, pendana: [x] });
  assert.deepEqual(h.baris.map((b) => [b.pihak, b.labaRencana, b.laba]), [["perusahaan", 1700, 1700], ["investor", 300, 200]]);
  assert.equal(h.lebih, false);
  const o = { labaRencana: 2000, modal: 1000, persen: 30, porsi: 1 };
  assert.equal(bagianMaksModal({ ...o, laba: 2500 }), 300, "untung lebih besar tidak menaikkan batas");
  assert.equal(bagianMaksModal({ ...o, laba: 1500 }), 0, "tidak pernah minus");
  assert.equal(bagianMaksModal({ ...o, labaRencana: 100, laba: 100 }), 100, "tidak melebihi laba proyek");
  assert.equal(bagianMaksModal({ ...o, laba: null }), null);
  assert.equal(bagianMaksModal({ ...o, laba: 1900, modal: 400, porsi: 0.4 }), 80, "kenaikan ditanggung sesuai porsi modal");
});
