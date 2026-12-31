package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.Win32Native
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.DynamicIslandVisualContent
import com.auvadesk.ui.components.MiniPlayerVisualContent
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaSwitchColors
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.awt.Desktop
import java.io.File
import java.net.URI
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

/**
 * Pengaturan Screen:
 *  - Left nav panel with keyword search across all 5 grouped sections
 *  - Right borderless group cards, live Dynamic Island & Pemutar Mini previews,
 *    translation API/language config, async Backup/Restore + Undo reloading settings,
 *    PC Diagnostics, Open-source Licenses, and GitHub Releases Updater with download link.
 */
@Composable
fun SettingsScreen(app: AppController, initialSection: String = "appearance") {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var section by remember(initialSection) { mutableStateOf(initialSection) }
    var search by remember { mutableStateOf("") }
    val s = app.settings

    data class NavEntry(
        val id: String,
        val label: String,
        val icon: ImageVector,
        val group: Int,
        val keywords: String,
        val externalRoute: NavRoute? = null
    )
    val navEntries = listOf(
        NavEntry("appearance", "Tampilan", Icons.Rounded.Contrast, 0, "tema gelap terang oled liquid glass blur skala layar santai panggung"),
        NavEntry("home", "Beranda", Icons.Rounded.Home, 0, "rak urutan reff chorus"),
        NavEntry("lyrics", "Lirik", Icons.Rounded.ChatBubbleOutline, 0, "romanisasi terjemahan translate gemini openai claude rata"),
        NavEntry("island", "Dynamic Island", Icons.Rounded.Dock, 0, "pil melayang skin posisi obs capture"),
        NavEntry("mini", "Pemutar mini", Icons.Rounded.PictureInPictureAlt, 0, "kartu ringkas sampul melayang"),
        NavEntry("playback", "Pemutaran", Icons.Rounded.PlayArrow, 1, "kualitas audio hifi autoplay acak antrean tidur headphone"),
        NavEntry("sound", "Suara", Icons.Rounded.GraphicEq, 1, "eq equalizer reverb bass 8d lofi pitch kecepatan output", NavRoute.Sound),
        NavEntry("perf", "Performa", Icons.Rounded.Bolt, 1, "hemat seimbang jernih baterai fps gpu", NavRoute.Performance),
        NavEntry("content", "Konten", Icons.Rounded.Language, 2, "negara bahasa eksplisit tangga lagu"),
        NavEntry("privacy", "Privasi dan riwayat", Icons.Rounded.Shield, 2, "riwayat putar pencarian hapus"),
        NavEntry("windows", "Jendela dan Windows", Icons.Rounded.DesktopWindows, 3, "tray startup media keys"),
        NavEntry("storage", "Penyimpanan", Icons.Rounded.Storage, 3, "sqlite database cache unduhan offline"),
        NavEntry("backup", "Cadangan", Icons.Rounded.CloudDone, 3, "backup restore pulihkan undo ekspor"),
        NavEntry("account", "Akun", Icons.Rounded.PersonOutline, 4, "profil google oauth chrome", NavRoute.Account),
        NavEntry("import", "Impor playlist", Icons.Rounded.FileUpload, 4, "csv m3u spotify apple youtube", NavRoute.ImportPlaylist),
        NavEntry("about", "Tentang", Icons.Rounded.Info, 4, "versi pembaruan update github lisensi diagnostik")
    )

    val filteredNav = remember(search) {
        val q = search.trim()
        if (q.isEmpty()) navEntries
        else navEntries.filter { it.label.contains(q, true) || it.keywords.contains(q, true) }
    }

    Row(
        modifier = Modifier
            .fillMaxSize()
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        horizontalArrangement = Arrangement.spacedBy(22.dp)
    ) {
        // ---- LEFT SETTINGS NAV PANEL ----
        Column(
            modifier = Modifier
                .width(236.dp)
                .fillMaxHeight()
                .clip(RoundedCornerShape(22.dp))
                .background(pal.cardSurface)
                .verticalScroll(rememberScrollState())
                .padding(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(bottom = 12.dp)) {
                Box(Modifier.size(30.dp).clip(CircleShape).background(pal.chipBg).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary, modifier = Modifier.size(18.dp))
                }
                Text("Pengaturan", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
            }

            Row(
                modifier = Modifier.fillMaxWidth().height(34.dp).clip(RoundedCornerShape(17.dp)).background(pal.chipBg).padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Search, null, tint = pal.textMuted, modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(6.dp))
                Box(Modifier.weight(1f)) {
                    if (search.isEmpty()) Text("Cari di pengaturan", color = pal.textMuted, fontSize = 12.sp)
                    BasicTextField(
                        value = search,
                        onValueChange = { search = it },
                        singleLine = true,
                        textStyle = TextStyle(color = pal.textPrimary, fontSize = 12.sp),
                        cursorBrush = SolidColor(pal.accent),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                }
            }
            Spacer(Modifier.height(10.dp))

            var prevGroup: Int? = null
            filteredNav.forEach { item ->
                if (prevGroup != null && item.group != prevGroup) {
                    HorizontalDivider(color = pal.divider, modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp))
                }
                prevGroup = item.group
                val sel = section == item.id
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (sel) pal.activePillBg else Color.Transparent)
                        .clickable {
                            if (item.externalRoute != null) app.navigate(item.externalRoute) else section = item.id
                        }
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(item.icon, item.label, tint = if (sel) pal.activePillInk else pal.textSecondary, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(item.label, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 13.sp, fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium, modifier = Modifier.weight(1f))
                    if (item.externalRoute != null) {
                        Icon(Icons.Rounded.ChevronRight, null, tint = pal.textMuted, modifier = Modifier.size(15.dp))
                    }
                }
            }
        }

        // ---- RIGHT SETTINGS CONTENT CARDS ----
        Column(
            modifier = Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            when (section) {
                "appearance" -> {
                    SettingsGroupCard {
                        SettingsSegmentedRow("Tema", listOf("dark" to "Gelap", "light" to "Terang", "black" to "Hitam OLED"), s.themeMode) { v -> app.updateSettings { it.copy(themeMode = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Efek air (Liquid Glass)", listOf("off" to "Mati", "soft" to "Halus", "strong" to "Kuat"), s.glassWaterMode) { v ->
                            app.updateSettings { it.copy(glassWaterMode = v, glassWaterRipple = v != "off") }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Liquid Glass & Pembiasan Lensa", "Efek kaca optik SKSL real-time", s.liquidGlass) { v -> app.updateSettings { it.copy(liquidGlass = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Warna dari sampul", "Latar mengikuti sampul lagu", s.followCoverColor) { v -> app.updateSettings { it.copy(followCoverColor = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Sampul bergerak", "Klip animasi halus di halaman lagu dan Layar Santai", s.movingCover) { v -> app.updateSettings { it.copy(movingCover = v) } }
                    }
                    SettingsGroupCard {
                        val scaleKey = listOf("0.9", "1.0", "1.08", "1.15").minByOrNull { kotlin.math.abs(it.toFloat() - s.displayScale) } ?: "1.0"
                        SettingsSegmentedRow("Ukuran tampilan", listOf("0.9" to "Kecil", "1.0" to "Normal", "1.08" to "Besar", "1.15" to "Lebih besar"), scaleKey) { v ->
                            app.updateSettings { it.copy(displayScale = v.toFloatOrNull() ?: 1.0f) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Teks tebal", "Memperjelas bobot huruf di seluruh antarmuka", s.boldText) { v -> app.updateSettings { it.copy(boldText = v) } }
                    }
                    SettingsGroupCard {
                        SettingsSegmentedRow("Halaman pembuka", listOf("home" to "Beranda", "search" to "Cari", "library" to "Pustaka", "social" to "Dengar Bersama"), s.startupPage) { v ->
                            app.updateSettings { it.copy(startupPage = v) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Mode Panggung", "Video, sampul 3D, dan lirik di layar penuh. Tekan P.", "Buka") { app.stageModeOpen = true }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Pintasan Keyboard", "Lihat semua pintasan kontrol cepat (?)", "Lihat") { app.shortcutModalOpen = true }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Layar Santai", listOf("0" to "Mati", "5" to "5 menit", "10" to "10 menit", "20" to "20 menit"), s.idleScreensaverMin.toString()) { v ->
                            app.updateSettings { it.copy(idleScreensaverMin = v.toIntOrNull() ?: 0) }
                        }
                    }
                }

                "home" -> {
                    SettingsGroupCard {
                        SettingsNavRow("Atur urutan & sembunyikan rak Beranda", "Susun tampilan rak favorit kamu di Beranda", "Atur rak") { app.navigate(NavRoute.AllShelves) }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Penanda Reff di bilah lagu", "Tampilkan titik bagian reff pada progress bar", s.chorusMarks) { v -> app.updateSettings { it.copy(chorusMarks = v) } }
                    }
                }

                "lyrics" -> {
                    SettingsGroupCard {
                        SettingsSegmentedRow("Perataan lirik", listOf("left" to "Kiri", "center" to "Tengah"), s.lyricsAlign) { v -> app.updateSettings { it.copy(lyricsAlign = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Ikuti baris yang dinyanyikan", "Gulir lirik otomatis mengikuti posisi lagu", s.lyricsFollowSung) { v -> app.updateSettings { it.copy(lyricsFollowSung = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Redupkan baris lain", "Fokus pada baris aktif", s.lyricsSoftOthers) { v -> app.updateSettings { it.copy(lyricsSoftOthers = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Romanisasi (8 aksara)", listOf("off" to "Mati", "under" to "Di bawah", "instead" to "Ganti baris"), s.romanizeMode) { v -> app.updateSettings { it.copy(romanizeMode = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Terjemahan lirik otomatis", "Terjemahkan lirik asing ke ${s.translationTargetLang.uppercase()}", s.translationEnabled) { v -> app.updateSettings { it.copy(translationEnabled = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Bahasa tujuan", listOf("id" to "Indonesia", "en" to "Inggris", "ja" to "Jepang", "ko" to "Korea", "zh" to "Mandarin"), s.translationTargetLang) { v ->
                            app.updateSettings { it.copy(translationTargetLang = v) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Penyedia terjemahan", listOf("free" to "Gratis", "gemini" to "Gemini", "openai" to "OpenAI", "anthropic" to "Claude", "xai" to "Grok"), s.translationProvider) { v ->
                            app.updateSettings { it.copy(translationProvider = v) }
                        }
                        if (s.translationProvider != "free") {
                            HorizontalDivider(color = pal.divider)
                            OutlinedTextField(
                                value = s.translationApiKey,
                                onValueChange = { k -> app.updateSettings { it.copy(translationApiKey = k) } },
                                label = { Text("API Key (${s.translationProvider})") },
                                singleLine = true,
                                colors = auvaTextFieldColors(pal),
                                modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                            )
                            OutlinedTextField(
                                value = s.translationModel,
                                onValueChange = { m -> app.updateSettings { it.copy(translationModel = m) } },
                                label = { Text("Model (opsional)") },
                                singleLine = true,
                                colors = auvaTextFieldColors(pal),
                                modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                            )
                        }
                    }
                }

                "island" -> {
                    val ic = s.islandConfig
                    SettingsGroupCard {
                        Text("Contoh Dynamic Island", color = pal.textSecondary, fontSize = 12.sp)
                        Box(Modifier.fillMaxWidth().height(72.dp), contentAlignment = Alignment.Center) {
                            DynamicIslandVisualContent(app = app, expanded = false, modifier = Modifier.width(290.dp).height(46.dp))
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Tampilkan Dynamic Island", "Pil melayang selalu di atas layar Windows", ic.enabled) { v -> app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(enabled = v)) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Skin", listOf("glass" to "Kaca", "black" to "Hitam", "cover" to "Sampul", "light" to "Terang"), ic.skin) { v ->
                            app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(skin = v)) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Posisi", listOf("left" to "Kiri", "center" to "Tengah", "right" to "Kanan"), ic.position) { v ->
                            app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(position = v)) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Buka saat", listOf("hover" to "Arahkan mouse", "click" to "Klik"), ic.openOn) { v ->
                            app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(openOn = v)) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Sembunyikan dari rekaman layar", "Pakai SetWindowDisplayAffinity (OBS/Zoom)", ic.hideFromCapture) { v ->
                            app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(hideFromCapture = v)) }
                        }
                    }
                }

                "mini" -> {
                    val mc = s.miniPlayerConfig
                    SettingsGroupCard {
                        Text("Contoh Pemutar mini", color = pal.textSecondary, fontSize = 12.sp)
                        Box(Modifier.fillMaxWidth().height(114.dp), contentAlignment = Alignment.Center) {
                            val previewMod = when (mc.shape) {
                                "pill" -> Modifier.width(300.dp).height(64.dp)
                                "cover" -> Modifier.size(110.dp)
                                else -> Modifier.width(320.dp).height(94.dp)
                            }
                            MiniPlayerVisualContent(app = app, onRestoreMain = {}, modifier = previewMod)
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Tampilkan Pemutar mini", "Kartu kontrol musik melayang terpisah", mc.enabled) { v -> app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(enabled = v)) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsSegmentedRow("Bentuk", listOf("card" to "Kartu", "compact" to "Ringkas", "pill" to "Pil", "cover" to "Sampul"), mc.shape) { v ->
                            app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(shape = v)) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Selalu di atas", "Tetap tampil di atas jendela lain", mc.alwaysOnTop) { v -> app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(alwaysOnTop = v)) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Kunci posisi jendela", "Cegah pemutar mini tergeser tanpa sengaja", mc.lockPosition) { v -> app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(lockPosition = v)) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Sembunyikan dari rekaman layar", "Tidak tertangkap OBS/Zoom/Screenshot", mc.hideFromCapture) { v -> app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(hideFromCapture = v)) } }
                    }
                }

                "playback" -> {
                    SettingsGroupCard {
                        SettingsSegmentedRow("Kualitas audio", listOf("saver" to "Hemat", "balanced" to "Normal", "clear" to "Jernih", "hifi" to "Tinggi"), s.audioQuality) { v ->
                            app.updateSettings { it.copy(audioQuality = v) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Lanjut otomatis", "Putar lagu serupa otomatis setelah antrean habis", s.autoplay) { v -> app.updateSettings { it.copy(autoplay = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Acak pintar", "Hindari artis yang sama berurutan saat acak", s.smartShuffle) { v -> app.updateSettings { it.copy(smartShuffle = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Pulihkan antrean terakhir", "Lanjutkan antrean saat AuvaDesk dibuka kembali", s.restoreQueue) { v -> app.updateSettings { it.copy(restoreQueue = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Jeda saat headphone dicabut", "Otomatis berhenti jika audio keluar berganti", s.pauseOnHeadphoneUnplug) { v -> app.updateSettings { it.copy(pauseOnHeadphoneUnplug = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Timer Tidur & Jam Tidur", "Atur jadwal berhenti otomatis setiap malam", "Atur") { app.sleepTimerModalOpen = true }
                    }
                }

                "content" -> {
                    SettingsGroupCard {
                        SettingsSegmentedRow("Negara konten & tangga lagu", listOf("ID" to "Indonesia", "US" to "AS", "JP" to "Jepang", "KR" to "Korea", "GB" to "Inggris", "ZZ" to "Global"), s.contentCountry) { v ->
                            app.updateSettings { it.copy(contentCountry = v) }
                            app.loadHomeFeed(force = true)
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Sembunyikan konten eksplisit", "Filter lagu bertanda eksplisit", s.hideExplicit) { v -> app.updateSettings { it.copy(hideExplicit = v) } }
                    }
                }

                "privacy" -> {
                    SettingsGroupCard {
                        SettingsToggleRow("Simpan riwayat putar", "Digunakan untuk Statistik, Streak, dan Kilas balik", s.saveHistory) { v -> app.updateSettings { it.copy(saveHistory = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Simpan riwayat pencarian", "Tampilkan pencarian terakhir di Cari", s.saveSearches) { v -> app.updateSettings { it.copy(saveSearches = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Hapus riwayat pencarian", "Bersihkan semua kata kunci tersimpan", "Hapus") {
                            app.db.clearSearches(); app.refreshLibraryFromDb(); app.showToast("Riwayat pencarian dihapus")
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Hapus semua riwayat putar", "Kosongkan seluruh log pemutaran", "Hapus") {
                            app.db.clearPlayHistory(); app.refreshLibraryFromDb(); app.showToast("Riwayat putar dihapus")
                        }
                    }
                }

                "windows" -> {
                    SettingsGroupCard {
                        SettingsToggleRow("Tetap putar di System Tray saat ditutup", "Aplikasi tidak berhenti ketika jendela ditutup", s.closeToTray) { v -> app.updateSettings { it.copy(closeToTray = v) } }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Buka saat Windows dimulai", "Daftar otomatis di HKCU Startup Windows", s.startWithWindows) { v ->
                            Win32Native.setStartWithWindows(v)
                            app.updateSettings { it.copy(startWithWindows = v) }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Global Media Keys", "Kontrol putar/jeda lewat tombol keyboard media", s.globalMediaKeys) { v -> app.updateSettings { it.copy(globalMediaKeys = v) } }
                    }
                }

                "storage" -> {
                    val dbKb = app.db.getDbSizeBytes() / 1024L
                    val cacheMb = app.cachedSongs.sumOf { it.bytes } / (1024L * 1024L)
                    SettingsGroupCard {
                        SettingsNavRow("Database AuvaDesk (SQLite)", "${app.db.dbFile.absolutePath} ($dbKb KB)", "Aman ✓") {}
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Cache lagu diputar", "${app.cachedSongs.size} lagu ($cacheMb MB / batas ${s.cacheMb} MB)", "Kelola") { app.navigate(NavRoute.Cache) }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Unduhan offline", "${app.downloads.size} lagu di ${app.db.downloadsDir.name}", "Buka") { app.navigate(NavRoute.Downloads) }
                        HorizontalDivider(color = pal.divider)
                        SettingsToggleRow("Unduh otomatis lagu yang disukai", "Otomatis simpan ke PC setiap kamu menekan Suka", s.autoDownloadLiked) { v -> app.updateSettings { it.copy(autoDownloadLiked = v) } }
                    }
                }

                "backup" -> {
                    SettingsGroupCard {
                        SettingsNavRow("Simpan cadangan (.auvadesk)", "Ekspor lagu disukai, playlist, dan pengaturan", "Simpan") {
                            val chooser = JFileChooser().apply { selectedFile = File("AuvaDesk-Backup.auvadesk") }
                            if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                                val target = chooser.selectedFile
                                scope.launch {
                                    val msg = withContext(Dispatchers.IO) { runCatching { app.io.exportBackup(target) }.getOrElse { "Gagal ekspor cadangan" } }
                                    app.showToast(msg)
                                }
                            }
                        }
                        HorizontalDivider(color = pal.divider)
                        SettingsNavRow("Pulihkan cadangan (.auvadesk)", "Impor data dari file cadangan sebelumnya", "Pilih file") {
                            val chooser = JFileChooser().apply { fileFilter = FileNameExtensionFilter("Cadangan AuvaDesk", "auvadesk", "json") }
                            if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                                val src = chooser.selectedFile
                                scope.launch {
                                    val msg = withContext(Dispatchers.IO) { runCatching { app.io.restoreBackup(src) }.getOrElse { "Gagal memulihkan cadangan" } }
                                    app.reloadSettingsFromDb()
                                    app.refreshLibraryFromDb()
                                    app.showToast(msg)
                                }
                            }
                        }
                        if (app.io.canUndoRestore()) {
                            HorizontalDivider(color = pal.divider)
                            SettingsNavRow("Kembalikan data sebelum pemulihan terakhir", "Batalkan proses restore terakhir (Undo)", "Undo") {
                                scope.launch {
                                    val msg = withContext(Dispatchers.IO) { runCatching { app.io.undoLastRestore() }.getOrElse { "Gagal membatalkan restore" } }
                                    app.reloadSettingsFromDb()
                                    app.refreshLibraryFromDb()
                                    app.showToast(msg)
                                }
                            }
                        }
                    }
                }

                "about" -> {
                    SettingsGroupCard {
                        Text("AuvaDesk v3.0.0 untuk Windows", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                        Text("Karya Arrasyd Nanda Fairuz (ZyuuDev) • Kotlin + Compose Multiplatform Desktop + Skia GPU", color = pal.textSecondary, fontSize = 13.sp)
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        app.showToast("Memeriksa pembaruan di GitHub ZyuuDev/AuvaDesk...")
                                        app.updateState = app.io.checkGitHubUpdate()
                                        app.showToast(
                                            when (app.updateState.status) {
                                                "available" -> "Versi baru tersedia: v${app.updateState.latestVersion}!"
                                                "not-available" -> "AuvaDesk sudah versi terbaru (v3.0.0)"
                                                else -> "Gagal memeriksa pembaruan"
                                            }
                                        )
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                            ) { Text("Periksa Pembaruan", fontWeight = FontWeight.Bold) }
                            val dlUrl = app.updateState.downloadUrl
                            if (app.updateState.status == "available" && !dlUrl.isNullOrBlank()) {
                                OutlinedButton(onClick = {
                                    runCatching { Desktop.getDesktop().browse(URI(dlUrl)) }
                                }) { Text("Unduh v${app.updateState.latestVersion}") }
                            }
                        }
                        HorizontalDivider(color = pal.divider, modifier = Modifier.padding(vertical = 8.dp))
                        Text("Diagnostik PC", color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(Win32Native.getDiagnosticInfo(), color = pal.textSecondary, fontSize = 12.sp, lineHeight = 18.sp)
                        HorizontalDivider(color = pal.divider, modifier = Modifier.padding(vertical = 8.dp))
                        Text("Lisensi Open Source", color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(
                            "• Kotlin & Compose Multiplatform Desktop (Apache-2.0)\n• Skiko / Skia Graphics Engine (BSD-3-Clause)\n• Concentus Pure-JVM Opus Codec (BSD-3-Clause)\n• JAAD Pure-JVM AAC Decoder (Public Domain)\n• OkHttp & Okio (Apache-2.0)\n• JNA (Apache-2.0 / LGPL-2.1)\n• SQLite-JDBC (Apache-2.0)",
                            color = pal.textSecondary, fontSize = 12.sp, lineHeight = 19.sp
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsGroupCard(content: @Composable ColumnScope.() -> Unit) {
    val pal = LocalAuvaPalette.current
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content
    )
}

@Composable
private fun SettingsToggleRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val pal = LocalAuvaPalette.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = pal.textSecondary, fontSize = 12.sp)
        }
        Switch(checked = checked, onCheckedChange = onChange, colors = auvaSwitchColors(pal))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SettingsSegmentedRow(title: String, options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    val pal = LocalAuvaPalette.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        Text(title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(end = 12.dp))
        FlowRow(
            modifier = Modifier.clip(RoundedCornerShape(16.dp)).background(pal.chipBg).padding(3.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            options.forEach { (id, lbl) ->
                val sel = selected == id
                Box(
                    Modifier.clip(RoundedCornerShape(13.dp))
                        .background(if (sel) pal.activePillBg else Color.Transparent)
                        .clickable { onSelect(id) }
                        .padding(horizontal = 11.dp, vertical = 6.dp)
                ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
    }
}

@Composable
private fun SettingsNavRow(title: String, subtitle: String, actionLabel: String, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = pal.textSecondary, fontSize = 12.sp)
        }
        Text("$actionLabel >", color = pal.textSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    }
}
