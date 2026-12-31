using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace Magflow.Absen
{
    internal static class Program
    {
        public const string Versi = "1.0.0";

        [DllImport("kernel32.dll")] private static extern uint SetThreadExecutionState(uint keadaan);

        [STAThread]
        private static void Main()
        {
            bool pertama;
            using (new Mutex(true, "AbsenMagflow", out pertama))
            {
                if (!pertama) { MessageBox.Show("Absen Magflow sudah terbuka.", "Absen Magflow"); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                // Layar tidak boleh tidur selama jam absen.
                try { SetThreadExecutionState(0x80000003); } catch (Exception e) when (e is DllNotFoundException || e is EntryPointNotFoundException) { }
                var map = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Absen Magflow");
                var simpanan = new Simpanan(map);
                var alamat = Environment.GetEnvironmentVariable("ABSEN_MAGFLOW_SERVER") ?? "https://magflow.co.id";
                using (var panel = new Panel(simpanan, alamat))
                using (var alat = new Alat(simpanan.SemuaJari))
                    Application.Run(new Layar(simpanan, panel, alat));
            }
        }
    }
}
