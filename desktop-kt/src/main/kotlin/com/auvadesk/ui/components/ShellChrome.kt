package com.auvadesk.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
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
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus

/**
 * Floating transparent TopBar:
 * Left: AuvaDesk arch mark + "AuvaDesk" wordmark
 * Center: Native undecorated WindowDraggableArea with double-click-to-maximize
 * Right: Liquid Glass search pill, animated Streak Flame pill, Avatar circle, Minimize/Maximize/Close
 */
@Composable
fun FloatingTopBar(
    app: AppController,
    isMaximized: Boolean = false,
    onMinimize: () -> Unit,
    onMaximizeToggle: () -> Unit,
    onClose: () -> Unit,
    draggableArea: @Composable (@Composable () -> Unit) -> Unit = { it() },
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

        // Draggable titlebar center strip (supports drag + double-click maximize/restore)
        Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
            draggableArea {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(Unit) {
                            detectTapGestures(onDoubleTap = { onMaximizeToggle() })
                        }
                )
            }
        }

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

            // Profile Avatar Circle (falls back cleanly to initial if avatar fails to load)
            val initial = app.settings.profileName.firstOrNull()?.uppercaseChar()?.toString() ?: "A"
            val avatarUrl = app.settings.profileAvatar
            var avatarBmp by remember(avatarUrl) { mutableStateOf<ImageBitmap?>(AuvaImageCache.peek(avatarUrl)) }
            LaunchedEffect(avatarUrl) {
                avatarBmp = if (avatarUrl.isNotBlank()) AuvaImageCache.load(avatarUrl) else null
            }
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF1F87C9))
                    .border(1.5.dp, pal.textPrimary.copy(alpha = 0.35f), CircleShape)
                    .clickable { app.navigate(NavRoute.Account) },
                contentAlignment = Alignment.Center
            ) {
                val bmp = avatarBmp
                if (bmp != null) {
                    Image(
                        bitmap = bmp,
                        contentDescription = "Avatar",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Text(initial, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }

            Spacer(Modifier.width(4.dp))

            // Native minimal window controls (Minimize, Maximize/Restore, Close)
            WindowCtrlButton(Icons.Rounded.Remove, "Kecilkan", onMinimize)
            WindowCtrlButton(
                if (isMaximized) Icons.Rounded.FilterNone else Icons.Rounded.CropSquare,
                if (isMaximized) "Kembalikan ukuran" else "Maksimalkan",
                onMaximizeToggle
            )
            WindowCtrlButton(Icons.Rounded.Close, "Tutup", onClose, isClose = true)
        }
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun WindowCtrlButton(icon: ImageVector, desc: String, onClick: () -> Unit, isClose: Boolean = false) {
    val pal = LocalAuvaPalette.current
    var hovered by remember { mutableStateOf(false) }
    val bg = when {
        hovered && isClose -> Color(0xFFD93848)
        hovered -> pal.chipBg
        else -> Color.Transparent
    }
    val tint = when {
        hovered && isClose -> Color.White
        isClose -> pal.textPrimary
        else -> pal.textSecondary
    }
    Box(
        modifier = Modifier
            .size(30.dp)
            .clip(CircleShape)
            .background(bg)
            .onPointerEvent(PointerEventType.Enter) { hovered = true }
            .onPointerEvent(PointerEventType.Exit) { hovered = false }
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = desc, tint = tint, modifier = Modifier.size(15.dp))
    }
}

/**
 * Floating Left Liquid Glass Pill Rail:
 * Smooth spring width expansion from 54dp to 198dp on hover without text clipping.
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
    val showLabels = railWidth > 100.dp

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
                    .padding(horizontal = if (showLabels) 12.dp else 0.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = if (showLabels) Arrangement.Start else Arrangement.Center
            ) {
                Icon(
                    imageVector = item.icon,
                    contentDescription = item.label,
                    tint = if (item.active) pal.activePillInk else pal.textPrimary.copy(alpha = 0.84f),
                    modifier = Modifier.size(19.dp)
                )
                if (showLabels) {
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

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(38.dp)
                .clip(RoundedCornerShape(19.dp))
                .clickable { app.createPlaylistModalOpen = true }
                .padding(horizontal = if (showLabels) 12.dp else 0.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (showLabels) Arrangement.Start else Arrangement.Center
        ) {
            Icon(Icons.Rounded.Add, contentDescription = "Playlist baru", tint = pal.textSecondary, modifier = Modifier.size(20.dp))
            if (showLabels) {
                Spacer(Modifier.width(12.dp))
                Text("Playlist baru", color = pal.textSecondary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1)
            }
        }
    }
}

/**
 * Floating Bottom-Center Liquid Glass Player Capsule.
 * Isolated leaf timeline prevents 10Hz recomposition of the capsule shell during playback.
 */
@Composable
fun FloatingPlayerCapsule(
    app: AppController,
    modifier: Modifier = Modifier
) {
    val pal = LocalAuvaPalette.current
    val song = app.currentSong
    val isLiked = song != null && song.id in app.likedIds
    val hideSpoiler = app.tebakRoundActive

    Row(
        modifier = modifier
            .widthIn(min = 680.dp, max = 940.dp)
            .height(68.dp)
            .liquidGlass(cornerRadius = 34.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.64f, shine = 0.88f)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // Left: Round cover + title/artist + heart (masked during Tebak Lagu round)
        Row(
            modifier = Modifier.width(230.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (hideSpoiler) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(pal.chipBg),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.Quiz, contentDescription = "Tebak Lagu", tint = pal.accent, modifier = Modifier.size(22.dp))
                }
            } else {
                CoverArtImage(
                    url = song?.thumbnailUrl,
                    contentDescription = song?.title,
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .clickable { if (song != null) app.stageModeOpen = true },
                    onColorsExtracted = { dom, acc -> app.updateCoverColors(dom, acc) }
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (hideSpoiler) "Tebak Lagu..." else (song?.title ?: "Belum ada lagu diputar"),
                    color = pal.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = if (hideSpoiler) "Judul disembunyikan sementara" else (song?.artistNames ?: "Pilih lagu dari Beranda atau Cari"),
                    color = pal.textSecondary,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            if (song != null && !hideSpoiler) {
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

        // Center: Transport controls + isolated leaf progress bar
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
            PlayerTimelineSection(app = app, modifier = Modifier.fillMaxWidth())
        }

        // Right: Lyrics, Queue, Sound, Volume, Mini Player, Dynamic Island, Sleep Timer, Stage Mode
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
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
                liveSeekOnDrag = true,
                modifier = Modifier.width(58.dp).height(14.dp)
            )

            SmallControlIcon(Icons.Rounded.PictureInPictureAlt, "Pemutar mini", active = app.miniPlayerVisible) {
                app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(enabled = !it.miniPlayerConfig.enabled)) }
            }
            SmallControlIcon(Icons.Rounded.Widgets, "Dynamic Island", active = app.dynamicIslandVisible) {
                app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(enabled = !it.islandConfig.enabled)) }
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

