using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace Magflow.Absen
{
    public sealed class Orang
    {
        public int Nomor;
        public string Nama;
        public List<byte[]> Jari = new List<byte[]>();
    }

    public sealed class Absen
    {
        public int Nomor;
        /// <summary>Jam laptop saat jari ditempel, belum dibetulkan dengan jam server.</summary>
        public DateTime Utc;
        public bool Terkirim;
    }

    /// <summary>
    /// Data di laptop: nama, jari, dan absen. Jari dikunci untuk akun Windows ini dan tidak pernah dikirim ke mana pun.
    /// Semua perubahan langsung ditulis ke berkas, jadi laptop yang tiba-tiba mati tidak menghilangkan absen.
    /// </summary>
    public sealed class Simpanan
    {
        public const int MaksJari = 3;
        private readonly object kunci = new object();
        private readonly string map;
        private readonly SortedDictionary<int, Orang> orang = new SortedDictionary<int, Orang>();
        private readonly List<Absen> absen = new List<Absen>();
        public string Sn { get; private set; }
        /// <summary>Kode pendek untuk dicocokkan dengan yang tampil di panel.</summary>
        public string Kode => Sn.Split('-')[1];

        public Simpanan(string map)
        {
            this.map = map;
            Directory.CreateDirectory(map);
            Sn = Baca("sn.txt").Trim();
            if (!Sn.StartsWith("LAPTOP-", StringComparison.Ordinal) || Sn.Length != 38)
            {
                Sn = $"LAPTOP-{Acak(6)}-{Acak(24)}";
                Tulis("sn.txt", Encoding.UTF8.GetBytes(Sn));
            }
            MuatOrang();
            foreach (var b in Baca("absen.txt").Split('\n'))
            {
                var k = b.Trim().Split('\t');
                DateTime w;
                int n;
                if (k.Length == 3 && int.TryParse(k[1], out n) && DateTime.TryParse(k[0], CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out w))
                    absen.Add(new Absen { Utc = w, Nomor = n, Terkirim = k[2] == "1" });
            }
        }

        private static string Acak(int n)
        {
            const string huruf = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 huruf, tanpa yang mudah tertukar
            var b = new byte[n];
            using (var r = RandomNumberGenerator.Create()) r.GetBytes(b);
            return new string(b.Select(x => huruf[x % 32]).ToArray());
        }

        private string Jalur(string nama) => Path.Combine(map, nama);
        private string Baca(string nama) => File.Exists(Jalur(nama)) ? File.ReadAllText(Jalur(nama), Encoding.UTF8) : "";

        private void Tulis(string nama, byte[] isi)
        {
            var baru = Jalur(nama + ".baru");
            using (var f = new FileStream(baru, FileMode.Create, FileAccess.Write)) { f.Write(isi, 0, isi.Length); f.Flush(true); }
            if (File.Exists(Jalur(nama))) File.Replace(baru, Jalur(nama), null);
            else File.Move(baru, Jalur(nama));
        }

        private void MuatOrang()
        {
            var f = Jalur("orang.dat");
            if (!File.Exists(f)) return;
            string isi;
            try { isi = Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(f), null, DataProtectionScope.CurrentUser)); }
            catch (CryptographicException)
            {
                // Dibuat akun Windows lain. Disisihkan, bukan ditimpa.
                File.Move(f, Jalur($"orang-{DateTime.Now:yyyyMMddHHmmss}.lama"));
                return;
            }
            foreach (var b in isi.Split('\n'))
            {
                var k = b.Split('\t');
                int n;
                if (k.Length == 3 && int.TryParse(k[0], out n))
                    orang[n] = new Orang { Nomor = n, Nama = k[1], Jari = k[2].Split(',').Where(x => x.Length > 0).Select(Convert.FromBase64String).ToList() };
            }
        }

        private void TulisOrang()
        {
            var isi = string.Join("\n", orang.Values.Select(o => $"{o.Nomor}\t{o.Nama}\t{string.Join(",", o.Jari.Select(Convert.ToBase64String))}"));
            Tulis("orang.dat", ProtectedData.Protect(Encoding.UTF8.GetBytes(isi), null, DataProtectionScope.CurrentUser));
        }

        private void TulisAbsen()
        {
            // Yang belum terkirim tidak pernah dibuang.
            absen.RemoveAll(a => a.Terkirim && a.Utc < DateTime.UtcNow.AddDays(-60));
            Tulis("absen.txt", Encoding.UTF8.GetBytes(string.Concat(absen.Select(a => $"{a.Utc:yyyy-MM-ddTHH:mm:ss}Z\t{a.Nomor}\t{(a.Terkirim ? 1 : 0)}\n"))));
        }

        public List<Orang> SemuaOrang() { lock (kunci) return orang.Values.ToList(); }
        public string Nama(int nomor) { lock (kunci) { Orang o; return orang.TryGetValue(nomor, out o) ? o.Nama : $"Nomor {nomor}"; } }
        public List<KeyValuePair<int, byte[]>> SemuaJari() { lock (kunci) return orang.Values.SelectMany(o => o.Jari.Select(j => new KeyValuePair<int, byte[]>(o.Nomor, j))).ToList(); }

        public void SimpanNama(int nomor, string nama)
        {
            nama = nama.Replace('\t', ' ').Replace('\n', ' ').Trim();
            lock (kunci)
            {
                Orang o;
                if (!orang.TryGetValue(nomor, out o)) orang[nomor] = o = new Orang { Nomor = nomor };
                if (o.Nama == nama) return;
                o.Nama = nama;
                TulisOrang();
            }
        }

        public bool Hapus(int nomor) { lock (kunci) { if (!orang.Remove(nomor)) return false; TulisOrang(); return true; } }

        public bool KosongkanOrang() { lock (kunci) { if (orang.Count == 0) return false; orang.Clear(); TulisOrang(); return true; } }

        public void TambahJari(int nomor, byte[] jari)
        {
            lock (kunci)
            {
                Orang o;
                if (!orang.TryGetValue(nomor, out o) || o.Jari.Count >= MaksJari) return;
                o.Jari.Add(jari);
                TulisOrang();
            }
        }

        public void HapusJari(int nomor) { lock (kunci) { Orang o; if (!orang.TryGetValue(nomor, out o)) return; o.Jari.Clear(); TulisOrang(); } }

        public void Catat(int nomor, DateTime utc) { lock (kunci) { absen.Add(new Absen { Nomor = nomor, Utc = utc }); TulisAbsen(); } }
        public List<Absen> SemuaAbsen() { lock (kunci) return absen.ToList(); }
        public List<Absen> BelumTerkirim() { lock (kunci) return absen.Where(a => !a.Terkirim).ToList(); }
        public void TandaiTerkirim(IEnumerable<Absen> a) { lock (kunci) { foreach (var x in a) x.Terkirim = true; TulisAbsen(); } }
    }
}
