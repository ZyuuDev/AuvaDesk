package com.auvadesk.ui.screens

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.ShelfItem
import com.auvadesk.core.Song
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.theme.LocalAuvaPalette
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlin.math.abs

/**
 * Beranda Screen matching ref_01_beranda.png 1:1:
 *  - Left hero: "Lagu jam segini  <hari>, <HH.mm>", giant 2-line greeting ("Selamat\nsore"),
 *    artist summary + track count/minutes, white "Putar" pill + 3 round glass icons (Acak, Antrean, +)
 *  - Right side: 2 light-frosted Liquid Glass widgets ("Kilas balik 2026" & "Belum selesai")
 *    each with 3-cover fanned overlapping stack on the left!
 *  - Shelf tab strip with ONLY ONE right button ("Semua rak")
 *  - Stepped cascading height spine carousel (expanded active card 250dp with 2x2 collage + white circular play button;
 *    adjacent vertical spine cards cascade progressively shorter from 250dp down to 164dp, bottom-aligned!)
 */
@Composable
fun HomeScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scrollState = rememberScrollState()
    var showRecapWidget by remember { mutableStateOf(true) }

    val now = LocalTime.now()
    val (greetLine1, greetLine2, dayPeriod) = remember(now.hour) {
        when (now.hour) {
            in 4..10 -> Triple("Selamat", "pagi", "pagi")
            in 11..14 -> Triple("Selamat", "siang", "siang")
            in 15..18 -> Triple("Selamat", "sore", "sore")
            else -> Triple("Selamat", "malam", "malam")
        }
    }
    val dayName = when (LocalDate.now().dayOfWeek) {
        DayOfWeek.MONDAY -> "Senin"
        DayOfWeek.TUESDAY -> "Selasa"
        DayOfWeek.WEDNESDAY -> "Rabu"
        DayOfWeek.THURSDAY -> "Kamis"
        DayOfWeek.FRIDAY -> "Jumat"
        DayOfWeek.SATURDAY -> "Sabtu"
        DayOfWeek.SUNDAY -> "Minggu"
    }
    val clockStr = now.format(DateTimeFormatter.ofPattern("HH.mm"))

    // Build curated "Lagu jam segini" pool from history + liked + home quick picks
    val vibeSongs: List<Song> = remember(app.likedSongs, app.stats.recentHistory, app.homeFeed) {
        val list = mutableListOf<Song>()
        val seen = HashSet<String>()
        app.stats.recentHistory.forEach { if (seen.add(it.song.id)) list.add(it.song) }
        app.likedSongs.forEach { if (seen.add(it.id)) list.add(it) }
        app.homeFeed.sections.flatMap { it.items }.filter { it.kind == "song" }.forEach { si ->
            if (seen.add(si.id)) list.add(Song(si.id, si.title, si.subtitle, durationSec = si.durationSec, thumbnailUrl = si.thumbnailUrl))
        }
        list.take(30)
    }

    val topArtistsSummary = remember(vibeSongs) {
        val names = vibeSongs.map { it.artistNames.substringBefore(",").trim() }.filter { it.isNotEmpty() }.distinct()
        val head = names.take(3).joinToString(", ")
        val extra = (names.size - 3).coerceAtLeast(0)
        val totalMin = (vibeSongs.sumOf { it.durationSec ?: 210 } / 60).coerceAtLeast(1)
        if (head.isEmpty()) "Putar lagu untuk memulai mix harianmu."
        else "$head${if (extra > 0) ", dan $extra lainnya" else ""}. ${vibeSongs.size} lagu, $totalMin menit."
    }

    // Deduplicated shelf tabs from homeFeed + built-in sections
    val shelves = remember(app.homeFeed, app.stats, app.likedSongs) {
        val list = mutableListOf<Pair<String, List<ShelfItem>>>()
        val seenNames = HashSet<String>()
        fun addShelf(title: String, items: List<ShelfItem>) {
            val k = title.trim().lowercase()
            if (items.isNotEmpty() && seenNames.add(k)) list.add(title to items)
        }
        app.homeFeed.sections.forEach { sec -> addShelf(sec.title, sec.items) }
        if (app.stats.topSongs.isNotEmpty()) {
            addShelf("Paling sering", app.stats.topSongs.map {
                ShelfItem(it.song.id, "song", it.song.title, it.song.artistNames, it.song.thumbnailUrl, it.song.durationSec)
            })
        }
        if (app.likedSongs.isNotEmpty()) {
            addShelf("Lagu disukai", app.likedSongs.take(15).map {
                ShelfItem(it.id, "song", it.title, it.artistNames, it.thumbnailUrl, it.durationSec)
            })
        }
        list
    }

    var activeShelfIdx by remember(shelves.size) { mutableStateOf(0) }
    val activeShelfItems = shelves.getOrNull(activeShelfIdx)?.second.orEmpty()
    var expandedCardIdx by remember(activeShelfIdx) { mutableStateOf(if (activeShelfItems.size > 2) 2 else 0) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scrollState)
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp)
    ) {
        // ---- TOP HERO ROW: Left Giant Greeting + Right Fanned Glass Widgets ----
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 26.dp),
            verticalAlignment = Alignment.Bottom
        ) {
            // Left Hero Block
            Column(modifier = Modifier.weight(1f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Lagu jam segini", color = Color(0xFF7CC4FF), fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                    Text("$dayName $dayPeriod, $clockStr", color = pal.textSecondary, fontSize = 13.sp)
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "$greetLine1\n$greetLine2",
                    color = pal.textPrimary,
                    fontSize = 66.sp,
                    lineHeight = 64.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = (-2.0).sp
                )
                Spacer(Modifier.height(14.dp))
                Text(topArtistsSummary, color = pal.textSecondary, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(16.dp))

                // Action Row: 1 white Putar pill + 3 round glass icons (Acak, Antrean, +)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Row(
                        modifier = Modifier
                            .height(42.dp)
                            .clip(RoundedCornerShape(21.dp))
                            .background(pal.activePillBg)
                            .clickable { if (vibeSongs.isNotEmpty()) app.playQueue(vibeSongs, 0) }
                            .padding(horizontal = 22.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Rounded.PlayArrow, "Putar", tint = pal.activePillInk, modifier = Modifier.size(20.dp))
                        Text("Putar", color = pal.activePillInk, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    }

                    RoundGlassAction(Icons.Rounded.Shuffle, "Acak", pal.glassTone, pal.isDark) {
                        if (vibeSongs.isNotEmpty()) app.playQueue(vibeSongs, 0, shuffled = true)
                    }
                    RoundGlassAction(Icons.Rounded.PlaylistAdd, "Tambah antrean", pal.glassTone, pal.isDark) {
                        vibeSongs.take(10).forEach { app.addToQueueEnd(it) }
                    }
                    RoundGlassAction(Icons.Rounded.Add, "Simpan sebagai playlist", pal.glassTone, pal.isDark) {
                        if (vibeSongs.isNotEmpty()) {
                            val pl = app.db.createPlaylist("Mix $dayName $dayPeriod")
                            vibeSongs.take(16).forEach { app.db.addSongToPlaylist(pl.id, it) }
                            app.refreshLibraryFromDb()
                            app.showToast("Tersimpan sebagai playlist: ${pl.title}")
                        }
                    }
                }
            }

            Spacer(Modifier.width(24.dp))

            // Right Fanned 3-Cover Light-Frosted Liquid Glass Widgets (matching ref_01_beranda.png)
            Column(
                modifier = Modifier.width(340.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (showRecapWidget) {
                    val recapCovers = remember(app.stats.topSongs, vibeSongs) {
                        (app.stats.topSongs.map { it.song.thumbnailUrl } + vibeSongs.map { it.thumbnailUrl }).filterNotNull().distinct().take(3)
                    }
                    val totalMin = (app.stats.totalPlayedMs / 60_000L).toInt()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(84.dp)
                            .liquidGlass(cornerRadius = 24.dp, tone = Color(0xFF9AC5D8), isDark = pal.isDark, alpha = 0.44f, shine = 0.92f)
                            .clip(RoundedCornerShape(24.dp))
                            .clickable { app.navigate(NavRoute.Recap) }
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FannedThreeCovers(recapCovers)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Kilas balik", color = pal.textSecondary, fontSize = 11.5.sp)
                            Text("${LocalDate.now().year}", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                            Text("$totalMin menit didengar", color = pal.textSecondary, fontSize = 11.5.sp)
                        }
                        Icon(
                            Icons.Rounded.Close, "Tutup", tint = pal.textSecondary,
                            modifier = Modifier.size(16.dp).clickable { showRecapWidget = false }
                        )
                    }
                }

                // "Belum selesai" Resume Widget
                val cur = app.currentSong ?: vibeSongs.firstOrNull()
                if (cur != null) {
                    val resumeCovers = remember(app.queue, cur) {
                        (listOf(cur.thumbnailUrl) + app.queue.map { it.thumbnailUrl }).filterNotNull().distinct().take(3)
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(84.dp)
                            .liquidGlass(cornerRadius = 24.dp, tone = Color(0xFF9AC5D8), isDark = pal.isDark, alpha = 0.44f, shine = 0.92f)
                            .clip(RoundedCornerShape(24.dp))
                            .clickable { app.playSong(cur) }
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FannedThreeCovers(resumeCovers)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Belum selesai", color = pal.textSecondary, fontSize = 11.5.sp)
                            Text(cur.title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("Lagu ${(app.queueIndex + 1).coerceAtLeast(1)} dari ${app.queue.size.coerceAtLeast(1)}", color = pal.textSecondary, fontSize = 11.5.sp)
                        }
                        Box(
                            modifier = Modifier.size(38.dp).clip(CircleShape).background(Color.White).clickable { app.togglePlayPause() },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar", tint = Color.Black, modifier = Modifier.size(22.dp))
                        }
                    }
                }
            }
        }

        // ---- SHELF TAB STRIP + SINGLE "Semua rak" BUTTON (exact ref_01_beranda.png) ----
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            LazyRow(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(20.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                itemsIndexed(shelves) { idx, (title, _) ->
                    val sel = idx == activeShelfIdx
                    Text(
                        text = title,
                        color = if (sel) Color.White else pal.textPrimary.copy(alpha = 0.56f),
                        fontSize = 18.sp,
                        fontWeight = if (sel) FontWeight.ExtraBold else FontWeight.Bold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { activeShelfIdx = idx }
                            .padding(vertical = 4.dp)
                    )
                }
            }
            Spacer(Modifier.width(16.dp))
            Box(
                modifier = Modifier
                    .liquidGlass(cornerRadius = 18.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.45f)
                    .clip(RoundedCornerShape(18.dp))
                    .clickable { app.navigate(NavRoute.AllShelves) }
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            ) {
                Text("Semua rak", color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        // ---- STEPPED CASCADING HEIGHT SPINE CAROUSEL (bottom-aligned, exact ref_01_beranda.png!) ----
        if (activeShelfItems.isNotEmpty()) {
            LazyRow(
                modifier = Modifier.fillMaxWidth().height(262.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.Bottom
            ) {
                itemsIndexed(activeShelfItems.take(14)) { idx, item ->
                    val isExpanded = idx == expandedCardIdx
                    val distFromActive = abs(idx - expandedCardIdx)
                    val targetW by animateDpAsState(if (isExpanded) 256.dp else 64.dp, spring(0.82f, 380f))
                    val targetH by animateDpAsState(
                        targetValue = when {
                            isExpanded -> 256.dp
                            distFromActive == 1 -> 248.dp
                            distFromActive == 2 -> 236.dp
                            distFromActive == 3 -> 222.dp
                            distFromActive == 4 -> 206.dp
                            distFromActive == 5 -> 192.dp
                            else -> 176.dp
                        },
                        animationSpec = spring(0.82f, 380f)
                    )

                    Box(
                        modifier = Modifier
                            .width(targetW)
                            .height(targetH)
                            .clip(RoundedCornerShape(20.dp))
                            .background(pal.cardSurface)
                            .clickable {
                                if (isExpanded) app.openShelfItem(item) else expandedCardIdx = idx
                            }
                    ) {
                        if (isExpanded) {
                            // Expanded 2x2 collage or full cover + bottom title/subtitle + white play button
                            CoverArtImage(item.thumbnailUrl, item.title, Modifier.fillMaxSize())
                            Box(
                                modifier = Modifier.fillMaxSize().background(
                                    Brush.verticalGradient(listOf(Color.Transparent, Color.Transparent, Color.Black.copy(alpha = 0.82f)))
                                )
                            )
                            Row(
                                modifier = Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(14.dp),
                                verticalAlignment = Alignment.Bottom
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(item.title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(item.subtitle, color = Color.White.copy(alpha = 0.78f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Spacer(Modifier.width(8.dp))
                                Box(
                                    modifier = Modifier.size(38.dp).clip(CircleShape).background(Color.White).clickable { app.openShelfItem(item) },
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(Icons.Rounded.PlayArrow, "Putar", tint = Color.Black, modifier = Modifier.size(22.dp))
                                }
                            }
                        } else {
                            // Collapsed vertical spine card with vertical title label along bottom-left!
                            CoverArtImage(item.thumbnailUrl, item.title, Modifier.fillMaxSize())
                            Box(
                                modifier = Modifier.fillMaxSize().background(
                                    Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.15f), Color.Black.copy(alpha = 0.75f)))
                                )
                            )
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(bottom = 14.dp, top = 14.dp)
                                    .layout { measurable, constraints ->
                                        val placeable = measurable.measure(
                                            constraints.copy(
                                                minWidth = 0,
                                                maxWidth = constraints.maxHeight,
                                                minHeight = 0,
                                                maxHeight = constraints.maxWidth
                                            )
                                        )
                                        layout(placeable.height, placeable.width) {
                                            placeable.placeWithLayer(
                                                x = -(placeable.width - placeable.height) / 2,
                                                y = (placeable.width - placeable.height) / 2
                                            ) {
                                                rotationZ = -90f
                                            }
                                        }
                                    },
                                contentAlignment = Alignment.CenterStart
                            ) {
                                Text(
                                    text = item.title,
                                    color = Color.White,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
        }

        // ---- BELOW-THE-FOLD SHELVES (Quick shortcuts: Rilis baru, Tangga lagu, Stasiun, + remaining shelves) ----
        Spacer(Modifier.height(34.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            QuickExplorePill("Rilis baru untuk kamu", Icons.Rounded.NewReleases) { app.navigate(NavRoute.NewReleases) }
            QuickExplorePill("Tangga lagu", Icons.Rounded.TrendingUp) { app.navigate(NavRoute.Charts) }
            QuickExplorePill("Stasiun Akrab", Icons.Rounded.Radio) { app.startStation("familiar") }
            QuickExplorePill("Stasiun Campur", Icons.Rounded.AutoAwesome) { app.startStation("mix") }
            QuickExplorePill("Stasiun Baru", Icons.Rounded.Explore) { app.startStation("new") }
        }

        shelves.drop(1).take(5).forEach { (title, items) ->
            Spacer(Modifier.height(28.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(title, color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text(
                    "Lihat semua",
                    color = pal.textSecondary,
                    fontSize = 12.5.sp,
                    modifier = Modifier.clip(RoundedCornerShape(8.dp))
                        .clickable { app.navigate(NavRoute.CollectionGrid(title, items)) }
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
            Spacer(Modifier.height(12.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                itemsIndexed(items.take(12)) { _, item ->
                    Column(
                        modifier = Modifier.width(156.dp).clip(RoundedCornerShape(14.dp))
                            .clickable { app.openShelfItem(item) }
                    ) {
                        CoverArtImage(
                            item.thumbnailUrl, item.title,
                            Modifier.size(156.dp).clip(if (item.kind == "artist") CircleShape else RoundedCornerShape(16.dp))
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(item.title, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(item.subtitle, color = pal.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun RoundGlassAction(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, tone: Color, isDark: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(42.dp)
            .liquidGlass(cornerRadius = 21.dp, tone = tone, isDark = isDark, alpha = 0.44f)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, desc, tint = Color.White, modifier = Modifier.size(19.dp))
    }
}

@Composable
private fun FannedThreeCovers(urls: List<String>) {
    Box(modifier = Modifier.width(86.dp).height(56.dp), contentAlignment = Alignment.CenterStart) {
        CoverArtImage(urls.getOrNull(2), null, Modifier.padding(start = 40.dp).size(42.dp).clip(RoundedCornerShape(10.dp)))
        CoverArtImage(urls.getOrNull(1), null, Modifier.padding(start = 20.dp).size(48.dp).clip(RoundedCornerShape(11.dp)))
        CoverArtImage(urls.getOrNull(0), null, Modifier.size(54.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(12.dp)))
    }
}

@Composable
private fun QuickExplorePill(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(16.dp))
            .background(pal.cardSurface)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(icon, label, tint = pal.accent, modifier = Modifier.size(16.dp))
        Text(label, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}
