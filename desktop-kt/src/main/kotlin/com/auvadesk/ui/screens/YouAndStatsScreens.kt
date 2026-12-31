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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.StatsSnapshot
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.AuvaImageCache
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.shaders.AnimatedStreakFlame
import com.auvadesk.ui.shaders.StreakTiers
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

private fun friendlySoundStyleName(id: String): String = when (id) {
    "asli" -> "Asli"
    "bass_tebal" -> "Bass tebal"
    "jernih" -> "Jernih"
    "lirih" -> "Lirih"
    "konser" -> "Konser"
    "keliling" -> "8D"
    "lofi" -> "Lo-fi"
    "slowed_reverb" -> "Slowed + reverb"
    "sped_up" -> "Sped up"
    "nightcore" -> "Nightcore"
    else -> id.replace("_", " ").replaceFirstChar { it.uppercase() }
}

/**
 * Kamu Screen:
 *  - Top 2 cards: Akun AuvaDesk (with real avatar fallback) + YouTube Music
 *  - Middle 3 bento cards: Animated 3-pronged Streak Flame, Minggu ini 7-day bars, Paling sering 28 hari
 *  - Bottom unified grouped action list: Tebak Lagu, Pengaturan, Suara, Performa, Impor playlist, Kilas balik
 */
@Composable
fun YouScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val st = app.stats
    val tier = StreakTiers.forDays(st.currentStreakDays)
    val nextTier = StreakTiers.nextTier(st.currentStreakDays)
    val weekTotalMin = st.weeklyMinutes.sum()
    val todayIdx = (LocalDate.now().dayOfWeek.value - 1).coerceIn(0, 6)
    val maxDayMin = (st.weeklyMinutes.maxOrNull() ?: 1).coerceAtLeast(1)
    val top28 = st.topSongs28d.ifEmpty { st.topSongs }

    val avatarUrl = app.settings.profileAvatar
    var avatarBmp by remember(avatarUrl) { mutableStateOf<ImageBitmap?>(AuvaImageCache.peek(avatarUrl)) }
    LaunchedEffect(avatarUrl) {
        avatarBmp = if (avatarUrl.isNotBlank()) AuvaImageCache.load(avatarUrl) else null
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text("Kamu", color = pal.textPrimary, fontSize = 42.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.0).sp)

        // Top 2 Cards: Akun AuvaDesk + YouTube Music
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(114.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.cardSurface)
                    .clickable { app.navigate(NavRoute.Account) }
                    .padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Box(
                    modifier = Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF1F87C9)),
                    contentAlignment = Alignment.Center
                ) {
                    val bmp = avatarBmp
                    if (bmp != null) {
                        Image(bmp, "Avatar", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        val init = app.settings.profileName.firstOrNull()?.uppercaseChar()?.toString() ?: "A"
                        Text(init, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Column(Modifier.weight(1f)) {
                    Text("Akun AuvaDesk", color = pal.skyBlue, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(app.settings.profileName.ifBlank { "Pendengar AuvaDesk" }, color = pal.textPrimary, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(app.settings.profileHandle.ifBlank { "@auvadesk" }, color = pal.textSecondary, fontSize = 12.5.sp)
                }
                Icon(Icons.Rounded.ChevronRight, null, tint = pal.textMuted)
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .height(114.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.cardSurface)
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.size(20.dp).clip(CircleShape).background(Color(0xFFFF0033)), contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.PlayArrow, null, tint = Color.White, modifier = Modifier.size(13.dp))
                        }
                        Text("YouTube Music", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold)
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        if (app.accountInfo.signedIn) "Terhubung sebagai ${app.accountInfo.name ?: app.accountInfo.handle}"
                        else "Lagu yang disukai, playlist, dan rekomendasi.",
                        color = pal.textSecondary,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(18.dp))
                            .background(pal.activePillBg)
                            .clickable {
                                if (app.accountInfo.signedIn) app.navigate(NavRoute.Account)
                                else app.signInGoogleViaChrome()
                            }
                            .padding(horizontal = 16.dp, vertical = 7.dp)
                    ) {
                        Text(
                            if (app.accountInfo.signedIn) "Kelola akun" else "Hubungkan",
                            color = pal.activePillInk,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        // Middle 3 Bento Cards (Streak Flame | Minggu ini | Paling sering 28 hari)
        Row(Modifier.fillMaxWidth().height(198.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(
                modifier = Modifier
                    .weight(0.95f)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.cardSurface)
                    .clickable { app.navigate(NavRoute.Streak) }
                    .padding(18.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    AnimatedStreakFlame(days = st.currentStreakDays, modifier = Modifier.size(92.dp))
                    Column {
                        Text(tier.name, color = pal.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text("${st.currentStreakDays}", color = pal.textPrimary, fontSize = 44.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 46.sp)
                        Text("hari beruntun", color = pal.textSecondary, fontSize = 12.5.sp)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val remain = nextTier?.let { (it.minDays - st.currentStreakDays).coerceAtLeast(0) } ?: 0
                    val prog = if (nextTier != null && nextTier.minDays > tier.minDays) {
                        ((st.currentStreakDays - tier.minDays).toFloat() / (nextTier.minDays - tier.minDays)).coerceIn(0.05f, 1f)
                    } else 1f
                    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(pal.chipBg)) {
                        Box(Modifier.fillMaxWidth(prog).fillMaxHeight().background(tier.midColor))
                    }
                    Text(
                        if (nextTier != null) "$remain hari lagi menuju ${nextTier.name}" else "Semua api terbuka",
                        color = pal.textSecondary,
                        fontSize = 11.5.sp
                    )
                }
            }

            Column(
                modifier = Modifier
                    .weight(1.1f)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.cardSurface)
                    .clickable { app.navigate(NavRoute.Stats) }
                    .padding(18.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Minggu ini", color = pal.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text("Hari ini ${st.todayMinutes} menit >", color = pal.textSecondary, fontSize = 12.sp)
                }
                Text("$weekTotalMin menit", color = pal.textPrimary, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold)
                val dayLabels = listOf("S", "S", "R", "K", "J", "S", "M")
                Row(
                    modifier = Modifier.fillMaxWidth().height(92.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.Bottom
                ) {
                    st.weeklyMinutes.forEachIndexed { idx, mins ->
                        val isToday = idx == todayIdx
                        val fillRatio = (mins.toFloat() / maxDayMin).coerceIn(if (mins > 0) 0.18f else 0f, 1f)
                        Column(modifier = Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(pal.subtleBg),
                                contentAlignment = Alignment.BottomCenter
                            ) {
                                if (fillRatio > 0f) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .fillMaxHeight(fillRatio)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (isToday) pal.skyBlue else pal.textSecondary.copy(alpha = 0.45f))
                                    )
                                }
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(
                                dayLabels[idx],
                                color = if (isToday) pal.textPrimary else pal.textMuted,
                                fontSize = 10.5.sp,
                                fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal
                            )
                        }
                    }
                }
            }

            Column(
                modifier = Modifier
                    .weight(1.25f)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.cardSurface)
                    .clickable { app.navigate(NavRoute.Stats) }
                    .padding(18.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("★ Paling sering, 28 hari", color = pal.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Icon(Icons.Rounded.ChevronRight, null, tint = pal.textMuted, modifier = Modifier.size(16.dp))
                }
                if (top28.isEmpty()) {
                    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Text("Belum ada lagu yang kamu dengar.", color = pal.textMuted, fontSize = 12.5.sp)
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        top28.take(3).forEachIndexed { idx, ts ->
                            Row(
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable { app.playSong(ts.song) },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text("${idx + 1}", color = pal.textMuted, fontSize = 12.sp, modifier = Modifier.width(14.dp))
                                CoverArtImage(ts.song.thumbnailUrl, ts.song.title, Modifier.size(34.dp).clip(RoundedCornerShape(7.dp)))
                                Column(Modifier.weight(1f)) {
                                    Text(ts.song.title, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(ts.song.artistNames, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Text(ts.song.durationSec?.let { app.formatDuration(it.toDouble()) } ?: "", color = pal.textSecondary, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }

        Column(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface)
        ) {
            val bestScore = app.tebakScores.firstOrNull()?.score
            YouActionRow(Icons.Rounded.SportsEsports, "Tebak Lagu", bestScore?.let { "Skor terbaik $it" } ?: "Tebak judul lagu dari 1 detik") { app.navigate(NavRoute.GuessSong) }
            HorizontalDivider(color = pal.divider, modifier = Modifier.padding(horizontal = 20.dp))
            YouActionRow(Icons.Rounded.Settings, "Pengaturan", "Tampilan, pemutaran, lirik, penyimpanan, dan lainnya") { app.navigate(NavRoute.Settings()) }
            HorizontalDivider(color = pal.divider, modifier = Modifier.padding(horizontal = 20.dp))
            YouActionRow(Icons.Rounded.GraphicEq, "Suara", friendlySoundStyleName(app.settings.eq.soundStyle)) { app.navigate(NavRoute.Sound) }
            HorizontalDivider(color = pal.divider, modifier = Modifier.padding(horizontal = 20.dp))
            YouActionRow(Icons.Rounded.Bolt, "Performa", when (app.settings.performanceTier) { "saver" -> "Hemat"; "balanced" -> "Seimbang"; else -> "Jernih" }) { app.navigate(NavRoute.Performance) }
            HorizontalDivider(color = pal.divider, modifier = Modifier.padding(horizontal = 20.dp))
            YouActionRow(Icons.Rounded.FileUpload, "Impor playlist", "Tautan, file CSV/M3U, atau Spotify") { app.navigate(NavRoute.ImportPlaylist) }
            HorizontalDivider(color = pal.divider, modifier = Modifier.padding(horizontal = 20.dp))
            YouActionRow(Icons.Rounded.AutoAwesome, "Kilas balik", "Cerita musik & karakter pendengar kamu") { app.navigate(NavRoute.Recap) }
        }
    }
}

@Composable
private fun YouActionRow(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, title, tint = pal.textSecondary, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(14.dp))
        Text(title, color = pal.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        Text(subtitle, color = pal.textSecondary, fontSize = 12.5.sp)
        Spacer(Modifier.width(8.dp))
        Icon(Icons.Rounded.ChevronRight, null, tint = pal.textMuted, modifier = Modifier.size(18.dp))
    }
}

/**
 * Statistik Screen with async time-range filtering, clickable Top Artists, and 24-hour listening distribution chart.
 */
@Composable
fun StatsScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    var rangeDays by remember { mutableStateOf<Int?>(28) }
    var snap by remember { mutableStateOf(app.stats) }

    LaunchedEffect(rangeDays, app.stats.totalPlays) {
        snap = withContext(Dispatchers.IO) { runCatching { app.db.getStats(rangeDays) }.getOrDefault(StatsSnapshot()) }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Statistik", color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.weight(1f))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(1 to "Hari", 7 to "Minggu", 28 to "28 hari", 365 to "Tahun", null to "Sejak awal").forEach { (d, lbl) ->
                    val sel = rangeDays == d
                    Box(
                        Modifier.clip(RoundedCornerShape(14.dp))
                            .background(if (sel) pal.activePillBg else pal.cardSurface)
                            .clickable { rangeDays = d }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            StatKpiCard("Waktu dengar", "${snap.totalPlayedMs / 60_000L} mnt", Modifier.weight(1f))
            StatKpiCard("Total putar", "${snap.totalPlays}x", Modifier.weight(1f))
            StatKpiCard("Lagu unik", "${snap.uniqueSongs}", Modifier.weight(1f))
            StatKpiCard("Artis unik", "${snap.uniqueArtists}", Modifier.weight(1f))
            StatKpiCard("Streak terpanjang", "${snap.longestStreakDays} hari", Modifier.weight(1f))
        }

        // 24-Hour Listening Activity Bar Chart
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val maxHour = (snap.hourlyPlays.maxOrNull() ?: 1).coerceAtLeast(1)
            val peakHour = snap.hourlyPlays.indices.maxByOrNull { snap.hourlyPlays[it] } ?: 0
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Aktivitas per Jam (24 Jam)", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(String.format("Puncak: %02d:00 (%d putar)", peakHour, snap.hourlyPlays.getOrElse(peakHour) { 0 }), color = pal.skyBlue, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
            Row(Modifier.fillMaxWidth().height(92.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) {
                snap.hourlyPlays.forEachIndexed { h, cnt ->
                    val ratio = if (cnt > 0) (cnt.toFloat() / maxHour).coerceIn(0.14f, 1f) else 0f
                    Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(5.dp)).background(pal.subtleBg),
                            contentAlignment = Alignment.BottomCenter
                        ) {
                            if (ratio > 0f) {
                                Box(
                                    Modifier.fillMaxWidth().fillMaxHeight(ratio).clip(RoundedCornerShape(5.dp))
                                        .background(if (h == peakHour) pal.skyBlue else pal.accent.copy(alpha = 0.72f))
                                )
                            }
                        }
                        Spacer(Modifier.height(3.dp))
                        Text(if (h % 3 == 0) String.format("%02d", h) else "", color = pal.textMuted, fontSize = 9.5.sp)
                    }
                }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Lagu paling sering diputar", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                if (snap.topSongs.isEmpty()) Text("Belum ada data di rentang ini.", color = pal.textMuted, fontSize = 13.sp)
                snap.topSongs.take(8).forEachIndexed { idx, ts ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { app.playSong(ts.song) }.padding(6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("${idx + 1}", color = pal.textMuted, modifier = Modifier.width(18.dp))
                        CoverArtImage(ts.song.thumbnailUrl, ts.song.title, Modifier.size(38.dp).clip(RoundedCornerShape(8.dp)))
                        Column(Modifier.weight(1f)) {
                            Text(ts.song.title, color = pal.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(ts.song.artistNames, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1)
                        }
                        Text("${ts.plays}x", color = pal.accent, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                    }
                }
            }

            Column(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(pal.cardSurface).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Artis paling sering diputar", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                if (snap.topArtists.isEmpty()) Text("Belum ada data di rentang ini.", color = pal.textMuted, fontSize = 13.sp)
                snap.topArtists.take(8).forEachIndexed { idx, ta ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable {
                            val matching = (snap.topSongs.map { it.song } + app.likedSongs).distinctBy { it.id }
                                .filter { it.artistNames.contains(ta.artist, ignoreCase = true) }
                            if (matching.isNotEmpty()) {
                                app.playQueue(matching, 0)
                                app.showToast("Memutar lagu dari ${ta.artist}")
                            } else {
                                app.navigate(NavRoute.Search)
                            }
                        }.padding(6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("${idx + 1}", color = pal.textMuted, modifier = Modifier.width(18.dp))
                        CoverArtImage(ta.thumbnailUrl, ta.artist, Modifier.size(38.dp).clip(CircleShape))
                        Text(ta.artist, color = pal.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${ta.plays} kali", color = pal.textSecondary, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun StatKpiCard(label: String, value: String, modifier: Modifier) {
    val pal = LocalAuvaPalette.current
    Column(modifier.clip(RoundedCornerShape(18.dp)).background(pal.cardSurface).padding(16.dp)) {
        Text(label, color = pal.textSecondary, fontSize = 12.sp)
        Spacer(Modifier.height(4.dp))
        Text(value, color = pal.textPrimary, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
    }
}

/**
 * Streak Screen: Interactive 10 animated Bezier Flame Tiers (Redup..Galaksi), monthly calendar with weekday headers & 15-min Streak Recovery badge!
 */
@Composable
fun StreakScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val st = app.stats
    var previewTier by remember(st.currentStreakDays) { mutableStateOf(StreakTiers.forDays(st.currentStreakDays)) }
    var month by remember { mutableStateOf(YearMonth.now()) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Streak", color = pal.textPrimary, fontSize = 36.sp, fontWeight = FontWeight.ExtraBold)
        }

        Row(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(pal.cardSurface).padding(24.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(24.dp)
        ) {
            AnimatedStreakFlame(days = st.currentStreakDays, tierOverride = previewTier, modifier = Modifier.size(150.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(previewTier.name, color = previewTier.midColor, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    if (st.streakRecoveredToday) {
                        Box(Modifier.clip(RoundedCornerShape(8.dp)).background(Color(0xFF16A34A).copy(alpha = 0.25f)).padding(horizontal = 8.dp, vertical = 2.dp)) {
                            Text("Pemulihan 15 mnt aktif ✓", color = Color(0xFF4ADE80), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
                Text("${st.currentStreakDays} hari beruntun", color = pal.textPrimary, fontSize = 38.sp, fontWeight = FontWeight.ExtraBold)
                Text("Terpanjang: ${st.longestStreakDays} hari • Hari ini: ${st.todayMinutes} menit", color = pal.textSecondary, fontSize = 13.5.sp)
                Text(
                    if (st.todayMinutes >= 2) "Streak hari ini sudah aman terjaga!"
                    else "Dengarkan 2 menit hari ini untuk menjaga streak. (15 menit untuk memulihkan 1 hari terlewat)",
                    color = pal.textSecondary, fontSize = 12.5.sp
                )
            }
        }

        Text("Api kamu (10 Tingkat)", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        StreakTiers.ALL.chunked(5).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { t ->
                    val unlocked = st.currentStreakDays >= t.minDays || st.longestStreakDays >= t.minDays
                    val selected = previewTier.index == t.index
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(18.dp))
                            .background(if (selected) pal.cardSurfaceHover else pal.cardSurface)
                            .border(if (selected) 1.5.dp else 0.dp, if (selected) t.midColor else Color.Transparent, RoundedCornerShape(18.dp))
                            .clickable { previewTier = t }
                            .padding(14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        AnimatedStreakFlame(days = t.minDays.coerceAtLeast(1), tierOverride = t, modifier = Modifier.size(66.dp))
                        Spacer(Modifier.height(6.dp))
                        Text(t.name, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                        Text("${t.minDays} hari${if (unlocked) " ✓" else ""}", color = if (unlocked) t.midColor else pal.textMuted, fontSize = 11.5.sp)
                    }
                }
            }
        }

        // Monthly Activity Calendar with Weekday Column Headers
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { month = month.minusMonths(1) }) { Icon(Icons.Rounded.ChevronLeft, "Bulan sebelumnya", tint = pal.textPrimary) }
                Text(
                    "${month.month.getDisplayName(TextStyle.FULL, Locale("id", "ID"))} ${month.year}",
                    color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold
                )
                IconButton(onClick = { month = month.plusMonths(1) }) { Icon(Icons.Rounded.ChevronRight, "Bulan berikutnya", tint = pal.textPrimary) }
            }
            Spacer(Modifier.height(6.dp))
            Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min").forEach { wd ->
                    Text(wd, color = pal.textMuted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                }
            }
            val daysInMonth = month.lengthOfMonth()
            val offset = (month.atDay(1).dayOfWeek.value - 1)
            val cells = List(offset) { null } + (1..daysInMonth).map { month.atDay(it) }
            cells.chunked(7).forEach { week ->
                Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    week.forEach { d ->
                        val active = d != null && d.toString() in st.activeDaySet
                        Box(
                            modifier = Modifier.weight(1f).height(34.dp).clip(RoundedCornerShape(10.dp))
                                .background(if (active) pal.skyBlue else if (d != null) pal.subtleBg else Color.Transparent),
                            contentAlignment = Alignment.Center
                        ) {
                            if (d != null) {
                                Text(
                                    "${d.dayOfMonth}",
                                    color = if (active) Color(0xFF061018) else pal.textSecondary,
                                    fontSize = 12.sp,
                                    fontWeight = if (active) FontWeight.Bold else FontWeight.Normal
                                )
                            }
                        }
                    }
                    repeat(7 - week.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

/**
 * Kilas Balik (Recap): 8 Interactive Story Slides + Real Habit-Based Listener Persona + Close & Music Controls.
 */
@Composable
fun RecapScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val st = app.stats
    var slideIdx by remember { mutableStateOf(0) }
    val topSong = st.topSongs.firstOrNull()
    val topArtist = st.topArtists.firstOrNull()
    val totalMin = (st.totalPlayedMs / 60_000L).toInt()
    val peakHour = st.hourlyPlays.indices.maxByOrNull { st.hourlyPlays[it] } ?: 20

    // Real listening-habit driven persona classification!
    val persona = remember(st, peakHour) {
        val replayRatio = if (st.uniqueSongs > 0) st.totalPlays.toFloat() / st.uniqueSongs else 1f
        when {
            st.currentStreakDays >= 30 || st.longestStreakDays >= 30 ->
                Triple("Sang Garuda", "Teguh • Tangguh • Berdedikasi", "Kamu mendengarkan musik hampir setiap hari tanpa putus.")
            peakHour >= 22 || peakHour <= 3 ->
                Triple("Sang Burung Hantu", "Tenang • Peka • Larut malam", "Sebagian besar waktumu bersama musik terjadi di keheningan malam.")
            peakHour in 5..9 ->
                Triple("Sang Ayam Jago", "Cerah • Awal hari • Produktif", "Pagi hari selalu kamu mulai dengan lagu pilihan.")
            st.uniqueArtists >= 25 ->
                Triple("Sang Kupu-kupu", "Warna-warni • Beragam • Dinamis", "Kamu menjelajah banyak artis dan suasana musik berbeda.")
            replayRatio >= 3.2f ->
                Triple("Sang Kucing", "Santai • Hangat • Nyaman", "Kamu suka memutar ulang lagu-lagu kenyamanan favoritmu.")
            st.totalPlays >= 100 ->
                Triple("Sang Naga", "Kuat • Gigih • Penjelajah", "Kamu sangat aktif menemukan dan menikmati koleksi lagumu.")
            peakHour in 10..16 ->
                Triple("Sang Lebah", "Aktif • Konsisten • Fokus", "Musik menemani aktivitas produktifmu sepanjang siang.")
            else ->
                Triple("Sang Lumba-lumba", "Adaptif • Ceria • Mengalir", "Seleramu fleksibel dari santai hingga penuh semangat.")
        }
    }

    val slides = listOf(
        Triple("Kilas balik ${LocalDate.now().year}", "$totalMin menit didengar", "${st.totalPlays} kali putar • ${st.uniqueSongs} lagu • ${st.uniqueArtists} artis"),
        Triple("Karakter pendengar kamu", persona.first, "${persona.second}\n\n${persona.third}"),
        Triple("Lagu andalan kamu", topSong?.song?.title ?: "Belum ada lagu", topSong?.let { "${it.song.artistNames} • Diputar ${it.plays} kali" } ?: "Putar beberapa lagu dulu"),
        Triple("Artis andalan kamu", topArtist?.artist ?: "Belum ada artis", topArtist?.let { "Diputar ${it.plays} kali sepanjang periode ini" } ?: ""),
        Triple("Jam paling aktif", String.format("%02d:00 - %02d:00", peakHour, (peakHour + 2) % 24), "Waktu favorit kamu memutar musik di AuvaDesk"),
        Triple("Api Streak kamu", "${st.longestStreakDays} hari terpanjang", "Saat ini: ${st.currentStreakDays} hari beruntun (${StreakTiers.forDays(st.currentStreakDays).name})"),
        Triple("Pustaka kamu", "${st.likedCount} lagu disukai", "${st.playlistCount} playlist • ${st.localCount} musik perangkat"),
        Triple("Terima kasih telah mendengarkan", "AuvaDesk ${LocalDate.now().year}", "Terus ciptakan momen musikmu setiap hari.")
    )

    val gradients = listOf(
        listOf(Color(0xFF0E2A38), Color(0xFF07131A)),
        listOf(Color(0xFF3A1845), Color(0xFF120818)),
        listOf(Color(0xFF3E2212), Color(0xFF140B07)),
        listOf(Color(0xFF12362B), Color(0xFF061612))
    )

    Column(
        modifier = Modifier.fillMaxSize().padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Row(
            Modifier.widthIn(max = 680.dp).fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            slides.indices.forEach { i ->
                Box(
                    Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp))
                        .background(if (i <= slideIdx) pal.textPrimary else pal.chipBg)
                        .clickable { slideIdx = i }
                )
            }
        }
        Spacer(Modifier.height(18.dp))

        val cur = slides[slideIdx]
        Box(
            modifier = Modifier
                .widthIn(max = 680.dp)
                .fillMaxWidth()
                .height(390.dp)
                .clip(RoundedCornerShape(28.dp))
                .background(Brush.linearGradient(gradients[slideIdx % gradients.size]))
                .padding(32.dp)
        ) {
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(cur.first, color = Color(0xFF90C4FF), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${slideIdx + 1} / ${slides.size}", color = Color.White.copy(alpha = 0.55f), fontSize = 12.sp)
                        Box(
                            Modifier.size(30.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.14f))
                                .clickable {
                                    if (app.isPlaying) app.toggleMute()
                                    else topSong?.song?.let { app.playSong(it) }
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                if (app.muted || !app.isPlaying) Icons.Rounded.MusicOff else Icons.Rounded.MusicNote,
                                "Musik latar", tint = Color.White, modifier = Modifier.size(16.dp)
                            )
                        }
                        Box(
                            Modifier.size(30.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.14f))
                                .clickable { app.navigateBack() },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Rounded.Close, "Tutup Kilas Balik", tint = Color.White, modifier = Modifier.size(16.dp))
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(cur.second, color = Color.White, fontSize = 40.sp, lineHeight = 44.sp, fontWeight = FontWeight.ExtraBold)
                    Text(cur.third, color = Color.White.copy(alpha = 0.80f), fontSize = 16.sp, lineHeight = 23.sp)
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    OutlinedButton(onClick = { slideIdx = (slideIdx - 1).coerceAtLeast(0) }, enabled = slideIdx > 0) { Text("Sebelumnya", color = Color.White) }
                    TextButton(onClick = { topSong?.song?.let { app.playSong(it) } }) {
                        Text("Putar lagu andalan", color = Color(0xFF90C4FF))
                    }
                    Button(
                        onClick = { if (slideIdx < slides.lastIndex) slideIdx++ else app.navigateBack() },
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black)
                    ) { Text(if (slideIdx < slides.lastIndex) "Berikutnya" else "Selesai", fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}
