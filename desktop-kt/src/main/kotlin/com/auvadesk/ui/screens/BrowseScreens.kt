package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.*
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaSwitchColors

/**
 * Semua rak (All Shelves + Reorder/Hide + Stasiun Akrab/Campur/Baru).
 */
@Composable
fun AllShelvesScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val order = app.settings.homeShelfOrder
    val hidden = app.settings.hiddenHomeShelves
    val labels = mapOf(
        "recent" to "Baru didengar",
        "quick_picks" to "Kenalan baru",
        "stations" to "Stasiun",
        "most_played" to "Paling sering",
        "time_vibe" to "Lagu jam segini",
        "mood_mix" to "Racikan pendengar",
        "unfinished" to "Belum selesai",
        "pinned" to "Disematkan",
        "new_releases" to "Rilis baru untuk kamu",
        "discover" to "Lingkaran kamu"
    )

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Semua rak & Stasiun", color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
        }

        // 3 Stations
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            listOf(
                Triple("familiar", "Stasiun Akrab", "Lagu yang sering kamu putar"),
                Triple("mix", "Stasiun Campur", "Lagu favorit dan lagu baru"),
                Triple("new", "Stasiun Baru", "Lagu yang belum kamu putar")
            ).forEach { (id, title, desc) ->
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(pal.cardSurface)
                        .clickable { app.startStation(id) }.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Rounded.Radio, null, tint = pal.accent, modifier = Modifier.size(24.dp))
                    Text(title, color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text(desc, color = pal.textSecondary, fontSize = 12.5.sp)
                }
            }
        }

        // Reorder & Toggle Visibility of Home Shelves
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Atur urutan & visibilitas rak Beranda", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            order.forEachIndexed { idx, id ->
                val isHidden = id in hidden
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.subtleBg).padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(labels[id] ?: id, color = if (isHidden) pal.textMuted else pal.textPrimary, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        if (idx > 0) {
                            val next = order.toMutableList()
                            next[idx] = next[idx - 1].also { next[idx - 1] = next[idx] }
                            app.updateSettings { it.copy(homeShelfOrder = next) }
                        }
                    }, enabled = idx > 0) {
                        Icon(
                            Icons.Rounded.ArrowUpward, "Naik",
                            tint = if (idx > 0) pal.textSecondary else pal.textMuted.copy(alpha = 0.35f),
                            modifier = Modifier.size(16.dp)
                        )
                    }
                    IconButton(onClick = {
                        if (idx < order.lastIndex) {
                            val next = order.toMutableList()
                            next[idx] = next[idx + 1].also { next[idx + 1] = next[idx] }
                            app.updateSettings { it.copy(homeShelfOrder = next) }
                        }
                    }, enabled = idx < order.lastIndex) {
                        Icon(
                            Icons.Rounded.ArrowDownward, "Turun",
                            tint = if (idx < order.lastIndex) pal.textSecondary else pal.textMuted.copy(alpha = 0.35f),
                            modifier = Modifier.size(16.dp)
                        )
                    }
                    Switch(
                        checked = !isHidden,
                        onCheckedChange = { show ->
                            val nextHidden = if (show) hidden - id else hidden + id
                            app.updateSettings { it.copy(hiddenHomeShelves = nextHidden) }
                        },
                        colors = auvaSwitchColors(pal)
                    )
                }
            }
        }
    }
}

/**
 * Rilis baru (New Releases) with 5 filters: Semua | Album | Single | EP | Artis kamu.
 */