/**
 * Leaf timeline widget reading PlaybackClockState so elapsed time ticks never recompose the outer player capsule.
 */
@Composable
fun PlayerTimelineSection(app: AppController, modifier: Modifier = Modifier) {
    val pal = LocalAuvaPalette.current
    val cur = app.playbackClock.currentTimeSec
    val dur = app.playbackClock.durationSec
    val progress = if (dur > 0.5) (cur / dur).toFloat().coerceIn(0f, 1f) else 0f
    val chorusMarks = remember(app.settings.chorusMarks, app.currentChords, dur) {
        if (app.settings.chorusMarks && dur > 10.0) {
            app.currentChords?.chorusStartsSec?.map { c -> (c / dur).toFloat().coerceIn(0.05f, 0.95f) }.orEmpty()
        } else emptyList()
    }

    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(app.formatDuration(cur), color = pal.textMuted, fontSize = 10.5.sp)
        SlimProgressBar(
            fraction = progress,
            chorusMarks = chorusMarks,
            onSeek = { ratio -> app.seekTo(ratio * dur) },
            liveSeekOnDrag = false,
            modifier = Modifier.weight(1f).height(14.dp)
        )
        Text(app.formatDuration(dur), color = pal.textMuted, fontSize = 10.5.sp)
    }
}

