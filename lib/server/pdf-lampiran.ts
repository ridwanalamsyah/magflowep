import { PDFDocument } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];

/** Menempelkan halaman pindaian (foto atau PDF) di belakang dokumen. Berkas yang tidak terbaca dilewati supaya dokumennya tetap terbit. */
export async function lampirkanHalaman(isi: Uint8Array, path: string[], unduh: (p: string) => Promise<{ data: Blob | null }>): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(isi);
  for (const p of path) {
    try {
      const { data } = await unduh(p);
      if (!data) continue;
      const b = new Uint8Array(await data.arrayBuffer());
      if (p.endsWith(".pdf")) {
        const asal = await PDFDocument.load(b, { ignoreEncryption: true });
        for (const h of await pdf.copyPages(asal, asal.getPageIndices())) pdf.addPage(h);
        continue;
      }
      const g = p.endsWith(".png") ? await pdf.embedPng(b) : await pdf.embedJpg(b);
      const ukuran: [number, number] = g.width > g.height ? [A4[1], A4[0]] : A4;
      const s = g.scaleToFit(ukuran[0], ukuran[1]);
      pdf.addPage(ukuran).drawImage(g, { x: (ukuran[0] - s.width) / 2, y: (ukuran[1] - s.height) / 2, width: s.width, height: s.height });
    } catch {
      continue;
    }
  }
  return pdf.save();
}
