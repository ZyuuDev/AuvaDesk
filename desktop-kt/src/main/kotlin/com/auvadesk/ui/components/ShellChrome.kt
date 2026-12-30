package com.auvadesk.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.*
import com.auvadesk.state.AppController
import com.auvadesk.ui.shaders.AnimatedStreakFlame
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlin.math.abs

/**
 * Floating transparent TopBar matching ref_01_beranda.png & ref_10_kamu_real.png:
 * Left: AuvaDesk arch mark + "AuvaDesk" wordmark
 * Right: Liquid Glass search pill ("Cari lagu, artis, atau lirik  Ctrl K"), animated Streak Flame pill, Avatar circle, Minimize/Maximize/Close
 */
@Composable
fun FloatingTopBar(
    app: AppController,
    onMinimize: () -> Unit,
    onMaximizeToggle: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val pal = LocalAuvaPalette.current
    val tone = pal.glassTone
    val isDark = pal.isDark

    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(64.dp)
            .padding(horizontal = 24.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // Brand Logo + Name
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(14.dp))
                .clickable { app.navigate(NavRoute.Home) }
                .padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            AuvaBrandLogo(color = pal.textPrimary, modifier = Modifier.size(26.dp))
            Text(
                text = "AuvaDesk",
                color = pal.textPrimary,
                fontSize = 15.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.2).sp
            )
        }

        Spacer(Modifier.weight(1f))

        // Right cluster: Search pill + Streak flame pill + Avatar + Window Controls
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Search trigger pill (Liquid Glass)
            Row(
                modifier = Modifier
                    .width(260.dp)
                    .height(38.dp)
                    .liquidGlass(cornerRadius = 19.dp, tone = tone, isDark = isDark, alpha = 0.44f)
                    .clip(RoundedCornerShape(19.dp))
                    .clickable { app.navigate(NavRoute.Search) }
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Search, contentDescription = "Cari", tint = pal.textSecondary, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    "Cari lagu, artis, atau lirik",
                    color = pal.textSecondary,
                    fontSize = 12.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text("Ctrl K", color = pal.textMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
            }

            // Animated Streak Flame Pill (Liquid Glass)
            Row(
                modifier = Modifier
                    .height(38.dp)
                    .liquidGlass(cornerRadius = 19.dp, tone = tone, isDark = isDark, alpha = 0.48f)
                    .clip(RoundedCornerShape(19.dp))
                    .clickable { app.navigate(NavRoute.Streak) }
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                AnimatedStreakFlame(
                    days = app.stats.currentStreakDays,
                    modifier = Modifier.size(20.dp)
                )
                Text(
                    text = "${app.stats.currentStreakDays}",
                    color = pal.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
            }

            // Profile Avatar Circle
            val initial = app.settings.profileName.firstOrNull()?.uppercaseChar()?.toString() ?: "A"
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF1F87C9))
                    .border(1.5.dp, Color.White.copy(alpha = 0.4f), CircleShape)
                    .clickable { app.navigate(NavRoute.Account) },
                contentAlignment = Alignment.Center
            ) {
                if (app.settings.profileAvatar.isNotBlank()) {
                    CoverArtImage(app.settings.profileAvatar, "Avatar", Modifier.fillMaxSize())
                } else {
                    Text(initial, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }

            Spacer(Modifier.width(4.dp))

            // Native minimal window controls (Minimize, Maximize, Close)
            WindowCtrlButton(Icons.Rounded.Remove, "Kecilkan", onMinimize)
            WindowCtrlButton(Icons.Rounded.CropSquare, "Ukuran jendela", onMaximizeToggle)
            WindowCtrlButton(Icons.Rounded.Close, "Tutup", onClose, isClose = true)
        }
    }
}

@Composable
private fun WindowCtrlButton(icon: ImageVector, desc: String, onClick: () -> Unit, isClose: Boolean = false) {
    val pal = LocalAuvaPalette.current
    Box(
        modifier = Modifier
            .size(30.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = desc, tint = if (isClose) pal.textPrimary else pal.textSecondary, modifier = Modifier.size(15.dp))
    }
}

