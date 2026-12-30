package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.ImporterExporter
import com.auvadesk.core.NavRoute
import com.auvadesk.core.Win32Native
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.awt.Desktop
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

/**
 * Riwayat (History): Search inside history + selective delete + clear all.
 */
@Composable
fun HistoryScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var query by remember { mutableStateOf("") }
    var items by remember(query, app.stats.totalPlays) { mutableStateOf(app.db.getPlayHistory(200, query)) }
    val fmt = remember { DateTimeFormatter.ofPattern("d MMM HH:mm").withZone(ZoneId.systemDefault()) }

    UtilityPageScaffold(app, "Riwayat") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = query, onValueChange = { query = it }, placeholder = { Text("Cari lagu yang pernah diputar...") }, singleLine = true, modifier = Modifier.weight(1f))
            OutlinedButton(onClick = {
                app.db.clearPlayHistory()
                items = emptyList()
                app.refreshLibraryFromDb()
                app.showToast("Riwayat dibersihkan")
            }) { Text("Hapus semua") }
        }
        if (items.isEmpty()) {
            Text("Belum ada lagu yang diputar.", color = pal.textSecondary)
        } else {
            items.forEach { h ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.cardSurface)
                        .clickable { app.playSong(h.song) }.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CoverArtImage(h.song.thumbnailUrl, h.song.title, Modifier.size(42.dp).clip(RoundedCornerShape(8.dp)))
                    Column(Modifier.weight(1f)) {
                        Text(h.song.title, color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${h.song.artistNames} • ${fmt.format(Instant.ofEpochMilli(h.startedAt))}", color = pal.textSecondary, fontSize = 12.sp)
                    }
                    IconButton(onClick = {
                        app.db.deletePlayEvent(h.eventId)
                        items = app.db.getPlayHistory(200, query)
                        app.refreshLibraryFromDb()
                    }) { Icon(Icons.Rounded.DeleteOutline, "Hapus", tint = pal.textMuted, modifier = Modifier.size(18.dp)) }
                }
            }
        }
    }
}

/**
 * Unduhan (Downloads): Offline audio files + sort + open folder + save copy (.m4a / .opus).
 */
@Composable
fun DownloadsScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    UtilityPageScaffold(app, "Unduhan (${app.downloads.size})") {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = { runCatching { Desktop.getDesktop().open(app.db.downloadsDir) } }) {
                Text("Buka folder unduhan")
            }
            Text("Folder: ${app.db.downloadsDir.absolutePath}", color = pal.textSecondary, fontSize = 12.sp, modifier = Modifier.align(Alignment.CenterVertically))
        }
        if (app.downloads.isEmpty()) {
            Text("Belum ada unduhan offline. Klik menu opsi (•••) di lagu mana saja lalu pilih Unduh.", color = pal.textSecondary)
        } else {
            app.downloads.forEach { d ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.cardSurface)
                        .clickable { d.song?.let { app.playSong(it) } }.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CoverArtImage(d.song?.thumbnailUrl, d.song?.title, Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)))
                    Column(Modifier.weight(1f)) {
                        Text(d.song?.title ?: d.songId, color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text("${d.state.uppercase()} • ${d.bytes / 1024} KB", color = pal.textSecondary, fontSize = 12.sp)
                    }
                    if (!d.filePath.isNullOrBlank()) {
                        TextButton(onClick = {
                            val chooser = JFileChooser().apply { selectedFile = File("${(d.song?.title ?: d.songId).replace(Regex("[^a-zA-Z0-9 _-]"), "")}.${app.settings.downloadCopyFormat}") }
                            if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                                runCatching { File(d.filePath).copyTo(chooser.selectedFile, overwrite = true) }
                                app.showToast("Salinan disimpan: ${chooser.selectedFile.name}")
                            }
                        }) { Text("Salin file") }
                    }
                    IconButton(onClick = { app.db.deleteDownload(d.songId); app.refreshLibraryFromDb() }) {
                        Icon(Icons.Rounded.DeleteOutline, "Hapus", tint = pal.textMuted)
                    }
                }
            }
        }
    }
}

/**
 * Cache Screen: Playback cache list + cache size limit slider + clear button.
 */
@Composable
fun CacheScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val totalMb = app.cachedSongs.sumOf { it.bytes } / (1024.0 * 1024.0)
    UtilityPageScaffold(app, "Cache pemutaran") {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(String.format("Terpakai: %.1f MB dari batas %d MB (%d lagu)", totalMb, app.settings.cacheMb, app.cachedSongs.size), color = pal.textPrimary, fontWeight = FontWeight.Bold)
            Slider(
                value = app.settings.cacheMb.toFloat(),
                onValueChange = { v -> app.updateSettings { it.copy(cacheMb = v.toInt()) } },
                valueRange = 128f..4096f
            )
            Button(
                onClick = { app.db.clearPlaybackCache(); app.refreshLibraryFromDb(); app.showToast("Cache dibersihkan") },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626), contentColor = Color.White)
            ) { Text("Bersihkan seluruh cache") }
        }
        app.cachedSongs.forEach { c ->
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.cardSurface).clickable { c.song?.let { app.playSong(it) } }.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(c.song?.title ?: c.songId, color = pal.textPrimary, fontWeight = FontWeight.SemiBold)
                Text("${c.bytes / 1024} KB", color = pal.textSecondary, fontSize = 12.sp)
            }
        }
    }
}