@Composable
fun NewReleasesScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var filter by remember { mutableStateOf("all") }
    var items by remember { mutableStateOf<List<NewReleaseItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var reloadKey by remember { mutableStateOf(0) }

    LaunchedEffect(reloadKey) {
        loading = true
        val known = (app.likedSongs.map { it.artistNames } + app.stats.topArtists.map { it.artist }).toSet()
        items = runCatching { app.ytm.fetchNewReleases(known, app.settings.contentCountry, app.settings.language) }.getOrDefault(emptyList())
        loading = false
    }

    val filtered = remember(items, filter) {
        when (filter) {
            "Album" -> items.filter { it.releaseType.equals("Album", true) }
            "Single" -> items.filter { it.releaseType.equals("Single", true) }
            "EP" -> items.filter { it.releaseType.equals("EP", true) }
            "mine" -> items.filter { it.fromLibraryArtist }
            else -> items
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Rilis baru", color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("all" to "Semua", "Album" to "Album", "Single" to "Single", "EP" to "EP", "mine" to "Artis kamu").forEach { (id, lbl) ->
                val sel = filter == id
                Box(
                    Modifier.clip(RoundedCornerShape(16.dp)).background(if (sel) pal.activePillBg else pal.cardSurface)
                        .clickable { filter = id }.padding(horizontal = 14.dp, vertical = 7.dp)
                ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
            }
        }

        if (loading) {
            Box(Modifier.fillMaxWidth().height(180.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = pal.textPrimary) }
        } else if (filtered.isEmpty()) {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.cardSurface).padding(20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    if (items.isEmpty()) "Rilis baru belum berhasil dimuat." else "Belum ada rilis untuk filter ini.",
                    color = pal.textSecondary, fontSize = 14.sp
                )
                Button(
                    onClick = { reloadKey++ },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Muat ulang", fontWeight = FontWeight.Bold) }
            }
        } else {
            filtered.chunked(5).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    row.forEach { rel ->
                        Column(
                            Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(pal.cardSurface)
                                .clickable { app.navigate(NavRoute.AlbumDetail(rel.browseId, rel.title, rel.artist, rel.thumbnailUrl)) }
                                .padding(10.dp)
                        ) {
                            Box {
                                CoverArtImage(rel.thumbnailUrl, rel.title, Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)))
                                if (rel.fromLibraryArtist) {
                                    Box(
                                        Modifier.align(Alignment.TopStart).padding(6.dp).clip(RoundedCornerShape(8.dp))
                                            .background(pal.accent).padding(horizontal = 7.dp, vertical = 2.dp)
                                    ) {
                                        Text("Artis kamu", color = pal.onAccent, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(rel.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val meta = listOfNotNull(rel.artist.ifBlank { null }, rel.releaseType.ifBlank { null }, rel.year?.ifBlank { null }).joinToString(" • ")
                            Text(meta, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    repeat(5 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

/**
 * Tangga lagu (Charts) across 6 countries: ID, Global, US, JP, KR, GB with Top Artists + Top Songs.
 */
@Composable
fun ChartsScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var country by remember { mutableStateOf(app.settings.contentCountry) }
    var songs by remember { mutableStateOf<List<Song>>(emptyList()) }
    var artists by remember { mutableStateOf<List<ShelfItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var reloadKey by remember { mutableStateOf(0) }

    LaunchedEffect(country, reloadKey) {
        loading = true
        val res = runCatching { app.ytm.fetchCharts(country, app.settings.language) }.getOrDefault(emptyList<Song>() to emptyList())
        songs = res.first
        artists = res.second
        loading = false
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Tangga lagu", color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            if (songs.isNotEmpty()) {
                Button(
                    onClick = { app.playQueue(songs, 0) },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Putar Semua", fontWeight = FontWeight.Bold) }
                OutlinedButton(onClick = { app.playQueue(songs, 0, shuffled = true) }) { Text("Acak") }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("ID" to "Indonesia", "ZZ" to "Global", "US" to "Amerika Serikat", "JP" to "Jepang", "KR" to "Korea", "GB" to "Inggris").forEach { (code, lbl) ->
                val sel = country == code
                Box(
                    Modifier.clip(RoundedCornerShape(16.dp)).background(if (sel) pal.activePillBg else pal.cardSurface)
                        .clickable { country = code }.padding(horizontal = 14.dp, vertical = 7.dp)
                ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
        if (loading) {
            Box(Modifier.fillMaxWidth().height(180.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = pal.textPrimary) }
        } else if (songs.isEmpty() && artists.isEmpty()) {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.cardSurface).padding(20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Tangga lagu belum tersedia saat ini.", color = pal.textSecondary, fontSize = 14.sp)
                Button(
                    onClick = { reloadKey++ },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Muat ulang", fontWeight = FontWeight.Bold) }
            }
        } else {
            if (artists.isNotEmpty()) {
                Text("Artis Teratas", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    items(artists.take(12)) { ar ->
                        Column(
                            modifier = Modifier.width(114.dp).clickable { app.openShelfItem(ar) },
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            CoverArtImage(ar.thumbnailUrl, ar.title, Modifier.size(104.dp).clip(CircleShape))
                            Spacer(Modifier.height(6.dp))
                            Text(ar.title, color = pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            if (songs.isNotEmpty()) {
                Text("Lagu Teratas", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                songs.forEachIndexed { idx, s ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { app.playSong(s, songs, idx) }.padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("#${idx + 1}", color = if (idx < 3) pal.accent else pal.textMuted, fontWeight = FontWeight.ExtraBold, modifier = Modifier.width(34.dp))
                        CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)))
                        Column(Modifier.weight(1f)) {
                            Text(s.title, color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(s.artistNames, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1)
                        }
                        s.durationSec?.let { d ->
                            Text(app.formatDuration(d.toDouble()), color = pal.textMuted, fontSize = 12.sp)
                        }
                        Icon(Icons.Rounded.MoreHoriz, "Opsi", tint = pal.textMuted, modifier = Modifier.clickable { app.contextMenuSong = s })
                    }
                }
            }
        }
    }
}

@Composable
fun CollectionGridScreen(app: AppController, title: String, items: List<ShelfItem>) {
    val pal = LocalAuvaPalette.current
    val gridSongs = remember(items) {
        items.filter { it.kind == "song" }.map {
            Song(it.id, it.title, it.subtitle, durationSec = it.durationSec, thumbnailUrl = it.thumbnailUrl, explicit = it.explicit)
        }
    }
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text(title, color = pal.textPrimary, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            if (gridSongs.isNotEmpty()) {
                Button(
                    onClick = { app.playQueue(gridSongs, 0) },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Putar Semua", fontWeight = FontWeight.Bold) }
            }
        }
        if (items.isEmpty()) {
            Box(Modifier.fillMaxWidth().height(160.dp).clip(RoundedCornerShape(18.dp)).background(pal.cardSurface), contentAlignment = Alignment.Center) {
                Text("Belum ada item di rak ini.", color = pal.textSecondary, fontSize = 14.sp)
            }
        } else {
            items.chunked(5).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    row.forEach { item ->
                        Column(
                            Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(pal.cardSurface)
                                .clickable {
                                    if (item.kind == "song" && gridSongs.isNotEmpty()) {
                                        val idx = gridSongs.indexOfFirst { it.id == item.id }.coerceAtLeast(0)
                                        app.playSong(gridSongs[idx], gridSongs, idx)
                                    } else {
                                        app.openShelfItem(item)
                                    }
                                }
                                .padding(10.dp)
                        ) {
                            CoverArtImage(item.thumbnailUrl, item.title, Modifier.fillMaxWidth().aspectRatio(1f).clip(if (item.kind == "artist") CircleShape else RoundedCornerShape(12.dp)))
                            Spacer(Modifier.height(8.dp))
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(item.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(item.subtitle, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                if (item.kind == "song") {
                                    Icon(
                                        Icons.Rounded.MoreHoriz, "Opsi", tint = pal.textMuted,
                                        modifier = Modifier.size(16.dp).clickable {
                                            app.contextMenuSong = Song(item.id, item.title, item.subtitle, durationSec = item.durationSec, thumbnailUrl = item.thumbnailUrl)
                                        }
                                    )
                                }
                            }
                        }
                    }
                    repeat(5 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
fun ArtistOrAlbumDetailScreen(app: AppController, browseId: String, initialTitle: String, initialSubtitle: String, initialThumb: String?, isArtist: Boolean) {
    val pal = LocalAuvaPalette.current
    var col by remember(browseId) { mutableStateOf<YouTubeMusicClient.CollectionResult?>(null) }
    var loading by remember(browseId) { mutableStateOf(true) }
    var reloadKey by remember(browseId) { mutableStateOf(0) }

    LaunchedEffect(browseId, reloadKey) {
        loading = true
        col = runCatching { app.ytm.fetchCollection(browseId, app.settings.contentCountry, app.settings.language) }.getOrNull()
        loading = false
    }

    if (loading) {
        Column(Modifier.fillMaxSize().padding(start = 88.dp, end = 28.dp, top = 74.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
                }
                Text(initialTitle, color = pal.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            }
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = pal.textPrimary)
            }
        }
        return
    }
    val res = col
    if (res == null) {
        Column(Modifier.fillMaxSize().padding(start = 88.dp, end = 28.dp, top = 74.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
                }
                Text(initialTitle, color = pal.textPrimary, fontSize = 28.sp, fontWeight = FontWeight.ExtraBold)
            }
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.cardSurface).padding(20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Gagal memuat detail halaman.", color = pal.textSecondary, fontSize = 14.sp)
                Button(
                    onClick = { reloadKey++ },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Coba lagi", fontWeight = FontWeight.Bold) }
            }
        }
        return
    }

    TrackCollectionView(
        app = app,
        title = res.title.ifBlank { initialTitle },
        subtitle = res.subtitle.ifBlank { initialSubtitle },
        coverUrl = res.thumbnailUrl ?: initialThumb,
        songs = res.songs,
        extraActions = {
            if (res.songs.isNotEmpty()) {
                OutlinedButton(onClick = {
                    val pl = app.db.createPlaylist(res.title.ifBlank { initialTitle }, author = if (isArtist) "Artis" else "Album", thumbnailUrl = res.thumbnailUrl)
                    res.songs.forEach { app.db.addSongToPlaylist(pl.id, it) }
                    app.refreshLibraryFromDb()
                    app.showToast("Disimpan ke Pustaka: ${pl.title}")
                }) { Text("Simpan ke Pustaka") }
            }
        },
        footerContent = {
            if (res.albums.isNotEmpty()) {
                Spacer(Modifier.height(26.dp))
                Text("Album", color = pal.textPrimary, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    items(res.albums) { alb ->
                        Column(Modifier.width(148.dp).clickable { app.openShelfItem(alb) }) {
                            CoverArtImage(alb.thumbnailUrl, alb.title, Modifier.size(148.dp).clip(RoundedCornerShape(14.dp)))
                            Spacer(Modifier.height(6.dp))
                            Text(alb.title, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(alb.subtitle, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1)
                        }
                    }
                }
            }
            if (res.singles.isNotEmpty()) {
                Spacer(Modifier.height(24.dp))
                Text("Single & EP", color = pal.textPrimary, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    items(res.singles) { sng ->
                        Column(Modifier.width(148.dp).clickable { app.openShelfItem(sng) }) {
                            CoverArtImage(sng.thumbnailUrl, sng.title, Modifier.size(148.dp).clip(RoundedCornerShape(14.dp)))
                            Spacer(Modifier.height(6.dp))
                            Text(sng.title, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(sng.subtitle, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1)
                        }
                    }
                }
            }
            if (res.relatedArtists.isNotEmpty()) {
                Spacer(Modifier.height(24.dp))
                Text("Artis Serupa", color = pal.textPrimary, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    items(res.relatedArtists) { ar ->
                        Column(Modifier.width(114.dp).clickable { app.openShelfItem(ar) }, horizontalAlignment = Alignment.CenterHorizontally) {
                            CoverArtImage(ar.thumbnailUrl, ar.title, Modifier.size(104.dp).clip(CircleShape))
                            Spacer(Modifier.height(6.dp))
                            Text(ar.title, color = pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    )
}

@Composable
fun ExternalPreviewScreen(app: AppController, route: NavRoute.ExternalPreview) {
    TrackCollectionView(
        app = app,
        title = route.title.ifBlank { "Pratinjau ${route.sourceLabel}" },
        subtitle = "Dari ${route.sourceLabel} • ${route.songs.size} lagu ditemukan",
        coverUrl = route.songs.firstOrNull()?.thumbnailUrl,
        songs = route.songs,
        extraActions = {
            if (route.songs.isNotEmpty()) {
                Button(onClick = {
                    val pl = app.db.createPlaylist(route.title.ifBlank { "Playlist ${route.sourceLabel}" }, author = route.sourceLabel, importedFrom = route.sourceLabel)
                    route.songs.forEach { app.db.addSongToPlaylist(pl.id, it) }
                    app.refreshLibraryFromDb()
                    app.showToast("${route.songs.size} lagu disimpan ke Pustaka!")
                    app.navigate(NavRoute.PlaylistDetail(pl.id))
                }) { Text("Simpan ke Pustaka") }
            }
        }
    )
}
