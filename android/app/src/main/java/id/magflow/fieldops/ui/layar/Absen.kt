package id.magflow.fieldops.ui.layar

import id.magflow.fieldops.ui.komponen.DaftarPilih
import id.magflow.fieldops.ui.komponen.TombolBulat
import id.magflow.fieldops.ui.komponen.GrupBaris
import id.magflow.fieldops.ui.komponen.BarisCentang
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.ui.text.font.FontWeight
import android.Manifest
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import id.magflow.fieldops.ui.komponen.PetaAbsen
import id.magflow.fieldops.ui.komponen.SudutTombol
import id.magflow.fieldops.ui.tema.TeksGulir
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import id.magflow.fieldops.data.LokasiBaru
import id.magflow.fieldops.data.Site
import id.magflow.fieldops.ui.BarisHasil
import id.magflow.fieldops.ui.LocalNav
import id.magflow.fieldops.ui.LocalWadah
import id.magflow.fieldops.ui.SuksesKiriman
import id.magflow.fieldops.ui.TeksGalat
import id.magflow.fieldops.ui.beranda
import id.magflow.fieldops.ui.komponen.DenganIzin
import id.magflow.fieldops.ui.komponen.Isian
import id.magflow.fieldops.ui.komponen.LayarGulir
import id.magflow.fieldops.ui.komponen.Nada
import id.magflow.fieldops.ui.komponen.Pesan
import id.magflow.fieldops.ui.komponen.PindaiWajah
import id.magflow.fieldops.ui.komponen.TombolKedua
import id.magflow.fieldops.ui.komponen.TombolTahan
import id.magflow.fieldops.ui.komponen.TombolUtama
import id.magflow.fieldops.ui.rememberPengirim
import id.magflow.fieldops.ui.tema.Warna
import id.magflow.fieldops.util.DeteksiKedip
import id.magflow.fieldops.util.Lokasi
import id.magflow.fieldops.util.MasalahLokasi
import id.magflow.fieldops.util.Titik
import id.magflow.fieldops.util.Wajah
import id.magflow.fieldops.util.Waktu
import id.magflow.fieldops.util.adaJaringan
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.time.Duration
import java.time.OffsetDateTime

/** Butir APD wajib, sama dengan BUTIR_APD di lib/kontrak/hp.ts. */
val BUTIR_APD = listOf("Helm", "Rompi", "Sepatu safety", "Sarung tangan", "Kacamata")

private enum class Tahap { LOKASI, APD, WAJAH, KONFIRMASI }

private val ZONA_INDONESIA = setOf("Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura")

/** Zona HP dipakai untuk tempat yang belum terdaftar; zona pastinya ditentukan server dari titiknya. */
private fun zonaHp() = java.time.ZoneId.systemDefault().id.takeIf { it in ZONA_INDONESIA } ?: "Asia/Jakarta"

/**
 * Absen masuk dan pulang. Dengan [tempatBaru], orang yang sudah berpindah ke proyek yang belum dimasukkan manajemen
 * melaporkan tempatnya lalu absen di sana; tercatat setelah disetujui.
 */
@Composable
fun LayarAbsen(tempatBaru: Boolean = false) {
    val nav = LocalNav.current
    val b = beranda() ?: return
    val zona = b.site?.zonaWaktu ?: b.lokasiBaru.firstOrNull { it.hariIni }?.zonaWaktu
    // Dikunci saat dikirim: data hari ini langsung berubah setelahnya, padahal layar suksesnya masih terbuka.
    var terkirim by rememberSaveable { mutableStateOf<String?>(null) }
    val jenis = terkirim ?: when {
        b.absenHariIni.masuk == null -> "masuk"
        b.absenHariIni.pulang == null -> if (tempatBaru) "pindah" else "pulang"
        else -> null
    }
    if (jenis == null) {
        LayarGulir("Absen", kembali = nav::kembali) {
            Pesan("Absen hari ini sudah lengkap: masuk ${Waktu.jam(b.absenHariIni.masuk, zona)}, pulang ${Waktu.jam(b.absenHariIni.pulang, zona)}.", Nada.AMAN)
        }
        return
    }
    DenganIzin(
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
        if (jenis == "pindah") "Pindah lokasi" else "Absen $jenis",
        when {
            tempatBaru || b.site == null -> "Lokasi diambil sekali saat absen, jadi Anda tidak perlu menulis alamatnya."
            b.siteTugas.size > 1 -> "Lokasi diambil sekali saat absen untuk mengenali Anda sedang di proyek mana."
            else -> "Lokasi diambil sekali saat absen untuk memastikan Anda berada di area ${b.site.nama}."
        },
        onBatal = nav::kembali,
    ) { AlurAbsen(b.site, b.siteTugas, b.lokasiBaru, jenis, b.fitToWorkHariIni || !b.menyala("fit"), tempatBaru) { terkirim = jenis } }
}

