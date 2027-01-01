using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Media;
using System.Reflection;
using System.Windows.Forms;

namespace Magflow.Absen
{
    internal static class Gaya
    {
        public static readonly Color Biru = Color.FromArgb(5, 73, 164), Teks = Color.FromArgb(23, 27, 34), Redup = Color.FromArgb(92, 101, 115), Garis = Color.FromArgb(226, 229, 234),
            Latar = Color.White, Samping = Color.FromArgb(246, 247, 249), Hijau = Color.FromArgb(18, 122, 66), LatarHijau = Color.FromArgb(229, 245, 235), Merah = Color.FromArgb(178, 38, 32),
            LatarMerah = Color.FromArgb(253, 236, 234), LatarKuning = Color.FromArgb(255, 245, 219), Cokelat = Color.FromArgb(122, 78, 0);
        public static readonly CultureInfo Id = CultureInfo.GetCultureInfo("id-ID");
        public static Font Huruf(float besar, bool tebal = false) => new Font("Segoe UI", besar, tebal ? FontStyle.Bold : FontStyle.Regular);

        public static Label Tulisan(string isi, float besar, Color warna, bool tebal = false, ContentAlignment rata = ContentAlignment.MiddleLeft) =>
            new Label { Text = isi, Font = Huruf(besar, tebal), ForeColor = warna, TextAlign = rata, Dock = DockStyle.Fill, AutoEllipsis = true, Margin = Padding.Empty, UseMnemonic = false };

        public static Button Tombol(string isi, bool utama)
        {
            var b = new Button
            {
                Text = isi, Font = Huruf(11, true), AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(14, 7, 14, 7), FlatStyle = FlatStyle.Flat,
                BackColor = utama ? Biru : Color.White, ForeColor = utama ? Color.White : Teks, Cursor = Cursors.Hand, Margin = new Padding(0, 0, 12, 0), UseMnemonic = false,
            };
            b.FlatAppearance.BorderColor = utama ? Biru : Color.FromArgb(200, 205, 212);
            return b;
        }

