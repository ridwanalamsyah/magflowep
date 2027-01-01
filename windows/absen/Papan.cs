using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;

namespace Magflow.Absen
{
    public enum Nada { Diam, Baik, Salah }

    /// <summary>Satu orang di garis waktu.</summary>
    public sealed class Tanda { public int Nomor; public string Nama; public DateTime Jam; }

    /// <summary>
    /// Layar utama: langit sesuai jam di atas, garis waktu di bawah. Saat jari dibaca, bagian atas berganti
    /// gambar jari bercentang atau bersilang supaya dimengerti tanpa membaca.
    /// </summary>
    internal sealed class Papan : Control
    {
        private static readonly string[] Suasana = { "malam", "pagi", "siang", "sore" };
        private readonly Dictionary<string, Bitmap> langit = new Dictionary<string, Bitmap>();
        private Bitmap latar;
        private string kunciLatar = "";

        public DateTime Kini { get; set; }
        public Nada Nada;
        public bool AlatSiap;
        public string Judul = "", Keterangan = "";
        public List<Tanda> Datang = new List<Tanda>(), Pulang = new List<Tanda>();
        /// <summary>Nama yang belum datang, atau belum pulang bila sudah ada yang pulang.</summary>
        public List<string> Belum = new List<string>();
        public int Jumlah;
        public bool SudahPulang;
        public int Sorot;

        public Papan()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            Dock = DockStyle.Fill;
            Margin = Padding.Empty;
            BackColor = Color.White;
        }

        public static string SuasanaPada(int jam) => jam >= 5 && jam <= 7 ? Suasana[1] : jam >= 8 && jam <= 15 ? Suasana[2] : jam >= 16 && jam <= 17 ? Suasana[3] : Suasana[0];

        /// <summary>Tinggi bagian atas; tombol ditaruh di bawahnya.</summary>
        public int TinggiAtas => (int)(Height * 0.47);
        private float U => Math.Min(Width / 100f, Height / 52f);
        public int Tepi => (int)(U * 4.2f);

        /// <summary>Huruf dalam piksel supaya ukurannya mengikuti lebar layar, bukan skala Windows.</summary>
        private static Font F(float px, bool tebal) => new Font("Segoe UI", Math.Max(9, px), tebal ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);

        private static readonly StringFormat Rapat = new StringFormat(StringFormat.GenericTypographic) { FormatFlags = StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces, Trimming = StringTrimming.EllipsisCharacter };

