package com.auvadesk.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.WindowPosition
import androidx.compose.ui.window.rememberWindowState
import com.auvadesk.core.Win32Native
import com.auvadesk.state.AppController
import com.auvadesk.ui.shaders.ProvideSharedAnimationClock
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.shaders.rememberVSyncTimeProvider
import com.auvadesk.ui.theme.AuvaDeskTheme
import kotlinx.coroutines.delay
import java.awt.GraphicsEnvironment
import java.awt.MouseInfo
import java.time.LocalTime
import java.time.format.DateTimeFormatter

private fun primaryScreenLogicalWidthDp(): Int {
    return runCatching {
        val gc = GraphicsEnvironment.getLocalGraphicsEnvironment().defaultScreenDevice.defaultConfiguration
        val scale = gc.defaultTransform.scaleX.coerceAtLeast(1.0)
        (gc.bounds.width / scale).toInt().coerceAtLeast(800)
    }.getOrDefault(1440)
}

/**
 * Native Transparent Always-On-Top Dynamic Island window (with Win32 SetWindowDisplayAffinity support),
 * HiDPI-accurate positioning, hover-collapse debounce, drag support, and draw-phase VSync spectrum bars.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun DynamicIslandDesktopWindow(app: AppController, onRestoreMain: () -> Unit) {
    if (!app.dynamicIslandVisible) return
    val cfg = app.settings.islandConfig
    var hovered by remember { mutableStateOf(false) }
    var expanded by remember { mutableStateOf(false) }
    var userDragged by remember { mutableStateOf(false) }

    // Register AudioEngine spectrum computation ONLY while Dynamic Island visualizer is visible
    DisposableEffect(cfg.visualizer) {
        val needsSpec = cfg.visualizer != "off"
        if (needsSpec) app.audio.registerSpectrumConsumer()
        onDispose {
            if (needsSpec) app.audio.unregisterSpectrumConsumer()
        }
    }

    // Smooth hover-collapse debounce (180ms) eliminates flicker when moving across edge/buttons
    LaunchedEffect(hovered, cfg.openOn) {
        if (cfg.openOn == "hover") {
            if (hovered) {
                expanded = true
            } else {
                delay(180L)
                expanded = false
            }
        }
    }

    val screenW = remember { primaryScreenLogicalWidthDp() }
    val targetW = if (expanded) 420 else 280
    val targetH = if (expanded) 132 else 46
    val xPos = when (cfg.position) {
        "left" -> 24
        "right" -> (screenW - targetW - 24).coerceAtLeast(24)
        else -> ((screenW - targetW) / 2).coerceAtLeast(0)
    }

    val state = rememberWindowState(
        size = DpSize(targetW.dp, targetH.dp),
        position = WindowPosition(xPos.dp, 8.dp)
    )
    LaunchedEffect(expanded, cfg.position) {
        state.size = DpSize(targetW.dp, targetH.dp)
        if (!userDragged) {
            state.position = WindowPosition(xPos.dp, 8.dp)
        }
    }

    Window(
        onCloseRequest = { app.updateSettings { it.copy(islandConfig = it.islandConfig.copy(enabled = false)) } },
        state = state,
        undecorated = true,
        transparent = true,
        alwaysOnTop = true,
        resizable = false,
        focusable = false,
        title = "AuvaDesk Dynamic Island"
    ) {
        LaunchedEffect(window) {
            runCatching { window.type = java.awt.Window.Type.UTILITY }
        }
        LaunchedEffect(cfg.hideFromCapture) {
            Win32Native.setWindowExcludeFromCapture(window, cfg.hideFromCapture)
        }

        ProvideSharedAnimationClock {
            AuvaDeskTheme(
                settings = app.settings,
                dominant = app.coverDominantColor,
                accent = app.effectiveAccentColor(),
                mutedSurface = app.coverMutedSurface
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .onPointerEvent(PointerEventType.Enter) { hovered = true }
                        .onPointerEvent(PointerEventType.Exit) { hovered = false }
                        .pointerInput(window) {
                            var startMouseX = 0
                            var startMouseY = 0
                            var startWinX = 0
                            var startWinY = 0
                            detectDragGestures(
                                onDragStart = {
                                    val pt = MouseInfo.getPointerInfo().location
                                    startMouseX = pt.x
                                    startMouseY = pt.y
                                    startWinX = window.x
                                    startWinY = window.y
                                },
                                onDrag = { change, _ ->
                                    change.consume()
                                    val pt = MouseInfo.getPointerInfo().location
                                    userDragged = true
                                    window.setLocation(startWinX + (pt.x - startMouseX), startWinY + (pt.y - startMouseY))
                                }
                            )
                        }
                        .clickable { if (cfg.openOn == "click") expanded = !expanded else onRestoreMain() }
                ) {
                    DynamicIslandVisualContent(app = app, expanded = expanded, onRestoreMain = onRestoreMain, modifier = Modifier.fillMaxSize())
                }
            }
        }
    }
}

@Composable
fun DynamicIslandVisualContent(
    app: AppController,
    expanded: Boolean,
    onRestoreMain: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val cfg = app.settings.islandConfig
    val song = app.currentSong
    var nowClock by remember { mutableStateOf(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))) }
    LaunchedEffect(song == null) {
        if (song != null) return@LaunchedEffect
        while (true) {
            nowClock = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
            delay(15_000L)
        }
    }

    val radius = if (expanded) 28.dp else 23.dp
    val bgModifier = when (cfg.skin) {
        "black" -> Modifier.clip(RoundedCornerShape(radius)).background(Color(0xF208090C))
        "light" -> Modifier.clip(RoundedCornerShape(radius)).background(Color(0xF2F4F7FA))
        "cover" -> Modifier.clip(RoundedCornerShape(radius)).background(app.coverDominantColor.copy(alpha = 0.94f))
        else -> Modifier.liquidGlass(
            cornerRadius = radius,
            tone = app.coverDominantColor,
            isDark = true,
            alpha = 0.80f,
            forcePanelMode = true
        )
    }
    val fg = if (cfg.skin == "light") Color(0xFF0C1116) else Color.White

    Column(
        modifier = modifier.then(bgModifier).padding(horizontal = 14.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            CoverArtImage(
                url = song?.thumbnailUrl,
                contentDescription = null,
                modifier = Modifier
                    .size(if (expanded) 48.dp else 28.dp)
                    .clip(if (cfg.coverShape == "square") RoundedCornerShape(8.dp) else CircleShape)
                    .clickable(onClick = onRestoreMain)
            )
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = if (app.tebakRoundActive) "Tebak Lagu..." else (song?.title ?: nowClock),
                    color = fg,
                    fontSize = if (expanded) 14.sp else 12.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (expanded || song != null) {
                    Text(
                        text = if (app.tebakRoundActive) "Mode permainan" else (song?.artistNames ?: "AuvaDesk"),
                        color = fg.copy(alpha = 0.72f),
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            if (cfg.visualizer != "off") {
                val timeProvider = rememberVSyncTimeProvider(enabled = app.isPlaying)
                val accent = app.effectiveAccentColor()
                Canvas(Modifier.width(34.dp).height(18.dp)) {
                    timeProvider() // triggers draw-phase VSync invalidation only while playing
                    val spec = app.audio.liveSpectrum
                    val bars = 5
                    val bw = size.width / (bars * 2f)
                    for (i in 0 until bars) {
                        val v = if (app.isPlaying) (spec.getOrElse(i * 5) { 0.2f }).coerceIn(0.18f, 1f) else 0.18f
                        val bh = size.height * v
                        drawRoundRect(
                            color = accent,
                            topLeft = Offset(i * bw * 2f, (size.height - bh) * 0.5f),
                            size = Size(bw, bh),
                            cornerRadius = CornerRadius(bw, bw)
                        )
                    }
                }
            }
        }
        if (expanded) {
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.SkipPrevious, "Sebelumnya", tint = fg, modifier = Modifier.size(22.dp).clickable { app.playPrevious() })
                Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar/Jeda", tint = fg, modifier = Modifier.size(26.dp).clickable { app.togglePlayPause() })
                Icon(Icons.Rounded.SkipNext, "Berikutnya", tint = fg, modifier = Modifier.size(22.dp).clickable { app.playNext() })
                Icon(Icons.Rounded.OpenInNew, "Buka jendela", tint = fg.copy(alpha = 0.75f), modifier = Modifier.size(18.dp).clickable(onClick = onRestoreMain))
            }
        }
    }
}

/**
 * Native Floating Pemutar Mini window supporting all 4 shapes (card, compact, pill, cover),
 * smooth window dragging with lockPosition & snapEdge, and zero taskbar clutter.
 */
