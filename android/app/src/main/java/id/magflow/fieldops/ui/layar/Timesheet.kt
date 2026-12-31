package id.magflow.fieldops.ui.layar

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import id.magflow.fieldops.data.TimesheetRingkas
import id.magflow.fieldops.ui.LocalNav
import id.magflow.fieldops.ui.SuksesKiriman
import id.magflow.fieldops.ui.TeksGalat
import id.magflow.fieldops.ui.beranda
import id.magflow.fieldops.ui.komponen.BarisMenu
import id.magflow.fieldops.ui.komponen.DaftarPilih
import id.magflow.fieldops.ui.komponen.JudulBagian
import id.magflow.fieldops.ui.komponen.LayarGulir
import id.magflow.fieldops.ui.komponen.Lencana
import id.magflow.fieldops.ui.komponen.Nada
import id.magflow.fieldops.ui.komponen.Pemisah
import id.magflow.fieldops.ui.komponen.TombolUtama
import id.magflow.fieldops.ui.lapisanKamera
import id.magflow.fieldops.ui.rememberPengirim
import id.magflow.fieldops.ui.tema.Warna
import id.magflow.fieldops.util.BacaStruk
import id.magflow.fieldops.util.Waktu
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.math.roundToInt

/** Timesheet dari klien mana pun: cukup difoto atau dipilih berkasnya, isinya dibaca sendiri. */
@Composable
fun LayarTimesheet() {
    val nav = LocalNav.current
    val ctx = LocalContext.current
    val b = beranda() ?: return
    if (b.site == null && b.siteTugas.isEmpty()) return PerluSite("Timesheet")
    val lokasi = b.siteTugas.ifEmpty { listOfNotNull(b.site) }
    val cakupan = rememberCoroutineScope()
    val pengirim = rememberPengirim()
    val pindaian = rememberHalamanPindai()
    val halaman = pindaian.daftar
    var siteId by rememberSaveable { mutableStateOf((b.site ?: lokasi.first()).id) }
    var membaca by remember { mutableStateOf(false) }

    pengirim.idKlien?.let { id ->
        SuksesKiriman(id, "Timesheet terkirim", "Nama, tanggal, dan jamnya dibaca otomatis. Kantor bisa membetulkan bila ada yang salah baca.", onSelesai = nav::keBeranda)
        return
    }
    if (lapisanKamera(pindaian.kamera, watermark = false)) return
    LayarGulir("Timesheet", kembali = nav::kembali, subjudul = lokasi.firstOrNull { it.id == siteId }?.nama, bawah = {
        TeksGalat(pindaian.galat ?: pengirim.galat)
        TombolUtama(if (membaca) "Membaca isi…" else "Kirim timesheet", aktif = halaman.isNotEmpty() && !membaca && !pindaian.sibuk && !pengirim.memuat, onClick = {
            membaca = true
            cakupan.launch {
                val teks = halaman.map { BacaStruk.teks(ctx, it) }.filter { it.isNotBlank() }.joinToString("\n").take(60_000)
                membaca = false
                pengirim.kirim(
                    "timesheet_berkas", "Timesheet ${halaman.size} halaman",
                    buildJsonObject { put("siteId", siteId); if (teks.isNotBlank()) put("teks", teks) },
                    fotoDaftar = mapOf("berkas" to halaman), folder = "timesheet",
                )
            }
        })
    }) {
        if (lokasi.size > 1) DaftarPilih(lokasi.map { it.id to it.nama }, siteId, { siteId = it })
        Text("Format dari perusahaan mana pun bisa dipakai. Pastikan tulisannya jelas dan satu halaman penuh terlihat.", style = MaterialTheme.typography.bodyMedium, color = Warna.TeksRedup)
        PemilihHalaman(pindaian, aktif = !membaca)
        if (b.timesheetSaya.isNotEmpty()) {
            JudulBagian("Terkirim")
            Column { b.timesheetSaya.forEach { t -> BarisTimesheet(t); Pemisah() } }
        }
    }
}

@Composable
private fun BarisTimesheet(t: TimesheetRingkas) {
    val isi = if (t.status == "terbaca") "${t.orang} orang, ${t.hari} hari, ${t.jam.roundToInt()} jam" else "${t.halaman} halaman"
    BarisMenu(null, "${Waktu.tanggal(t.dikirim)}, ${t.siteNama}", isi) {
        when (t.status) {
            "terbaca" -> Lencana("Terbaca", Nada.AMAN)
            "membaca" -> Lencana("Sedang dibaca", Nada.INFO)
            else -> Lencana("Dibantu kantor", Nada.WASPADA)
        }
    }
}
