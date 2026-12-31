using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace Magflow.Absen
{
    /// <summary>Fungsi bawaan driver ZKFinger (libzkfp.h, SDK 5.3). Terpasang di Windows oleh setup.exe dari ZKTeco.</summary>
    internal static class Zk
    {
        private const string D = "libzkfp.dll";
        [DllImport(D)] public static extern int ZKFPM_Init();
        [DllImport(D)] public static extern int ZKFPM_Terminate();
        [DllImport(D)] public static extern int ZKFPM_GetDeviceCount();
        [DllImport(D)] public static extern IntPtr ZKFPM_OpenDevice(int index);
        [DllImport(D)] public static extern int ZKFPM_CloseDevice(IntPtr alat);
        [DllImport(D)] public static extern int ZKFPM_GetParameters(IntPtr alat, int kode, byte[] nilai, ref uint panjang);
        [DllImport(D)] public static extern int ZKFPM_AcquireFingerprint(IntPtr alat, byte[] gambar, uint besarGambar, byte[] templat, ref uint besarTemplat);
        [DllImport(D)] public static extern IntPtr ZKFPM_DBInit();
        [DllImport(D)] public static extern int ZKFPM_DBFree(IntPtr db);
        [DllImport(D)] public static extern int ZKFPM_DBMerge(IntPtr db, byte[] a, byte[] b, byte[] c, byte[] hasil, ref uint besar);
        [DllImport(D)] public static extern int ZKFPM_DBAdd(IntPtr db, uint id, byte[] templat, uint besar);
        [DllImport(D)] public static extern int ZKFPM_DBClear(IntPtr db);
        [DllImport(D)] public static extern int ZKFPM_DBIdentify(IntPtr db, byte[] templat, uint besar, out uint id, out uint skor);
        [DllImport(D)] public static extern int ZKFPM_DBMatch(IntPtr db, byte[] a, uint besarA, byte[] b, uint besarB);
    }

    public enum KeadaanAlat { Mencari, TanpaDriver, TanpaAlat, Siap }

    /// <summary>
    /// Memegang alat dari satu utas saja, karena driver tidak boleh dipanggil bersamaan.
    /// Semua kejadian dikirim dari utas ini; layar yang memindahkannya ke utasnya sendiri.
    /// </summary>
    public sealed class Alat : IDisposable
    {
        private const int Besar = 2048;
        public const int Tempelan = 3;

        public event Action<KeadaanAlat> KeadaanBerubah = delegate { };
        public event Action<int> Dikenal = delegate { };
        public event Action TidakDikenal = delegate { };
        /// <summary>Berapa tempelan yang sudah terbaca saat mendaftar.</summary>
        public event Action<int> DaftarMaju = delegate { };
        /// <summary>Pesan kesalahan, atau nomor orang bila jarinya sudah milik orang itu.</summary>
        public event Action<string, int> DaftarUlang = delegate { };
        public event Action<int, byte[]> DaftarSelesai = delegate { };

        private readonly ConcurrentQueue<Action> antrean = new ConcurrentQueue<Action>();
        private readonly Func<IEnumerable<KeyValuePair<int, byte[]>>> muatJari;
        private readonly Dictionary<uint, int> pemilik = new Dictionary<uint, int>();
        private readonly Thread utas;
        private volatile bool hidup = true;
        private KeadaanAlat keadaan = KeadaanAlat.Mencari;
        private IntPtr alat, db;
        private int daftarNomor;
        private readonly List<KeyValuePair<byte[], uint>> contoh = new List<KeyValuePair<byte[], uint>>();

        public Alat(Func<IEnumerable<KeyValuePair<int, byte[]>>> muatJari)
        {
            this.muatJari = muatJari;
            utas = new Thread(Jalan) { IsBackground = true, Name = "alat" };
        }

        public void Mulai() => utas.Start();
        /// <summary>Dipanggil setelah daftar jari berubah.</summary>
        public void MuatUlang() => antrean.Enqueue(IsiDaftar);
        public void MulaiDaftar(int nomor) => antrean.Enqueue(() => { contoh.Clear(); daftarNomor = nomor; });
        public void BatalDaftar() => antrean.Enqueue(() => { contoh.Clear(); daftarNomor = 0; });

        private void Jalan()
        {
            while (hidup)
            {
                try
                {
                    if (Buka()) Baca();
                }
                catch (DllNotFoundException) { Ubah(KeadaanAlat.TanpaDriver); }
                catch (BadImageFormatException) { Ubah(KeadaanAlat.TanpaDriver); }
                catch (EntryPointNotFoundException) { Ubah(KeadaanAlat.TanpaDriver); }
                Tutup();
                for (var i = 0; hidup && i < 10; i++) Thread.Sleep(200);
            }
        }

        private bool Buka()
        {
            var r = Zk.ZKFPM_Init();
            if (r != 0 && r != 1) { Ubah(KeadaanAlat.TanpaAlat); return false; }
            if (Zk.ZKFPM_GetDeviceCount() <= 0 || (alat = Zk.ZKFPM_OpenDevice(0)) == IntPtr.Zero || (db = Zk.ZKFPM_DBInit()) == IntPtr.Zero)
            {
                Ubah(KeadaanAlat.TanpaAlat);
                return false;
            }
            IsiDaftar();
            Ubah(KeadaanAlat.Siap);
            return true;
        }

        private void Tutup()
        {
            try
            {
                if (db != IntPtr.Zero) Zk.ZKFPM_DBFree(db);
                if (alat != IntPtr.Zero) Zk.ZKFPM_CloseDevice(alat);
                Zk.ZKFPM_Terminate();
            }
            catch (Exception e) when (e is DllNotFoundException || e is BadImageFormatException || e is EntryPointNotFoundException) { }
            alat = db = IntPtr.Zero;
        }

        private void IsiDaftar()
        {
            if (db == IntPtr.Zero) return;
            Zk.ZKFPM_DBClear(db);
            pemilik.Clear();
            uint id = 0;
            foreach (var j in muatJari())
            {
                id++;
                if (Zk.ZKFPM_DBAdd(db, id, Penuh(j.Value), (uint)j.Value.Length) == 0) pemilik[id] = j.Key;
            }
        }

        private int Angka(int kode)
        {
            var b = new byte[4];
            uint n = 4;
            return Zk.ZKFPM_GetParameters(alat, kode, b, ref n) == 0 ? BitConverter.ToInt32(b, 0) : 0;
        }

        private void Baca()
        {
            int lebar = Angka(1), tinggi = Angka(2);
            var gambar = new byte[lebar > 0 && tinggi > 0 ? lebar * tinggi : 640 * 480];
            var diangkat = true;
            var kosong = 0;
            var periksa = DateTime.UtcNow;
            while (hidup)
            {
                Action kerja;
                while (antrean.TryDequeue(out kerja)) kerja();
                var t = new byte[Besar];
                uint n = Besar;
                var r = Zk.ZKFPM_AcquireFingerprint(alat, gambar, (uint)gambar.Length, t, ref n);
                if (r == 0)
                {
                    // Satu tempelan dihitung sekali, berapa lama pun jarinya ditahan.
                    if (diangkat) Olah(t, n);
                    diangkat = false;
                    kosong = 0;
                    periksa = DateTime.UtcNow;
                }
                else
                {
                    // Satu bacaan buruk belum berarti jarinya diangkat.
                    if (++kosong >= 2) diangkat = true;
                    // -3 tidak ada alat, -7 pegangan tidak sah, -23 belum dibuka.
                    if (r == -3 || r == -7 || r == -23) return;
                    if ((DateTime.UtcNow - periksa).TotalSeconds > 3)
                    {
                        periksa = DateTime.UtcNow;
                        if (Zk.ZKFPM_GetDeviceCount() <= 0) return;
                    }
                }
                Thread.Sleep(150);
            }
        }

        private int Cari(byte[] t, uint n)
        {
            uint id, skor;
            int nomor;
            return pemilik.Count > 0 && Zk.ZKFPM_DBIdentify(db, t, n, out id, out skor) == 0 && pemilik.TryGetValue(id, out nomor) ? nomor : 0;
        }

        private void Olah(byte[] t, uint n)
        {
            var siapa = Cari(t, n);
            if (daftarNomor == 0)
            {
                if (siapa > 0) Dikenal(siapa); else TidakDikenal();
                return;
            }
            if (siapa > 0) { contoh.Clear(); DaftarUlang("milik", siapa); return; }
            if (contoh.Count > 0 && Zk.ZKFPM_DBMatch(db, t, n, contoh[contoh.Count - 1].Key, contoh[contoh.Count - 1].Value) <= 0)
            {
                contoh.Clear();
                DaftarUlang("beda", 0);
                return;
            }
            contoh.Add(new KeyValuePair<byte[], uint>(t, n));
            DaftarMaju(contoh.Count);
            if (contoh.Count < Tempelan) return;
            var hasil = new byte[Besar];
            uint besar = Besar;
            var baik = Zk.ZKFPM_DBMerge(db, contoh[0].Key, contoh[1].Key, contoh[2].Key, hasil, ref besar) == 0 && besar > 0 && besar <= Besar;
            contoh.Clear();
            if (!baik) { DaftarUlang("gagal", 0); return; }
            var nomorBaru = daftarNomor;
            daftarNomor = 0;
            Array.Resize(ref hasil, (int)besar);
            DaftarSelesai(nomorBaru, hasil);
        }

        /// <summary>Sebagian fungsi driver membaca sampai 2048 byte tanpa melihat panjangnya.</summary>
        private static byte[] Penuh(byte[] t)
        {
            var b = new byte[Math.Max(Besar, t.Length)];
            Buffer.BlockCopy(t, 0, b, 0, t.Length);
            return b;
        }

        private void Ubah(KeadaanAlat k)
        {
            if (k == keadaan) return;
            keadaan = k;
            if (k != KeadaanAlat.Siap) { contoh.Clear(); }
            KeadaanBerubah(k);
        }

        public void Dispose()
        {
            hidup = false;
            if (utas.IsAlive) utas.Join(3000);
        }
    }
}