@Composable
fun MiniPlayerDesktopWindow(app: AppController, onRestoreMain: () -> Unit) {
    if (!app.miniPlayerVisible) return
    val cfg = app.settings.miniPlayerConfig
    val sizeDp = when (cfg.shape) {
        "pill" -> DpSize(308.dp, 64.dp)
        "compact" -> DpSize(288.dp, 94.dp)
        "cover" -> DpSize(210.dp, 210.dp)
        else -> DpSize(330.dp, 134.dp)
    }
    val state = rememberWindowState(size = sizeDp, position = WindowPosition(40.dp, 40.dp))
    LaunchedEffect(cfg.shape) {
        state.size = sizeDp
    }

    Window(
        onCloseRequest = { app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(enabled = false)) } },
        state = state,
        undecorated = true,
        transparent = true,
        alwaysOnTop = cfg.alwaysOnTop,
        resizable = false,
        title = "AuvaDesk Pemutar Mini"
    ) {
        LaunchedEffect(window) {
            runCatching { window.type = java.awt.Window.Type.UTILITY }
        }
        LaunchedEffect(cfg.hideFromCapture) {
            Win32Native.setWindowExcludeFromCapture(window, cfg.hideFromCapture)
        }

        ProvideSharedAnimationClock {
            AuvaDeskTheme(
                settings = app.settings,
                dominant = app.coverDominantColor,
                accent = app.effectiveAccentColor(),
                mutedSurface = app.coverMutedSurface
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(cfg.lockPosition, cfg.snapEdge, window) {
                            if (cfg.lockPosition) return@pointerInput
                            var startMouseX = 0
                            var startMouseY = 0
                            var startWinX = 0
                            var startWinY = 0
                            detectDragGestures(
                                onDragStart = {
                                    val pt = MouseInfo.getPointerInfo().location
                                    startMouseX = pt.x
                                    startMouseY = pt.y
                                    startWinX = window.x
                                    startWinY = window.y
                                },
                                onDrag = { change, _ ->
                                    change.consume()
                                    val pt = MouseInfo.getPointerInfo().location
                                    window.setLocation(startWinX + (pt.x - startMouseX), startWinY + (pt.y - startMouseY))
                                },
                                onDragEnd = {
                                    if (cfg.snapEdge) {
                                        val wa = Win32Native.getMonitorWorkArea(window)
                                        val margin = 14
                                        var nx = window.x
                                        var ny = window.y
                                        if (kotlin.math.abs(nx - wa.x) < 36) nx = wa.x + margin
                                        else if (kotlin.math.abs((nx + window.width) - (wa.x + wa.width)) < 36) nx = wa.x + wa.width - window.width - margin
                                        if (kotlin.math.abs(ny - wa.y) < 36) ny = wa.y + margin
                                        else if (kotlin.math.abs((ny + window.height) - (wa.y + wa.height)) < 36) ny = wa.y + wa.height - window.height - margin
                                        window.setLocation(nx, ny)
                                    }
                                }
                            )
                        }
                ) {
                    MiniPlayerVisualContent(app = app, onRestoreMain = onRestoreMain, modifier = Modifier.fillMaxSize())
                }
            }
        }
    }
}