/**
 * Floating Left Liquid Glass Pill Rail matching ref_01_beranda.png (collapsed) & ref_02_cari.png (expanded on hover)!
 * Zero layout shift on click: pure spring width expansion from 54dp to 198dp.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun FloatingLeftNavRail(
    app: AppController,
    modifier: Modifier = Modifier
) {
    val pal = LocalAuvaPalette.current
    var expanded by remember { mutableStateOf(false) }
    val railWidth by animateDpAsState(
        targetValue = if (expanded) 198.dp else 54.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 420f)
    )

    data class RailEntry(val label: String, val icon: ImageVector, val active: Boolean, val onClick: () -> Unit)

    val r = app.currentRoute
    val entries = listOf(
        RailEntry("Beranda", Icons.Rounded.Home, r is NavRoute.Home || r is NavRoute.AllShelves || r is NavRoute.NewReleases || r is NavRoute.Charts) { app.navigate(NavRoute.Home) },
        RailEntry("Cari", Icons.Rounded.Search, r is NavRoute.Search) { app.navigate(NavRoute.Search) },
        RailEntry("Pustaka", Icons.Rounded.MusicNote, r is NavRoute.Library || r is NavRoute.Liked || r is NavRoute.PlaylistDetail || r is NavRoute.History || r is NavRoute.Downloads || r is NavRoute.LocalMusic || r is NavRoute.ImportPlaylist) { app.navigate(NavRoute.Library) },
        RailEntry("Dengar Bersama", Icons.Rounded.Groups, r is NavRoute.Social) { app.navigate(NavRoute.Social) },
        RailEntry("Studio", Icons.Rounded.Album, r is NavRoute.Studio) { app.navigate(NavRoute.Studio()) },
        RailEntry("Kamu", Icons.Rounded.PersonOutline, r is NavRoute.You || r is NavRoute.Stats || r is NavRoute.Streak || r is NavRoute.Recap || r is NavRoute.GuessSong || r is NavRoute.Account) { app.navigate(NavRoute.You) },
        RailEntry("Pengaturan", Icons.Rounded.Settings, r is NavRoute.Settings || r is NavRoute.Sound || r is NavRoute.Performance || r is NavRoute.Cache) { app.navigate(NavRoute.Settings()) }
    )

    Column(
        modifier = modifier
            .width(railWidth)
            .onPointerEvent(PointerEventType.Enter) { expanded = true }
            .onPointerEvent(PointerEventType.Exit) { expanded = false }
            .liquidGlass(cornerRadius = 27.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.56f, shine = 0.85f)
            .padding(vertical = 8.dp, horizontal = 7.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        entries.forEach { item ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(if (item.active) pal.activePillBg else Color.Transparent)
                    .clickable(onClick = item.onClick)
                    .padding(horizontal = if (expanded) 12.dp else 0.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center
            ) {
                Icon(
                    imageVector = item.icon,
                    contentDescription = item.label,
                    tint = if (item.active) pal.activePillInk else pal.textPrimary.copy(alpha = 0.84f),
                    modifier = Modifier.size(19.dp)
                )
                if (expanded) {
                    Spacer(Modifier.width(12.dp))
                    Text(
                        text = item.label,
                        color = if (item.active) pal.activePillInk else pal.textPrimary,
                        fontSize = 13.5.sp,
                        fontWeight = if (item.active) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Clip
                    )
                }
            }
        }

        HorizontalDivider(color = pal.divider, modifier = Modifier.padding(vertical = 4.dp, horizontal = 6.dp))

        // Bottom "+" Playlist baru button matching ref_01_beranda.png & ref_02_cari.png
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(38.dp)
                .clip(RoundedCornerShape(19.dp))
                .clickable { app.createPlaylistModalOpen = true }
                .padding(horizontal = if (expanded) 12.dp else 0.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center
        ) {
            Icon(Icons.Rounded.Add, contentDescription = "Playlist baru", tint = pal.textSecondary, modifier = Modifier.size(20.dp))
            if (expanded) {
                Spacer(Modifier.width(12.dp))
                Text("Playlist baru", color = pal.textSecondary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1)
            }
        }
    }
}

/**
 * Floating Bottom-Center Liquid Glass Player Capsule matching ref_01_beranda.png & ref_12_eq_real.png.
 * Completely stationary (zero layout shift on press!).
 */
