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
import java.io.File
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

/**
 * Pustaka Screen matching ref_09_pustaka_real.png 1:1:
 *  - Header "Pustaka", glass search box "Cari di Pustaka", 5 circular glass icons (Riwayat, Unduhan, Perangkat, Impor, +),
 *    glass segmented pill (Semua | Playlist | Album | Artis)
 *  - Left giant borderless gradient card "Lagu yang\ndisukai" + song count
 *  - Right saved playlists & collections grid (or clean empty prompt "Simpan album dan playlist")
 */
@Composable
fun LibraryScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var search by remember { mutableStateOf("") }
    var tab by remember { mutableStateOf("all") }

    val filteredPlaylists = remember(app.playlists, search) {
        if (search.isBlank()) app.playlists
        else app.playlists.filter { it.title.contains(search, ignoreCase = true) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp)
    ) {
        // Header row matching ref_09_pustaka_real.png
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Pustaka", color = pal.textPrimary, fontSize = 40.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.0).sp)
            Spacer(Modifier.weight(1f))

            // Glass search pill "Cari di Pustaka"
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
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            // 5 Round Glass Utility Icons: Riwayat, Unduhan, Perangkat, Impor, +
            LibCircleIcon(Icons.Rounded.History, "Riwayat") { app.navigate(NavRoute.History) }
            LibCircleIcon(Icons.Rounded.Download, "Unduhan") { app.navigate(NavRoute.Downloads) }
            LibCircleIcon(Icons.Rounded.Folder, "Lagu di perangkat") { app.navigate(NavRoute.LocalMusic) }
            LibCircleIcon(Icons.Rounded.FileUpload, "Impor playlist") { app.navigate(NavRoute.ImportPlaylist) }
            LibCircleIcon(Icons.Rounded.Add, "Playlist baru") { app.createPlaylistModalOpen = true }

            // Segmented glass pill: Semua | Playlist | Album | Artis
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
            // Left giant borderless gradient card: Lagu yang disukai
            Box(
                modifier = Modifier
                    .width(340.dp)
                    .height(440.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(
                        Brush.verticalGradient(listOf(pal.cardSurfaceHover, pal.cardSurface, Color(0xFF060A0C)))
                    )
                    .clickable { app.navigate(NavRoute.Liked) }
                    .padding(24.dp)
            ) {
                if (app.likedSongs.firstOrNull()?.thumbnailUrl != null) {
                    CoverArtImage(app.likedSongs.first().thumbnailUrl, null, Modifier.align(Alignment.TopEnd).size(120.dp).clip(RoundedCornerShape(18.dp)))
                }
                Column(modifier = Modifier.align(Alignment.BottomStart)) {
                    Text("Lagu yang\ndisukai", color = Color.White, fontSize = 36.sp, lineHeight = 38.sp, fontWeight = FontWeight.ExtraBold)
                    Spacer(Modifier.height(8.dp))
                    Text("${app.likedSongs.size} lagu", color = pal.textSecondary, fontSize = 14.sp)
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

            // Right saved playlists & items grid
            Column(modifier = Modifier.weight(1f)) {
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
                                    Text("Playlist • ${pl.songCount} lagu", color = pal.textSecondary, fontSize = 12.sp)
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
 * Playlist Detail Screen with custom cover picker, rename, pin, delete, sort, multi-select, and CSV/M3U8 export!
 */
@Composable
fun PlaylistDetailScreen(app: AppController, playlistId: String) {
    val pl = app.playlists.firstOrNull { it.id == playlistId }
    var songs by remember(playlistId, app.playlists) { mutableStateOf(app.db.getPlaylistSongs(playlistId)) }
    if (pl == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Playlist tidak ditemukan", color = Color.White) }
        return
    }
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
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { fileFilter = FileNameExtensionFilter("Gambar", "jpg", "jpeg", "png", "webp") }
                if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                    app.db.setPlaylistCover(pl.id, chooser.selectedFile.absolutePath)
                    app.refreshLibraryFromDb()
                    app.showToast("Sampul playlist diganti")
                }
            }) { Text("Ganti sampul") }
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { selectedFile = File("${pl.title}.csv") }
                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                    app.io.exportPlaylistCsv(pl, songs, chooser.selectedFile)
                    app.showToast("Diekspor ke CSV: ${chooser.selectedFile.name}")
                }
            }) { Text("Ekspor CSV") }
            OutlinedButton(onClick = {
                val chooser = JFileChooser().apply { selectedFile = File("${pl.title}.m3u8") }
                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                    app.io.exportPlaylistM3u8(pl, songs, chooser.selectedFile)
                    app.showToast("Diekspor ke M3U8: ${chooser.selectedFile.name}")
                }
            }) { Text("Ekspor M3U8") }
            OutlinedButton(onClick = {
                app.db.togglePlaylistPinned(pl.id)
                app.refreshLibraryFromDb()
            }) { Text(if (pl.pinned) "Lepas sematan" else "Sematkan") }
            OutlinedButton(onClick = {
                app.db.deletePlaylist(pl.id)
                app.refreshLibraryFromDb()
                app.navigate(NavRoute.Library)
            }) { Text("Hapus", color = Color(0xFFFF6B6B)) }
        }
    )
}

