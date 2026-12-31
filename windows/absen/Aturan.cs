using System;
using System.Collections.Generic;
using System.Linq;

namespace Magflow.Absen
{
    public enum Hasil { Masuk, SudahMasuk, Pulang }

    /// <summary>Sama dengan aturan di server: tempelan pertama masuk, yang terakhir pulang, hari berganti pukul 04.00.</summary>
    public static class Aturan
    {
        public static DateTime Hari(DateTime setempat) => setempat.AddHours(-4).Date;

        /// <summary>Menentukan arti tempelan baru dan apakah perlu dicatat.</summary>
        public static Hasil Nilai(IEnumerable<DateTime> hariIni, DateTime baru, out bool catat, out DateTime jam)
        {
            var ada = hariIni.OrderBy(x => x).ToList();
            jam = baru;
            if (ada.Count == 0) { catat = true; return Hasil.Masuk; }
            if (baru - ada[0] < TimeSpan.FromHours(1)) { catat = false; jam = ada[0]; return Hasil.SudahMasuk; }
            // Ditempel dua kali berturut-turut cukup dicatat sekali.
            catat = baru - ada[ada.Count - 1] >= TimeSpan.FromMinutes(1);
            if (!catat) jam = ada[ada.Count - 1];
            return Hasil.Pulang;
        }
    }
}