@Composable
private fun AlurAbsen(siteAwal: Site?, siteTugas: List<Site>, lokasiBaru: List<LokasiBaru>, jenis: String, sudahFit: Boolean, tempatBaru: Boolean, onKirim: () -> Unit) {
    val w = LocalWadah.current
    val nav = LocalNav.current
    val ctx = LocalContext.current
    val cakupan = rememberCoroutineScope()
    val pengirim = rememberPengirim()

    var tahap by remember { mutableStateOf(Tahap.LOKASI) }
    var titik by remember { mutableStateOf<Titik?>(null) }
    // Proyek mengikuti lokasi: orang yang bertugas di beberapa tempat tidak perlu memilih.
    var siteTerpilih by remember { mutableStateOf(siteAwal) }
    // Null berarti orangnya belum memilih; hanya ditanyakan bila ia di luar semua area tugasnya.
    var pilihBaru by remember { mutableStateOf(siteAwal == null || tempatBaru) }
    var terlapor by remember { mutableStateOf<LokasiBaru?>(null) }
    var namaBaru by remember { mutableStateOf("") }
    var klienBaru by remember { mutableStateOf("") }
    var pekerjaanBaru by remember { mutableStateOf("") }
    var masalah by remember { mutableStateOf<String?>(null) }
    var mencari by remember { mutableStateOf(false) }
    var alasanLuar by remember { mutableStateOf("") }
    val apd = remember { mutableStateListOf<String>() }
    // Site lead dan project manager yang sedang di luar area (rapat, survei) tidak ditanya APD.
    var tanpaApd by remember { mutableStateOf(false) }
    val langkahWajah = if (tanpaApd) "Lihat lurus ke kamera" else "Langkah 2 dari 2"
    var percobaan by remember { mutableIntStateOf(0) }
    var skor by remember { mutableFloatStateOf(0f) }
    var cocok by remember { mutableStateOf(false) }
    var pindai by remember { mutableStateOf(false) }
    var jamKirim by remember { mutableLongStateOf(0L) }

    val dariSite = siteTerpilih?.let { st -> titik?.let { Lokasi.jarakM(it.lat, it.lng, st.lat, st.lng) } }
    val diSite = dariSite != null && dariSite <= siteTerpilih!!.radiusM
    val baru = !diSite && pilihBaru
    val profil = beranda()?.profil
    val bebas = profil?.bebasLokasi == true
    val manajer = profil?.peran?.any { it == "pm" || it == "direktur" } == true
    // Tempat baru digambar di peta seperti site biasa, dengan pusat di titik orangnya.
    val site = siteTerpilih?.takeIf { !baru } ?: Site(
        id = "", nama = terlapor?.nama ?: namaBaru.trim().ifBlank { "Lokasi Anda" }, lat = terlapor?.lat ?: titik?.lat ?: 0.0, lng = terlapor?.lng ?: titik?.lng ?: 0.0,
        radiusM = 200, zonaWaktu = terlapor?.zonaWaktu ?: siteAwal?.zonaWaktu ?: zonaHp(),
    )

    val idKirim = pengirim.idKlien
    if (idKirim != null) {
        val masukIso = beranda()?.absenHariIni?.masuk
        SuksesKiriman(
            idKirim,
            judul = Waktu.jamMs(jamKirim, site.zonaWaktu),
            keterangan = if (baru) "${if (jenis == "pindah") "Pindah lokasi" else "Absen $jenis"} terkirim\n${site.nama}, menunggu persetujuan" else "Absen $jenis tercatat\n${site.nama}",
            angka = true,
            onSelesai = { nav.keBeranda(); cakupan.launch { w.repo.segarkan() } },
            tombol = "Kembali ke Beranda",
            tautan = when {
                baru -> null
                jenis == "masuk" && !sudahFit -> "Isi fit to work" to { nav.keBeranda(); nav.buka("fit") }
                jenis == "masuk" -> "Isi laporan harian" to { nav.keBeranda(); nav.buka("laporan") }
                beranda()?.laporanHariIni == null -> "Isi laporan harian" to { nav.keBeranda(); nav.buka("laporan") }
                else -> null
            },
        ) { hasil ->
            if (jenis == "pulang" && masukIso != null) {
                val durasi = runCatching { Duration.between(OffsetDateTime.parse(masukIso), OffsetDateTime.now()).toMinutes() }.getOrNull()
                if (durasi != null) BarisHasil("Durasi kerja", "${durasi / 60} jam ${durasi % 60} menit")
            }
            hasil?.let { h ->
                h["jarakM"]?.jsonPrimitive?.content?.toDoubleOrNull()?.let { BarisHasil("Jarak dari titik pusat", jarakTeks(it)) }
                h["status"]?.jsonPrimitive?.content?.let { if (it == "menunggu") BarisHasil("Status", if (baru) "Tercatat setelah disetujui atasan" else if (bebas) "Menunggu konfirmasi project manager" else "Menunggu persetujuan site lead") }
                h["lemburJam"]?.jsonPrimitive?.content?.toDoubleOrNull()?.let { if (it > 0) BarisHasil("Lembur diajukan otomatis", "$it jam") }
            }
            if (!cocok) BarisHasil("Wajah", "Diteruskan ke HR untuk diperiksa")
        }
        return
    }

    fun ambilLokasi() {
        mencari = true
        masalah = null
        cakupan.launch {
            val t = Lokasi.ambil(ctx)
            mencari = false
            if (t == null) {
                masalah = "Lokasi tidak didapat. Pastikan GPS menyala lalu coba lagi."
                return@launch
            }
            val m: MasalahLokasi? = Lokasi.periksa(t, w.sesi)
            if (m != null) {
                masalah = m.pesan
                w.repo.antre(
                    "anomali_lokasi", "Catatan lokasi tidak wajar",
                    buildJsonObject {
                        siteTerpilih?.let { put("siteId", it.id) }; put("alasan", m.kode); put("lat", t.lat); put("lng", t.lng); put("akurasi", t.akurasi.toDouble())
                        put("detail", "Saat absen $jenis")
                    },
                )
                return@launch
            }
            w.sesi.simpanLokasiTerakhir(t.lat, t.lng, t.waktuMs)
            val st = siteAwal?.let { Lokasi.pilihSite(t.lat, t.lng, it, siteTugas, masuk = jenis != "pulang") }
            siteTerpilih = st
            terlapor = Lokasi.pilihLokasiBaru(t.lat, t.lng, lokasiBaru, pulang = jenis == "pulang")
            if (terlapor != null) pilihBaru = true
            titik = t
        }
    }

    LaunchedEffect(Unit) { ambilLokasi() }

    if (pindai) {
        val terdaftar = remember { w.sesi.wajahTersimpan().values }
        val kedip = remember { DeteksiKedip() }
        val bingkai = remember { intArrayOf(0) }
        val terbaik = remember { floatArrayOf(0f) }
        val tuntas = remember { booleanArrayOf(false) }
        PindaiWajah(
            judul = "Kedipkan mata sekali",
            petunjukAwal = langkahWajah,
            onBatal = { pindai = false; if (percobaan == 0) tahap = if (tanpaApd) Tahap.LOKASI else Tahap.APD },
        ) { f ->
            if (tuntas[0]) return@PindaiWajah "Memeriksa…"
            if (!kedip.selesai) {
                kedip.umpan(f.face)
                return@PindaiWajah if (kedip.selesai) "Lihat lurus ke kamera" else langkahWajah
            }
            if (!Wajah.lurus(f.face)) return@PindaiWajah "Lihat lurus ke kamera"
            terbaik[0] = maxOf(terbaik[0], Wajah.skor(f.vektor, terdaftar))
            bingkai[0]++
            if (terbaik[0] >= Wajah.AMBANG_COCOK || bingkai[0] >= 12) {
                tuntas[0] = true
                val s = terbaik[0]
                cakupan.launch {
                    percobaan++
                    skor = maxOf(skor, s)
                    if (s >= Wajah.AMBANG_COCOK) { cocok = true; pindai = false; tahap = Tahap.KONFIRMASI }
                    else { pindai = false; tahap = Tahap.WAJAH }
                }
            }
            "Memeriksa…"
        }
        return
    }

    val t = titik
    val jarak = t?.let { Lokasi.jarakM(it.lat, it.lng, site.lat, site.lng) }
    val luarArea = !baru && jarak != null && !diSite

    fun kirim() {
        val tt = titik ?: return
        jamKirim = w.sesi.waktuSekarang()
        onKirim()
        pengirim.kirim(
            "absen", if (jenis == "pindah") "Pindah ke ${site.nama}" else "Absen $jenis ${site.nama}",
            buildJsonObject {
                put("jenis", jenis)
                val lama = terlapor
                when {
                    !baru -> put("siteId", site.id)
                    lama != null -> put("lokasiBaruId", lama.id)
                    else -> put("lokasiBaru", buildJsonObject {
                        put("nama", namaBaru.trim()); put("pekerjaan", pekerjaanBaru.trim())
                        if (klienBaru.isNotBlank()) put("klien", klienBaru.trim())
                    })
                }
                put("lat", tt.lat)
                put("lng", tt.lng)
                put("akurasi", tt.akurasi.toDouble())
                put("waktuHp", Waktu.isoMs(System.currentTimeMillis()))
                put("offline", !adaJaringan(ctx))
                put("apd", JsonArray((if (tanpaApd) emptyList() else BUTIR_APD).map { a -> buildJsonObject { put("item", a); put("ok", a in apd) } }))
                put("wajahCocok", cocok)
                put("skorWajah", (skor * 1000).toInt() / 1000.0)
                put("percobaanWajah", percobaan.coerceIn(1, 10))
                if (luarArea && alasanLuar.isNotBlank()) put("alasanLuarArea", alasanLuar.trim())
            },
        )
    }
    // Wajah cocok → langsung kirim: niat absen sudah dikonfirmasi dengan menahan tombol di awal.
    LaunchedEffect(tahap) { if (tahap == Tahap.KONFIRMASI) kirim() }

    when (tahap) {
        Tahap.APD -> {
            LangkahApd(jenis, apd, onTutup = { tahap = Tahap.LOKASI }, onLanjut = { tahap = Tahap.WAJAH; pindai = percobaan == 0 })
            return
        }
        Tahap.WAJAH -> {
            LayarGulir("Cocokkan wajah", kembali = { tahap = if (tanpaApd) Tahap.LOKASI else Tahap.APD }, subjudul = if (tanpaApd) null else langkahWajah, bawah = {
                if (percobaan < Wajah.MAKS_PERCOBAAN) TombolUtama("Coba lagi", onClick = { pindai = true })
                else TombolUtama("Kirim absen, diperiksa HR", onClick = { tahap = Tahap.KONFIRMASI })
            }) {
                if (percobaan >= Wajah.MAKS_PERCOBAAN) Pesan("Wajah belum cocok setelah 3 kali. Absen tetap bisa dikirim dan HR akan memeriksanya.", Nada.WASPADA)
                else Pesan("Wajah belum cocok (percobaan $percobaan dari ${Wajah.MAKS_PERCOBAAN}). Pastikan cahaya cukup dan wajah tidak tertutup masker atau helm.", Nada.WASPADA)
            }
            return
        }
        Tahap.KONFIRMASI -> {
            LayarGulir("Mengirim absen", kembali = null) {
                TeksGalat(pengirim.galat)
                if (pengirim.galat != null) TombolUtama("Coba simpan lagi", onClick = { kirim() })
                else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Warna.Biru)
                    Text("Menyimpan absen…", style = MaterialTheme.typography.bodyMedium)
                }
            }
            return
        }
        Tahap.LOKASI -> Unit
    }

    val sekarang = jamServer()
    var tinggiLembar by remember { mutableIntStateOf(0) }
    val siap = t != null && when {
        baru -> terlapor?.let { jenis != "pindah" || !it.hariIni } ?: (namaBaru.trim().length >= 3 && pekerjaanBaru.trim().length >= 3)
        jenis == "pindah" -> false
        luarArea -> alasanLuar.trim().length >= 5
        else -> true
    }
    val kepadatan = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxSize().background(Color(0xFFEDF1F7)).imePadding()) {
        val sisaPeta = maxHeight - with(kepadatan) { tinggiLembar.toDp() } + 22.dp
        // Peta mengisi bagian atas; lembar putih di bawah selalu dalam jangkauan jempol.
        PetaAbsen(site, t?.let { it.lat to it.lng }, t?.akurasi, Modifier.fillMaxWidth().height(sisaPeta.coerceAtLeast(160.dp)), luar = luarArea)
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp)) {
            TombolBulat(Icons.AutoMirrored.Outlined.ArrowBack, "Kembali", nav::kembali, ukuranIkon = 22.dp, alas = true)
            Spacer(Modifier.weight(1f))
            TombolBulat(Icons.Outlined.MyLocation, "Ambil ulang lokasi", { if (!mencari) ambilLokasi() }, ukuranIkon = 22.dp, alas = true)
        }
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().heightIn(max = maxHeight - 120.dp).onSizeChanged { tinggiLembar = it.height }
                .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)).background(Color.White),
        ) {
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (jenis == "pindah") Text("Pindah lokasi", style = MaterialTheme.typography.titleLarge, color = Warna.Teks)
                else LangkahMasukPulang(jenis, beranda()?.absenHariIni?.masuk?.let { Waktu.jam(it, site.zonaWaktu) }, Modifier)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) { TeksGulir(Waktu.jamMs(sekarang, site.zonaWaktu), MaterialTheme.typography.displaySmall.copy(fontSize = 46.sp, lineHeight = 52.sp, letterSpacing = (-1.5).sp), Warna.Teks) }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(Waktu.hariIni(sekarang, site.zonaWaktu), style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar)
                        if (!baru) Text("Shift ${site.jamMasuk.replace(':', '.')} sampai ${site.jamPulang.replace(':', '.')}", style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar)
                    }
                }
                when {
                    masalah != null -> {
                        Pesan(masalah!!, Nada.BAHAYA, judul = "Lokasi belum didapat")
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            TombolKedua("Pengaturan GPS", onClick = { runCatching { ctx.startActivity(android.content.Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)) } }, modifier = Modifier.weight(1f))
                            TombolKedua("Coba lagi", onClick = { ambilLokasi() }, modifier = Modifier.weight(1f))
                        }
                    }
                    t == null || jarak == null -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Warna.Biru)
                        Text("Mencari lokasi Anda", style = MaterialTheme.typography.bodyMedium, color = Warna.TeksRedup)
                    }
                    baru -> FormTempatBaru(
                        terlapor, jenis, namaBaru, { namaBaru = it }, pekerjaanBaru, { pekerjaanBaru = it }, klienBaru, { klienBaru = it },
                        batal = if (siteAwal != null && !tempatBaru && terlapor == null) ({ pilihBaru = false }) else null,
                    )
                    luarArea -> {
                        Text("Anda ${jarakTeks(jarak)} dari ${site.nama}. Apa alasannya?", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, color = Warna.Teks)
                        DaftarPilih((if (jenis == "pulang") ALASAN_PULANG else ALASAN_MASUK).map { it to it }, alasanLuar, { alasanLuar = it })
                        Isian(alasanLuar, { alasanLuar = it }, "Atau tulis sendiri")
                        Text(
                            if (manajer) "Absen langsung tercatat." else if (bebas) "Absen tercatat, lalu dikonfirmasi project manager." else "Absen tercatat, lalu diperiksa site lead.",
                            style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar,
                        )
                        TombolKedua("Saya di tempat atau proyek baru", onClick = { pilihBaru = true })
                    }
                    jenis == "pindah" -> Pesan("Anda berada di area ${site.nama} yang sudah terdaftar, jadi tidak perlu dilaporkan.")
                    else -> Row {
                        Icon(Icons.Filled.CheckCircle, null, tint = Warna.Aman, modifier = Modifier.size(20.dp))
                        Column(Modifier.padding(start = 10.dp)) {
                            Text("Di dalam area ${site.nama}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Warna.Aman)
                            if (siteTugas.size > 1 && site.projectNama != null) Text("Proyek ${site.projectNama}", style = MaterialTheme.typography.bodyMedium, color = Warna.Teks)
                            Text("${jarakTeks(jarak)} dari titik pusat, akurasi GPS ${t.akurasi.toInt()} m", style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar)
                        }
                    }
                }
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp).navigationBarsPadding()) {
                val kurang = when {
                    siap || t == null || jenis == "pindah" && !baru -> null
                    baru -> if (terlapor == null) "Isi nama tempat dan pekerjaannya dulu" else null
                    luarArea -> "Pilih alasannya dulu"
                    else -> null
                }
                if (kurang != null) Text(kurang, style = MaterialTheme.typography.bodySmall, color = Warna.TeksRedup, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp))
                TombolTahan(if (jenis == "pindah") "Tahan untuk lapor pindah" else "Tahan untuk absen $jenis", aktif = siap, onSelesai = {
                    // Sudah di luar area saat pulang: alat pelindung tidak lagi dipakai, jadi tidak ditanyakan.
                    tanpaApd = luarArea && (bebas || jenis == "pulang")
                    if (tanpaApd) { tahap = Tahap.WAJAH; pindai = percobaan == 0 } else tahap = Tahap.APD
                })
            }
        }
    }
}