        private Bitmap Langit(string nama)
        {
            Bitmap b;
            if (langit.TryGetValue(nama, out b)) return b;
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(nama + ".jpg")) return langit[nama] = new Bitmap(s);
        }

        /// <summary>Foto yang sudah dipotong dan digelapkan disimpan, jadi tidak digambar ulang tiap detik.</summary>
        private Bitmap Latar(int w, int h)
        {
            var nama = SuasanaPada(Kini.Hour);
            var k = $"{nama} {w} {h}";
            if (k == kunciLatar && latar != null) return latar;
            latar?.Dispose();
            latar = new Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
            var f = Langit(nama);
            using (var g = Graphics.FromImage(latar))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                var z = Math.Max((float)w / f.Width, (float)h / f.Height);
                float fw = f.Width * z, fh = f.Height * z;
                g.DrawImage(f, (w - fw) / 2, (h - fh) * 0.82f, fw, fh);
                var t = nama == "siang" ? Color.FromArgb(8, 58, 120) : nama == "pagi" ? Color.FromArgb(34, 56, 112) : Color.FromArgb(8, 16, 34);
                using (var b = new LinearGradientBrush(new Rectangle(0, 0, w, h), Color.FromArgb(nama == "pagi" || nama == "siang" ? 128 : 150, t), Color.FromArgb(nama == "sore" ? 84 : 92, t), 90f)) g.FillRectangle(b, 0, 0, w, h);
            }
            kunciLatar = k;
            return latar;
        }

        private static void Tulis(Graphics g, string s, Font f, Color w, float x, float y, float lebar = 0, StringAlignment rata = StringAlignment.Near)
        {
            using (var b = new SolidBrush(w))
            using (var a = new StringFormat(Rapat) { Alignment = rata })
            {
                if (lebar > 0) g.DrawString(s, f, b, new RectangleF(x, y, lebar, f.GetHeight(g) * 1.1f), a);
                else g.DrawString(s, f, b, x, y, a);
            }
        }

        private static float Lebar(Graphics g, string s, Font f) => g.MeasureString(s, f, 100000, Rapat).Width;

        /// <summary>Huruf dikecilkan sampai muat; nama orang tidak pernah terpotong di tengah layar.</summary>
        private static Font Muat(Graphics g, string s, float px, float lebar, bool tebal)
        {
            var f = F(px, tebal);
            var l = Lebar(g, s, f);
            if (l <= lebar) return f;
            f.Dispose();
            return F(Math.Max(px * 0.35f, px * lebar / l * 0.98f), tebal);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            if (Width < 50 || Height < 50) return;
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.White);
            Atas(g);
            Garis(g);
        }

        private void Atas(Graphics g)
        {
            float u = U, h = TinggiAtas, tepi = Tepi;
            var warna = Nada == Nada.Baik ? Gaya.Hijau : Nada == Nada.Salah ? Gaya.Merah : Color.White;
            if (Nada == Nada.Diam) g.DrawImageUnscaled(Latar(Width, (int)h), 0, 0);
            else using (var b = new SolidBrush(Nada == Nada.Baik ? Gaya.LatarHijau : Gaya.LatarMerah)) g.FillRectangle(b, 0, 0, Width, h);

            var jari = h * 0.74f;
            var x = tepi + u * 1.5f;
            if (Nada != Nada.Diam || AlatSiap) { Jari(g, x, (h - jari) / 2, jari, warna); x += jari * 0.86f + u * 4; }
            else x = tepi;

            using (var fj = F(u * 9.2f, true))
            using (var ft = F(u * 1.9f, false))
            {
                var jam = Kini.ToString("HH.mm", CultureInfo.InvariantCulture);
                var tgl = Kini.ToString("dddd, d MMMM yyyy", Gaya.Id);
                var kiriJam = Width - tepi - Math.Max(Lebar(g, jam, fj), Lebar(g, tgl, ft));
                var w1 = Nada == Nada.Diam ? Color.White : Gaya.Teks;
                var diam = Nada == Nada.Diam;
                // Saat ada hasil, namanya memakai seluruh lebar; jamnya sudah tertulis di bawah nama.
                if (diam)
                {
                    var y = (h - fj.GetHeight(g) - ft.GetHeight(g)) / 2;
                    Tulis(g, jam, fj, w1, Width - tepi - Lebar(g, jam, fj), y);
                    Tulis(g, tgl, ft, w1, Width - tepi - Lebar(g, tgl, ft), y + fj.GetHeight(g) * 0.98f);
                }
                var ruang = (diam ? kiriJam - u * 3 : Width - tepi) - x;
                using (var f1 = Muat(g, Judul, u * (diam ? 5f : 7.4f), ruang, true))
                using (var f2 = Muat(g, Keterangan, u * (diam ? 2.1f : 3.2f), ruang, false))
                {
                    var t = f1.GetHeight(g) + f2.GetHeight(g) + u * 0.6f;
                    Tulis(g, Judul, f1, diam ? Color.White : warna, x, (h - t) / 2);
                    Tulis(g, Keterangan, f2, w1, x, (h - t) / 2 + f1.GetHeight(g) + u * 0.6f);
                }
            }
        }

        /// <summary>Gambar sidik jari dari 8 garis; garis ke-nyala dan seterusnya dibuat pudar.</summary>
        public static void GarisJari(Graphics g, float x, float y, float besar, Color warna, int nyala = 8)
        {
            var s = g.Save();
            g.TranslateTransform(x, y);
            g.ScaleTransform(besar / 245f, besar / 245f);
            using (var p = new Pen(warna, besar < 50 ? 10f : besar < 100 ? 8f : 6.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            {
                var pudar = Color.FromArgb(warna.A * 65 / 255, warna);
                p.Color = nyala > 0 ? warna : pudar;
                g.DrawLine(p, 106, 116, 106, 160);
                for (var i = 0; i < 7; i++)
                {
                    float r = 16 + i * 13, ry = r * 1.12f, kaki = 118 + (i % 2 == 1 ? 34 : 12) + r * 0.5f;
                    p.Color = i + 1 < nyala ? warna : pudar;
                    using (var j = new GraphicsPath())
                    {
                        j.AddLine(106 - r, 128 + r * 0.55f + i * 3, 106 - r, 118);
                        j.AddArc(106 - r, 118 - ry, r * 2, ry * 2, 180, 180);
                        j.AddLine(106 + r, 118, 106 + r, kaki);
                        g.DrawPath(p, j);
                    }
                }
            }
            g.Restore(s);
        }

        private void Jari(Graphics g, float x, float y, float besar, Color warna)
        {
            GarisJari(g, x, y, besar, warna);
            var s = g.Save();
            g.TranslateTransform(x, y);
            g.ScaleTransform(besar / 245f, besar / 245f);
            if (Nada != Nada.Diam)
            {
                using (var b = new SolidBrush(warna)) g.FillEllipse(b, 130, 150, 88, 88);
                using (var p = new Pen(Nada == Nada.Baik ? Gaya.LatarHijau : Gaya.LatarMerah, 8)) g.DrawEllipse(p, 130, 150, 88, 88);
                using (var p = new Pen(Color.White, 10) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
                {
                    if (Nada == Nada.Baik) g.DrawLines(p, new[] { new PointF(154, 195), new PointF(168, 210), new PointF(195, 180) });
                    else { g.DrawLine(p, 159, 179, 189, 209); g.DrawLine(p, 189, 179, 159, 209); }
                }
            }
            g.Restore(s);
        }

        private static string Pendek(string nama)
        {
            var k = nama.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            var n = k.Length > 1 && char.IsLetter(k[1][0]) ? $"{k[0]} {k[1][0]}." : nama;
            return n.Length > 16 ? n.Substring(0, 15) + "." : n;
        }

        private void Garis(Graphics g)
        {
            float u = U, tepi = Tepi;
            float atas = TinggiAtas + u * 1.8f, bawah = Height - u * 4.4f;
            var tanda = SudahPulang ? Pulang : Datang;
            using (var fh = F(u * 1.9f, true))
            using (var fn = F(u * 1.55f, false))
            using (var ft = F(u * 1.55f, true))
            {
                Tulis(g, SudahPulang ? $"{Pulang.Count} dari {Datang.Count} orang sudah pulang" : Jumlah == 0 ? "Belum ada jari yang terdaftar" : $"{Datang.Count} dari {Jumlah} orang sudah masuk", fh, Gaya.Teks, tepi, atas);

                // Kolom kanan: siapa yang ditunggu.
                float kolom = Belum.Count > 0 ? u * 21 : 0, kanan = Width - tepi - (kolom > 0 ? kolom + u * 3 : 0);
                if (kolom > 0)
                {
                    float kx = Width - tepi - kolom, by = atas + fh.GetHeight(g) * 1.35f, bt = fn.GetHeight(g) * 1.2f;
                    using (var p = new Pen(Gaya.Garis, 1)) g.DrawLine(p, kx - u * 1.8f, atas, kx - u * 1.8f, Height - u * 2);
                    Tulis(g, $"{(SudahPulang ? "Belum pulang" : "Belum datang")}, {Belum.Count}", fh, Gaya.Merah, kx, atas, kolom);
                    // Dua lajur bila namanya banyak.
                    var baris = Math.Max(1, (int)((Height - u * 2 - by) / bt));
                    var lajur = Belum.Count > baris ? 2 : 1;
                    var muat = baris * lajur;
                    for (var i = 0; i < Math.Min(Belum.Count, muat); i++)
                    {
                        var lebih = Belum.Count > muat && i == muat - 1;
                        Tulis(g, lebih ? $"dan {Belum.Count - muat + 1} lagi" : lajur == 2 ? Pendek(Belum[i]) : Belum[i], fn, lebih ? Gaya.Redup : Gaya.Teks, kx + (i / baris) * kolom / 2, by + i % baris * bt, kolom / lajur - u * 0.6f);
                    }
                }

                // Rentang jam: dari yang pertama sampai sekarang atau yang terakhir.
                var awal = (tanda.Count > 0 ? tanda.Min(t => t.Jam) : Kini).AddMinutes(-10);
                var akhir = tanda.Count > 0 ? tanda.Max(t => t.Jam) : Kini;
                if (Kini > akhir && Kini - akhir < TimeSpan.FromMinutes(45)) akhir = Kini;
                akhir = akhir.AddMinutes(10);
                var menit = (akhir - awal).TotalMinutes;
                if (menit < 60) { akhir = awal.AddMinutes(60); menit = 60; }
                var langkah = new[] { 15, 30, 60, 120, 240 }.First(l => menit / l <= 7 || l == 240);
                awal = awal.Date.AddMinutes(Math.Floor(awal.TimeOfDay.TotalMinutes / langkah) * langkah);
                menit = Math.Ceiling((akhir - awal).TotalMinutes / langkah) * langkah;
                // Sedikit ruang di kanan supaya nama yang terakhir tidak keluar.
                float kiri = tepi + u, lebar = kanan - u * 10 - kiri;
                Func<DateTime, float> px = j => kiri + (float)((j - awal).TotalMinutes / menit) * lebar;

                using (var p = new Pen(Gaya.Teks, Math.Max(2, u * 0.22f))) g.DrawLine(p, tepi, bawah, kanan, bawah);
                for (var m = 0.0; m <= menit; m += langkah)
                {
                    var j = awal.AddMinutes(m);
                    var s = j.ToString("HH.mm", CultureInfo.InvariantCulture);
                    Tulis(g, s, fn, Gaya.Redup, px(j) - Lebar(g, s, fn) / 2, bawah + u * 1.1f);
                }

                // Nama ditaruh di baris teratas yang masih kosong; yang tidak muat tetap punya titik.
                float tb = fn.GetHeight(g) * 1.3f, puncak = atas + fh.GetHeight(g) * 1.7f;
                var jumlahBaris = Math.Max(1, (int)((bawah - u * 1.6f - puncak) / tb));
                var habis = Enumerable.Repeat(float.MinValue, jumlahBaris).ToArray();
                var urut = tanda.OrderBy(t => t.Jam).ToList();
                var taruh = new List<Tuple<Tanda, float, int, float>>();
                var terakhir = -1;
                // Yang baru saja absen selalu dapat tempat di baris terbawah.
                foreach (var t in urut)
                {
                    var x = px(t.Jam);
                    var l = Lebar(g, Pendek(t.Nama), ft) + u * 1.8f;
                    var b = -1;
                    for (var i = 1; i <= jumlahBaris; i++)
                    {
                        var c = (terakhir + i) % jumlahBaris;
                        if (habis[c] <= x) { b = c; break; }
                    }
                    if (b < 0 && t.Nomor == Sorot) b = jumlahBaris - 1;
                    if (b >= 0) { habis[b] = x + l; terakhir = b; }
                    taruh.Add(Tuple.Create(t, x, b, l));
                }
                using (var p = new Pen(Color.FromArgb(196, 202, 211), Math.Max(1, u * 0.14f)))
                    foreach (var t in taruh.Where(t => t.Item3 >= 0 && t.Item1.Nomor != Sorot)) g.DrawLine(p, t.Item2, puncak + t.Item3 * tb, t.Item2, bawah);
                float d = u * 1.15f;
                foreach (var t in taruh.OrderBy(t => t.Item1.Nomor == Sorot))
                {
                    var sorot = t.Item1.Nomor == Sorot;
                    var y = puncak + t.Item3 * tb;
                    if (t.Item3 >= 0)
                    {
                        if (sorot) using (var p = new Pen(Gaya.Hijau, Math.Max(2, u * 0.24f))) g.DrawLine(p, t.Item2, y, t.Item2, bawah);
                        using (var b = new SolidBrush(sorot ? Gaya.Hijau : Color.White)) g.FillRectangle(b, t.Item2 + (sorot ? 0 : u * 0.35f), y, t.Item4 - u * 0.4f, (sorot ? tb * 0.94f : tb + 1));
                        Tulis(g, Pendek(t.Item1.Nama), sorot ? ft : fn, sorot ? Color.White : Gaya.Teks, t.Item2 + u * 0.65f, y + tb * 0.09f);
                    }
                    using (var b = new SolidBrush(sorot ? Gaya.Hijau : Gaya.Biru)) g.FillEllipse(b, t.Item2 - d / 2, bawah - d / 2, d, d);
                }
                if (tanda.Count == 0) Tulis(g, "Nama yang absen muncul di garis ini", fn, Gaya.Redup, tepi, bawah - fn.GetHeight(g) * 1.8f);
            }
        }

        protected override void Dispose(bool melepas)
        {
            if (melepas) { latar?.Dispose(); foreach (var b in langit.Values) b.Dispose(); }
            base.Dispose(melepas);
        }
    }
}