@Composable
private fun SmallControlIcon(icon: ImageVector, desc: String, active: Boolean = false, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Box(
        modifier = Modifier
            .size(28.dp)
            .clip(CircleShape)
            .background(if (active) pal.chipBg else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = desc, tint = if (active) pal.textPrimary else pal.textSecondary, modifier = Modifier.size(16.dp))
    }
}

@Composable
fun SlimProgressBar(
    fraction: Float,
    onSeek: (Float) -> Unit,
    modifier: Modifier = Modifier,
    chorusMarks: List<Float> = emptyList(),
    trackHeightDp: Float = 3.5f,
    liveSeekOnDrag: Boolean = false
) {
    val pal = LocalAuvaPalette.current
    val latestOnSeek by rememberUpdatedState(onSeek)
    val latestLive by rememberUpdatedState(liveSeekOnDrag)
    var dragPreview by remember { mutableStateOf<Float?>(null) }
    val displayFraction = (dragPreview ?: fraction).coerceIn(0f, 1f)

    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                detectTapGestures { offset ->
                    if (size.width > 0) latestOnSeek((offset.x / size.width).coerceIn(0f, 1f))
                }
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragStart = { pos ->
                        if (size.width > 0) {
                            val r = (pos.x / size.width).coerceIn(0f, 1f)
                            dragPreview = r
                            if (latestLive) latestOnSeek(r)
                        }
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        if (size.width > 0) {
                            val r = (change.position.x / size.width).coerceIn(0f, 1f)
                            dragPreview = r
                            if (latestLive) latestOnSeek(r)
                        }
                    },
                    onDragEnd = {
                        val finalRatio = dragPreview
                        dragPreview = null
                        if (finalRatio != null && !latestLive) latestOnSeek(finalRatio)
                    },
                    onDragCancel = { dragPreview = null }
                )
            }
    ) {
        val midY = size.height * 0.5f
        val h = trackHeightDp.dp.toPx()
        drawRoundRect(
            color = pal.textPrimary.copy(alpha = 0.22f),
            topLeft = Offset(0f, midY - h * 0.5f),
            size = Size(size.width, h),
            cornerRadius = CornerRadius(h, h)
        )
        chorusMarks.forEach { m ->
            val mx = size.width * m.coerceIn(0f, 1f)
            drawCircle(pal.accent.copy(alpha = 0.85f), radius = h * 0.85f, center = Offset(mx, midY))
        }
        val fillW = (size.width * displayFraction).coerceAtLeast(0f)
        if (fillW > 0.5f) {
            drawRoundRect(
                color = pal.textPrimary,
                topLeft = Offset(0f, midY - h * 0.5f),
                size = Size(fillW, h),
                cornerRadius = CornerRadius(h, h)
            )
        }
    }
}

