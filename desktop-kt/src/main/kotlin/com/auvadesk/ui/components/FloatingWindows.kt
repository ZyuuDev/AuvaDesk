package com.auvadesk.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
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
import com.auvadesk.ui.shaders.liquidGlass
import java.awt.Toolkit
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/**
 * Native Transparent Always-On-Top Dynamic Island window (with Win32 SetWindowDisplayAffinity support)
 * + Native Floating Pemutar Mini window + Live Settings Preview widgets!
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun DynamicIslandDesktopWindow(app: AppController, onRestoreMain: () -> Unit) {
    if (!app.dynamicIslandVisible) return
    val cfg = app.settings.islandConfig
    var expanded by remember { mutableStateOf(false) }

    val screenSize = remember { Toolkit.getDefaultToolkit().screenSize }
    val wDp = if (expanded) 420.dp else 280.dp
    val hDp = if (expanded) 130.dp else 46.dp
    val xPos = when (cfg.position) {
        "left" -> 24.dp
        "right" -> (screenSize.width - 444).coerceAtLeast(24).dp
        else -> ((screenSize.width - (if (expanded) 420 else 280)) / 2).coerceAtLeast(0).dp
    }
    val state = rememberWindowState(
        size = DpSize(wDp, hDp),
        position = WindowPosition(xPos, 8.dp)
    )
    LaunchedEffect(expanded, cfg.position) {
        state.size = DpSize(wDp, hDp)
        state.position = WindowPosition(xPos, 8.dp)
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
        LaunchedEffect(cfg.hideFromCapture) {
            Win32Native.setWindowExcludeFromCapture(window, cfg.hideFromCapture)
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .onPointerEvent(PointerEventType.Enter) { if (cfg.openOn == "hover") expanded = true }
                .onPointerEvent(PointerEventType.Exit) { if (cfg.openOn == "hover") expanded = false }
                .clickable { if (cfg.openOn == "click") expanded = !expanded else onRestoreMain() }
        ) {
            DynamicIslandVisualContent(app = app, expanded = expanded, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
fun DynamicIslandVisualContent(app: AppController, expanded: Boolean, modifier: Modifier = Modifier) {
    val cfg = app.settings.islandConfig
    val song = app.currentSong
    val bgModifier = when (cfg.skin) {
        "black" -> Modifier.clip(RoundedCornerShape(if (expanded) 28.dp else 23.dp)).background(Color(0xF208090C))
        "light" -> Modifier.clip(RoundedCornerShape(if (expanded) 28.dp else 23.dp)).background(Color(0xF0F4F7FA))
        "cover" -> Modifier.clip(RoundedCornerShape(if (expanded) 28.dp else 23.dp)).background(app.coverDominantColor.copy(alpha = 0.92f))
        else -> Modifier.liquidGlass(cornerRadius = if (expanded) 28.dp else 23.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.78f)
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
                modifier = Modifier.size(if (expanded) 48.dp else 28.dp).clip(if (cfg.coverShape == "square") RoundedCornerShape(8.dp) else CircleShape)
            )
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    song?.title ?: LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")),
                    color = fg,
                    fontSize = if (expanded) 14.sp else 12.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (expanded || song != null) {
                    Text(
                        song?.artistNames ?: "AuvaDesk",
                        color = fg.copy(alpha = 0.72f),
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            // Live spectrum bars
            if (cfg.visualizer != "off") {
                Canvas(Modifier.width(34.dp).height(18.dp)) {
                    val bars = 5
                    val bw = size.width / (bars * 2f)
                    for (i in 0 until bars) {
                        val v = (app.spectrumBands.getOrElse(i * 5) { 0.2f }).coerceIn(0.15f, 1f)
                        val bh = size.height * v
                        drawRoundRect(
                            color = app.coverAccentColor,
                            topLeft = Offset(i * bw * 2f, (size.height - bh) * 0.5f),
                            size = androidx.compose.ui.geometry.Size(bw, bh),
                            cornerRadius = androidx.compose.ui.geometry.CornerRadius(bw, bw)
                        )
                    }
                }
            }
        }
        if (expanded) {
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.SkipPrevious, "Prev", tint = fg, modifier = Modifier.size(22.dp).clickable { app.playPrevious() })
                Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Play", tint = fg, modifier = Modifier.size(26.dp).clickable { app.togglePlayPause() })
                Icon(Icons.Rounded.SkipNext, "Next", tint = fg, modifier = Modifier.size(22.dp).clickable { app.playNext() })
            }
        }
    }
}

@Composable
fun MiniPlayerDesktopWindow(app: AppController, onRestoreMain: () -> Unit) {
    if (!app.miniPlayerVisible) return
    val cfg = app.settings.miniPlayerConfig
    val sizeDp = when (cfg.shape) {
        "pill" -> DpSize(300.dp, 64.dp)
        "compact" -> DpSize(280.dp, 92.dp)
        "cover" -> DpSize(200.dp, 200.dp)
        else -> DpSize(320.dp, 132.dp)
    }
    val state = rememberWindowState(size = sizeDp, position = WindowPosition(40.dp, 40.dp))
    Window(
        onCloseRequest = { app.updateSettings { it.copy(miniPlayerConfig = it.miniPlayerConfig.copy(enabled = false)) } },
        state = state,
        undecorated = true,
        transparent = true,
        alwaysOnTop = cfg.alwaysOnTop,
        resizable = false,
        title = "AuvaDesk Pemutar Mini"
    ) {
        LaunchedEffect(cfg.hideFromCapture) {
            Win32Native.setWindowExcludeFromCapture(window, cfg.hideFromCapture)
        }
        MiniPlayerVisualContent(app = app, onRestoreMain = onRestoreMain, modifier = Modifier.fillMaxSize())
    }
}

@Composable
fun MiniPlayerVisualContent(app: AppController, onRestoreMain: () -> Unit, modifier: Modifier = Modifier) {
    val song = app.currentSong
    Row(
        modifier = modifier
            .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.78f)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        CoverArtImage(
            url = song?.thumbnailUrl,
            contentDescription = null,
            modifier = Modifier.size(64.dp).clip(RoundedCornerShape(14.dp)).clickable(onClick = onRestoreMain)
        )
        Column(Modifier.weight(1f)) {
            Text(song?.title ?: "AuvaDesk Mini", color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(song?.artistNames ?: "Siap diputar", color = Color.White.copy(alpha = 0.7f), fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.SkipPrevious, "Prev", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playPrevious() })
                Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Play", tint = Color.White, modifier = Modifier.size(24.dp).clickable { app.togglePlayPause() })
                Icon(Icons.Rounded.SkipNext, "Next", tint = Color.White, modifier = Modifier.size(20.dp).clickable { app.playNext() })
                Spacer(Modifier.weight(1f))
                Icon(Icons.Rounded.OpenInNew, "Buka", tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(16.dp).clickable(onClick = onRestoreMain))
            }
        }
    }
}
