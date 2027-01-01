using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Magflow.Absen
{
    public enum KeadaanPanel { Menyambung, TanpaInternet, Menunggu, Dimatikan, Terhubung }

    /// <summary>
    /// Sambungan ke Panel Kantor. Laptop berbicara dengan cara yang sama seperti mesin sidik jari:
    /// mengirim nomor dan jam, lalu mengambil daftar nama. Laptop baru harus disetujui dulu di panel.
    /// </summary>
    public sealed class Panel : IDisposable
    {
        public event Action Berubah = delegate { };
        /// <summary>Daftar orang berubah dari panel.</summary>
        public event Action OrangBerubah = delegate { };

        public KeadaanPanel Keadaan { get; private set; } = KeadaanPanel.Menyambung;
        public string Lokasi { get; private set; } = "";
        public int JamZona { get; private set; } = 7;
        /// <summary>Selisih jam laptop dengan jam server. Selisih kecil diabaikan.</summary>
        public TimeSpan Selisih { get; private set; } = TimeSpan.Zero;

        private readonly Simpanan simpanan;
        private readonly HttpClient http;
        private readonly AutoResetEvent bangun = new AutoResetEvent(false);
        private readonly Thread utas;
        private volatile bool hidup = true;

        public Panel(Simpanan simpanan, string alamat)
        {
            this.simpanan = simpanan;
            http = new HttpClient { BaseAddress = new Uri(alamat), Timeout = TimeSpan.FromSeconds(20) };
            http.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "AbsenMagflow/" + Program.Versi);
            utas = new Thread(Jalan) { IsBackground = true, Name = "panel" };
        }

        public void Mulai() => utas.Start();
        public void KirimSekarang() => bangun.Set();
        public DateTime Setempat(DateTime utc) => utc + Selisih + TimeSpan.FromHours(JamZona);

        private void Jalan()
        {
            while (hidup)
            {
                try { Sinkron(); }
                catch (Exception e) when (!(e is OutOfMemoryException)) { Ubah(KeadaanPanel.TanpaInternet, Lokasi); }
                bangun.WaitOne(Keadaan == KeadaanPanel.Menunggu ? 10_000 : 30_000);
            }
        }

        private string Minta(HttpMethod cara, string jalur, string isi, out DateTimeOffset? jam)
        {
            var url = $"/iclock/{jalur}{(jalur.Contains("?") ? "&" : "?")}SN={simpanan.Sn}";
            using (var q = new HttpRequestMessage(cara, url))
            {
                if (isi != null) q.Content = new StringContent(isi, Encoding.UTF8, "text/plain");
                using (var r = http.SendAsync(q).GetAwaiter().GetResult())
                {
                    jam = r.Headers.Date;
                    var t = r.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                    if (!r.IsSuccessStatusCode) throw new HttpRequestException($"{(int)r.StatusCode}");
                    return t;
                }
            }
        }

        /// <summary>
        /// Menambah orang baru langsung dari laptop. Berjalan di latar; hasilnya nomor orang itu, atau 0 dengan sebabnya.
        /// Id yang sama boleh dikirim ulang kalau jawaban sebelumnya tidak sampai.
        /// </summary>
        public void TambahOrang(string id, string nama, Action<int, string> selesai) => ThreadPool.QueueUserWorkItem(_ =>
        {
            try
            {
                using (var isi = new StringContent(id + "\t" + nama, Encoding.UTF8, "text/plain"))
                using (var r = http.PostAsync($"/iclock/orang?SN={simpanan.Sn}", isi).GetAwaiter().GetResult())
                {
                    var t = r.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                    var m = Regex.Match(t, @"^OK: (\d{1,9})\t([^\t\r\n]+)$", RegexOptions.CultureInvariant);
                    if (r.IsSuccessStatusCode && m.Success)
                    {
                        var nomor = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
                        simpanan.SimpanNama(nomor, m.Groups[2].Value);
                        selesai(nomor, null);
                    }
                    else selesai(0, (int)r.StatusCode < 500 && t.Length > 5 && t.Length < 120 && !t.StartsWith("OK", StringComparison.Ordinal) && !t.Contains("<") ? t : "Panel sedang bermasalah. Coba lagi sebentar lagi.");
                }
            }
            catch (Exception e) when (e is HttpRequestException || e is OperationCanceledException) { selesai(0, "Nama baru perlu internet. Coba lagi setelah tersambung."); }
            catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException) { selesai(0, "Penyimpanan laptop penuh atau terkunci. Beri tahu kantor."); }
        });

        private void Sinkron()
        {
            DateTimeOffset? jam;
            var sapa = Minta(HttpMethod.Get, "cdata?options=all", null, out jam);
            if (!sapa.StartsWith("GET OPTION FROM:", StringComparison.Ordinal)) throw new HttpRequestException("bukan panel");
            var isi = new Dictionary<string, string>();
            foreach (var b in sapa.Split('\n')) { var i = b.IndexOf('='); if (i > 0) isi[b.Substring(0, i)] = b.Substring(i + 1).Trim(); }
            string v;
            int z;
            if (isi.TryGetValue("TimeZone", out v) && int.TryParse(v, out z) && z >= 7 && z <= 9) JamZona = z;
            if (jam != null)
            {
                var s = jam.Value.UtcDateTime - DateTime.UtcNow;
                Selisih = Math.Abs(s.TotalSeconds) > 60 ? TimeSpan.FromSeconds(Math.Round(s.TotalSeconds)) : TimeSpan.Zero;
            }
            var status = isi.TryGetValue("Status", out v) ? v : "";
            var lokasi = isi.TryGetValue("Lokasi", out v) ? v : "";
            // Dilepas dari panel lalu berkenalan lagi: nomor lama bisa jadi milik orang lain, jadi nama dan jarinya dibuang.
            if (status == "menunggu" && simpanan.KosongkanOrang()) OrangBerubah();
            if (status != "aktif") { Ubah(status == "mati" ? KeadaanPanel.Dimatikan : KeadaanPanel.Menunggu, lokasi); return; }

            for (var antre = simpanan.BelumTerkirim(); antre.Count > 0; antre = simpanan.BelumTerkirim())
            {
                var kirim = antre.Take(200).ToList();
                var teks = string.Concat(kirim.Select(a => $"{a.Nomor}\t{Setempat(a.Utc).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)}\t0\t1\t0\t0\n"));
                if (!Minta(HttpMethod.Post, "cdata?table=ATTLOG", teks, out jam).StartsWith("OK", StringComparison.Ordinal)) throw new HttpRequestException("ditolak");
                simpanan.TandaiTerkirim(kirim);
            }
            while (hidup && AmbilNama()) { }
            Ubah(KeadaanPanel.Terhubung, lokasi);
        }

        private static readonly Regex Perintah = new Regex(@"^C:(\d+):DATA (UPDATE|DELETE) USERINFO PIN=(\d{1,9})(?:\tName=([^\t]*))?", RegexOptions.CultureInvariant);

        private bool AmbilNama()
        {
            DateTimeOffset? jam;
            var hasil = new StringBuilder();
            foreach (var b in Minta(HttpMethod.Get, "getrequest", null, out jam).Split('\n'))
            {
                if (!b.StartsWith("C:", StringComparison.Ordinal)) continue;
                var m = Perintah.Match(b.TrimEnd('\r'));
                if (m.Success)
                {
                    var nomor = int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture);
                    if (m.Groups[2].Value == "DELETE") simpanan.Hapus(nomor);
                    else simpanan.SimpanNama(nomor, m.Groups[4].Value);
                }
                hasil.Append($"ID={b.Split(':')[1]}&Return={(m.Success ? 0 : -1)}&CMD=DATA\n");
            }
            if (hasil.Length == 0) return false;
            Minta(HttpMethod.Post, "devicecmd", hasil.ToString(), out jam);
            OrangBerubah();
            return true;
        }

        private void Ubah(KeadaanPanel k, string lokasi) { Keadaan = k; Lokasi = lokasi; Berubah(); }

        public void Dispose()
        {
            hidup = false;
            bangun.Set();
            if (utas.IsAlive) utas.Join(2000);
            http.Dispose();
        }
    }
}
