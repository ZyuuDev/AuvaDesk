package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.SearchResult
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Cari Screen:
 *  - Auto-focused giant editable search heading + round clear button
 *  - Liquid Glass segmented filter pill: Semua | Lagu | Album | Artis | Playlist | Video
 *  - Glass suggestion chips row
 *  - Big square Top Result card on left + top songs (expanded list on Songs/Videos filter)
 *  - Separate Artists, Albums, and Playlists rows below
 */
@Composable
fun SearchScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    val focusRequester = remember { FocusRequester() }
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<SearchResult?>(null) }
    var searchJob by remember { mutableStateOf<Job?>(null) }
    var lastExecutedKey by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        runCatching { focusRequester.requestFocus() }
    }

    fun executeSearch(q: String, f: String, force: Boolean = false) {
        val clean = q.trim()
        if (clean.isEmpty()) {
            searchJob?.cancel()
            result = null
            errorMsg = null
            loading = false
            lastExecutedKey = ""
            return
        }
        val key = "$clean|$f"
        if (!force && key == lastExecutedKey) return
        lastExecutedKey = key

        searchJob?.cancel()
        errorMsg = null

        // Direct link detection -> open ExternalPreview safely
        if (clean.startsWith("http://") || clean.startsWith("https://")) {
            searchJob = scope.launch {
                loading = true
                val resolved = runCatching { app.io.resolveExternalLink(clean) }
                loading = false
                resolved.onSuccess { (title, src, songs) ->
                    if (songs.isEmpty()) {
                        errorMsg = "Tautan tidak berisi lagu yang bisa dibaca."
                    } else {
                        app.navigate(NavRoute.ExternalPreview(clean, title, src, songs))
                    }
                }.onFailure {
                    errorMsg = "Gagal membuka tautan: ${it.message ?: "periksa koneksi"}"
                }
            }
            return
        }

        searchJob = scope.launch {
            loading = true
            if (app.settings.saveSearches) {
                runCatching { app.db.recordSearch(clean) }
                app.recentSearches = runCatching { app.db.getRecentSearches() }.getOrDefault(app.recentSearches)
            }
            val fetched = runCatching { app.ytm.search(clean, f, app.settings.contentCountry, app.settings.language) }
            loading = false
            fetched.onSuccess { res ->
                result = res
                errorMsg = null
            }.onFailure {
                errorMsg = "Pencarian gagal: ${it.message ?: "periksa koneksi"}"
            }
        }
    }

    LaunchedEffect(query, filter) {
        val clean = query.trim()
        if (clean.length >= 2) {
            delay(320L)
            executeSearch(clean, filter)
        } else if (clean.isEmpty()) {
            searchJob?.cancel()
            result = null
            errorMsg = null
            loading = false
            lastExecutedKey = ""
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(modifier = Modifier.weight(1f)) {
                if (query.isEmpty()) {
                    Text(
                        "Cari lagu, artis, album, atau tempel tautan...",
                        color = pal.textPrimary.copy(alpha = 0.34f),
                        fontSize = 38.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    textStyle = TextStyle(color = pal.textPrimary, fontSize = 44.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.2).sp),
                    cursorBrush = SolidColor(pal.accent),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(focusRequester)
                        .trackTextInputFocus(app)
                        .onPreviewKeyEvent { ev ->
                            if (ev.type == KeyEventType.KeyDown && ev.key == Key.Enter) {
                                executeSearch(query, filter, force = true)
                                true
                            } else false
                        }
                )
            }
            if (query.isNotEmpty()) {
                Box(
                    modifier = Modifier.size(36.dp).clip(CircleShape).background(pal.chipBg).clickable {
                        query = ""
                        result = null
                        errorMsg = null
                        lastExecutedKey = ""
                    },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.Close, "Hapus teks", tint = pal.textPrimary, modifier = Modifier.size(18.dp))
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        // Liquid Glass segmented filter bar: Semua | Lagu | Album | Artis | Playlist | Video
        Row(
            modifier = Modifier
                .liquidGlass(cornerRadius = 22.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.45f)
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            listOf(
                "all" to "Semua", "songs" to "Lagu", "albums" to "Album",
                "artists" to "Artis", "playlists" to "Playlist", "videos" to "Video"
            ).forEach { (id, label) ->
                val sel = filter == id
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (sel) pal.activePillBg else Color.Transparent)
                        .clickable { filter = id }
                        .padding(horizontal = 16.dp, vertical = 7.dp)
                ) {
                    Text(label, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // Suggestion chips / recent searches
        val chips = if (result?.suggestions?.isNotEmpty() == true) result!!.suggestions else app.recentSearches
        if (chips.isNotEmpty()) {
            Spacer(Modifier.height(14.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(chips.take(8)) { chip ->
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(18.dp))
                            .background(pal.chipBg)
                            .clickable {
                                query = chip
                                executeSearch(chip, filter, force = true)
                            }
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(Icons.Rounded.Search, null, tint = pal.textSecondary, modifier = Modifier.size(14.dp))
                        Text(chip, color = pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }

        Spacer(Modifier.height(22.dp))

        if (loading) {
            Box(Modifier.fillMaxWidth().height(200.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = pal.textPrimary, strokeWidth = 2.5.dp)
            }
            return
        }

        if (errorMsg != null) {
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.cardSurface).padding(18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(errorMsg!!, color = pal.textPrimary, fontSize = 14.sp)
                Button(
                    onClick = { executeSearch(query, filter, force = true) },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Coba lagi", fontWeight = FontWeight.Bold) }
            }
            return
        }

        val res = result
        if (res == null) {
            Text("Jelajahi Suasana & Genre", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            val quickGenres = listOf("Pop Indonesia", "Indie Santai", "Lo-fi Fokus", "K-Pop", "J-Pop", "Pop Jawa", "Acoustic", "Hujan + Perasaan", "Rock Klasik", "Jazz Malam")
            quickGenres.chunked(5).forEach { row ->
                Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { g ->
                        Box(
                            modifier = Modifier.weight(1f).height(64.dp).clip(RoundedCornerShape(16.dp)).background(pal.cardSurface)
                                .clickable {
                                    query = g
                                    executeSearch(g, filter, force = true)
                                }
                                .padding(14.dp),
                            contentAlignment = Alignment.BottomStart
                        ) {
                            Text(g, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            return
        }

        val hasAny = res.songs.isNotEmpty() || res.videos.isNotEmpty() || res.artists.isNotEmpty() || res.albums.isNotEmpty() || res.playlists.isNotEmpty()
        if (!hasAny) {
            Box(Modifier.fillMaxWidth().height(160.dp).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface), contentAlignment = Alignment.Center) {
                Text("Tidak ditemukan hasil untuk \"$query\".", color = pal.textSecondary, fontSize = 14.sp)
            }
            return
        }

        // ---- TOP RESULT + SONGS / VIDEOS ----
        val displaySongs = if (filter == "videos") res.videos.ifEmpty { res.songs } else res.songs
        val songLimit = if (filter == "songs" || filter == "videos") 20 else 5
        val topArtist = if (filter == "all" || filter == "artists") res.artists.firstOrNull() else null
        val topSong = displaySongs.firstOrNull()

        if ((filter == "all" && (topArtist != null || topSong != null)) || ((filter == "songs" || filter == "videos") && displaySongs.isNotEmpty())) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                if (filter == "all" && (topArtist != null || topSong != null)) {
                    Box(
                        modifier = Modifier
                            .size(260.dp)
                            .clip(RoundedCornerShape(22.dp))
                            .clickable {
                                if (topArtist != null) app.openShelfItem(topArtist)
                                else if (topSong != null) app.playSong(topSong, displaySongs)
                            }
                    ) {
                        CoverArtImage(topArtist?.thumbnailUrl ?: topSong?.thumbnailUrl, null, Modifier.fillMaxSize())
                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f)))))
                        Row(
                            modifier = Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(16.dp),
                            verticalAlignment = Alignment.Bottom
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(topArtist?.title ?: topSong?.title ?: "", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(topArtist?.subtitle ?: topSong?.artistNames ?: "", color = Color.White.copy(alpha = 0.78f), fontSize = 12.5.sp, maxLines = 1)
                            }
                            Box(
                                modifier = Modifier.size(44.dp).clip(CircleShape).background(Color.White)
                                    .clickable { if (topSong != null) app.playSong(topSong, displaySongs) },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Rounded.PlayArrow, "Putar", tint = Color.Black, modifier = Modifier.size(26.dp))
                            }
                        }
                    }
                }

                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    displaySongs.take(songLimit).forEachIndexed { idx, s ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { app.playSong(s, displaySongs, idx) }
                                .padding(horizontal = 8.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)))
                            Column(Modifier.weight(1f)) {
                                Text(s.title, color = pal.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(s.artistNames, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Text(s.durationSec?.let { app.formatDuration(it.toDouble()) } ?: "", color = pal.textSecondary, fontSize = 12.5.sp)
                            Icon(
                                Icons.Rounded.MoreHoriz, "Opsi", tint = pal.textMuted,
                                modifier = Modifier.size(18.dp).clickable { app.contextMenuSong = s }
                            )
                        }
                    }
                }
            }
        }

        // ---- ARTISTS CIRCULAR ROW ----
        if (res.artists.isNotEmpty() && (filter == "all" || filter == "artists")) {
            Spacer(Modifier.height(28.dp))
            Text("Artis", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                items(res.artists.take(14)) { ar ->
                    Column(
                        modifier = Modifier.width(124.dp).clickable { app.openShelfItem(ar) },
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        CoverArtImage(ar.thumbnailUrl, ar.title, Modifier.size(116.dp).clip(CircleShape))
                        Spacer(Modifier.height(8.dp))
                        Text(ar.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(ar.subtitle.ifBlank { "Artis" }, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1)
                    }
                }
            }
        }

        // ---- ALBUMS ROW ----
        if (res.albums.isNotEmpty() && (filter == "all" || filter == "albums")) {
            Spacer(Modifier.height(28.dp))
            Text("Album", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                items(res.albums.take(14)) { col ->
                    Column(modifier = Modifier.width(156.dp).clickable { app.openShelfItem(col) }) {
                        CoverArtImage(col.thumbnailUrl, col.title, Modifier.size(156.dp).clip(RoundedCornerShape(16.dp)))
                        Spacer(Modifier.height(8.dp))
                        Text(col.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(col.subtitle, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }

        // ---- PLAYLISTS ROW ----
        if (res.playlists.isNotEmpty() && (filter == "all" || filter == "playlists")) {
            Spacer(Modifier.height(28.dp))
            Text("Playlist", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                items(res.playlists.take(14)) { col ->
                    Column(modifier = Modifier.width(156.dp).clickable { app.openShelfItem(col) }) {
                        CoverArtImage(col.thumbnailUrl, col.title, Modifier.size(156.dp).clip(RoundedCornerShape(16.dp)))
                        Spacer(Modifier.height(8.dp))
                        Text(col.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(col.subtitle, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}