@Composable
fun FloatingPlayerCapsule(
    app: AppController,
    modifier: Modifier = Modifier
) {
    val pal = LocalAuvaPalette.current
    val song = app.currentSong
    val isLiked = song != null && song.id in app.likedIds
    val progress = if (app.durationSec > 0.5) (app.currentTimeSec / app.durationSec).toFloat().coerceIn(0f, 1f) else 0f

    Row(
        modifier = modifier
            .widthIn(min = 680.dp, max = 900.dp)
            .height(68.dp)
            .liquidGlass(cornerRadius = 34.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.64f, shine = 0.88f)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // Left: Round cover + title/artist + heart
        Row(
            modifier = Modifier.width(230.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            CoverArtImage(
                url = song?.thumbnailUrl,
                contentDescription = song?.title,
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .clickable { if (song != null) app.stageModeOpen = true },
                onColorsExtracted = { dom, acc -> app.updateCoverColors(dom, acc) }
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = song?.title ?: "Belum ada lagu diputar",
                    color = pal.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = song?.artistNames ?: "Pilih lagu dari Beranda atau Cari",
                    color = pal.textSecondary,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            if (song != null) {
                IconButton(onClick = { app.toggleLike(song) }, modifier = Modifier.size(30.dp)) {
                    Icon(
                        imageVector = if (isLiked) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = "Suka",
                        tint = if (isLiked) Color(0xFFFF5C77) else pal.textSecondary,
                        modifier = Modifier.size(17.dp)
                    )
                }
            }
        }

        // Center: Transport controls + sleek progress bar with elapsed & total duration
        Column(
            modifier = Modifier.weight(1f).padding(horizontal = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                SmallControlIcon(Icons.Rounded.Shuffle, "Acak", active = app.shuffle) { app.toggleShuffle() }
                SmallControlIcon(Icons.Rounded.SkipPrevious, "Sebelumnya") { app.playPrevious() }

                // Play / Pause button
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .clickable { app.togglePlayPause() },
                    contentAlignment = Alignment.Center
                ) {
                    if (app.isLoadingAudio) {
                        CircularProgressIndicator(strokeWidth = 2.dp, color = pal.textPrimary, modifier = Modifier.size(18.dp))
                    } else {
                        Icon(
                            imageVector = if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (app.isPlaying) "Jeda" else "Putar",
                            tint = pal.textPrimary,
                            modifier = Modifier.size(26.dp)
                        )
                    }
                }

                SmallControlIcon(Icons.Rounded.SkipNext, "Berikutnya") { app.playNext() }
                SmallControlIcon(
                    icon = if (app.repeatMode == RepeatMode.ONE) Icons.Rounded.RepeatOne else Icons.Rounded.Repeat,
                    desc = "Ulangi",
                    active = app.repeatMode != RepeatMode.OFF
                ) { app.cycleRepeat() }
            }

            Spacer(Modifier.height(2.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(app.formatDuration(app.currentTimeSec), color = pal.textMuted, fontSize = 10.5.sp)
                SlimProgressBar(
                    fraction = progress,
                    chorusMarks = if (app.settings.chorusMarks) app.currentChords?.chorusStartsSec?.mapNotNull { c ->
                        if (app.durationSec > 10.0) (c / app.durationSec).toFloat().coerceIn(0.05f, 0.95f) else null
                    }.orEmpty() else emptyList(),
                    onSeek = { ratio -> app.seekTo(ratio * app.durationSec) },
                    modifier = Modifier.weight(1f).height(14.dp)
                )
                Text(app.formatDuration(app.durationSec), color = pal.textMuted, fontSize = 10.5.sp)
            }
        }

        // Right: Lyrics, Queue, Sound, Volume, Mini Player, Dynamic Island, Stage Mode
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            SmallControlIcon(Icons.Rounded.ChatBubbleOutline, "Lirik", active = app.rightDrawerTab == RightDrawerTab.LYRICS) {
                app.rightDrawerTab = if (app.rightDrawerTab == RightDrawerTab.LYRICS) RightDrawerTab.CLOSED else RightDrawerTab.LYRICS
            }
            SmallControlIcon(Icons.Rounded.QueueMusic, "Antrean", active = app.rightDrawerTab == RightDrawerTab.QUEUE) {
                app.rightDrawerTab = if (app.rightDrawerTab == RightDrawerTab.QUEUE) RightDrawerTab.CLOSED else RightDrawerTab.QUEUE
            }
            SmallControlIcon(Icons.Rounded.GraphicEq, "Suara", active = app.currentRoute is NavRoute.Sound) {
                app.navigate(NavRoute.Sound)
            }
            SmallControlIcon(
                if (app.muted || app.volume <= 0.01f) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                "Volume"
            ) { app.toggleMute() }

            SlimProgressBar(
                fraction = if (app.muted) 0f else app.volume,
                onSeek = { app.setVolumeLevel(it) },
                modifier = Modifier.width(62.dp).height(14.dp)
            )

            SmallControlIcon(Icons.Rounded.PictureInPictureAlt, "Pemutar mini", active = app.miniPlayerVisible) {
                app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(enabled = !it.miniPlayerConfig.enabled)) }
            }
            SmallControlIcon(Icons.Rounded.Bedtime, "Timer tidur", active = app.sleepTimerEndMs != null || app.sleepAfterCurrentSong) {
                app.sleepTimerModalOpen = true
            }
            SmallControlIcon(Icons.Rounded.OpenInFull, "Mode Panggung (P)", active = app.stageModeOpen) {
                app.stageModeOpen = !app.stageModeOpen
            }
        }
    }
}

