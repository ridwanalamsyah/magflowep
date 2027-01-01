using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Windows.Forms;

namespace Magflow.Absen
{
    /// <summary>
    /// Lembar hadir: nama ditulis ke bawah seperti di buku absen, lalu tiap orang menempelkan jari di barisnya.
    /// Yang jarinya sudah terdaftar ada di bawahnya. Kelas ini hanya menggambar dan memberi tahu apa yang ditekan.
    /// </summary>
    internal sealed class Lembar : ScrollableControl
    {
        private sealed class Baris { public Orang Orang; public string Judul; public bool Tulis; public int Urut, Y, Tinggi; }

        private readonly List<Baris> baris = new List<Baris>();
        private readonly TextBox nama;
        private readonly Label petunjuk;
        private readonly Button tambah, batal, tambahJari, hapusJari;
        private List<Orang> baru = new List<Orang>(), lama = new List<Orang>();
        private int sorot;

        /// <summary>Nomor orang yang barisnya sedang dibuka; 0 bila tidak ada.</summary>
        public int Aktif { get; private set; }
        /// <summary>Jumlah tempelan yang sudah masuk, atau -1 bila barisnya hanya dibuka.</summary>
        public int Tempelan { get; private set; } = -1;
        private string pesan = "", pesanTulis = "", keterangan = "";
        private bool pesanSalah, keteranganSalah, menyimpan;

        public event Action<int> Dipilih = delegate { };
        public event Action<string> Ditulis = delegate { };
        public event Action Dibatalkan = delegate { }, MintaTambahJari = delegate { }, MintaHapusJari = delegate { };