private val ALASAN_PULANG = listOf("Sudah di jalan pulang", "Ambil material", "Rapat di luar")
private val ALASAN_MASUK = listOf("Ambil material", "Rapat di luar", "Lokasi HP kurang tepat")

/** Dua isian singkat untuk tempat yang belum terdaftar. Titiknya sudah terisi dari HP. */
@Composable
private fun FormTempatBaru(
    terlapor: LokasiBaru?, jenis: String, nama: String, ubahNama: (String) -> Unit, pekerjaan: String, ubahPekerjaan: (String) -> Unit,
    klien: String, ubahKlien: (String) -> Unit, batal: (() -> Unit)?,
) {
    if (terlapor != null) {
        Pesan(
            if (jenis == "pindah" && terlapor.hariIni) "Tempat ini sudah Anda laporkan hari ini dan menunggu persetujuan atasan." else "Tempat ini sudah Anda laporkan. Absen tercatat setelah disetujui atasan.",
            Nada.INFO, judul = terlapor.nama,
        )
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Titik lokasinya sudah terisi. Absen tercatat setelah disetujui atasan.", style = MaterialTheme.typography.bodyMedium, color = Warna.TeksRedup)
        Isian(nama, { ubahNama(it.take(160)) }, "Nama tempat atau proyek", petunjuk = "Contoh: PT Maju Karawang")
        Isian(pekerjaan, { ubahPekerjaan(it.take(300)) }, "Mengerjakan apa", petunjuk = "Contoh: uji trafo 20 kV")
        Isian(klien, { ubahKlien(it.take(160)) }, "Klien, bila tahu")
        if (batal != null) TombolKedua("Bukan tempat baru", onClick = batal)
    }
}