@Composable
private fun SmallControlIcon(icon: ImageVector, desc: String, active: Boolean = false, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Box(
        modifier = Modifier
            .size(28.dp)
            .clip(CircleShape)
            .background(if (active) Color.White.copy(alpha = 0.16f) else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = desc, tint = if (active) Color.White else pal.textSecondary, modifier = Modifier.size(16.dp))
    }
}

@Composable
fun SlimProgressBar(
    fraction: Float,
    onSeek: (Float) -> Unit,
    modifier: Modifier = Modifier,
    chorusMarks: List<Float> = emptyList(),
    trackHeightDp: Float = 3.5f
) {
    val pal = LocalAuvaPalette.current
    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                detectTapGestures { offset ->
                    if (size.width > 0) onSeek((offset.x / size.width).coerceIn(0f, 1f))
                }
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures { change, _ ->
                    change.consume()
                    if (size.width > 0) onSeek((change.position.x / size.width).coerceIn(0f, 1f))
                }
            }
    ) {
        val midY = size.height * 0.5f
        val h = trackHeightDp.dp.toPx()
        // Background track
        drawRoundRect(
            color = pal.textPrimary.copy(alpha = 0.22f),
            topLeft = Offset(0f, midY - h * 0.5f),
            size = androidx.compose.ui.geometry.Size(size.width, h),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(h, h)
        )
        // Chorus markers
        chorusMarks.forEach { m ->
            val mx = size.width * m.coerceIn(0f, 1f)
            drawCircle(pal.accent.copy(alpha = 0.85f), radius = h * 0.85f, center = Offset(mx, midY))
        }
        // Active fill bar (clean thumb-less white bar matching reference!)
        val fillW = (size.width * fraction.coerceIn(0f, 1f)).coerceAtLeast(0f)
        if (fillW > 0.5f) {
            drawRoundRect(
                color = pal.textPrimary,
                topLeft = Offset(0f, midY - h * 0.5f),
                size = androidx.compose.ui.geometry.Size(fillW, h),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(h, h)
            )
        }
    }
}