        public Lembar()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            Dock = DockStyle.Fill;
            Margin = Padding.Empty;
            BackColor = Color.White;
            AutoScroll = true;
            nama = new TextBox { Font = Gaya.Huruf(15), BorderStyle = BorderStyle.None, MaxLength = 60, AccessibleName = "Nama orang baru" };
            petunjuk = new Label { Text = "Tulis nama", Font = Gaya.Huruf(15), ForeColor = Gaya.Redup, BackColor = Color.White, AutoSize = true, Cursor = Cursors.IBeam, UseMnemonic = false };
            tambah = Gaya.Tombol("Tambah", true);
            batal = Gaya.Tombol("Batal", false);
            tambahJari = Gaya.Tombol("Tambah jari", true);
            hapusJari = Gaya.Tombol("Hapus jari", false);
            petunjuk.Click += (s, e) => nama.Focus();
            nama.TextChanged += (s, e) => { pesanTulis = ""; Susun(); if (nama.TextLength > 0) Perlihatkan(baris.First(b => b.Tulis)); };
            nama.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; Kirim(); } };
            tambah.Click += (s, e) => Kirim();
            batal.Click += (s, e) => { Dibatalkan(); nama.Focus(); };
            tambahJari.Click += (s, e) => MintaTambahJari();
            hapusJari.Click += (s, e) => MintaHapusJari();
            Controls.AddRange(new Control[] { petunjuk, nama, tambah, batal, tambahJari, hapusJari });
            Susun();
        }

        private float Skala => Font.Height / 20f < 1 ? 1 : Font.Height / 20f;
        private int P(float n) => (int)Math.Round(n * Skala);
        private int Kiri => Math.Max(P(28), (ClientSize.Width - P(1120)) / 2);
        private int Lebar => ClientSize.Width - 2 * Kiri;

        private static string Rapi(string t) => System.Text.RegularExpressions.Regex.Replace(t.Trim(), @"\s+", " ");

        private void Kirim()
        {
            var n = Rapi(nama.Text);
            if (menyimpan || n.Length < 2) return;
            // Nama yang sudah ada tidak dibuat dua kali; barisnya saja yang dibuka.
            var ada = baru.Concat(lama).FirstOrDefault(o => string.Equals(o.Nama, n, StringComparison.OrdinalIgnoreCase));
            if (ada != null) { nama.Text = ""; Dipilih(ada.Nomor); return; }
            Ditulis(n);
        }

        /// <summary>Kotak tulis dikunci selama nama dikirim ke panel.</summary>
        public void Menyimpan(bool ya) { menyimpan = ya; nama.Enabled = !ya; if (ya) pesanTulis = ""; Susun(); }
        public void NamaMasuk() { nama.Text = ""; }
        public void NamaGagal(string sebab) { pesanTulis = sebab; Susun(); nama.Focus(); }
        public void SiapMenulis() { nama.Focus(); }

        /// <summary>Baris atas menjelaskan langkah berikutnya, atau apa yang kurang.</summary>
        public void Terangkan(string teks, bool salah) { if (keterangan == teks && keteranganSalah == salah) return; keterangan = teks; keteranganSalah = salah; Invalidate(); }

        public void Isi(List<Orang> baru, List<Orang> lama) { this.baru = baru; this.lama = lama; Susun(); }

        /// <summary>Membuka baris seseorang. tempelan -1 berarti belum mulai menempelkan jari.</summary>
        public void Buka(int nomor, int tempelan, string pesan, bool salah)
        {
            var pindah = Aktif != nomor;
            Aktif = nomor;
            Tempelan = tempelan;
            this.pesan = pesan;
            pesanSalah = salah;
            Susun();
            if (pindah && nomor > 0) Perlihatkan(baris.FirstOrDefault(x => x.Orang?.Nomor == Aktif));
        }

        private void Perlihatkan(Baris b)
        {
            if (b == null || !AutoScrollMinSize.IsEmpty && b.Y + AutoScrollPosition.Y >= 0 && b.Y + b.Tinggi + AutoScrollPosition.Y <= ClientSize.Height) return;
            AutoScrollPosition = new Point(0, Math.Max(0, b.Y - ClientSize.Height / 3));
            Susun();
        }

        protected override void OnResize(EventArgs e) { base.OnResize(e); if (tambah != null) Susun(); }
        protected override void OnScroll(ScrollEventArgs e) { base.OnScroll(e); Invalidate(); }
        protected override void OnMouseWheel(MouseEventArgs e) { base.OnMouseWheel(e); Invalidate(); }
        // Tanpa ini, mengeklik tombol di baris bawah membuat lembarnya melompat.
        protected override Point ScrollToControl(Control c) => DisplayRectangle.Location;

        /// <summary>Menghitung letak tiap baris, lalu menaruh kotak tulis dan tombol di tempatnya.</summary>
        private void Susun()
        {
            var cari = Rapi(nama.Text);
            baris.Clear();
            var y = P(104);
            var urut = 0;
            int biasa = P(64), besar = P(96);
            Action<Baris> taruh = b => { b.Y = y; y += b.Tinggi; baris.Add(b); };
            foreach (var o in baru) taruh(new Baris { Orang = o, Urut = ++urut, Tinggi = o.Nomor == Aktif ? besar : biasa });
            taruh(new Baris { Tulis = true, Urut = ++urut, Tinggi = pesanTulis.Length > 0 ? besar : biasa });
            var tampil = lama.Where(o => cari.Length == 0 || o.Nomor == Aktif || o.Nama.IndexOf(cari, StringComparison.OrdinalIgnoreCase) >= 0).ToList();
            if (tampil.Count > 0) taruh(new Baris { Judul = cari.Length == 0 ? $"Sudah bisa absen, {lama.Count} orang" : "Nama yang mirip", Tinggi = P(84) });
            foreach (var o in tampil) taruh(new Baris { Orang = o, Tinggi = o.Nomor == Aktif ? besar : biasa });
            SuspendLayout();
            AutoScrollMinSize = new Size(0, y + P(24));

            var t = baris.First(b => b.Tulis);
            var geser = AutoScrollPosition.Y;
            int kiri = Kiri + P(56), kanan = Kiri + Lebar - P(16);
            tambah.Visible = cari.Length >= 2 && !menyimpan;
            Taruh(tambah, kanan - tambah.PreferredSize.Width, t.Y + geser + (biasa - tambah.PreferredSize.Height) / 2);
            nama.SetBounds(kiri, t.Y + geser + (biasa - nama.PreferredHeight) / 2, Math.Max(P(120), kanan - kiri - P(190)), nama.PreferredHeight);
            petunjuk.Visible = nama.Text.Length == 0 && !menyimpan;
            Taruh(petunjuk, kiri - P(2), t.Y + geser + (biasa - petunjuk.PreferredSize.Height) / 2);
            if (petunjuk.Visible) petunjuk.BringToFront();

            var a = baris.FirstOrDefault(b => b.Orang != null && b.Orang.Nomor == Aktif);
            batal.Visible = a != null && Tempelan >= 0;
            tambahJari.Visible = a != null && Tempelan < 0 && a.Orang.Jari.Count < Simpanan.MaksJari;
            tambahJari.Text = a != null && a.Orang.Jari.Count == 0 ? "Mulai" : "Tambah jari";
            hapusJari.Visible = a != null && Tempelan < 0 && a.Orang.Jari.Count > 0;
            if (a != null)
            {
                var x = kanan - P(88);
                foreach (var b in new[] { batal, hapusJari, tambahJari }.Where(b => b.Visible))
                {
                    x -= b.PreferredSize.Width;
                    Taruh(b, x, a.Y + geser + (a.Tinggi - b.PreferredSize.Height) / 2);
                    x -= P(10);
                }
            }
            ResumeLayout();
            Invalidate();
        }

        private static void Taruh(Control c, int x, int y) { c.Location = new Point(x, y); }

        private Baris Di(Point p)
        {
            var y = p.Y - AutoScrollPosition.Y;
            return p.X < Kiri || p.X > Kiri + Lebar ? null : baris.FirstOrDefault(b => b.Orang != null && y >= b.Y && y < b.Y + b.Tinggi);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var n = Di(e.Location)?.Orang.Nomor ?? 0;
            Cursor = n > 0 && n != Aktif ? Cursors.Hand : Cursors.Default;
            if (n == sorot) return;
            sorot = n;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); if (sorot != 0) { sorot = 0; Invalidate(); } }

        protected override void OnMouseClick(MouseEventArgs e)
        {
            base.OnMouseClick(e);
            var b = Di(e.Location);
            if (b != null && b.Orang.Nomor != Aktif && e.Button == MouseButtons.Left) Dipilih(b.Orang.Nomor);
            // Ketikan selalu masuk ke kotak nama.
            nama.Focus();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Color.White);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            int geser = AutoScrollPosition.Y, kiri = Kiri, lebar = Lebar;
            using (var besar = Gaya.Huruf(24, true))
            using (var judul = Gaya.Huruf(14, true))
            using (var hNama = Gaya.Huruf(15))
            using (var hNamaAktif = Gaya.Huruf(19, true))
            using (var kecil = Gaya.Huruf(11))
            using (var tebal = Gaya.Huruf(11, true))
            using (var garis = new Pen(Color.FromArgb(207, 213, 221)))
            {
                Tulis(g, "Orang baru", besar, Gaya.Teks, new Rectangle(kiri, geser + P(18), lebar, P(44)), false);
                Tulis(g, keterangan, kecil, keteranganSalah ? Gaya.Merah : Gaya.Redup, new Rectangle(kiri, geser + P(62), lebar, P(28)), false);
                foreach (var b in baris)
                {
                    var r = new Rectangle(kiri, b.Y + geser, lebar, b.Tinggi);
                    if (r.Bottom < 0 || r.Top > ClientSize.Height) continue;
                    if (b.Judul != null) { Tulis(g, b.Judul, judul, Gaya.Teks, new Rectangle(r.X, r.Bottom - P(44), r.Width, P(36)), false); g.DrawLine(garis, r.X, r.Bottom - 1, r.Right, r.Bottom - 1); continue; }
                    var aktif = b.Orang != null && b.Orang.Nomor == Aktif;
                    var isi = new Rectangle(r.X + P(56), r.Y, r.Width - P(56) - P(16), r.Height);
                    if (aktif || (b.Orang != null && b.Orang.Nomor == sorot)) using (var l = new SolidBrush(aktif ? Color.FromArgb(232, 241, 253) : Gaya.Samping)) g.FillRectangle(l, r);
                    g.DrawLine(garis, r.X, r.Bottom - 1, r.Right, r.Bottom - 1);
                    if (b.Urut > 0) Tulis(g, b.Urut.ToString(), kecil, Gaya.Redup, new Rectangle(r.X + P(14), r.Y, P(40), b.Tulis ? P(64) : r.Height), false);
                    if (b.Tulis)
                    {
                        if (menyimpan) Tulis(g, "Menyimpan", kecil, Gaya.Redup, new Rectangle(isi.X, r.Y, isi.Width, P(64)), true);
                        if (pesanTulis.Length > 0) Tulis(g, pesanTulis, tebal, Gaya.Merah, new Rectangle(isi.X, r.Y + P(56), isi.Width, P(32)), false);
                        continue;
                    }
                    var punya = b.Orang.Jari.Count;
                    var jari = aktif ? P(68) : P(42);
                    var nyala = aktif && Tempelan >= 0 ? Tempelan * 8 / Alat.Tempelan : punya > 0 ? 8 : 0;
                    Papan.GarisJari(g, isi.Right - P(34) - jari * 0.43f, r.Y + (r.Height - jari) / 2f, jari, punya > 0 && !(aktif && Tempelan >= 0) ? Gaya.Hijau : Gaya.Biru, nyala);
                    if (aktif)
                    {
                        var ruang = Math.Max(P(160), isi.Width - P(330));
                        Tulis(g, b.Orang.Nama, hNamaAktif, Gaya.Teks, new Rectangle(isi.X, r.Y + P(12), ruang, P(38)), false);
                        Tulis(g, pesan, tebal, pesanSalah ? Gaya.Merah : punya > 0 && Tempelan < 0 ? Gaya.Hijau : Gaya.Biru, new Rectangle(isi.X, r.Y + P(50), ruang, P(30)), false);
                        continue;
                    }
                    var ket = punya == 0 ? "Tempel jari" : punya == 1 ? "Bisa absen" : $"Bisa absen, {punya} jari";
                    Tulis(g, b.Orang.Nama, hNama, Gaya.Teks, new Rectangle(isi.X, r.Y, isi.Width - P(280), r.Height), false);
                    Tulis(g, ket, punya == 0 ? kecil : tebal, punya == 0 ? Gaya.Redup : Gaya.Hijau, new Rectangle(isi.X, r.Y, isi.Width - P(80), r.Height), true);
                }
            }
        }

        private static void Tulis(Graphics g, string s, Font f, Color w, Rectangle r, bool kanan) =>
            TextRenderer.DrawText(g, s, f, r, w, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | (kanan ? TextFormatFlags.Right : TextFormatFlags.Left));
    }
}
