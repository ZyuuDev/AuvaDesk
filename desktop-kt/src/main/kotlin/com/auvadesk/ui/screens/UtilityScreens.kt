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
import com.auvadesk.core.PlayHistoryItem
import com.auvadesk.core.Win32Native
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaSwitchColors
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.awt.Desktop
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

/**
 * Riwayat (History): Async debounced search inside history + selective delete + clear all.
 */
@Composable
fun HistoryScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<PlayHistoryItem>>(emptyList()) }
    var reloadKey by remember { mutableStateOf(0) }
    val fmt = remember { DateTimeFormatter.ofPattern("d MMM HH:mm").withZone(ZoneId.systemDefault()) }

    LaunchedEffect(query, app.stats.totalPlays, reloadKey) {
        if (query.isNotEmpty()) delay(180L)
        items = withContext(Dispatchers.IO) { runCatching { app.db.getPlayHistory(200, query) }.getOrDefault(emptyList()) }
    }

    UtilityPageScaffold(app, "Riwayat") {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Cari lagu yang pernah diputar...") },
                singleLine = true,
                colors = auvaTextFieldColors(pal),
                modifier = Modifier.weight(1f).trackTextInputFocus(app)
            )
            OutlinedButton(onClick = {
                scope.launch {
                    withContext(Dispatchers.IO) { app.db.clearPlayHistory() }
                    items = emptyList()
                    app.refreshLibraryFromDb()
                    app.showToast("Riwayat dibersihkan")
                }
            }) { Text("Hapus semua") }
        }
        if (items.isEmpty()) {
            Text(
                if (query.isBlank()) "Belum ada lagu yang diputar." else "Tidak ada riwayat cocok dengan \"$query\".",
                color = pal.textSecondary
            )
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
                        scope.launch {
                            withContext(Dispatchers.IO) { app.db.deletePlayEvent(h.eventId) }
                            reloadKey++
                            app.refreshLibraryFromDb()
                        }
                    }) { Icon(Icons.Rounded.DeleteOutline, "Hapus", tint = pal.textMuted, modifier = Modifier.size(18.dp)) }
                }
            }
        }
    }
}

/**
 * Unduhan (Downloads): Offline audio files + sort + live progress bar + open folder + async save copy preserving true extension.
 */
@Composable
fun DownloadsScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var sortBy by remember { mutableStateOf("newest") }

    val sortedDownloads = remember(app.downloads, sortBy) {
        when (sortBy) {
            "title" -> app.downloads.sortedBy { (it.song?.title ?: it.songId).lowercase() }
            "size" -> app.downloads.sortedByDescending { it.bytes }
            else -> app.downloads.sortedByDescending { it.createdAt }
        }
    }

    UtilityPageScaffold(app, "Unduhan (${app.downloads.size})") {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedButton(onClick = { runCatching { Desktop.getDesktop().open(app.db.downloadsDir) } }) {
                Text("Buka folder unduhan")
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("newest" to "Terbaru", "title" to "Judul", "size" to "Ukuran").forEach { (id, lbl) ->
                    val sel = sortBy == id
                    Box(
                        Modifier.clip(RoundedCornerShape(12.dp))
                            .background(if (sel) pal.activePillBg else pal.cardSurface)
                            .clickable { sortBy = id }
                            .padding(horizontal = 10.dp, vertical = 5.dp)
                    ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
            Spacer(Modifier.weight(1f))
            Text(app.db.downloadsDir.absolutePath, color = pal.textMuted, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (sortedDownloads.isEmpty()) {
            Text("Belum ada unduhan offline. Klik menu opsi (•••) di lagu mana saja lalu pilih Unduh.", color = pal.textSecondary)
        } else {
            sortedDownloads.forEach { d ->
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.cardSurface)
                        .clickable { d.song?.let { app.playSong(it) } }.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        CoverArtImage(d.song?.thumbnailUrl, d.song?.title, Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)))
                        Column(Modifier.weight(1f)) {
                            Text(d.song?.title ?: d.songId, color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "${d.state.uppercase()} • ${d.bytes / 1024} KB${if (d.totalBytes > 0) " / ${d.totalBytes / 1024} KB" else ""}",
                                color = pal.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                        if (!d.filePath.isNullOrBlank() && d.state == "done") {
                            TextButton(onClick = {
                                val srcFile = File(d.filePath)
                                val realExt = srcFile.extension.ifBlank { "m4a" }
                                val safeBase = (d.song?.title ?: d.songId).replace(Regex("[^a-zA-Z0-9 _-]"), "").ifBlank { d.songId }
                                val chooser = JFileChooser().apply { selectedFile = File("$safeBase.$realExt") }
                                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                                    val dst = chooser.selectedFile
                                    scope.launch {
                                        val ok = withContext(Dispatchers.IO) { runCatching { srcFile.copyTo(dst, overwrite = true); true }.getOrDefault(false) }
                                        app.showToast(if (ok) "Salinan disimpan: ${dst.name}" else "Gagal menyalin file")
                                    }
                                }
                            }) { Text("Salin file") }
                        }
                        IconButton(onClick = { app.db.deleteDownload(d.songId); app.refreshLibraryFromDb() }) {
                            Icon(Icons.Rounded.DeleteOutline, "Hapus", tint = pal.textMuted)
                        }
                    }
                    if (d.state == "downloading") {
                        val prog = if (d.totalBytes > 0L) (d.bytes.toFloat() / d.totalBytes.toFloat()).coerceIn(0f, 1f) else 0.25f
                        LinearProgressIndicator(progress = { prog }, modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)), color = pal.accent)
                    }
                }
            }
        }
    }
}