private fun jarakTeks(m: Double): String = if (m >= 1000) "%.1f km".format(java.util.Locale("id", "ID"), m / 1000) else "${m.toInt()} m"

/** Penanda tahap hari ini: Masuk lalu Pulang. Bukan tombol; mengikuti jam absen yang tercatat. */
@Composable
private fun LangkahMasukPulang(jenis: String, jamMasuk: String?, modifier: Modifier) {
    Row(modifier.fillMaxWidth().clip(SudutTombol).background(Warna.Isi).padding(4.dp)) {
        listOf("masuk" to (if (jamMasuk != null) "Masuk $jamMasuk" else "Masuk"), "pulang" to "Pulang").forEach { (k, label) ->
            val aktif = k == jenis
            Box(
                Modifier.weight(1f).heightIn(min = 38.dp).then(if (aktif) Modifier.shadow(1.5.dp, RoundedCornerShape(9.dp)).background(Color.White, RoundedCornerShape(9.dp)) else Modifier),
                contentAlignment = Alignment.Center,
            ) { Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = if (aktif) FontWeight.SemiBold else FontWeight.Medium, color = if (aktif) Warna.Teks else Warna.TeksSamar) }
        }
    }
}

/** Langkah 1: APD. Semua butir wajib dicentang sebelum foto wajah. */
@Composable
private fun LangkahApd(jenis: String, apd: MutableList<String>, onTutup: () -> Unit, onLanjut: () -> Unit) {
    BackHandler(onBack = onTutup)
    val belum = BUTIR_APD.filter { it !in apd }
    LayarGulir(
        if (jenis == "masuk") "APD sudah lengkap?" else "APD masih lengkap?", kembali = onTutup, subjudul = "Centang yang sedang Anda pakai.",
        aksi = { Text("Langkah 1 dari 2", style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar, modifier = Modifier.padding(end = 8.dp)) },
        bawah = {
            if (belum.isNotEmpty()) Text(
                if (belum.size == 1) "${belum[0]} belum dicentang" else "${belum.size} alat belum dicentang",
                style = MaterialTheme.typography.bodySmall, color = Warna.TeksSamar, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth(),
            )
            TombolUtama("Lanjut ke foto wajah", aktif = belum.isEmpty(), onClick = onLanjut)
        },
    ) {
        GrupBaris { BUTIR_APD.forEach { a -> BarisCentang(a, a in apd, { c -> if (c) apd.add(a) else apd.remove(a) }) } }
    }
}