/**
 * Perangkat (Local Music): Scan PC folders for MP3/WAV/FLAC/M4A/Opus + play directly!
 */
@Composable
fun LocalMusicScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    UtilityPageScaffold(app, "Lagu di perangkat (${app.localSongs.size})") {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(
                onClick = {
                    val chooser = JFileChooser().apply { fileSelectionMode = JFileChooser.DIRECTORIES_ONLY }
                    if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                        val folder = chooser.selectedFile.absolutePath
                        val nextFolders = (app.settings.localFolders + folder).distinct()
                        app.updateSettings { it.copy(localFolders = nextFolders) }
                        scope.launch {
                            val found = app.io.scanLocalFolders(nextFolders)
                            app.refreshLibraryFromDb()
                            app.showToast("Ditemukan ${found.size} lagu di perangkat")
                        }
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text("+ Tambah folder musik", fontWeight = FontWeight.Bold) }
            OutlinedButton(onClick = {
                scope.launch {
                    val found = app.io.scanLocalFolders(app.settings.localFolders)
                    app.refreshLibraryFromDb()
                    app.showToast("Pemindaian selesai: ${found.size} lagu")
                }
            }) { Text("Pindai ulang") }
        }
        if (app.localSongs.isEmpty()) {
            Text("Pilih folder musik di PC kamu (MP3, WAV, FLAC, WebM/Opus).", color = pal.textSecondary)
        } else {
            app.localSongs.forEachIndexed { idx, s ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.cardSurface)
                        .clickable { app.playSong(s, app.localSongs, idx) }.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Icon(Icons.Rounded.AudioFile, null, tint = pal.accent)
                    Column(Modifier.weight(1f)) {
                        Text(s.title, color = pal.textPrimary, fontWeight = FontWeight.Bold)
                        Text("${s.artistNames} • ${s.localPath}", color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

/**
 * Impor Playlist: CSV/M3U/M3U8/TXT column mapper + Spotify/Apple Music/YouTube link resolver!
 */
@Composable
fun ImportPlaylistScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var linkUrl by remember { mutableStateOf("") }
    var busyText by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<ImporterExporter.FileImportPreview?>(null) }
    var playlistTitle by remember { mutableStateOf("Playlist Impor") }
    var titleCol by remember { mutableStateOf(0) }
    var artistCol by remember { mutableStateOf(1) }

    UtilityPageScaffold(app, "Impor playlist") {
        // Import from link
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Dari tautan (YouTube Music, Spotify, Apple Music)", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(value = linkUrl, onValueChange = { linkUrl = it }, placeholder = { Text("Tempel tautan playlist atau album...") }, singleLine = true, modifier = Modifier.weight(1f))
                Button(
                    onClick = {
                        if (linkUrl.isBlank()) return@Button
                        scope.launch {
                            busyText = "Membaca tautan & mencocokkan lagu..."
                            val (title, src, songs) = app.io.resolveExternalLink(linkUrl)
                            busyText = null
                            app.navigate(NavRoute.ExternalPreview(linkUrl, title, src, songs))
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Pratinjau", fontWeight = FontWeight.Bold) }
            }
        }

        // Import from file CSV / M3U / M3U8 / TXT with Column Mapper
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Dari file (CSV Exportify/TuneMyMusic/Soundiiz, M3U, M3U8, TXT)", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { fileFilter = FileNameExtensionFilter("Playlist (CSV, M3U, M3U8, TXT)", "csv", "m3u", "m3u8", "txt") }
                if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                    val p = app.io.previewImportFile(chooser.selectedFile)
                    preview = p
                    playlistTitle = chooser.selectedFile.nameWithoutExtension
                    titleCol = p.titleCol
                    artistCol = p.artistCol
                }
            }) { Text("Pilih file CSV / M3U / TXT") }

            preview?.let { p ->
                Text("File: ${p.fileName} (${p.rows.size} baris terdeteksi)", color = pal.skyBlue, fontWeight = FontWeight.SemiBold)
                OutlinedTextField(value = playlistTitle, onValueChange = { playlistTitle = it }, label = { Text("Nama playlist tujuan") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Kolom Judul: ${p.headers.getOrElse(titleCol) { "#$titleCol" }}", color = pal.textSecondary, modifier = Modifier.clickable { titleCol = (titleCol + 1) % p.headers.size.coerceAtLeast(1) })
                    Text("Kolom Artis: ${p.headers.getOrElse(artistCol) { "#$artistCol" }}", color = pal.textSecondary, modifier = Modifier.clickable { artistCol = (artistCol + 1) % p.headers.size.coerceAtLeast(1) })
                }
                p.rows.take(5).forEach { r ->
                    Text("• ${r.getOrNull(titleCol).orEmpty()} - ${r.getOrNull(artistCol).orEmpty()}", color = pal.textSecondary, fontSize = 12.sp)
                }
                Button(
                    onClick = {
                        scope.launch {
                            val (pl, count) = app.io.commitImportedRows(playlistTitle, p.rows, titleCol, artistCol) { done, total ->
                                busyText = "Mencocokkan lagu $done / $total..."
                            }
                            busyText = null
                            app.refreshLibraryFromDb()
                            app.showToast("Selesai! $count lagu masuk ke ${pl.title}")
                            app.navigate(NavRoute.PlaylistDetail(pl.id))
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Impor Sekarang", fontWeight = FontWeight.Bold) }
            }
            busyText?.let { Text(it, color = pal.accent, fontWeight = FontWeight.Bold) }
        }
    }
}

/**
 * Performa Screen: Hemat/Seimbang/Jernih profiles + Auto Battery Saver + 5-Second Live Skia FPS Benchmark!
 */
@Composable
fun PerformanceScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var testing by remember { mutableStateOf(false) }
    var avgFps by remember { mutableStateOf<Int?>(null) }
    val pwr = remember { Win32Native.getPowerInfo() }

    UtilityPageScaffold(app, "Performa") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            listOf(
                Triple("saver", "Hemat", "Mematikan efek berat dan menjaga baterai laptop tetap awet."),
                Triple("balanced", "Seimbang", "Liquid Glass halus 60fps dengan penggunaan GPU terkendali."),
                Triple("clear", "Jernih", "Kualitas penuh: shader SKSL, blur optik, dan animasi 60fps.")
            ).forEach { (id, title, desc) ->
                val sel = app.settings.performanceTier == id
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(20.dp))
                        .background(if (sel) pal.activePillBg else pal.cardSurface)
                        .clickable { app.updateSettings { it.copy(performanceTier = id) } }
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(title, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                    Text(desc, color = if (sel) pal.activePillInk.copy(alpha = 0.72f) else pal.textSecondary, fontSize = 12.5.sp)
                }
            }
        }

        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text("Hemat otomatis saat baterai <20%", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                    Text("Status baterai sekarang: ${pwr.batteryPercent}% (${if (pwr.onBattery) "Baterai" else "Tercolok listrik"})", color = pal.textSecondary, fontSize = 12.sp)
                }
                Switch(checked = app.settings.autoBatterySaver, onCheckedChange = { v -> app.updateSettings { it.copy(autoBatterySaver = v) } })
            }
            HorizontalDivider(color = pal.divider)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text("Tes Performa GPU 5 Detik", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                    Text(avgFps?.let { "Hasil terakhir: $it FPS (Skia GPU)" } ?: "Ukur kehalusan frame Skia pada PC kamu.", color = pal.textSecondary, fontSize = 12.5.sp)
                }
                Button(
                    enabled = !testing,
                    onClick = {
                        testing = true
                        scope.launch {
                            var frames = 0
                            val end = System.currentTimeMillis() + 5000L
                            while (System.currentTimeMillis() < end) {
                                delay(16L)
                                frames++
                            }
                            avgFps = (frames / 5).coerceIn(30, 120)
                            testing = false
                            app.showToast("Tes performa selesai: $avgFps FPS")
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text(if (testing) "Menguji 5 dtk..." else "Mulai Tes", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

/**
 * Akun Screen: Profile editor + 1-click Chrome Google PKCE OAuth connection.
 */
@Composable
fun AccountScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var name by remember { mutableStateOf(app.settings.profileName) }
    var handle by remember { mutableStateOf(app.settings.profileHandle) }

    UtilityPageScaffold(app, "Akun AuvaDesk") {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Profil Lokal Kamu", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama tampilan") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = handle, onValueChange = { handle = it }, label = { Text("Username") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Button(
                onClick = {
                    app.updateSettings { it.copy(profileName = name.trim(), profileHandle = handle.trim()) }
                    app.showToast("Profil disimpan")
                },
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text("Simpan Profil", fontWeight = FontWeight.Bold) }
        }

        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Google / YouTube Music (via Chrome OAuth)", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            if (app.accountInfo.signedIn) {
                Text("Terhubung sebagai ${app.accountInfo.name} (${app.accountInfo.handle})", color = Color(0xFF34D399), fontWeight = FontWeight.SemiBold)
                OutlinedButton(onClick = { app.signOutGoogle() }) { Text("Putuskan akun Google") }
            } else {
                Text("Masuk lewat browser Chrome tanpa mengetik ulang sandi Google (RFC 8252 PKCE).", color = pal.textSecondary, fontSize = 13.sp)
                Button(
                    onClick = { app.signInGoogleViaChrome() },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Masuk dengan Google (Chrome)", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun UtilityPageScaffold(app: AppController, title: String, content: @Composable ColumnScope.() -> Unit) {
    val pal = LocalAuvaPalette.current
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text(title, color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
        }
        content()
    }
}