@Composable
fun MiniPlayerVisualContent(app: AppController, onRestoreMain: () -> Unit, modifier: Modifier = Modifier) {
    val cfg = app.settings.miniPlayerConfig
    val song = app.currentSong
    val title = if (app.tebakRoundActive) "Tebak Lagu..." else (song?.title ?: "AuvaDesk Mini")
    val artist = if (app.tebakRoundActive) "Mode permainan" else (song?.artistNames ?: "Siap diputar")

    when (cfg.shape) {
        "pill" -> {
            Row(
                modifier = modifier
                    .liquidGlass(cornerRadius = 32.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.80f, forcePanelMode = true)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                CoverArtImage(song?.thumbnailUrl, null, Modifier.size(44.dp).clip(CircleShape).clickable(onClick = onRestoreMain))
                Column(Modifier.weight(1f)) {
                    Text(title, color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(artist, color = Color.White.copy(alpha = 0.7f), fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar", tint = Color.White, modifier = Modifier.size(22.dp).clickable { app.togglePlayPause() })
                Icon(Icons.Rounded.SkipNext, "Berikutnya", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playNext() })
            }
        }
        "cover" -> {
            Box(
                modifier = modifier
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color(0xFF0A0E12))
            ) {
                CoverArtImage(song?.thumbnailUrl, null, Modifier.fillMaxSize().clickable(onClick = onRestoreMain))
                Box(
                    modifier = Modifier.fillMaxSize().background(
                        Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.82f)))
                    )
                )
                Column(
                    modifier = Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(title, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.SkipPrevious, "Sebelumnya", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playPrevious() })
                        Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar", tint = Color.White, modifier = Modifier.size(26.dp).clickable { app.togglePlayPause() })
                        Icon(Icons.Rounded.SkipNext, "Berikutnya", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playNext() })
                        Icon(Icons.Rounded.OpenInNew, "Buka", tint = Color.White.copy(alpha = 0.75f), modifier = Modifier.size(16.dp).clickable(onClick = onRestoreMain))
                    }
                }
            }
        }
        else -> {
            val coverSize = if (cfg.shape == "compact") 56.dp else 72.dp
            Row(
                modifier = modifier
                    .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.80f, forcePanelMode = true)
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                CoverArtImage(
                    url = song?.thumbnailUrl,
                    contentDescription = null,
                    modifier = Modifier.size(coverSize).clip(RoundedCornerShape(14.dp)).clickable(onClick = onRestoreMain)
                )
                Column(Modifier.weight(1f)) {
                    Text(title, color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(artist, color = Color.White.copy(alpha = 0.7f), fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.SkipPrevious, "Sebelumnya", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playPrevious() })
                        Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar", tint = Color.White, modifier = Modifier.size(24.dp).clickable { app.togglePlayPause() })
                        Icon(Icons.Rounded.SkipNext, "Berikutnya", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playNext() })
                        Spacer(Modifier.weight(1f))
                        Icon(Icons.Rounded.OpenInNew, "Buka", tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(16.dp).clickable(onClick = onRestoreMain))
                    }
                }
            }
        }
    }
}
