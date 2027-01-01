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

    public sealed class Layar : Form
    {
        private readonly Simpanan simpanan;
        private readonly Panel panel;
        private readonly Alat alat;
        private KeadaanAlat keadaanAlat = KeadaanAlat.Mencari;

        private readonly Label lokasi, sambungan, pita;
        private readonly Papan utama = new Papan();
        private readonly Lembar lembar = new Lembar { Visible = false };
        private readonly Button bukaDaftar, unduhDriver;
        private readonly Timer detik = new Timer { Interval = 500 }, kembali = new Timer { Interval = 3000 };

                /// <summary>Baris atas lembar: yang belum punya jari dan yang baru didaftarkan sejak lembar dibuka.</summary>
        private readonly List<int> baru = new List<int>();
        private int sedangDaftar;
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

            bukaDaftar = Gaya.Tombol("Daftarkan orang", false);
            bukaDaftar.Anchor = AnchorStyles.None;
            bukaDaftar.Margin = new Padding(24, 0, 0, 0);
            bukaDaftar.Click += (s, e) => Pindah(!lembar.Visible);
            kepala.Controls.Add(bukaDaftar, 3, 0);
            unduhDriver = Gaya.Tombol("Unduh driver", true);
            unduhDriver.Visible = false;
            unduhDriver.Click += (s, e) => Process.Start(new ProcessStartInfo("https://magflow.co.id/unduh/driver-sidik-jari") { UseShellExecute = true });
            utama.Controls.Add(unduhDriver);
            utama.Resize += (s, e) => TaruhTombol();

            // Lembar hadir
            lembar.Dipilih += Pilih;
            lembar.Ditulis += TambahOrang;
            lembar.Dibatalkan += Batal;
            lembar.MintaTambahJari += () => MulaiDaftar(lembar.Aktif);
            lembar.MintaHapusJari += HapusJari;

            var badan = new System.Windows.Forms.Panel { Dock = DockStyle.Fill, Margin = Padding.Empty };
            badan.Controls.Add(utama);
            badan.Controls.Add(lembar);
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
            panel.OrangBerubah += () => { alat.MuatUlang(); DiLayar(() => { if (sedangDaftar > 0 && simpanan.SemuaOrang().All(o => o.Nomor != sedangDaftar)) Batal(); IsiOrang(); Segarkan(); }); };
            alat.KeadaanBerubah += k => DiLayar(() => { keadaanAlat = k; if (k != KeadaanAlat.Siap && sedangDaftar > 0) Batal(); Diam(); Terangkan(); });
            alat.Dikenal += n => { var w = DateTime.UtcNow; DiLayar(() => Tempel(n, w)); };
            alat.TidakDikenal += () => DiLayar(() => { if (utama.Visible) Umumkan("Jari belum terdaftar", "Coba tempel lagi atau daftarkan dulu", false); else { lembar.Terangkan("Klik dulu nama orangnya, baru tempelkan jari.", true); SystemSounds.Hand.Play(); } });
            alat.DaftarMaju += n => DiLayar(() => Maju(n));
            alat.DaftarUlang += (sebab, n) => DiLayar(() => Ulang(sebab, n));
            alat.DaftarSelesai += (n, jari) => DiLayar(() => SelesaiDaftar(n, jari));
            Load += (s, e) => { Detik(); Sambungan(); IsiOrang(); Segarkan(); Diam(); detik.Start(); panel.Mulai(); alat.Mulai(); };
        }

        private void DiLayar(Action a)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try { BeginInvoke(a); } catch (InvalidOperationException) { /* Jendela sedang ditutup. */ }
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
            bukaDaftar.Text = keDaftar ? "Kembali ke absen" : "Daftarkan orang";
            utama.Visible = !keDaftar;
            lembar.Visible = keDaftar;
            if (!keDaftar) { Segarkan(); Diam(); return; }
            baru.Clear();
            lembar.NamaMasuk();
            lembar.Buka(0, -1, "", false);
            IsiOrang();
            lembar.SiapMenulis();
        }

        private void IsiOrang()
        {
            var semua = simpanan.SemuaOrang();
            baru.RemoveAll(n => semua.All(o => o.Nomor != n));
            baru.AddRange(semua.Where(o => o.Jari.Count == 0 && !baru.Contains(o.Nomor)).Select(o => o.Nomor));
            if (lembar.Aktif > 0 && semua.All(o => o.Nomor != lembar.Aktif)) lembar.Buka(0, -1, "", false);
            lembar.Isi(baru.Select(n => semua.First(o => o.Nomor == n)).ToList(), semua.Where(o => !baru.Contains(o.Nomor)).OrderBy(o => o.Nama, StringComparer.OrdinalIgnoreCase).ToList());
            Terangkan();
        }

        private void Terangkan()
        {
            if (keadaanAlat == KeadaanAlat.Siap) lembar.Terangkan("Tulis namanya lalu tekan Enter. Setelah itu orangnya menempelkan jari tiga kali.", false);
            else lembar.Terangkan(keadaanAlat == KeadaanAlat.TanpaDriver ? "Driver alat sidik jari belum terpasang. Nama tetap bisa ditulis dulu." : "Alat sidik jari belum tercolok. Nama tetap bisa ditulis dulu.", true);
        }

        private void TambahOrang(string n)
        {
            if (panel.Keadaan == KeadaanPanel.Menunggu || panel.Keadaan == KeadaanPanel.Dimatikan) { SystemSounds.Hand.Play(); lembar.NamaGagal("Laptop ini belum aktif. Minta kantor menyetujuinya di panel."); return; }
            if (!string.Equals(namaBaru, n, StringComparison.Ordinal)) { namaBaru = n; idBaru = Guid.NewGuid().ToString(); }
            lembar.Menyimpan(true);
            panel.TambahOrang(idBaru, n, (nomor, sebab) => DiLayar(() =>
            {
                lembar.Menyimpan(false);
                if (nomor == 0) { if (lembar.Visible) { SystemSounds.Hand.Play(); lembar.NamaGagal(sebab); } return; }
                namaBaru = "";
                alat.MuatUlang();
                lembar.NamaMasuk();
                IsiOrang();
                if (!lembar.Visible) return;
                // Beberapa nama bisa ditulis berturut-turut; yang sedang menempelkan jari tidak terganggu.
                if (sedangDaftar == 0) Pilih(nomor);
                lembar.SiapMenulis();
            }));
        }

        private Orang Cari(int nomor) => simpanan.SemuaOrang().FirstOrDefault(o => o.Nomor == nomor);

        /// <summary>Membuka baris seseorang. Yang belum punya jari langsung mulai didaftarkan.</summary>
        private void Pilih(int nomor)
        {
            var o = Cari(nomor);
            if (o == null) return;
            if (sedangDaftar > 0) Batal();
            Terangkan();
            if (o.Jari.Count == 0 && keadaanAlat == KeadaanAlat.Siap) MulaiDaftar(nomor);
            else lembar.Buka(nomor, -1, o.Jari.Count == 0 ? "Colokkan alat sidik jari dulu" : $"{o.Jari.Count} jari terdaftar", false);
        }

        private void MulaiDaftar(int nomor)
        {
            if (nomor == 0) return;
            if (keadaanAlat != KeadaanAlat.Siap) { lembar.Buka(nomor, -1, "Colokkan alat sidik jari dulu", true); return; }
            sedangDaftar = nomor;
            alat.MulaiDaftar(nomor);
            Maju(0);
        }

        private void Batal()
        {
            sedangDaftar = 0;
            alat.BatalDaftar();
            lembar.Buka(0, -1, "", false);
        }

        private void Maju(int n)
        {
            if (sedangDaftar == 0) return;
            lembar.Buka(sedangDaftar, n, n == 0 ? $"Tempelkan jari, 1 dari {Alat.Tempelan}" : n < Alat.Tempelan ? $"Angkat, lalu tempel lagi, {n + 1} dari {Alat.Tempelan}" : "Menyimpan", false);
            if (n > 0) SystemSounds.Asterisk.Play();
        }

        private void Ulang(string sebab, int nomor)
        {
            if (sedangDaftar == 0) return;
            SystemSounds.Hand.Play();
            lembar.Buka(sedangDaftar, 0, sebab == "milik" ? $"Jari ini milik {simpanan.Nama(nomor)}. Pakai jari lain." : sebab == "beda" ? "Jarinya berbeda. Ulangi 3 kali." : "Belum terbaca jelas. Ulangi 3 kali.", true);
        }

        private void SelesaiDaftar(int nomor, byte[] jari)
        {
            sedangDaftar = 0;
            try { simpanan.TambahJari(nomor, jari); }
            catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException)
            {
                lembar.Buka(nomor, -1, "Jari gagal disimpan. Beri tahu kantor.", true);
                return;
            }
            alat.MuatUlang();
            IsiOrang();
            lembar.Buka(nomor, -1, "Jari tersimpan, sudah bisa absen", false);
            SystemSounds.Asterisk.Play();
        }

        private void HapusJari()
        {
            var o = Cari(lembar.Aktif);
            if (o == null || MessageBox.Show(this, $"Hapus semua jari {o.Nama} dari laptop ini?", "Hapus jari", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
            simpanan.HapusJari(o.Nomor);
            alat.MuatUlang();
            lembar.Buka(0, -1, "", false);
            IsiOrang();
        }

        protected override void Dispose(bool melepas)
        {
            if (melepas) { detik.Dispose(); kembali.Dispose(); }
            base.Dispose(melepas);
        }
    }
}