/**
 * Cache Screen: Playback cache list with per-song delete + cache limit slider & enforce.
 */
@Composable
fun CacheScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    val totalMb = app.cachedSongs.sumOf { it.bytes } / (1024.0 * 1024.0)
    UtilityPageScaffold(app, "Cache pemutaran") {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(String.format("Terpakai: %.1f MB dari batas %d MB (%d lagu)", totalMb, app.settings.cacheMb, app.cachedSongs.size), color = pal.textPrimary, fontWeight = FontWeight.Bold)
            Slider(
                value = app.settings.cacheMb.toFloat(),
                onValueChange = { v -> app.updateSettings { it.copy(cacheMb = v.toInt()) } },
                valueRange = 128f..4096f
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = {
                    scope.launch {
                        withContext(Dispatchers.IO) { app.db.enforceCacheLimit(app.settings.cacheMb) }
                        app.refreshLibraryFromDb()
                        app.showToast("Batas cache diterapkan (${app.settings.cacheMb} MB)")
                    }
                }) { Text("Terapkan batas sekarang") }
                Button(
                    onClick = { app.db.clearPlaybackCache(); app.refreshLibraryFromDb(); app.showToast("Cache dibersihkan") },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626), contentColor = Color.White)
                ) { Text("Bersihkan seluruh cache") }
            }
        }
        if (app.cachedSongs.isEmpty()) {
            Text("Belum ada lagu di cache pemutaran.", color = pal.textSecondary)
        } else {
            app.cachedSongs.forEach { c ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.cardSurface)
                        .clickable { c.song?.let { app.playSong(it) } }.padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(c.song?.title ?: c.songId, color = pal.textPrimary, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${c.bytes / 1024} KB", color = pal.textSecondary, fontSize = 12.sp)
                    }
                    IconButton(onClick = {
                        app.db.deleteCachedSong(c.songId)
                        app.refreshLibraryFromDb()
                    }, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Rounded.DeleteOutline, "Hapus cache", tint = pal.textMuted, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}

/**
 * Perangkat (Local Music): Manage PC folders with removable chips + async scan + Play All!
 */
@Composable
fun LocalMusicScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var scanning by remember { mutableStateOf(false) }

    fun rescan(folders: List<String>) {
        scanning = true
        scope.launch {
            val found = app.io.scanLocalFolders(folders)
            app.refreshLibraryFromDb()
            scanning = false
            app.showToast("Pemindaian selesai: ${found.size} lagu")
        }
    }

    UtilityPageScaffold(app, "Lagu di perangkat (${app.localSongs.size})") {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(
                enabled = !scanning,
                onClick = {
                    val chooser = JFileChooser().apply { fileSelectionMode = JFileChooser.DIRECTORIES_ONLY }
                    if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                        val folder = chooser.selectedFile.absolutePath
                        val nextFolders = (app.settings.localFolders + folder).distinct()
                        app.updateSettings { it.copy(localFolders = nextFolders) }
                        rescan(nextFolders)
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text("+ Tambah folder musik", fontWeight = FontWeight.Bold) }
            OutlinedButton(enabled = !scanning, onClick = { rescan(app.settings.localFolders) }) {
                Text(if (scanning) "Memindai..." else "Pindai ulang")
            }
            if (app.localSongs.isNotEmpty()) {
                OutlinedButton(onClick = { app.playQueue(app.localSongs, 0) }) { Text("Putar Semua") }
            }
        }

        if (app.settings.localFolders.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Folder terpantau (${app.settings.localFolders.size})", color = pal.textSecondary, fontSize = 12.sp)
                app.settings.localFolders.forEach { folder ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(pal.subtleBg).padding(horizontal = 12.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.Folder, null, tint = pal.accent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(folder, color = pal.textPrimary, fontSize = 12.5.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        IconButton(
                            enabled = !scanning,
                            onClick = {
                                val next = app.settings.localFolders - folder
                                app.updateSettings { it.copy(localFolders = next) }
                                rescan(next)
                            },
                            modifier = Modifier.size(26.dp)
                        ) { Icon(Icons.Rounded.Close, "Hapus folder", tint = pal.textMuted, modifier = Modifier.size(15.dp)) }
                    }
                }
            }
        }

        if (app.localSongs.isEmpty()) {
            Text("Pilih folder musik di PC kamu (MP3, WAV, FLAC, M4A, WebM/Opus).", color = pal.textSecondary)
        } else {
            app.localSongs.forEachIndexed { idx, s ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.cardSurface)
                        .clickable { app.playSong(s, app.localSongs, idx) }.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Icon(Icons.Rounded.AudioFile, null, tint = pal.accent)
                    Column(Modifier.weight(1f)) {
                        Text(s.title, color = pal.textPrimary, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${s.artistNames} • ${s.localPath}", color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    s.durationSec?.let { d -> Text(app.formatDuration(d.toDouble()), color = pal.textMuted, fontSize = 12.sp) }
                }
            }
        }
    }
}