/**
 * Floating Translucent Skia Liquid Glass Right Drawer matching ref_13_lyrics_real.png!
 * Supports 4 tabs: Lirik | Antrean | Chord | Versi, search inside lyrics, timing shift,
 * source selector, romanization, translation, and multi-instrument chord viewer (Guitar/Piano/Pianika).
 */
@Composable
fun FloatingRightDrawer(
    app: AppController,
    modifier: Modifier = Modifier
) {
    if (app.rightDrawerTab == RightDrawerTab.CLOSED) return
    val pal = LocalAuvaPalette.current
    var searchInLyrics by remember { mutableStateOf(false) }
    var lyricQuery by remember { mutableStateOf("") }
    var moreMenuOpen by remember { mutableStateOf(false) }

    Column(
        modifier = modifier
            .width(340.dp)
            .fillMaxHeight()
            .liquidGlass(cornerRadius = 26.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.52f, shine = 0.90f)
            .padding(18.dp)
    ) {
        // Minimal clean header matching ref_13_lyrics_real.png: Title + Search + More + Close
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = when (app.rightDrawerTab) {
                    RightDrawerTab.LYRICS -> "Lirik"
                    RightDrawerTab.QUEUE -> "Antrean"
                    RightDrawerTab.CHORDS -> "Chord"
                    RightDrawerTab.VERSIONS -> "Versi lain"
                    RightDrawerTab.CLOSED -> ""
                },
                color = pal.textPrimary,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )

            if (app.rightDrawerTab == RightDrawerTab.LYRICS) {
                IconButton(onClick = { searchInLyrics = !searchInLyrics }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.Search, "Cari di lirik", tint = pal.textSecondary, modifier = Modifier.size(18.dp))
                }
            }

            Box {
                IconButton(onClick = { moreMenuOpen = true }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.MoreHoriz, "Lainnya", tint = pal.textSecondary, modifier = Modifier.size(18.dp))
                }
                DropdownMenu(expanded = moreMenuOpen, onDismissRequest = { moreMenuOpen = false }) {
                    DropdownMenuItem(text = { Text("Lirik") }, onClick = { moreMenuOpen = false; app.rightDrawerTab = RightDrawerTab.LYRICS })
                    DropdownMenuItem(text = { Text("Antrean") }, onClick = { moreMenuOpen = false; app.rightDrawerTab = RightDrawerTab.QUEUE })
                    DropdownMenuItem(text = { Text("Chord") }, onClick = { moreMenuOpen = false; app.rightDrawerTab = RightDrawerTab.CHORDS })
                    DropdownMenuItem(text = { Text("Versi lain") }, onClick = {
                        moreMenuOpen = false
                        app.rightDrawerTab = RightDrawerTab.VERSIONS
                        app.currentSong?.let { app.loadSongVersions(it) }
                    })
                    HorizontalDivider()
                    DropdownMenuItem(text = { Text("Buat Gambar Lirik") }, onClick = {
                        moreMenuOpen = false
                        app.lyricCardInitialLines = app.currentLyrics?.synced?.take(4)?.map { it.text }.orEmpty()
                        app.lyricCardModalOpen = true
                    })
                    DropdownMenuItem(text = { Text("Terjemahkan lirik") }, onClick = {
                        moreMenuOpen = false
                        app.translateCurrentLyrics()
                    })
                    DropdownMenuItem(text = { Text("Segarkan lirik") }, onClick = {
                        moreMenuOpen = false
                        app.currentSong?.let { app.loadTrackAuxiliaryData(it, forceLyrics = true) }
                    })
                }
            }

            IconButton(onClick = { app.rightDrawerTab = RightDrawerTab.CLOSED }, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Rounded.Close, "Tutup", tint = pal.textSecondary, modifier = Modifier.size(18.dp))
            }
        }

        // Compact 4-tab pill selector
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf(
                RightDrawerTab.LYRICS to "Lirik",
                RightDrawerTab.QUEUE to "Antrean",
                RightDrawerTab.CHORDS to "Chord",
                RightDrawerTab.VERSIONS to "Versi"
            ).forEach { (tab, label) ->
                val sel = app.rightDrawerTab == tab
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (sel) pal.activePillBg else Color.White.copy(alpha = 0.08f))
                        .clickable {
                            app.rightDrawerTab = tab
                            if (tab == RightDrawerTab.VERSIONS) app.currentSong?.let { app.loadSongVersions(it) }
                        }
                        .padding(horizontal = 10.dp, vertical = 5.dp)
                ) {
                    Text(label, color = if (sel) pal.activePillInk else pal.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        when (app.rightDrawerTab) {
            RightDrawerTab.LYRICS -> LyricsDrawerBody(app, searchInLyrics, lyricQuery) { lyricQuery = it }
            RightDrawerTab.QUEUE -> QueueDrawerBody(app)
            RightDrawerTab.CHORDS -> ChordsDrawerBody(app)
            RightDrawerTab.VERSIONS -> VersionsDrawerBody(app)
            RightDrawerTab.CLOSED -> Unit
        }
    }
}

