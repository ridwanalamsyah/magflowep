package id.magflow.fieldops.ui.layar

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import id.magflow.fieldops.ui.PengambilFoto
import id.magflow.fieldops.ui.komponen.DeretFoto
import id.magflow.fieldops.ui.komponen.TombolKedua
import id.magflow.fieldops.ui.rememberPengambilFoto
import id.magflow.fieldops.util.Foto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.io.File

private const val MAKS_HALAMAN = 20
private const val ARAHAN = "Foto satu halaman penuh, tegak lurus"

/** Lembar kertas yang dipindai: difoto langsung atau diambil dari berkas foto dan PDF. */
class HalamanPindai(private val alamat: MutableState<String>, val kamera: PengambilFoto) {
    // Disimpan sebagai alamat berkas supaya tidak hilang saat pindah ke pemilih berkas.
    val daftar: List<File> get() = alamat.value.split('\n').filter { it.isNotEmpty() }.map(::File)
    var sibuk by mutableStateOf(false)
    var galat by mutableStateOf<String?>(null)
    val sisa: Int get() = MAKS_HALAMAN - daftar.size

    fun tambah(f: List<File>) { alamat.value = (daftar + f).take(MAKS_HALAMAN).joinToString("\n") { it.absolutePath } }
    fun buang(f: File) { alamat.value = (daftar - f).joinToString("\n") { it.absolutePath }; f.delete() }
    fun foto() = kamera.buka(ARAHAN) { tambah(listOf(it)) }
}

@Composable
fun rememberHalamanPindai(): HalamanPindai {
    val alamat = rememberSaveable { mutableStateOf("") }
    val kamera = rememberPengambilFoto()
    return remember { HalamanPindai(alamat, kamera) }
}

@Composable
fun PemilihHalaman(h: HalamanPindai, aktif: Boolean = true) {
    val ctx = LocalContext.current
    val cakupan = rememberCoroutineScope()
    val pilih = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uri: List<Uri> ->
        if (uri.isEmpty()) return@rememberLauncherForActivityResult
        h.sibuk = true
        h.galat = null
        cakupan.launch {
            val hasil = mutableListOf<File>()
            for (u in uri) {
                val sisa = h.sisa - hasil.size
                if (sisa <= 0) { h.galat = "Maksimal $MAKS_HALAMAN halaman sekali kirim."; break }
                try {
                    hasil += Foto.halaman(ctx, u, sisa)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    h.galat = "Ada berkas yang tidak bisa dibuka. Pakai foto atau PDF tanpa kata sandi."
                }
            }
            h.tambah(hasil)
            h.sibuk = false
        }
    }
    val bisa = aktif && !h.sibuk && h.sisa > 0
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TombolKedua("Foto", onClick = { h.foto() }, modifier = Modifier.weight(1f), aktif = bisa, ikon = Icons.Outlined.PhotoCamera)
        TombolKedua(if (h.sibuk) "Menyiapkan…" else "Pilih file", onClick = { pilih.launch(arrayOf("image/*", "application/pdf")) }, modifier = Modifier.weight(1f), aktif = bisa, ikon = Icons.Outlined.UploadFile)
    }
    if (h.daftar.isNotEmpty()) DeretFoto("Halaman", h.daftar, MAKS_HALAMAN, { h.foto() }, { h.buang(it) })
}