/**
 * Impor Playlist: RFC 4180 CSV/M3U/M3U8/TXT column mapper + Spotify/Apple Music/YouTube link resolver.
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
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Dari tautan (YouTube Music, Spotify, Apple Music)", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = linkUrl,
                    onValueChange = { linkUrl = it },
                    placeholder = { Text("Tempel tautan playlist atau album...") },
                    singleLine = true,
                    colors = auvaTextFieldColors(pal),
                    modifier = Modifier.weight(1f).trackTextInputFocus(app)
                )
                Button(
                    enabled = busyText == null && linkUrl.isNotBlank(),
                    onClick = {
                        scope.launch {
                            busyText = "Membaca tautan & mencocokkan lagu..."
                            val res = runCatching { app.io.resolveExternalLink(linkUrl) }
                            busyText = null
                            res.onSuccess { (title, src, songs) ->
                                if (songs.isEmpty()) app.showToast("Tidak ada lagu ditemukan dari tautan tersebut")
                                else app.navigate(NavRoute.ExternalPreview(linkUrl, title, src, songs))
                            }.onFailure {
                                app.showToast("Gagal membaca tautan: ${it.message ?: "periksa format URL"}")
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Pratinjau", fontWeight = FontWeight.Bold) }
            }
        }

        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Dari file (CSV Exportify/TuneMyMusic/Soundiiz, M3U, M3U8, TXT)", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            OutlinedButton(enabled = busyText == null, onClick = {
                val chooser = JFileChooser().apply { fileFilter = FileNameExtensionFilter("Playlist (CSV, M3U, M3U8, TXT)", "csv", "m3u", "m3u8", "txt") }
                if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                    runCatching { app.io.previewImportFile(chooser.selectedFile) }.onSuccess { p ->
                        preview = p
                        playlistTitle = chooser.selectedFile.nameWithoutExtension
                        titleCol = p.titleCol
                        artistCol = p.artistCol
                    }.onFailure {
                        app.showToast("Gagal membaca file: ${it.message ?: "format tidak didukung"}")
                    }
                }
            }) { Text("Pilih file CSV / M3U / TXT") }

            preview?.let { p ->
                Text("File: ${p.fileName} (${p.rows.size} baris terdeteksi)", color = pal.skyBlue, fontWeight = FontWeight.SemiBold)
                OutlinedTextField(
                    value = playlistTitle,
                    onValueChange = { playlistTitle = it },
                    label = { Text("Nama playlist tujuan") },
                    singleLine = true,
                    colors = auvaTextFieldColors(pal),
                    modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier.clip(RoundedCornerShape(10.dp)).background(pal.chipBg)
                            .clickable { titleCol = (titleCol + 1) % p.headers.size.coerceAtLeast(1) }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text("Kolom Judul: ${p.headers.getOrElse(titleCol) { "#$titleCol" }} ↻", color = pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                    Box(
                        Modifier.clip(RoundedCornerShape(10.dp)).background(pal.chipBg)
                            .clickable { artistCol = (artistCol + 1) % p.headers.size.coerceAtLeast(1) }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text("Kolom Artis: ${p.headers.getOrElse(artistCol) { "#$artistCol" }} ↻", color = pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                }
                p.rows.take(5).forEach { r ->
                    Text("• ${r.getOrNull(titleCol).orEmpty()} - ${r.getOrNull(artistCol).orEmpty()}", color = pal.textSecondary, fontSize = 12.sp)
                }
                Button(
                    enabled = busyText == null,
                    onClick = {
                        scope.launch {
                            val res = runCatching {
                                app.io.commitImportedRows(playlistTitle, p.rows, titleCol, artistCol) { done, total ->
                                    busyText = "Mencocokkan lagu $done / $total..."
                                }
                            }
                            busyText = null
                            res.onSuccess { (pl, count) ->
                                app.refreshLibraryFromDb()
                                app.showToast("Selesai! $count lagu masuk ke ${pl.title}")
                                app.navigate(NavRoute.PlaylistDetail(pl.id))
                            }.onFailure {
                                app.showToast("Impor gagal: ${it.message ?: "kesalahan"}")
                            }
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
 * Performa Screen: Hemat/Seimbang/Jernih profiles + live battery status + REAL 5-second Skia VSync GPU FPS Benchmark!
 */