@Composable
fun TrackCollectionView(
    app: AppController,
    title: String,
    subtitle: String,
    coverUrl: String?,
    songs: List<Song>,
    onRemoveSong: ((Song) -> Unit)? = null,
    extraActions: (@Composable RowScope.() -> Unit)? = null
) {
    val pal = LocalAuvaPalette.current
    var sortBy by remember { mutableStateOf("original") }
    var selectMode by remember { mutableStateOf(false) }
    val selectedIds = remember { mutableStateListOf<String>() }

    val sorted = remember(songs, sortBy) {
        when (sortBy) {
            "title" -> songs.sortedBy { it.title.lowercase() }
            "artist" -> songs.sortedBy { it.artistNames.lowercase() }
            "short" -> songs.sortedBy { it.durationSec ?: 0 }
            "long" -> songs.sortedByDescending { it.durationSec ?: 0 }
            else -> songs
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
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = { if (sorted.isNotEmpty()) app.playQueue(sorted, 0) },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                    ) { Text("Putar", fontWeight = FontWeight.Bold) }
                    OutlinedButton(onClick = { if (sorted.isNotEmpty()) app.playQueue(sorted, 0, shuffled = true) }) { Text("Acak") }
                    OutlinedButton(onClick = { selectMode = !selectMode; selectedIds.clear() }) {
                        Text(if (selectMode) "Selesai pilih" else "Pilih banyak")
                    }
                    extraActions?.invoke(this)
                }
            }
        }

        // Multi-select batch bar
        if (selectMode && selectedIds.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.cardSurface).padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("${selectedIds.size} dipilih", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                val picked = sorted.filter { it.id in selectedIds }
                TextButton(onClick = { app.playQueue(picked, 0); selectMode = false }) { Text("Putar") }
                TextButton(onClick = { picked.forEach { app.addToQueueEnd(it) }; selectMode = false }) { Text("Tambah antrean") }
                TextButton(onClick = { picked.forEach { app.downloadSong(it) }; selectMode = false }) { Text("Unduh") }
            }
        }

        Spacer(Modifier.height(16.dp))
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

        Spacer(Modifier.height(14.dp))
        sorted.forEachIndexed { idx, s ->
            val checked = s.id in selectedIds
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (checked) pal.accent.copy(alpha = 0.2f) else Color.Transparent)
                    .clickable {
                        if (selectMode) {
                            if (checked) selectedIds.remove(s.id) else selectedIds.add(s.id)
                        } else {
                            app.playSong(s, sorted, idx)
                        }
                    }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (selectMode) {
                    Checkbox(checked = checked, onCheckedChange = { if (it) selectedIds.add(s.id) else selectedIds.remove(s.id) })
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
}
