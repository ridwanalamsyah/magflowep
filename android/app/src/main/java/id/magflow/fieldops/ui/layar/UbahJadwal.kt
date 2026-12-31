package id.magflow.fieldops.ui.layar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import id.magflow.fieldops.ui.LocalNav
import id.magflow.fieldops.ui.LocalWadah
import id.magflow.fieldops.ui.SuksesKiriman
import id.magflow.fieldops.ui.TeksGalat
import id.magflow.fieldops.ui.beranda
import id.magflow.fieldops.ui.komponen.BarisCentang
import id.magflow.fieldops.ui.komponen.Isian
import id.magflow.fieldops.ui.komponen.IsianJam
import id.magflow.fieldops.ui.komponen.IsianTanggal
import id.magflow.fieldops.ui.komponen.JudulBagian
import id.magflow.fieldops.ui.komponen.Kartu
import id.magflow.fieldops.ui.komponen.Kosong
import id.magflow.fieldops.ui.komponen.Layar
import id.magflow.fieldops.ui.komponen.LayarGulir
import id.magflow.fieldops.ui.komponen.LencanaStatus
import id.magflow.fieldops.ui.komponen.Segmen
import id.magflow.fieldops.ui.komponen.TombolUtama
import id.magflow.fieldops.ui.rememberPengirim
import id.magflow.fieldops.ui.tema.Warna
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private val JENIS_UBAH = listOf("pindah" to "Pindah lokasi", "jam" to "Jam lain", "libur" to "Libur")

/** Perubahan jadwal untuk tanggal tertentu. Dari site lead langsung berlaku, dari yang lain menunggu persetujuan. */
@Composable
fun LayarUbahJadwal() {
    val w = LocalWadah.current
    val nav = LocalNav.current
    val b = beranda() ?: return
    val cakupan = rememberCoroutineScope()
    val pengirim = rememberPengirim()
    val dibatalkan = remember { mutableStateListOf<String>() }
    var baru by remember { mutableStateOf(b.ubahJadwal.isEmpty()) }
    var jenis by remember { mutableStateOf("pindah") }
    var mulai by remember { mutableStateOf("") }
    var selesai by remember { mutableStateOf("") }
    var tujuan by remember { mutableStateOf<String?>(null) }
    var masuk by remember { mutableStateOf(b.site?.jamMasuk ?: "08:00") }
    var pulang by remember { mutableStateOf(b.site?.jamPulang ?: "17:00") }
    var alasan by remember { mutableStateOf("") }
    val orang = remember { mutableStateListOf(b.profil.id) }
    val tim = if (b.mengaturJadwal) b.tim.filter { it.employeeId != b.profil.id } else emptyList()

    pengirim.idKlien?.let { id ->
        SuksesKiriman(id, if (b.mengaturJadwal) "Jadwal diubah" else "Pengajuan terkirim", if (b.mengaturJadwal) "Langsung berlaku. Orangnya sudah diberi tahu." else "Menunggu persetujuan site lead atau PM.", onSelesai = nav::kembali)
        return
    }
    if (!baru) {
        Layar("Ubah jadwal", kembali = nav::kembali, bawah = { TombolUtama("Buat perubahan", onClick = { baru = true }) }) {
            if (b.ubahJadwal.isEmpty()) item { Kosong("Belum ada perubahan jadwal") }
            items(b.ubahJadwal, key = { it.id }) { u ->
                val batal = u.id in dibatalkan
                Kartu {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(u.ringkasan, style = MaterialTheme.typography.titleMedium, color = Warna.Teks, modifier = Modifier.weight(1f))
                        LencanaStatus(if (batal) "dibatalkan" else u.status)
                    }
                    u.alasan?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar) }
                    if (!batal && (u.bisaBatal || (b.mengaturJadwal && u.status == "disetujui"))) TextButton(onClick = {
                        dibatalkan.add(u.id)
                        cakupan.launch { w.repo.antre("jadwal_batal", "Batalkan perubahan jadwal", buildJsonObject { put("id", u.id) }) }
                    }, contentPadding = PaddingValues(0.dp)) { Text("Batalkan", color = Warna.Bahaya) }
                }
            }
        }
        return
    }
    LayarGulir("Ubah jadwal", kembali = { if (b.ubahJadwal.isEmpty()) nav.kembali() else baru = false }, subjudul = b.site?.nama, bawah = {
        val salah = selesai.isNotBlank() && selesai < mulai
        TeksGalat(if (salah) "Tanggal selesai sebelum tanggal mulai." else pengirim.galat)
        TombolUtama(if (b.mengaturJadwal) "Simpan jadwal" else "Ajukan", aktif = mulai.isNotBlank() && !salah && alasan.trim().length >= 3 && orang.isNotEmpty() && (jenis != "pindah" || tujuan != null) && (jenis != "jam" || masuk != pulang) && !pengirim.memuat, onClick = {
            pengirim.kirim("jadwal_ubah", "Ubah jadwal", buildJsonObject {
                if (tim.isNotEmpty()) put("employeeIds", buildJsonArray { orang.forEach { add(JsonPrimitive(it)) } })
                b.site?.let { put("siteId", it.id) }
                put("jenis", jenis); put("mulai", mulai); put("selesai", selesai.ifBlank { mulai }); put("alasan", alasan.trim())
                if (jenis == "pindah") put("siteTujuanId", tujuan)
                if (jenis == "jam") { put("jamMasuk", masuk); put("jamPulang", pulang) }
            })
        })
    }) {
        Segmen(JENIS_UBAH, jenis, { jenis = it })
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            IsianTanggal(mulai, { mulai = it }, "Mulai", Modifier.weight(1f))
            IsianTanggal(selesai, { selesai = it }, "Sampai", Modifier.weight(1f))
        }
        Text("Kosongkan Sampai bila hanya satu hari. Setelah itu jadwal kembali seperti semula.", style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar)
        if (jenis == "jam") Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            IsianJam(masuk, { masuk = it }, "Jam masuk", Modifier.weight(1f))
            IsianJam(pulang, { pulang = it }, "Jam pulang", Modifier.weight(1f))
        }
        Isian(alasan, { alasan = it }, "Alasan", baris = 2)
        if (jenis == "pindah") {
            JudulBagian("Pindah ke")
            val pilihan = b.lokasiLain.filter { it.id != b.site?.id }
            if (pilihan.isEmpty()) Text("Belum ada lokasi lain yang berjalan.", style = MaterialTheme.typography.bodyMedium, color = Warna.TeksRedup)
            Column { pilihan.forEach { l -> BarisCentang(l.nama, tujuan == l.id, { tujuan = l.id }) } }
        }
        if (tim.isNotEmpty()) {
            JudulBagian("Untuk siapa")
            Column {
                BarisCentang("Saya", b.profil.id in orang, { if (it) orang.add(b.profil.id) else orang.remove(b.profil.id) })
                tim.forEach { t -> BarisCentang(t.nama, t.employeeId in orang, { if (it) orang.add(t.employeeId) else orang.remove(t.employeeId) }, t.jabatan) }
            }
        }
    }
}