        public static TableLayoutPanel Baris(params RowStyle[] baris)
        {
            var t = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = baris.Length, Margin = Padding.Empty };
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            foreach (var b in baris) t.RowStyles.Add(b);
            return t;
        }
    }

    /// <summary>Daftar dua kolom: nama di kiri, keterangan di kanan.</summary>
    internal sealed class Daftar : ListBox
    {
        public sealed class Isi { public int Nomor; public string Kiri, Kanan; public override string ToString() => $"{Kiri}, {Kanan}"; }

        public Daftar(bool pilih)
        {
            DrawMode = DrawMode.OwnerDrawFixed;
            BorderStyle = BorderStyle.None;
            IntegralHeight = false;
            Dock = DockStyle.Fill;
            Margin = Padding.Empty;
            Font = Gaya.Huruf(11);
            SelectionMode = pilih ? SelectionMode.One : SelectionMode.None;
        }

        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); ItemHeight = Font.Height + 18; }

        protected override void OnDrawItem(DrawItemEventArgs e)
        {
            if (e.Index < 0 || e.Index >= Items.Count) return;
            var isi = (Isi)Items[e.Index];
            var dipilih = SelectionMode != SelectionMode.None && (e.State & DrawItemState.Selected) != 0;
            using (var l = new SolidBrush(dipilih ? Gaya.Biru : BackColor)) e.Graphics.FillRectangle(l, e.Bounds);
            using (var g = new Pen(Gaya.Garis)) if (!dipilih) e.Graphics.DrawLine(g, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
            const TextFormatFlags f = TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix;
            var kanan = TextRenderer.MeasureText(isi.Kanan, Font).Width + 8;
            var b = Rectangle.Inflate(e.Bounds, -10, 0);
            TextRenderer.DrawText(e.Graphics, isi.Kiri, Font, new Rectangle(b.X, b.Y, b.Width - kanan, b.Height), dipilih ? Color.White : Gaya.Teks, f);
            TextRenderer.DrawText(e.Graphics, isi.Kanan, Font, new Rectangle(b.Right - kanan, b.Y, kanan, b.Height), dipilih ? Color.White : Gaya.Redup, f | TextFormatFlags.Right);
        }

        public void Ganti(IEnumerable<Isi> isi)
        {
            var pilihan = (SelectedItem as Isi)?.Nomor;
            BeginUpdate();
            Items.Clear();
            Items.AddRange(isi.Cast<object>().ToArray());
            if (pilihan != null) for (var i = 0; i < Items.Count; i++) if (((Isi)Items[i]).Nomor == pilihan) { SelectedIndex = i; break; }
            EndUpdate();
        }
    }

    public sealed class Layar : Form
    {
        private readonly Simpanan simpanan;
        private readonly Panel panel;
        private readonly Alat alat;
        private KeadaanAlat keadaanAlat = KeadaanAlat.Mencari;

        private readonly Label lokasi, sambungan, pita;
        private readonly Papan utama = new Papan();
        private readonly TableLayoutPanel daftarkan;
        private readonly Button bukaDaftar, unduhDriver;
        private readonly Timer detik = new Timer { Interval = 500 }, kembali = new Timer { Interval = 3000 };

        // Layar pendaftaran jari
        private readonly TextBox cari;
        private readonly Daftar orang = new Daftar(true);
        private readonly Label langkah, langkahKet;
        private readonly Button mulai, hapusJari, tambah;
        private int sedangDaftar;
        private bool menambah;
        private string idBaru = "", namaBaru = "";

        public Layar(Simpanan simpanan, Panel panel, Alat alat)
        {
            this.simpanan = simpanan;
            this.panel = panel;
            this.alat = alat;
            AutoScaleMode = AutoScaleMode.Dpi;
            Text = "Absen Magflow";
            BackColor = Gaya.Latar;
            ForeColor = Gaya.Teks;
            Font = Gaya.Huruf(11);
            ClientSize = new Size(1120, 680);
            MinimumSize = new Size(860, 600);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { /* Ikon hanya hiasan. */ }

            // Kepala: logo, lokasi, sambungan
            var kepala = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 4, RowCount = 1, Padding = new Padding(24, 12, 24, 12), Margin = Padding.Empty };
            kepala.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 104));
            kepala.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            kepala.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 90));
            kepala.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png"))
                kepala.Controls.Add(new PictureBox { Image = new Bitmap(s), SizeMode = PictureBoxSizeMode.Zoom, Dock = DockStyle.Fill, Margin = new Padding(0, 0, 16, 0) }, 0, 0);
            kepala.Controls.Add(lokasi = Gaya.Tulisan("Absen Magflow", 14, Gaya.Teks, true), 1, 0);
            kepala.Controls.Add(sambungan = Gaya.Tulisan("Menyambung ke panel", 10.5f, Gaya.Redup, false, ContentAlignment.MiddleRight), 2, 0);

            pita = Gaya.Tulisan("", 12, Gaya.Cokelat, true, ContentAlignment.MiddleCenter);
            pita.BackColor = Gaya.LatarKuning;
            pita.Visible = false;

            bukaDaftar = Gaya.Tombol("Daftarkan jari", false);
            bukaDaftar.Anchor = AnchorStyles.None;
            bukaDaftar.Margin = new Padding(24, 0, 0, 0);
            bukaDaftar.Click += (s, e) => Pindah(!daftarkan.Visible);
            kepala.Controls.Add(bukaDaftar, 3, 0);
            unduhDriver = Gaya.Tombol("Unduh driver", true);
            unduhDriver.Visible = false;
            unduhDriver.Click += (s, e) => Process.Start(new ProcessStartInfo("https://magflow.co.id/unduh/driver-sidik-jari") { UseShellExecute = true });
            utama.Controls.Add(unduhDriver);
            utama.Resize += (s, e) => TaruhTombol();

            // Pendaftaran jari
            daftarkan = Dua(50, 50);
            daftarkan.Visible = false;
            var pilih = Gaya.Baris(new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.Percent, 100));
            pilih.Padding = new Padding(32, 24, 32, 24);
            pilih.Controls.Add(new Label { Text = "Pilih orangnya", AutoSize = true, Font = Gaya.Huruf(18, true), Margin = new Padding(0, 0, 0, 4) }, 0, 0);
            pilih.Controls.Add(new Label { Text = "Ketik namanya. Kalau belum ada, bisa langsung ditambah.", AutoSize = true, Font = Gaya.Huruf(11), ForeColor = Gaya.Redup, Margin = new Padding(0, 0, 0, 14) }, 0, 1);
            cari = new TextBox { Dock = DockStyle.Fill, Font = Gaya.Huruf(13), BorderStyle = BorderStyle.FixedSingle, MaxLength = 60, Margin = new Padding(0, 0, 0, 10), AccessibleName = "Cari nama atau nomor" };
            cari.TextChanged += (s, e) => IsiOrang();
            cari.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; if (orang.Items.Count == 1) orang.SelectedIndex = 0; else if (orang.Items.Count == 0 && tambah.Visible) TambahOrang(); } };
            pilih.Controls.Add(cari, 0, 2);
            tambah = Gaya.Tombol("Tambah", true);
            tambah.Visible = false;
            tambah.AutoEllipsis = true;
            tambah.Margin = new Padding(0, 0, 0, 12);
            tambah.Click += (s, e) => TambahOrang();
            pilih.Controls.Add(tambah, 0, 3);
            pilih.Controls.Add(orang, 0, 4);
            orang.SelectedIndexChanged += (s, e) => TampilPilihan();
            var isi = Gaya.Baris(new RowStyle(SizeType.Percent, 50), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.Percent, 50));
            isi.BackColor = Gaya.Samping;
            isi.Padding = new Padding(32, 24, 32, 24);
            langkah = Besar("", 24, Gaya.Teks, true);
            langkahKet = Besar("", 14, Gaya.Redup, false);
            langkahKet.Margin = new Padding(0, 8, 0, 24);
            var tombol = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.None, WrapContents = false, Margin = Padding.Empty };
            tombol.Controls.Add(mulai = Gaya.Tombol("Daftarkan jari", true));
            tombol.Controls.Add(hapusJari = Gaya.Tombol("Hapus jari", false));
            mulai.Click += (s, e) => { if (sedangDaftar > 0) Batal(); else MulaiDaftar(); };
            hapusJari.Click += (s, e) => HapusJari();
            isi.Controls.Add(langkah, 0, 1);
            isi.Controls.Add(langkahKet, 0, 2);
            isi.Controls.Add(tombol, 0, 3);
            daftarkan.Controls.Add(pilih, 0, 0);
            daftarkan.Controls.Add(isi, 1, 0);

            var badan = new System.Windows.Forms.Panel { Dock = DockStyle.Fill, Margin = Padding.Empty };
            badan.Controls.Add(utama);
            badan.Controls.Add(daftarkan);
            var semua = Gaya.Baris(new RowStyle(SizeType.Absolute, 76), new RowStyle(SizeType.AutoSize), new RowStyle(SizeType.Percent, 100));
            pita.AutoSize = true;
            pita.Padding = new Padding(16, 12, 16, 12);
            semua.Controls.Add(kepala, 0, 0);
            semua.Controls.Add(pita, 0, 1);
            semua.Controls.Add(badan, 0, 2);
            Controls.Add(semua);

            detik.Tick += (s, e) => Detik();
            kembali.Tick += (s, e) => Diam();
            panel.Berubah += () => DiLayar(Sambungan);
            panel.OrangBerubah += () => { alat.MuatUlang(); DiLayar(() => { IsiOrang(); Segarkan(); }); };
            alat.KeadaanBerubah += k => DiLayar(() => { keadaanAlat = k; if (k != KeadaanAlat.Siap && sedangDaftar > 0) Batal(); Diam(); TampilPilihan(); });
            alat.Dikenal += n => { var w = DateTime.UtcNow; DiLayar(() => Tempel(n, w)); };
            alat.TidakDikenal += () => DiLayar(() => { if (utama.Visible) Umumkan("Jari belum terdaftar", "Coba tempel lagi atau daftarkan dulu", false); });
            alat.DaftarMaju += n => DiLayar(() => Maju(n));
            alat.DaftarUlang += (sebab, n) => DiLayar(() => Ulang(sebab, n));
            alat.DaftarSelesai += (n, jari) => DiLayar(() => SelesaiDaftar(n, jari));
            Load += (s, e) => { Detik(); Sambungan(); IsiOrang(); Segarkan(); Diam(); detik.Start(); panel.Mulai(); alat.Mulai(); };
        }

        private static Label Besar(string isi, float besar, Color warna, bool tebal) =>
            new Label { Text = isi, Font = Gaya.Huruf(besar, tebal), ForeColor = warna, AutoSize = true, Anchor = AnchorStyles.None, TextAlign = ContentAlignment.MiddleCenter, Margin = Padding.Empty, UseMnemonic = false };

        private static TableLayoutPanel Dua(float a, float b)
        {
            var t = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, Margin = Padding.Empty };
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, a));
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, b));
            t.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            return t;
        }

        private void DiLayar(Action a)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try { BeginInvoke(a); } catch (InvalidOperationException) { /* Jendela sedang ditutup. */ }
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            // Nama yang panjang turun ke baris berikutnya, tidak terpotong.
            foreach (var l in new[] { langkah, langkahKet }) if (l != null && ClientSize.Width > 200) l.MaximumSize = new Size(ClientSize.Width / 2 - 70, 0);
        }

        private static string Pukul(DateTime t) => t.ToString("HH.mm", CultureInfo.InvariantCulture);
        private DateTime Kini => panel.Setempat(DateTime.UtcNow);
        private DateTime hariTampil;

        private void Detik()
        {
            var k = Kini;
            if (k.Minute == utama.Kini.Minute && k.Hour == utama.Kini.Hour && Aturan.Hari(k) == hariTampil) return;
            hariTampil = Aturan.Hari(k);
            Segarkan();
        }

        private void Sambungan()
        {
            var antre = simpanan.BelumTerkirim().Count;
            var sisa = antre > 0 ? $", {antre} absen menunggu dikirim" : "";
            lokasi.Text = panel.Lokasi.Length > 0 ? panel.Lokasi : "Absen Magflow";
            var k = panel.Keadaan;
            sambungan.Text = k == KeadaanPanel.Terhubung ? $"Terhubung ke panel{sisa}" : k == KeadaanPanel.TanpaInternet ? $"Tidak tersambung{(sisa.Length > 0 ? sisa : ", absen tetap disimpan")}" : k == KeadaanPanel.Menyambung ? "Menyambung ke panel" : $"Belum aktif{sisa}";
            sambungan.ForeColor = k == KeadaanPanel.Terhubung ? Gaya.Hijau : k == KeadaanPanel.TanpaInternet ? Gaya.Merah : Gaya.Redup;
            pita.Visible = k == KeadaanPanel.Menunggu || k == KeadaanPanel.Dimatikan;
            pita.Text = k == KeadaanPanel.Dimatikan ? "Laptop ini dimatikan dari panel. Absen disimpan di sini sampai dinyalakan lagi." : $"Laptop baru. Setujui di panel: Tim, Absensi, Sidik jari. Kode {simpanan.Kode}";
        }

        private void Umumkan(string judul, string ket, bool baik)
        {
            utama.Judul = judul;
            utama.Keterangan = ket;
            utama.Nada = baik ? Nada.Baik : Nada.Salah;
            unduhDriver.Visible = false;
            utama.Invalidate();
            (baik ? SystemSounds.Asterisk : SystemSounds.Hand).Play();
            kembali.Stop();
            kembali.Start();
        }

        /// <summary>Tampilan saat tidak ada yang menempelkan jari.</summary>
        private void Diam()
        {
            kembali.Stop();
            utama.Nada = Nada.Diam;
            utama.Sorot = 0;
            utama.AlatSiap = keadaanAlat == KeadaanAlat.Siap;
            unduhDriver.Visible = keadaanAlat == KeadaanAlat.TanpaDriver;
            switch (keadaanAlat)
            {
                case KeadaanAlat.Siap: utama.Judul = "Tempelkan jari"; utama.Keterangan = "Untuk absen masuk atau pulang"; break;
                case KeadaanAlat.TanpaDriver: utama.Judul = "Pasang driver alat dulu"; utama.Keterangan = "Cukup sekali di laptop ini. Setelah terpasang, tutup lalu buka lagi program ini."; break;
                case KeadaanAlat.TanpaAlat: utama.Judul = "Colokkan alat sidik jari"; utama.Keterangan = "Pakai kabel USB ke laptop ini"; break;
                default: utama.Judul = "Menyiapkan alat"; utama.Keterangan = "Tunggu sebentar"; break;
            }
            TaruhTombol();
            utama.Invalidate();
        }

        private void TaruhTombol() => unduhDriver.Location = new Point(utama.Tepi, utama.TinggiAtas - unduhDriver.Height - utama.Tepi / 2);

        private List<Absen> AbsenHariIni()
        {
            var h = Aturan.Hari(Kini);
            return simpanan.SemuaAbsen().Where(a => Aturan.Hari(panel.Setempat(a.Utc)) == h).ToList();
        }

        private void Tempel(int nomor, DateTime utc)
        {
            if (!utama.Visible) return;
            bool catat;
            DateTime w;
            var hasil = Aturan.Nilai(AbsenHariIni().Where(a => a.Nomor == nomor).Select(a => panel.Setempat(a.Utc)), panel.Setempat(utc), out catat, out w);
            if (catat)
            {
                try { simpanan.Catat(nomor, utc); }
                catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException)
                {
                    Umumkan("Absen gagal disimpan", "Penyimpanan laptop penuh atau terkunci. Beri tahu kantor.", false);
                    return;
                }
                panel.KirimSekarang();
            }
            utama.Sorot = nomor;
            Umumkan(simpanan.Nama(nomor), hasil == Hasil.Masuk ? $"Masuk pukul {Pukul(w)}" : hasil == Hasil.Pulang ? $"Pulang pukul {Pukul(w)}" : $"Sudah absen masuk pukul {Pukul(w)}", true);
            Segarkan();
            Sambungan();
        }

        /// <summary>Mengisi garis waktu. Yang dihitung hanya orang yang jarinya terdaftar di laptop ini.</summary>
        private void Segarkan()
        {
            var per = AbsenHariIni().GroupBy(a => a.Nomor).Select(g => new { Nomor = g.Key, Nama = simpanan.Nama(g.Key), Jam = g.Select(a => panel.Setempat(a.Utc)).OrderBy(x => x).ToList() }).ToList();
            var ada = new HashSet<int>(per.Select(x => x.Nomor));
            var terdaftar = simpanan.SemuaOrang().Where(o => o.Jari.Count > 0).ToList();
            utama.Kini = Kini;
            utama.Datang = per.Select(x => new Tanda { Nomor = x.Nomor, Nama = x.Nama, Jam = x.Jam[0] }).ToList();
            utama.Pulang = per.Where(x => x.Jam.Count > 1).Select(x => new Tanda { Nomor = x.Nomor, Nama = x.Nama, Jam = x.Jam.Last() }).ToList();
            // Pulang lebih awal di pagi hari belum mengganti garis waktu ke jam pulang.
            utama.SudahPulang = utama.Pulang.Count > 0 && Kini - Aturan.Hari(Kini) >= TimeSpan.FromHours(12);
            utama.Jumlah = terdaftar.Count + ada.Count(n => terdaftar.All(o => o.Nomor != n));
            utama.Belum = (utama.SudahPulang ? per.Where(x => x.Jam.Count == 1).Select(x => x.Nama) : terdaftar.Where(o => !ada.Contains(o.Nomor)).Select(o => o.Nama)).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToList();
            utama.Invalidate();
        }

        // ---------------------------------------------------------------- Pendaftaran jari

        private void Pindah(bool keDaftar)
        {
            if (!keDaftar && sedangDaftar > 0) Batal();
            bukaDaftar.Text = keDaftar ? "Kembali ke absen" : "Daftarkan jari";
            utama.Visible = !keDaftar;
            daftarkan.Visible = keDaftar;
            if (keDaftar) { cari.Text = ""; IsiOrang(); TampilPilihan(); cari.Focus(); } else { Segarkan(); Diam(); }
        }

        private void IsiOrang()
        {
            var k = cari.Text.Trim();
            orang.Ganti(simpanan.SemuaOrang()
                .Where(o => k.Length == 0 || o.Nama.IndexOf(k, StringComparison.OrdinalIgnoreCase) >= 0 || o.Nomor.ToString(CultureInfo.InvariantCulture) == k)
                .OrderBy(o => o.Jari.Count > 0).ThenBy(o => o.Nama, StringComparer.OrdinalIgnoreCase)
                .Select(o => new Daftar.Isi { Nomor = o.Nomor, Kiri = o.Nama, Kanan = o.Jari.Count == 0 ? "Belum ada jari" : $"{o.Jari.Count} jari" }));
            TampilTambah();
            if (sedangDaftar == 0 && !menambah) TampilPilihan();
        }

        private string NamaDiketik => System.Text.RegularExpressions.Regex.Replace(cari.Text.Trim(), @"\s+", " ");

        /// <summary>Tombol tambah muncul kalau nama yang diketik belum ada di daftar.</summary>
        private void TampilTambah()
        {
            var n = NamaDiketik;
            tambah.Visible = !menambah && n.Length >= 2 && char.IsLetter(n[0]) && simpanan.SemuaOrang().All(o => !string.Equals(o.Nama, n, StringComparison.OrdinalIgnoreCase));
            tambah.Text = $"Tambah {n}";
        }

        private void TambahOrang()
        {
            var n = NamaDiketik;
            if (menambah || n.Length < 2) return;
            if (sedangDaftar > 0) Batal();
            orang.ClearSelected();
            if (panel.Keadaan == KeadaanPanel.Menunggu || panel.Keadaan == KeadaanPanel.Dimatikan) { GagalTambah("Laptop ini belum aktif. Minta kantor menyetujuinya di panel."); return; }
            if (!string.Equals(namaBaru, n, StringComparison.Ordinal)) { namaBaru = n; idBaru = Guid.NewGuid().ToString(); }
            menambah = true;
            cari.Enabled = false;
            TampilTambah();
            langkah.ForeColor = Gaya.Teks;
            langkah.Text = "Menyimpan nama";
            langkahKet.Text = n;
            panel.TambahOrang(idBaru, n, (nomor, sebab) => DiLayar(() =>
            {
                menambah = false;
                cari.Enabled = true;
                if (nomor == 0) { TampilTambah(); GagalTambah(sebab); return; }
                namaBaru = "";
                alat.MuatUlang();
                cari.Text = "";
                IsiOrang();
                if (!daftarkan.Visible) return;
                for (var i = 0; i < orang.Items.Count; i++) if (((Daftar.Isi)orang.Items[i]).Nomor == nomor) { orang.SelectedIndex = i; break; }
                if (keadaanAlat == KeadaanAlat.Siap) MulaiDaftar();
            }));
        }

        private void GagalTambah(string sebab)
        {
            if (!daftarkan.Visible) return;
            SystemSounds.Hand.Play();
            langkah.ForeColor = Gaya.Merah;
            langkah.Text = "Belum tersimpan";
            langkahKet.Text = sebab;
        }

        private Orang Pilihan { get { var i = orang.SelectedItem as Daftar.Isi; return i == null ? null : simpanan.SemuaOrang().FirstOrDefault(o => o.Nomor == i.Nomor); } }

        private void TampilPilihan()
        {
            if (sedangDaftar > 0) { if (Pilihan?.Nomor == sedangDaftar) return; Batal(); }
            var o = Pilihan;
            langkah.ForeColor = Gaya.Teks;
            mulai.Text = o != null && o.Jari.Count > 0 ? "Tambah jari lain" : "Daftarkan jari";
            mulai.Visible = o != null && o.Jari.Count < Simpanan.MaksJari;
            mulai.Enabled = keadaanAlat == KeadaanAlat.Siap;
            hapusJari.Visible = o != null && o.Jari.Count > 0;
            if (o == null)
            {
                langkah.Text = tambah.Visible ? "Orang baru?" : simpanan.SemuaOrang().Count == 0 ? "Belum ada nama" : "Pilih nama di kiri";
                langkahKet.Text = tambah.Visible ? "Tulis nama lengkapnya, lalu tekan Tambah" : simpanan.SemuaOrang().Count == 0 ? "Ketik nama orang pertama di kiri" : "Lalu daftarkan jarinya";
                return;
            }
            langkah.Text = o.Nama;
            langkahKet.Text = keadaanAlat != KeadaanAlat.Siap ? "Colokkan alat sidik jari dulu" : o.Jari.Count == 0 ? "Jarinya belum terdaftar" : $"{o.Jari.Count} jari terdaftar. Tambah satu lagi untuk cadangan kalau jarinya luka.";
        }

        private void MulaiDaftar()
        {
            var o = Pilihan;
            if (o == null) return;
            sedangDaftar = o.Nomor;
            alat.MulaiDaftar(o.Nomor);
            mulai.Text = "Batal";
            hapusJari.Visible = false;
            Maju(0);
        }

        private void Batal() { sedangDaftar = 0; alat.BatalDaftar(); TampilPilihan(); }

        private void Maju(int n)
        {
            if (sedangDaftar == 0) return;
            langkah.ForeColor = Gaya.Teks;
            langkah.Text = n == 0 ? "Tempelkan jari" : n < Alat.Tempelan ? "Angkat, lalu tempel lagi" : "Menyimpan";
            langkahKet.Text = $"{simpanan.Nama(sedangDaftar)}, tempelan {Math.Min(n + 1, Alat.Tempelan)} dari {Alat.Tempelan}";
            if (n > 0) SystemSounds.Asterisk.Play();
        }

        private void Ulang(string sebab, int nomor)
        {
            if (sedangDaftar == 0) return;
            SystemSounds.Hand.Play();
            langkah.ForeColor = Gaya.Merah;
            langkah.Text = sebab == "milik" ? "Jari ini sudah terdaftar" : sebab == "beda" ? "Jarinya berbeda" : "Belum terbaca jelas";
            langkahKet.Text = sebab == "milik" ? $"Atas nama {simpanan.Nama(nomor)}. Pakai jari lain." : "Ulangi dari awal dengan jari yang sama, 3 kali.";
        }

        private void SelesaiDaftar(int nomor, byte[] jari)
        {
            sedangDaftar = 0;
            try { simpanan.TambahJari(nomor, jari); }
            catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException)
            {
                TampilPilihan();
                langkah.ForeColor = Gaya.Merah;
                langkah.Text = "Jari gagal disimpan";
                langkahKet.Text = "Penyimpanan laptop penuh atau terkunci. Beri tahu kantor.";
                return;
            }
            alat.MuatUlang();
            IsiOrang();
            TampilPilihan();
            langkah.ForeColor = Gaya.Hijau;
            langkah.Text = "Jari tersimpan";
            langkahKet.Text = $"{simpanan.Nama(nomor)} sudah bisa absen.";
            SystemSounds.Asterisk.Play();
        }

        private void HapusJari()
        {
            var o = Pilihan;
            if (o == null || MessageBox.Show(this, $"Hapus semua jari {o.Nama} dari laptop ini?", "Hapus jari", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
            simpanan.HapusJari(o.Nomor);
            alat.MuatUlang();
            IsiOrang();
        }

        protected override void Dispose(bool melepas)
        {
            if (melepas) { detik.Dispose(); kembali.Dispose(); }
            base.Dispose(melepas);
        }
    }
}