@Composable
fun PerformanceScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var testing by remember { mutableStateOf(false) }
    var testProgress by remember { mutableFloatStateOf(0f) }
    var avgFps by remember { mutableStateOf<Double?>(null) }
    var pwr by remember { mutableStateOf(Win32Native.getPowerInfo()) }

    LaunchedEffect(Unit) {
        while (true) {
            delay(10_000L)
            pwr = withContext(Dispatchers.IO) { Win32Native.getPowerInfo() }
        }
    }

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
                Switch(
                    checked = app.settings.autoBatterySaver,
                    onCheckedChange = { v -> app.updateSettings { it.copy(autoBatterySaver = v) } },
                    colors = auvaSwitchColors(pal)
                )
            }
            HorizontalDivider(color = pal.divider)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Tes Performa GPU 5 Detik (VSync Nyata)", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                    Text(
                        avgFps?.let { String.format("Hasil terakhir: %.1f FPS (Skia GPU)", it) }
                            ?: "Mengukur frame rate VSync Skia nyata pada layar PC kamu.",
                        color = pal.textSecondary,
                        fontSize = 12.5.sp
                    )
                }
                Button(
                    enabled = !testing,
                    onClick = {
                        testing = true
                        testProgress = 0f
                        scope.launch {
                            var frames = 0
                            val durationNs = 5_000_000_000L
                            val startNs = System.nanoTime()
                            while (true) {
                                var elapsedNs = 0L
                                withFrameNanos { now ->
                                    frames++
                                    elapsedNs = now - startNs
                                    testProgress = (elapsedNs.toFloat() / durationNs.toFloat()).coerceIn(0f, 1f)
                                }
                                if (elapsedNs >= durationNs) break
                            }
                            val elapsedSec = ((System.nanoTime() - startNs) / 1_000_000_000.0).coerceAtLeast(0.1)
                            val measured = frames / elapsedSec
                            avgFps = measured
                            testing = false
                            testProgress = 0f
                            app.showToast(String.format("Tes GPU selesai: %.1f FPS", measured))
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text(if (testing) "Menguji 5 dtk..." else "Mulai Tes", fontWeight = FontWeight.Bold) }
            }
            if (testing) {
                LinearProgressIndicator(
                    progress = { testProgress },
                    modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(3.dp)),
                    color = pal.accent
                )
            }
        }
    }
}

/**
 * Akun Screen: Profile editor + 1-click Chrome Google PKCE OAuth with config status & cancel support.
 */
@Composable
fun AccountScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var name by remember(app.settings.profileName) { mutableStateOf(app.settings.profileName) }
    var handle by remember(app.settings.profileHandle) { mutableStateOf(app.settings.profileHandle) }
    var signingIn by remember { mutableStateOf(false) }

    LaunchedEffect(app.accountInfo.signedIn) {
        if (app.accountInfo.signedIn) signingIn = false
    }

    UtilityPageScaffold(app, "Akun AuvaDesk") {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Profil Lokal Kamu", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Nama tampilan") },
                singleLine = true,
                colors = auvaTextFieldColors(pal),
                modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
            )
            OutlinedTextField(
                value = handle,
                onValueChange = { handle = it },
                label = { Text("Username") },
                singleLine = true,
                colors = auvaTextFieldColors(pal),
                modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
            )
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
                if (!app.accountInfo.oauthConfigured) {
                    Text(
                        "Kredensial OAuth belum dikonfigurasi pada build lokal ini (tambahkan publish-config.json di folder data untuk mengaktifkan login Google).",
                        color = pal.textMuted,
                        fontSize = 12.sp
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        enabled = !signingIn,
                        onClick = {
                            signingIn = true
                            app.signInGoogleViaChrome()
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                    ) { Text(if (signingIn) "Menunggu Chrome..." else "Masuk dengan Google (Chrome)", fontWeight = FontWeight.Bold) }
                    if (signingIn) {
                        OutlinedButton(onClick = {
                            app.oauth.cancelPending()
                            signingIn = false
                            app.showToast("Login Google dibatalkan")
                        }) { Text("Batalkan") }
                    }
                }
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