@Composable
private fun ColumnScope.LyricsDrawerBody(
    app: AppController,
    searchOpen: Boolean,
    query: String,
    onQueryChange: (String) -> Unit
) {
    val pal = LocalAuvaPalette.current
    val lyr = app.currentLyrics
    val listState = rememberLazyListState()

    if (searchOpen) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Cari kata di lirik...", fontSize = 12.sp) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
        )
    }

    if (app.lyricsLoading) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                CircularProgressIndicator(color = pal.textPrimary, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                Text("Mencari lirik...", color = pal.textSecondary, fontSize = 13.sp)
            }
        }
        return
    }

    if (lyr == null || (lyr.synced.isEmpty() && lyr.plain.isNullOrBlank())) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Belum ada lirik untuk lagu ini.", color = pal.textSecondary, fontSize = 13.5.sp)
                Button(
                    onClick = { app.currentSong?.let { app.loadTrackAuxiliaryData(it, forceLyrics = true) } },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                ) { Text("Cari lagi") }
            }
        }
        return
    }

    val curMs = (app.currentTimeSec * 1000.0).toLong() + lyr.timingShiftMs
    val lines = if (lyr.synced.isNotEmpty()) lyr.synced else lyr.plain.orEmpty().lines().mapIndexed { i, t -> LyricLine(i * 4000L, t) }
    val activeIdx = lines.indexOfLast { it.timeMs <= curMs }.coerceAtLeast(0)

    LaunchedEffect(activeIdx, app.settings.lyricsFollowSung) {
        if (app.settings.lyricsFollowSung && activeIdx in lines.indices && query.isBlank()) {
            listState.animateScrollToItem((activeIdx - 1).coerceAtLeast(0))
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.weight(1f).fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(app.settings.lyricsLineGap.coerceIn(10, 26).dp)
    ) {
        itemsIndexed(lines) { idx, line ->
            if (query.isNotBlank() && !line.text.contains(query, ignoreCase = true)) return@itemsIndexed
            val isActive = idx == activeIdx
            val rom = if (app.settings.romanizeMode != "off") app.lyricsEngine.romanizeText(line.text, app.settings.romanizeScripts) else null
            val textColor = when {
                isActive -> Color.White
                app.settings.lyricsSoftOthers -> pal.textPrimary.copy(alpha = 0.56f)
                else -> pal.textSecondary
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { app.seekTo(line.timeMs / 1000.0) }
                    .padding(vertical = 2.dp)
            ) {
                Text(
                    text = if (app.settings.romanizeMode == "instead" && rom != null) rom else line.text,
                    color = textColor,
                    fontSize = (app.settings.lyricsFontSize.coerceIn(16, 28)).sp,
                    fontWeight = if (isActive) FontWeight.ExtraBold else FontWeight.Bold,
                    lineHeight = (app.settings.lyricsFontSize + 6).sp,
                    textAlign = if (app.settings.lyricsAlign == "center") TextAlign.Center else TextAlign.Start,
                    modifier = Modifier.fillMaxWidth()
                )
                if (app.settings.romanizeMode == "under" && rom != null) {
                    Text(rom, color = pal.textMuted, fontSize = 12.sp)
                }
                if (!line.translated.isNullOrBlank()) {
                    Text(line.translated, color = pal.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }

    // Bottom footer: source + timing sync controls
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text("Lirik dari ${lyr.source}", color = pal.textMuted, fontSize = 11.sp)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "-0.25s",
                color = pal.textSecondary,
                fontSize = 11.sp,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { app.adjustLyricsTiming(-250) }.padding(horizontal = 6.dp, vertical = 2.dp)
            )
            Text(
                "${lyr.timingShiftMs / 1000.0}s",
                color = pal.textMuted,
                fontSize = 10.5.sp
            )
            Text(
                "+0.25s",
                color = pal.textSecondary,
                fontSize = 11.sp,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { app.adjustLyricsTiming(250) }.padding(horizontal = 6.dp, vertical = 2.dp)
            )
        }
    }
}

@Composable
private fun ColumnScope.QueueDrawerBody(app: AppController) {
    val pal = LocalAuvaPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text("${app.queue.size} lagu di antrean", color = pal.textSecondary, fontSize = 12.sp)
        Text(
            "Kosongkan",
            color = pal.accent,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.clickable { app.clearQueue() }
        )
    }
    LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        itemsIndexed(app.queue) { idx, s ->
            val current = idx == app.queueIndex
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (current) Color.White.copy(alpha = 0.14f) else Color.Transparent)
                    .clickable { app.playSong(s, app.queue.toList(), idx) }
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(38.dp).clip(RoundedCornerShape(8.dp)))
                Column(Modifier.weight(1f)) {
                    Text(s.title, color = if (current) Color.White else pal.textPrimary, fontSize = 13.sp, fontWeight = if (current) FontWeight.Bold else FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(s.artistNames, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton(onClick = { app.removeFromQueue(idx) }, modifier = Modifier.size(26.dp)) {
                    Icon(Icons.Rounded.Close, "Hapus", tint = pal.textMuted, modifier = Modifier.size(14.dp))
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.ChordsDrawerBody(app: AppController) {
    val pal = LocalAuvaPalette.current
    val ch = app.currentChords
    var capo by remember { mutableStateOf(0) }
    val inst = app.settings.chordInstrument
    val simplify = app.settings.chordSimplifyMode

    if (ch == null) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text("Putar lagu untuk melihat chord real-time.", color = pal.textSecondary, fontSize = 13.sp)
        }
        return
    }

    val activeSeg = ch.segments.firstOrNull { app.currentTimeSec in it.startSec..it.endSec } ?: ch.segments.firstOrNull()
    val rawChord = activeSeg?.chord ?: "C"
    val displayChord = LyricsAndChordsEngine.transposeChord(
        LyricsAndChordsEngine.simplifyChord(rawChord, simplify, ch.keyLabel),
        -capo
    )

    // Instrument selector (Gitar / Piano / Pianika) + Capo
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf("guitar" to "Gitar", "piano" to "Piano", "pianika" to "Pianika").forEach { (id, lbl) ->
            val sel = inst == id
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (sel) pal.activePillBg else Color.White.copy(alpha = 0.08f))
                    .clickable { app.updateSettings { it.copy(chordInstrument = id) } }
                    .padding(horizontal = 10.dp, vertical = 5.dp)
            ) {
                Text(lbl, color = if (sel) pal.activePillInk else pal.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.weight(1f))
        Text("Capo $capo", color = pal.textSecondary, fontSize = 11.5.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { capo = (capo + 1) % 8 }.padding(6.dp))
    }

    Spacer(Modifier.height(10.dp))
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Column {
            Text(displayChord, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold)
            Text("Nada dasar ${ch.keyLabel} • ${ch.bpm.toInt()} BPM", color = pal.textSecondary, fontSize = 12.sp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("original" to "Asli", "easy" to "Mudah", "key_c" to "Kunci C").forEach { (id, lbl) ->
                val sel = simplify == id
                Box(
                    Modifier.clip(RoundedCornerShape(8.dp))
                        .background(if (sel) pal.accent else Color.White.copy(alpha = 0.08f))
                        .clickable { app.updateSettings { it.copy(chordSimplifyMode = id) } }
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                ) { Text(lbl, color = Color.White, fontSize = 11.sp) }
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    // Instrument diagram rendered cleanly in Skia Canvas
    if (inst == "guitar") {
        val fingering = LyricsAndChordsEngine.lookupGuitar(displayChord)
        val frets = if (app.settings.chordLeftHanded) fingering.frets.reversed() else fingering.frets
        Canvas(modifier = Modifier.fillMaxWidth().height(130.dp).clip(RoundedCornerShape(14.dp)).background(Color.Black.copy(alpha = 0.25f)).padding(14.dp)) {
            val cols = 6; val rows = 4
            val dx = size.width / (cols - 1)
            val dy = size.height / rows
            for (c in 0 until cols) drawLine(Color.White.copy(alpha = 0.35f), Offset(c * dx, 0f), Offset(c * dx, size.height), 1.5f)
            for (r in 0..rows) drawLine(Color.White.copy(alpha = if (r == 0) 0.85f else 0.25f), Offset(0f, r * dy), Offset(size.width, r * dy), if (r == 0) 3.5f else 1.2f)
            frets.forEachIndexed { strIdx, fret ->
                val x = strIdx * dx
                if (fret > 0) {
                    val rel = (fret - fingering.baseFret + 1).coerceIn(1, rows)
                    drawCircle(pal.accent, radius = 8f, center = Offset(x, (rel - 0.5f) * dy))
                } else if (fret == 0) {
                    drawCircle(Color.White, radius = 4f, center = Offset(x, -8f))
                }
            }
        }
    } else {
        // Piano / Pianika interactive visual keyboard with active chord highlight
        val activeNotes = LyricsAndChordsEngine.getChordMidiNotes(displayChord).map { it % 12 }.toSet()
        val whiteSemis = listOf(0, 2, 4, 5, 7, 9, 11)
        Row(modifier = Modifier.fillMaxWidth().height(110.dp).clip(RoundedCornerShape(12.dp)).background(Color.Black.copy(alpha = 0.3f)).padding(6.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            whiteSemis.forEach { semi ->
                val hit = semi in activeNotes
                Box(
                    modifier = Modifier.weight(1f).fillMaxHeight()
                        .clip(RoundedCornerShape(bottomStart = 6.dp, bottomEnd = 6.dp))
                        .background(if (hit) pal.accent else Color.White.copy(alpha = 0.92f)),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    Text(
                        LyricsAndChordsEngine.formatKeyLabel(semi, app.settings.chordKeyLabels),
                        color = if (hit) Color.White else Color.Black,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(bottom = 6.dp)
                    )
                }
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    Text("Alur Chord", color = pal.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    Spacer(Modifier.height(6.dp))
    LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        itemsIndexed(ch.segments) { _, seg ->
            val active = app.currentTimeSec in seg.startSec..seg.endSec
            val name = LyricsAndChordsEngine.transposeChord(LyricsAndChordsEngine.simplifyChord(seg.chord, simplify, ch.keyLabel), -capo)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active) pal.accent.copy(alpha = 0.30f) else Color.White.copy(alpha = 0.04f))
                    .clickable { app.seekTo(seg.startSec) }
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(name, color = if (active) Color.White else pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(app.formatDuration(seg.startSec), color = pal.textMuted, fontSize = 11.5.sp)
            }
        }
    }
}

@Composable
private fun ColumnScope.VersionsDrawerBody(app: AppController) {
    val pal = LocalAuvaPalette.current
    if (app.songVersionsLoading) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = pal.textPrimary, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
        }
        return
    }
    if (app.songVersions.isEmpty()) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text("Belum ada versi lain ditemukan.", color = pal.textSecondary, fontSize = 13.sp)
        }
        return
    }
    LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        itemsIndexed(app.songVersions) { _, s ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable { app.playSong(s) }
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)))
                Column(Modifier.weight(1f)) {
                    Text(s.title, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(s.artistNames, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}