/**
 * Floating Translucent Skia Liquid Glass Right Drawer.
 * Supports 4 tabs: Lirik | Antrean | Chord | Versi, search inside lyrics, source switching,
 * custom lyrics search, timing shift, romanization, translation, and Guitar/Piano/Pianika chords.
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
    var customSearchOpen by remember { mutableStateOf(false) }
    var customQueryInput by remember { mutableStateOf("") }
    var moreMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(app.currentSong?.id) {
        lyricQuery = ""
        customSearchOpen = false
    }

    Column(
        modifier = modifier
            .width(340.dp)
            .fillMaxHeight()
            .liquidGlass(cornerRadius = 26.dp, tone = pal.glassTone, isDark = pal.isDark, alpha = 0.52f, shine = 0.90f)
            .padding(18.dp)
    ) {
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
                    Icon(Icons.Rounded.Search, "Cari di lirik", tint = if (searchInLyrics) pal.accent else pal.textSecondary, modifier = Modifier.size(18.dp))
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
                    DropdownMenuItem(text = { Text("Cari lirik dengan judul lain") }, onClick = {
                        moreMenuOpen = false
                        app.rightDrawerTab = RightDrawerTab.LYRICS
                        customQueryInput = app.currentSong?.let { "${it.title} ${it.artistNames}" }.orEmpty()
                        customSearchOpen = true
                    })
                    DropdownMenuItem(text = { Text("Buat Gambar Lirik") }, onClick = {
                        moreMenuOpen = false
                        val lyr = app.currentLyrics
                        val lines = if (lyr != null && lyr.synced.isNotEmpty()) {
                            val curMs = (app.playbackClock.currentTimeSec * 1000.0).toLong() + lyr.timingShiftMs
                            val active = lyr.synced.indexOfLast { it.timeMs <= curMs }.coerceAtLeast(0)
                            val start = active.coerceAtMost((lyr.synced.size - 4).coerceAtLeast(0))
                            lyr.synced.subList(start, (start + 4).coerceAtMost(lyr.synced.size)).map { it.text }
                        } else {
                            lyr?.plain?.lines()?.filter { it.isNotBlank() }?.take(4).orEmpty()
                        }
                        app.lyricCardInitialLines = lines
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
                        .background(if (sel) pal.activePillBg else pal.chipBg)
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
            RightDrawerTab.LYRICS -> LyricsDrawerBody(
                app = app,
                searchOpen = searchInLyrics,
                query = lyricQuery,
                onQueryChange = { lyricQuery = it },
                customSearchOpen = customSearchOpen,
                customQuery = customQueryInput,
                onCustomQueryChange = { customQueryInput = it },
                onSubmitCustomQuery = {
                    val q = customQueryInput.trim()
                    if (q.isNotBlank()) {
                        app.currentSong?.let { app.loadTrackAuxiliaryData(it, customLyricsQuery = q, forceLyrics = true) }
                        customSearchOpen = false
                    }
                },
                onCloseCustomSearch = { customSearchOpen = false }
            )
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
    onQueryChange: (String) -> Unit,
    customSearchOpen: Boolean,
    customQuery: String,
    onCustomQueryChange: (String) -> Unit,
    onSubmitCustomQuery: () -> Unit,
    onCloseCustomSearch: () -> Unit
) {
    val pal = LocalAuvaPalette.current
    val lyr = app.currentLyrics
    val listState = rememberLazyListState()
    var sourceMenuOpen by remember { mutableStateOf(false) }

    if (searchOpen) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Cari kata di lirik...", fontSize = 12.sp) },
            singleLine = true,
            colors = auvaTextFieldColors(pal),
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp).trackTextInputFocus(app)
        )
    }

    if (customSearchOpen) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = customQuery,
                onValueChange = onCustomQueryChange,
                placeholder = { Text("Judul & artis...", fontSize = 12.sp) },
                singleLine = true,
                colors = auvaTextFieldColors(pal),
                modifier = Modifier.weight(1f).trackTextInputFocus(app)
            )
            IconButton(onClick = onSubmitCustomQuery, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Rounded.Search, "Cari", tint = pal.accent, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onCloseCustomSearch, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Rounded.Close, "Tutup", tint = pal.textMuted, modifier = Modifier.size(16.dp))
            }
        }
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

    val isSynced = lyr.synced.isNotEmpty()
    val allLines = remember(lyr) {
        if (isSynced) lyr.synced.mapIndexed { idx, line -> idx to line }
        else lyr.plain.orEmpty().lines().mapIndexed { idx, text ->
            idx to LyricLine(timeMs = 0L, text = text, translated = lyr.cachedTranslation?.getOrNull(idx))
        }
    }
    val visibleLines = remember(allLines, query) {
        if (query.isBlank()) allLines else allLines.filter { (_, l) -> l.text.contains(query, ignoreCase = true) }
    }

    // Isolated derivedStateOf so lyrics only recompose when the active line index actually advances!
    val activeOrigIdx by remember(lyr, isSynced) {
        derivedStateOf {
            if (!isSynced) -1
            else {
                val curMs = (app.playbackClock.currentTimeSec * 1000.0).toLong() + lyr.timingShiftMs
                lyr.synced.indexOfLast { it.timeMs <= curMs }.coerceAtLeast(0)
            }
        }
    }

    LaunchedEffect(activeOrigIdx, app.settings.lyricsFollowSung, isSynced, query) {
        if (isSynced && app.settings.lyricsFollowSung && activeOrigIdx >= 0 && query.isBlank()) {
            val targetPos = visibleLines.indexOfFirst { it.first == activeOrigIdx }
            if (targetPos >= 0) {
                listState.animateScrollToItem((targetPos - 1).coerceAtLeast(0))
            }
        }
    }

    val textAlign = if (app.settings.lyricsAlign == "center") TextAlign.Center else TextAlign.Start

    LazyColumn(
        state = listState,
        modifier = Modifier.weight(1f).fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(app.settings.lyricsLineGap.coerceIn(10, 26).dp)
    ) {
        itemsIndexed(visibleLines, key = { _, pair -> "${lyr.songId}_${pair.first}" }) { _, (origIdx, line) ->
            val isActive = isSynced && origIdx == activeOrigIdx
            val rom = if (app.settings.romanizeMode != "off") app.lyricsEngine.romanizeText(line.text, app.settings.romanizeScripts) else null
            val textColor = when {
                !isSynced -> pal.textPrimary.copy(alpha = 0.90f)
                isActive -> pal.textPrimary
                app.settings.lyricsSoftOthers -> pal.textPrimary.copy(alpha = 0.48f)
                else -> pal.textSecondary
            }
            val translated = line.translated ?: lyr.cachedTranslation?.getOrNull(origIdx)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .then(
                        if (isSynced) Modifier.clickable {
                            val seekSec = ((line.timeMs - lyr.timingShiftMs).coerceAtLeast(0L)) / 1000.0
                            app.seekTo(seekSec)
                        } else Modifier
                    )
                    .padding(vertical = 2.dp)
            ) {
                Text(
                    text = if (app.settings.romanizeMode == "instead" && rom != null) rom else line.text,
                    color = textColor,
                    fontSize = (app.settings.lyricsFontSize.coerceIn(16, 28)).sp,
                    fontWeight = if (isActive || !isSynced) FontWeight.ExtraBold else FontWeight.Bold,
                    lineHeight = (app.settings.lyricsFontSize + 6).sp,
                    textAlign = textAlign,
                    modifier = Modifier.fillMaxWidth()
                )
                if (app.settings.romanizeMode == "under" && rom != null) {
                    Text(rom, color = pal.textMuted, fontSize = 12.sp, textAlign = textAlign, modifier = Modifier.fillMaxWidth())
                }
                if (!translated.isNullOrBlank()) {
                    Text(translated, color = pal.accent, fontSize = 13.sp, fontWeight = FontWeight.Medium, textAlign = textAlign, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }

    // Bottom footer: Interactive Source Switcher + timing sync controls
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Box {
            Text(
                text = "Sumber: ${lyr.source} ▾",
                color = pal.textSecondary,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(pal.subtleBg)
                    .clickable { sourceMenuOpen = true }
                    .padding(horizontal = 7.dp, vertical = 3.dp)
            )
            DropdownMenu(expanded = sourceMenuOpen, onDismissRequest = { sourceMenuOpen = false }) {
                val sources = lyr.availableSources.ifEmpty { LyricsAndChordsEngine.ALL_PROVIDERS }
                sources.forEach { src ->
                    DropdownMenuItem(
                        text = { Text(if (src == lyr.source) "$src (Aktif)" else src) },
                        onClick = {
                            sourceMenuOpen = false
                            app.currentSong?.let { app.loadTrackAuxiliaryData(it, preferredLyricsSource = src, forceLyrics = true) }
                        }
                    )
                }
            }
        }
        if (isSynced) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "-0.25s",
                    color = pal.textSecondary,
                    fontSize = 11.sp,
                    modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { app.adjustLyricsTiming(-250) }.padding(horizontal = 6.dp, vertical = 2.dp)
                )
                Text(
                    String.format("%+.2fs", lyr.timingShiftMs / 1000.0),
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
}

@Composable
private fun ColumnScope.QueueDrawerBody(app: AppController) {
    val pal = LocalAuvaPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("${app.queue.size} lagu di antrean", color = pal.textSecondary, fontSize = 12.sp)
            if (app.settings.queueLocked) {
                Icon(Icons.Rounded.Lock, "Antrean terkunci", tint = pal.accent, modifier = Modifier.size(13.dp))
            }
        }
        if (app.queue.size > 1 && !app.settings.queueLocked) {
            Text(
                "Kosongkan",
                color = pal.accent,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { app.clearQueue() }
            )
        }
    }
    if (app.queue.isEmpty()) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text("Antrean kosong. Putar lagu untuk mengisi antrean.", color = pal.textSecondary, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
        return
    }
    LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        itemsIndexed(app.queue, key = { idx, s -> "${idx}_${s.id}" }) { idx, s ->
            val current = idx == app.queueIndex
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (current) pal.chipBg else Color.Transparent)
                    .clickable { app.playSong(s, app.queue.toList(), idx) }
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CoverArtImage(s.thumbnailUrl, s.title, Modifier.size(38.dp).clip(RoundedCornerShape(8.dp)))
                Column(Modifier.weight(1f)) {
                    Text(
                        s.title,
                        color = if (current) pal.accent else pal.textPrimary,
                        fontSize = 13.sp,
                        fontWeight = if (current) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(s.artistNames, color = pal.textSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (!app.settings.queueLocked) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        if (idx > 0) {
                            Icon(
                                Icons.Rounded.KeyboardArrowUp,
                                "Naik",
                                tint = pal.textMuted,
                                modifier = Modifier.size(16.dp).clickable { app.moveQueueItem(idx, idx - 1) }
                            )
                        }
                        if (idx < app.queue.lastIndex) {
                            Icon(
                                Icons.Rounded.KeyboardArrowDown,
                                "Turun",
                                tint = pal.textMuted,
                                modifier = Modifier.size(16.dp).clickable { app.moveQueueItem(idx, idx + 1) }
                            )
                        }
                    }
                    IconButton(onClick = { app.removeFromQueue(idx) }, modifier = Modifier.size(24.dp)) {
                        Icon(Icons.Rounded.Close, "Hapus", tint = pal.textMuted, modifier = Modifier.size(14.dp))
                    }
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
    val listState = rememberLazyListState()

    if (ch == null) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text("Putar lagu untuk melihat chord real-time.", color = pal.textSecondary, fontSize = 13.sp)
        }
        return
    }

    val activeSegIdx by remember(ch) {
        derivedStateOf {
            val t = app.playbackClock.currentTimeSec
            ch.segments.indexOfFirst { t in it.startSec..it.endSec }.coerceAtLeast(0)
        }
    }
    LaunchedEffect(activeSegIdx) {
        if (activeSegIdx in ch.segments.indices) {
            listState.animateScrollToItem((activeSegIdx - 1).coerceAtLeast(0))
        }
    }

    val activeSeg = ch.segments.getOrNull(activeSegIdx)
    val rawChord = activeSeg?.chord ?: "C"
    val displayChord = LyricsAndChordsEngine.transposeChord(
        LyricsAndChordsEngine.simplifyChord(rawChord, simplify, ch.keyLabel),
        -capo
    )

    // Instrument selector (Gitar / Piano / Pianika) + Capo
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        listOf("guitar" to "Gitar", "piano" to "Piano", "pianika" to "Pianika").forEach { (id, lbl) ->
            val sel = inst == id
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (sel) pal.activePillBg else pal.chipBg)
                    .clickable { app.updateSettings { it.copy(chordInstrument = id) } }
                    .padding(horizontal = 10.dp, vertical = 5.dp)
            ) {
                Text(lbl, color = if (sel) pal.activePillInk else pal.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.weight(1f))
        Text(
            "Capo $capo",
            color = pal.textSecondary,
            fontSize = 11.5.sp,
            modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(pal.subtleBg).clickable { capo = (capo + 1) % 8 }.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }

    Spacer(Modifier.height(10.dp))
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Column {
            Text(displayChord, color = pal.textPrimary, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold)
            Text("Nada dasar ${ch.keyLabel} • ${ch.bpm.toInt()} BPM", color = pal.textSecondary, fontSize = 12.sp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("original" to "Asli", "easy" to "Mudah", "key_c" to "Kunci C").forEach { (id, lbl) ->
                val sel = simplify == id
                Box(
                    Modifier.clip(RoundedCornerShape(8.dp))
                        .background(if (sel) pal.accent else pal.chipBg)
                        .clickable { app.updateSettings { it.copy(chordSimplifyMode = id) } }
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                ) { Text(lbl, color = if (sel) pal.onAccent else pal.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    if (inst == "guitar") {
        val fingering = LyricsAndChordsEngine.lookupGuitar(displayChord)
        val frets = if (app.settings.chordLeftHanded) fingering.frets.reversed() else fingering.frets
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(142.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(if (pal.isDark) Color.Black.copy(alpha = 0.28f) else pal.subtleBg)
                .padding(horizontal = 16.dp, vertical = 10.dp)
        ) {
            if (fingering.baseFret > 1) {
                Text(
                    "${fingering.baseFret}fr",
                    color = pal.accent,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.align(Alignment.TopEnd)
                )
            }
            Canvas(modifier = Modifier.fillMaxSize()) {
                val topPad = 20f
                val bottomPad = 6f
                val sidePad = 12f
                val gridW = (size.width - sidePad * 2f).coerceAtLeast(10f)
                val gridH = (size.height - topPad - bottomPad).coerceAtLeast(10f)
                val cols = 6; val rows = 4
                val dx = gridW / (cols - 1)
                val dy = gridH / rows
                val lineColor = pal.textPrimary
                for (c in 0 until cols) {
                    val x = sidePad + c * dx
                    drawLine(lineColor.copy(alpha = 0.35f), Offset(x, topPad), Offset(x, topPad + gridH), 1.5f)
                }
                for (r in 0..rows) {
                    val y = topPad + r * dy
                    val isNut = r == 0 && fingering.baseFret == 1
                    drawLine(
                        lineColor.copy(alpha = if (isNut) 0.90f else 0.28f),
                        Offset(sidePad, y),
                        Offset(sidePad + gridW, y),
                        if (isNut) 3.8f else 1.2f
                    )
                }
                frets.forEachIndexed { strIdx, fret ->
                    val x = sidePad + strIdx * dx
                    when {
                        fret > 0 -> {
                            val rel = (fret - fingering.baseFret + 1).coerceIn(1, rows)
                            drawCircle(pal.accent, radius = 8.5f, center = Offset(x, topPad + (rel - 0.5f) * dy))
                        }
                        fret == 0 -> {
                            drawCircle(
                                color = lineColor.copy(alpha = 0.85f),
                                radius = 5f,
                                center = Offset(x, topPad - 10f),
                                style = Stroke(width = 1.8f)
                            )
                        }
                        else -> {
                            val cy = topPad - 10f
                            val d = 4.5f
                            drawLine(pal.textMuted, Offset(x - d, cy - d), Offset(x + d, cy + d), 1.8f)
                            drawLine(pal.textMuted, Offset(x + d, cy - d), Offset(x - d, cy + d), 1.8f)
                        }
                    }
                }
            }
        }
    } else {
        // Real Piano / Pianika keyboard with BOTH White AND Black keys (C#, D#, F#, G#, A#)
        val activeNotes = LyricsAndChordsEngine.getChordMidiNotes(displayChord).map { it % 12 }.toSet()
        val whiteSemis = listOf(0, 2, 4, 5, 7, 9, 11)
        val blackKeys = listOf(
            1 to 0.72f,  // C#
            3 to 1.72f,  // D#
            6 to 3.72f,  // F#
            8 to 4.72f,  // G#
            10 to 5.72f  // A#
        )
        val labelMode = if (inst == "pianika" && app.settings.chordKeyLabels == "letter") "number" else app.settings.chordKeyLabels

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .height(118.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(if (inst == "pianika") Color(0xFF142838) else Color(0xFF101318))
                .padding(6.dp)
        ) {
            val whiteW = maxWidth / 7f
            // White keys row
            Row(modifier = Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                whiteSemis.forEach { semi ->
                    val hit = semi in activeNotes
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(bottomStart = 6.dp, bottomEnd = 6.dp))
                            .background(if (hit) pal.accent else Color(0xFFF6F8FA)),
                        contentAlignment = Alignment.BottomCenter
                    ) {
                        Text(
                            LyricsAndChordsEngine.formatKeyLabel(semi, labelMode),
                            color = if (hit) pal.onAccent else Color(0xFF14181E),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(bottom = 6.dp)
                        )
                    }
                }
            }
            // Black keys overlay positioned accurately between white keys
            val blackW = whiteW * 0.58f
            val blackH = maxHeight * 0.58f
            blackKeys.forEach { (semi, slot) ->
                val hit = semi in activeNotes
                Box(
                    modifier = Modifier
                        .offset(x = whiteW * slot)
                        .width(blackW)
                        .height(blackH)
                        .clip(RoundedCornerShape(bottomStart = 5.dp, bottomEnd = 5.dp))
                        .background(if (hit) pal.accent else Color(0xFF11151B))
                        .border(1.dp, Color.Black.copy(alpha = 0.5f), RoundedCornerShape(bottomStart = 5.dp, bottomEnd = 5.dp)),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    if (hit) {
                        Box(
                            modifier = Modifier
                                .padding(bottom = 6.dp)
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(pal.onAccent)
                        )
                    }
                }
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    Text("Alur Chord", color = pal.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    Spacer(Modifier.height(6.dp))
    LazyColumn(state = listState, modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        itemsIndexed(ch.segments, key = { idx, seg -> "${idx}_${seg.startSec}" }) { idx, seg ->
            val active = idx == activeSegIdx
            val name = LyricsAndChordsEngine.transposeChord(LyricsAndChordsEngine.simplifyChord(seg.chord, simplify, ch.keyLabel), -capo)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active) pal.accent.copy(alpha = 0.28f) else pal.subtleBg)
                    .clickable { app.seekTo(seg.startSec) }
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(name, color = if (active) pal.textPrimary else pal.textSecondary, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(app.formatDuration(seg.startSec), color = pal.textMuted, fontSize = 11.5.sp)
            }
        }
    }
}

@Composable
private fun ColumnScope.VersionsDrawerBody(app: AppController) {
    val pal = LocalAuvaPalette.current
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text("${app.songVersions.size} versi ditemukan", color = pal.textSecondary, fontSize = 12.sp)
        IconButton(
            onClick = { app.currentSong?.let { app.loadSongVersions(it) } },
            modifier = Modifier.size(26.dp)
        ) {
            Icon(Icons.Rounded.Refresh, "Segarkan versi", tint = pal.textSecondary, modifier = Modifier.size(16.dp))
        }
    }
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
        itemsIndexed(app.songVersions, key = { idx, s -> "${idx}_${s.id}" }) { _, s ->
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
                s.durationSec?.let { d ->
                    Text(app.formatDuration(d.toDouble()), color = pal.textMuted, fontSize = 11.sp)
                }
            }
        }
    }
}
