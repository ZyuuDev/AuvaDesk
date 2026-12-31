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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.Song
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

/**
 * Pustaka Screen:
 *  - Header "Pustaka", glass search box, 5 circular glass icons (Riwayat, Unduhan, Perangkat, Impor, +),
 *    glass segmented pill (Semua | Playlist | Album | Artis)
 *  - Left giant borderless gradient card "Lagu yang disukai" + song count
 *  - Right saved playlists, albums, or artists grid depending on active tab
 */
@Composable
fun LibraryScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var search by remember { mutableStateOf("") }
    var tab by remember { mutableStateOf("all") }

    val filteredPlaylists = remember(app.playlists, search, tab) {
        val base = when (tab) {
            "album" -> app.playlists.filter { it.author.equals("Album", true) }
            "artist" -> emptyList()
            else -> app.playlists
        }
        if (search.isBlank()) base else base.filter { it.title.contains(search, ignoreCase = true) }
    }

    // Derived saved albums from liked songs + playlists marked as Album
    data class DerivedAlbum(val name: String, val artist: String, val cover: String?, val songs: List<Song>)
    val derivedAlbums = remember(app.likedSongs, search) {
        app.likedSongs
            .filter { !it.albumTitle.isNullOrBlank() }
            .groupBy { it.albumTitle!!.trim() }
            .map { (alb, list) -> DerivedAlbum(alb, list.first().artistNames, list.first().thumbnailUrl, list) }
            .filter { search.isBlank() || it.name.contains(search, true) || it.artist.contains(search, true) }
    }

    // Derived artists from liked songs + recent history
    data class DerivedArtist(val name: String, val cover: String?, val songs: List<Song>)
    val derivedArtists = remember(app.likedSongs, app.stats.recentHistory, search) {
        val pool = (app.likedSongs + app.stats.recentHistory.map { it.song }).distinctBy { it.id }
        pool.groupBy { it.artistNames.substringBefore(",").trim().ifBlank { "Artis" } }
            .map { (name, list) -> DerivedArtist(name, list.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl, list) }
            .sortedByDescending { it.songs.size }
            .filter { search.isBlank() || it.name.contains(search, true) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Pustaka", color = pal.textPrimary, fontSize = 40.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.0).sp)
            Spacer(Modifier.weight(1f))

            Row(
                modifier = Modifier
                    .width(210.dp)
                    .height(38.dp)
                    .liquidGlass(cornerRadius = 19.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.42f)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Search, null, tint = pal.textSecondary, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(8.dp))
                Box(Modifier.weight(1f)) {
                    if (search.isEmpty()) Text("Cari di Pustaka", color = pal.textSecondary, fontSize = 12.5.sp)
                    BasicTextField(
                        value = search,
                        onValueChange = { search = it },
                        singleLine = true,
                        textStyle = TextStyle(color = pal.textPrimary, fontSize = 12.5.sp),
                        cursorBrush = SolidColor(pal.accent),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                }
            }

            LibCircleIcon(Icons.Rounded.History, "Riwayat") { app.navigate(NavRoute.History) }
            LibCircleIcon(Icons.Rounded.Download, "Unduhan") { app.navigate(NavRoute.Downloads) }
            LibCircleIcon(Icons.Rounded.Folder, "Lagu di perangkat") { app.navigate(NavRoute.LocalMusic) }
            LibCircleIcon(Icons.Rounded.FileUpload, "Impor playlist") { app.navigate(NavRoute.ImportPlaylist) }
            LibCircleIcon(Icons.Rounded.Add, "Playlist baru") { app.createPlaylistModalOpen = true }

            Row(
                modifier = Modifier.liquidGlass(cornerRadius = 19.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.44f).padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                listOf("all" to "Semua", "playlist" to "Playlist", "album" to "Album", "artist" to "Artis").forEach { (id, lbl) ->
                    val sel = tab == id
                    Box(
                        Modifier.clip(RoundedCornerShape(16.dp))
                            .background(if (sel) pal.activePillBg else Color.Transparent)
                            .clickable { tab = id }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
        }

        Spacer(Modifier.height(22.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(22.dp)) {
            // Left giant borderless gradient card: Lagu yang disukai (rich dark gradient stays legible in both Dark & Light modes)
            val likedGradient = if (pal.isDark) {
                listOf(pal.cardSurfaceHover, pal.cardSurface, Color(0xFF060A0C))
            } else {
                listOf(pal.accent.copy(alpha = 0.90f), Color(0xFF1A2836), Color(0xFF0E151C))
            }
            Box(
                modifier = Modifier
                    .width(340.dp)
                    .height(440.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(Brush.verticalGradient(likedGradient))
                    .clickable { app.navigate(NavRoute.Liked) }
                    .padding(24.dp)
            ) {
                if (app.likedSongs.firstOrNull()?.thumbnailUrl != null) {
                    CoverArtImage(app.likedSongs.first().thumbnailUrl, null, Modifier.align(Alignment.TopEnd).size(120.dp).clip(RoundedCornerShape(18.dp)))
                }
                Column(modifier = Modifier.align(Alignment.BottomStart)) {
                    Text("Lagu yang\ndisukai", color = Color.White, fontSize = 36.sp, lineHeight = 38.sp, fontWeight = FontWeight.ExtraBold)
                    Spacer(Modifier.height(8.dp))
                    Text("${app.likedSongs.size} lagu", color = Color.White.copy(alpha = 0.78f), fontSize = 14.sp)
                    if (app.likedSongs.isNotEmpty()) {
                        Spacer(Modifier.height(14.dp))
                        Row(
                            modifier = Modifier.clip(RoundedCornerShape(18.dp)).background(Color.White)
                                .clickable { app.playQueue(app.likedSongs, 0) }
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(Icons.Rounded.PlayArrow, null, tint = Color.Black, modifier = Modifier.size(18.dp))
                            Text("Putar", color = Color.Black, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Right content area driven by active tab
            Column(modifier = Modifier.weight(1f)) {
                when (tab) {
                    "artist" -> {
                        if (derivedArtists.isEmpty()) {
                            Text("Belum ada artis di Pustaka kamu", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(4.dp))
                            Text("Sukai atau putar lagu untuk mengumpulkan artis favoritmu di sini.", color = pal.textSecondary, fontSize = 13.5.sp)
                        } else {
                            derivedArtists.chunked(3).forEach { row ->
                                Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    row.forEach { ar ->
                                        Column(
                                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface)
                                                .clickable { app.playQueue(ar.songs, 0) }
                                                .padding(14.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally
                                        ) {
                                            CoverArtImage(ar.cover, ar.name, Modifier.size(110.dp).clip(CircleShape))
                                            Spacer(Modifier.height(10.dp))
                                            Text(ar.name, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${ar.songs.size} lagu", color = pal.textSecondary, fontSize = 12.sp)
                                        }
                                    }
                                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                        }
                    }
                    "album" -> {
                        if (filteredPlaylists.isEmpty() && derivedAlbums.isEmpty()) {
                            Text("Belum ada album tersimpan", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(4.dp))
                            Text("Cari album lalu tekan Simpan ke Pustaka, atau sukai lagu dari album favoritmu.", color = pal.textSecondary, fontSize = 13.5.sp)
                            Spacer(Modifier.height(14.dp))
                            Button(
                                onClick = { app.navigate(NavRoute.Search) },
                                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                            ) { Text("Cari album", fontWeight = FontWeight.Bold) }
                        } else {
                            filteredPlaylists.chunked(3).forEach { row ->
                                Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    row.forEach { pl ->
                                        Column(
                                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface)
                                                .clickable { app.navigate(NavRoute.PlaylistDetail(pl.id)) }
                                                .padding(12.dp)
                                        ) {
                                            CoverArtImage(pl.thumbnailUrl, pl.title, Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)))
                                            Spacer(Modifier.height(8.dp))
                                            Text(pl.title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("Album • ${pl.songCount} lagu", color = pal.textSecondary, fontSize = 12.sp)
                                        }
                                    }
                                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                            derivedAlbums.chunked(3).forEach { row ->
                                Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    row.forEach { alb ->
                                        Column(
                                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface)
                                                .clickable { app.playQueue(alb.songs, 0) }
                                                .padding(12.dp)
                                        ) {
                                            CoverArtImage(alb.cover, alb.name, Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)))
                                            Spacer(Modifier.height(8.dp))
                                            Text(alb.name, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${alb.artist} • ${alb.songs.size} lagu", color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                        }
                    }
                    else -> {
                        if (filteredPlaylists.isEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            Text("Simpan album dan playlist", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(4.dp))
                            Text("Album dan playlist yang disimpan tampil di sini.", color = pal.textSecondary, fontSize = 13.5.sp)
                            Spacer(Modifier.height(16.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(
                                    onClick = { app.navigate(NavRoute.Search) },
                                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                                ) {
                                    Icon(Icons.Rounded.Search, null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Cari album", fontWeight = FontWeight.Bold)
                                }
                                Button(
                                    onClick = { app.createPlaylistModalOpen = true },
                                    colors = ButtonDefaults.buttonColors(containerColor = pal.cardSurface, contentColor = pal.textPrimary)
                                ) {
                                    Icon(Icons.Rounded.Add, null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Playlist baru")
                                }
                            }
                        } else {
                            filteredPlaylists.chunked(3).forEach { row ->
                                Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    row.forEach { pl ->
                                        Column(
                                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface)
                                                .clickable { app.navigate(NavRoute.PlaylistDetail(pl.id)) }
                                                .padding(12.dp)
                                        ) {
                                            CoverArtImage(pl.thumbnailUrl, pl.title, Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)))
                                            Spacer(Modifier.height(8.dp))
                                            Text(pl.title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                "${if (pl.pinned) "Disematkan • " else ""}Playlist • ${pl.songCount} lagu",
                                                color = pal.textSecondary,
                                                fontSize = 12.sp,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LibCircleIcon(icon: ImageVector, desc: String, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Box(
        modifier = Modifier
            .size(38.dp)
            .liquidGlass(cornerRadius = 19.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.42f)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, desc, tint = pal.textPrimary, modifier = Modifier.size(17.dp))
    }
}

/**
 * Liked Songs Screen (Lagu yang disukai) with search, sort, multi-select, and play/shuffle.
 */
@Composable
fun LikedSongsScreen(app: AppController) {
    TrackCollectionView(
        app = app,
        title = "Lagu yang disukai",
        subtitle = "${app.likedSongs.size} lagu tersimpan di Pustaka kamu",
        coverUrl = app.likedSongs.firstOrNull()?.thumbnailUrl,
        songs = app.likedSongs,
        onRemoveSong = { s -> app.toggleLike(s) }
    )
}

/**
 * Playlist Detail Screen with custom cover picker, Rename dialog, Delete confirmation,
 * pin, sort, multi-select, and async CSV/M3U8 export!
 */
@Composable
fun PlaylistDetailScreen(app: AppController, playlistId: String) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    val pl = app.playlists.firstOrNull { it.id == playlistId }
    var songs by remember(playlistId, app.playlists) { mutableStateOf(app.db.getPlaylistSongs(playlistId)) }
    var renameDialogOpen by remember { mutableStateOf(false) }
    var renameInput by remember(pl?.title) { mutableStateOf(pl?.title.orEmpty()) }
    var deleteConfirmOpen by remember { mutableStateOf(false) }

    if (pl == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Playlist tidak ditemukan", color = pal.textPrimary)
        }
        return
    }

    val safeFileBase = pl.title.replace(Regex("[^a-zA-Z0-9 _-]"), "").trim().ifBlank { "playlist" }

    TrackCollectionView(
        app = app,
        title = pl.title,
        subtitle = "Playlist kamu • ${songs.size} lagu",
        coverUrl = pl.thumbnailUrl ?: songs.firstOrNull()?.thumbnailUrl,
        songs = songs,
        onRemoveSong = { s ->
            app.db.removeSongFromPlaylist(pl.id, s.id)
            songs = app.db.getPlaylistSongs(pl.id)
            app.refreshLibraryFromDb()
        },
        extraActions = {
            OutlinedButton(onClick = { renameInput = pl.title; renameDialogOpen = true }) { Text("Ubah nama") }
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { fileFilter = FileNameExtensionFilter("Gambar", "jpg", "jpeg", "png", "webp") }
                if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                    app.db.setPlaylistCover(pl.id, chooser.selectedFile.absolutePath)
                    app.refreshLibraryFromDb()
                    app.showToast("Sampul playlist diganti")
                }
            }) { Text("Ganti sampul") }
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { selectedFile = File("$safeFileBase.csv") }
                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                    val raw = chooser.selectedFile
                    val target = if (raw.name.endsWith(".csv", true)) raw else File(raw.parentFile, "${raw.name}.csv")
                    scope.launch {
                        val ok = withContext(Dispatchers.IO) { runCatching { app.io.exportPlaylistCsv(pl, songs, target); true }.getOrDefault(false) }
                        app.showToast(if (ok) "Diekspor ke CSV: ${target.name}" else "Gagal mengekspor CSV")
                    }
                }
            }) { Text("Ekspor CSV") }
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { selectedFile = File("$safeFileBase.m3u8") }
                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                    val raw = chooser.selectedFile
                    val target = if (raw.name.endsWith(".m3u8", true)) raw else File(raw.parentFile, "${raw.name}.m3u8")
                    scope.launch {
                        val ok = withContext(Dispatchers.IO) { runCatching { app.io.exportPlaylistM3u8(pl, songs, target); true }.getOrDefault(false) }
                        app.showToast(if (ok) "Diekspor ke M3U8: ${target.name}" else "Gagal mengekspor M3U8")
                    }
                }
            }) { Text("Ekspor M3U8") }
            OutlinedButton(onClick = {
                app.db.togglePlaylistPinned(pl.id)
                app.refreshLibraryFromDb()
                app.showToast(if (pl.pinned) "Sematan dilepas" else "Playlist disematkan ke Beranda")
            }) { Text(if (pl.pinned) "Lepas sematan" else "Sematkan") }
            OutlinedButton(onClick = { deleteConfirmOpen = true }) { Text("Hapus", color = Color(0xFFFF6B6B)) }
        }
    )

    if (renameDialogOpen) {
        AlertDialog(
            onDismissRequest = { renameDialogOpen = false },
            containerColor = pal.bgElevated,
            title = { Text("Ubah nama playlist", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = renameInput,
                    onValueChange = { renameInput = it },
                    singleLine = true,
                    placeholder = { Text("Nama baru") },
                    colors = auvaTextFieldColors(pal),
                    modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val clean = renameInput.trim()
                        if (clean.isNotEmpty()) {
                            app.db.renamePlaylist(pl.id, clean)
                            app.refreshLibraryFromDb()
                            app.showToast("Nama playlist diubah")
                        }
                        renameDialogOpen = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Simpan") }
            },
            dismissButton = { TextButton(onClick = { renameDialogOpen = false }) { Text("Batal") } }
        )
    }

    if (deleteConfirmOpen) {
        AlertDialog(
            onDismissRequest = { deleteConfirmOpen = false },
            containerColor = pal.bgElevated,
            title = { Text("Hapus playlist?", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
            text = { Text("Playlist \"${pl.title}\" akan dihapus permanen dari Pustaka kamu.", color = pal.textSecondary) },
            confirmButton = {
                Button(
                    onClick = {
                        deleteConfirmOpen = false
                        app.db.deletePlaylist(pl.id)
                        app.refreshLibraryFromDb()
                        app.showToast("Playlist dihapus")
                        app.navigate(NavRoute.Library)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD93848), contentColor = Color.White)
                ) { Text("Hapus") }
            },
            dismissButton = { TextButton(onClick = { deleteConfirmOpen = false }) { Text("Batal") } }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TrackCollectionView(
    app: AppController,
    title: String,
    subtitle: String,
    coverUrl: String?,
    songs: List<Song>,
    onRemoveSong: ((Song) -> Unit)? = null,
    extraActions: (@Composable FlowRowScope.() -> Unit)? = null,
    footerContent: (@Composable ColumnScope.() -> Unit)? = null
) {
    val pal = LocalAuvaPalette.current
    var sortBy by remember { mutableStateOf("original") }
    var filterQuery by remember { mutableStateOf("") }
    var selectMode by remember { mutableStateOf(false) }
    var selectedIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    val sorted = remember(songs, sortBy, filterQuery) {
        val base = if (filterQuery.isBlank()) songs
        else songs.filter { it.title.contains(filterQuery, true) || it.artistNames.contains(filterQuery, true) }
        when (sortBy) {
            "title" -> base.sortedBy { it.title.lowercase() }
            "artist" -> base.sortedBy { it.artistNames.lowercase() }
            "short" -> base.sortedBy { it.durationSec ?: 0 }
            "long" -> base.sortedByDescending { it.durationSec ?: 0 }
            else -> base
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary) }
            Text("Kembali", color = pal.textSecondary, fontSize = 13.sp)
        }
        Spacer(Modifier.height(16.dp))

        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            CoverArtImage(coverUrl, title, Modifier.size(164.dp).clip(RoundedCornerShape(20.dp)))
            Column(Modifier.weight(1f)) {
                Text(title, color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
                Text(subtitle, color = pal.textSecondary, fontSize = 14.sp)
                Spacer(Modifier.height(14.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { if (sorted.isNotEmpty()) app.playQueue(sorted, 0) },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                    ) { Text("Putar", fontWeight = FontWeight.Bold) }
                    OutlinedButton(onClick = { if (sorted.isNotEmpty()) app.playQueue(sorted, 0, shuffled = true) }) { Text("Acak") }
                    OutlinedButton(onClick = { selectMode = !selectMode; selectedIds = emptySet() }) {
                        Text(if (selectMode) "Selesai pilih" else "Pilih banyak")
                    }
                    extraActions?.invoke(this)
                }
            }
        }

        // Multi-select batch bar
        if (selectMode) {
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.cardSurface).padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("${selectedIds.size} dipilih", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                TextButton(onClick = {
                    selectedIds = if (selectedIds.size == sorted.size) emptySet() else sorted.map { it.id }.toSet()
                }) { Text(if (selectedIds.size == sorted.size && sorted.isNotEmpty()) "Batal semua" else "Pilih semua") }
                Spacer(Modifier.weight(1f))
                if (selectedIds.isNotEmpty()) {
                    val picked = sorted.filter { it.id in selectedIds }
                    TextButton(onClick = { app.playQueue(picked, 0); selectMode = false; selectedIds = emptySet() }) { Text("Putar") }
                    TextButton(onClick = { app.addBatchToQueueEnd(picked); selectMode = false; selectedIds = emptySet() }) { Text("Tambah antrean") }
                    TextButton(onClick = { picked.forEach { app.downloadSong(it) }; selectMode = false; selectedIds = emptySet() }) { Text("Unduh") }
                    if (onRemoveSong != null) {
                        TextButton(onClick = {
                            picked.forEach { onRemoveSong(it) }
                            selectMode = false
                            selectedIds = emptySet()
                        }) { Text("Hapus", color = Color(0xFFFF6B6B)) }
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("original" to "Urutan asli", "title" to "Judul", "artist" to "Artis", "short" to "Terpendek", "long" to "Terpanjang").forEach { (id, lbl) ->
                    val sel = sortBy == id
                    Box(
                        Modifier.clip(RoundedCornerShape(12.dp))
                            .background(if (sel) pal.activePillBg else pal.cardSurface)
                            .clickable { sortBy = id }
                            .padding(horizontal = 12.dp, vertical = 5.dp)
                    ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textSecondary, fontSize = 12.sp) }
                }
            }
            if (songs.size > 5) {
                Row(
                    modifier = Modifier.width(210.dp).height(34.dp).clip(RoundedCornerShape(17.dp)).background(pal.cardSurface).padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Search, null, tint = pal.textMuted, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.width(6.dp))
                    Box(Modifier.weight(1f)) {
                        if (filterQuery.isEmpty()) Text("Filter lagu...", color = pal.textMuted, fontSize = 12.sp)
                        BasicTextField(
                            value = filterQuery,
                            onValueChange = { filterQuery = it },
                            singleLine = true,
                            textStyle = TextStyle(color = pal.textPrimary, fontSize = 12.sp),
                            cursorBrush = SolidColor(pal.accent),
                            modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        if (sorted.isEmpty()) {
            Box(Modifier.fillMaxWidth().height(120.dp).clip(RoundedCornerShape(16.dp)).background(pal.cardSurface), contentAlignment = Alignment.Center) {
                Text(
                    if (songs.isEmpty()) "Belum ada lagu di daftar ini." else "Tidak ada lagu yang cocok dengan \"$filterQuery\".",
                    color = pal.textSecondary,
                    fontSize = 13.5.sp
                )
            }
        } else {
            sorted.forEachIndexed { idx, s ->
                val checked = s.id in selectedIds
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (checked) pal.accent.copy(alpha = 0.2f) else Color.Transparent)
                        .clickable {
                            if (selectMode) {
                                selectedIds = if (checked) selectedIds - s.id else selectedIds + s.id
                            } else {
                                app.playSong(s, sorted, idx)
                            }
                        }
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    if (selectMode) {
                        Checkbox(checked = checked, onCheckedChange = { on -> selectedIds = if (on) selectedIds + s.id else selectedIds - s.id })
                    } else {
                        Text("${idx + 1}", color = pal.textMuted, fontSize = 12.sp, modifier = Modifier.width(24.dp))
                    }
                    CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(42.dp).clip(RoundedCornerShape(8.dp)))
                    Column(Modifier.weight(1f)) {
                        Text(s.title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(s.artistNames, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text(s.durationSec?.let { app.formatDuration(it.toDouble()) } ?: "", color = pal.textMuted, fontSize = 12.sp)
                    Icon(Icons.Rounded.MoreHoriz, "Opsi", tint = pal.textMuted, modifier = Modifier.size(18.dp).clickable { app.contextMenuSong = s })
                    if (onRemoveSong != null) {
                        Icon(Icons.Rounded.Close, "Hapus", tint = pal.textMuted, modifier = Modifier.size(16.dp).clickable { onRemoveSong(s) })
                    }
                }
            }
        }

        footerContent?.invoke(this)
    }
}
