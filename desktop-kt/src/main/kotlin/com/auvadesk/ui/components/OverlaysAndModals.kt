package com.auvadesk.ui.components

import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.LyricLine
import com.auvadesk.core.NavRoute
import com.auvadesk.core.Song
import com.auvadesk.state.AppController
import com.auvadesk.ui.shaders.StageConcertBeamsOverlay
import com.auvadesk.ui.shaders.StageEdgeGlowOverlay
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.shaders.rememberVSyncTimeProvider
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaSwitchColors
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.awt.BasicStroke
import java.awt.Color as AwtColor
import java.awt.Font as AwtFont
import java.awt.GradientPaint
import java.awt.RenderingHints
import java.awt.geom.RoundRectangle2D
import java.awt.image.BufferedImage
import java.io.File
import java.net.URL
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import javax.imageio.ImageIO
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter
import kotlin.math.abs

/**
 * Mode Panggung (Press P): Fullscreen concert experience with GPU SKSL edge fire/veil,
 * volumetric beams, 3D CoverFlow, interactive timeline, and all 9 lyric presentation styles!
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun StageModeOverlay(app: AppController) {
    if (!app.stageModeOpen) return
    val cfg = app.settings.stageConfig
    val song = app.currentSong
    val accent = app.effectiveAccentColor()
    val pal = LocalAuvaPalette.current
    var settingsOpen by remember { mutableStateOf(false) }
    var nowClock by remember { mutableStateOf(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))) }

    // Enable audio spectrum/bass/mid/treble ONLY while Stage Mode is open
    DisposableEffect(Unit) {
        app.audio.registerSpectrumConsumer()
        onDispose { app.audio.unregisterSpectrumConsumer() }
    }

    LaunchedEffect(Unit) {
        while (true) {
            nowClock = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
            delay(5000L)
        }
    }

    val pulseTimeProvider = rememberVSyncTimeProvider(enabled = app.isPlaying)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF05070A))
            // Consume clicks & wheel scrolls so underlying home/library views never scroll or click through
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
            .onPointerEvent(PointerEventType.Scroll) { ev -> ev.changes.forEach { it.consume() } }
    ) {
        CoverArtImage(
            url = song?.thumbnailUrl,
            contentDescription = null,
            modifier = Modifier.fillMaxSize().graphicsLayer { alpha = (1f - cfg.darkenBg).coerceIn(0.15f, 0.85f) }
        )
        Box(
            modifier = Modifier.fillMaxSize().background(
                Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.50f), Color.Black.copy(alpha = 0.35f), Color.Black.copy(alpha = 0.82f)))
            )
        )

        // Real GPU SKSL Volumetric Concert Beams & Edge Fire/Veil Shaders (draw-phase only, 0 recompositions)
        if (cfg.backdropMode == "beams" || cfg.backdropMode == "aurora" || cfg.backdropMode == "coverflow3d") {
            StageConcertBeamsOverlay(
                accentColor = accent,
                powerProvider = { 0.85f + app.audio.liveBass * 0.4f },
                modifier = Modifier.fillMaxSize()
            )
        }
        if (cfg.edgeGlow) {
            StageEdgeGlowOverlay(
                style = cfg.edgeStyle,
                strength = cfg.glowStrength,
                accentColor = accent,
                bassProvider = { app.audio.liveBass },
                midProvider = { app.audio.liveMid },
                trebleProvider = { app.audio.liveTreble },
                modifier = Modifier.fillMaxSize()
            )
        }

        Column(modifier = Modifier.fillMaxSize().padding(28.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                if (cfg.showClock) {
                    Text(nowClock, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.weight(1f))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .liquidGlass(cornerRadius = 18.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.50f, forcePanelMode = true)
                            .clip(RoundedCornerShape(18.dp))
                            .clickable { settingsOpen = !settingsOpen }
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Text("Atur panggung", color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .liquidGlass(cornerRadius = 18.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.55f, forcePanelMode = true)
                            .clip(CircleShape)
                            .clickable { app.stageModeOpen = false },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Rounded.Close, "Tutup Mode Panggung", tint = Color.White, modifier = Modifier.size(18.dp))
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                if (cfg.showQueueLeft) {
                    Column(
                        modifier = Modifier
                            .width(240.dp)
                            .fillMaxHeight()
                            .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.36f, forcePanelMode = true)
                            .padding(14.dp)
                    ) {
                        Text("Antrean", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            itemsIndexed(app.queue, key = { idx, s -> "${idx}_${s.id}" }) { idx, qSong ->
                                val cur = idx == app.queueIndex
                                Row(
                                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                        .background(if (cur) Color.White.copy(alpha = 0.16f) else Color.Transparent)
                                        .clickable { app.playSong(qSong, app.queue.toList(), idx) }
                                        .padding(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    CoverArtImage(qSong.thumbnailUrl, qSong.title, Modifier.size(32.dp).clip(RoundedCornerShape(6.dp)))
                                    Column(Modifier.weight(1f)) {
                                        Text(qSong.title, color = Color.White, fontSize = 12.sp, fontWeight = if (cur) FontWeight.Bold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(qSong.artistNames, color = Color.White.copy(alpha = 0.65f), fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                    }
                }

                // Center 3D CoverFlow Showcase + interactive timeline
                Column(
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy((-28).dp)) {
                        val prevSong = app.queue.getOrNull(app.queueIndex - 1)
                        val nextSong = app.queue.getOrNull(app.queueIndex + 1)
                        if (cfg.backdropMode == "coverflow3d" && prevSong != null) {
                            CoverArtImage(
                                prevSong.thumbnailUrl, null,
                                Modifier.size(160.dp).graphicsLayer { rotationY = 32f; scaleX = 0.85f; scaleY = 0.85f; alpha = 0.55f }
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { app.playPrevious() }
                            )
                        }
                        CoverArtImage(
                            song?.thumbnailUrl, song?.title,
                            Modifier.size(265.dp).graphicsLayer {
                                pulseTimeProvider()
                                val pulse = if (app.isPlaying) 1f + app.audio.liveBass * 0.045f else 1f
                                scaleX = pulse
                                scaleY = pulse
                            }.clip(RoundedCornerShape(24.dp))
                        )
                        if (cfg.backdropMode == "coverflow3d" && nextSong != null) {
                            CoverArtImage(
                                nextSong.thumbnailUrl, null,
                                Modifier.size(160.dp).graphicsLayer { rotationY = -32f; scaleX = 0.85f; scaleY = 0.85f; alpha = 0.55f }
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { app.playNext() }
                            )
                        }
                    }
                    Spacer(Modifier.height(22.dp))
                    Text(song?.title ?: "AuvaDesk Stage", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(song?.artistNames ?: "", color = Color.White.copy(alpha = 0.72f), fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(14.dp))
                    StageTimelineBar(app = app, modifier = Modifier.widthIn(max = 360.dp).fillMaxWidth())
                    Spacer(Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(22.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.SkipPrevious, "Sebelumnya", tint = Color.White, modifier = Modifier.size(30.dp).clickable { app.playPrevious() })
                        Box(
                            modifier = Modifier.size(56.dp).clip(CircleShape).background(Color.White).clickable { app.togglePlayPause() },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Putar/Jeda", tint = Color.Black, modifier = Modifier.size(32.dp))
                        }
                        Icon(Icons.Rounded.SkipNext, "Berikutnya", tint = Color.White, modifier = Modifier.size(30.dp).clickable { app.playNext() })
                    }
                }

                // Right 9-Style Lyrics Panel
                if (cfg.showLyricsRight) {
                    StageLyricsView(app = app, style = cfg.lyricStyle, accent = accent, modifier = Modifier.width(380.dp).fillMaxHeight())
                }
            }
        }

        // Slide-over Stage Settings drawer
        if (settingsOpen) {
            Column(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 80.dp, end = 28.dp)
                    .width(310.dp)
                    .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.88f, forcePanelMode = true)
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Atur Panggung", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text("Gaya Lirik (9 Mode)", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
                val styles = listOf(
                    "stack3d" to "Tumpuk 3D", "tunnel3d" to "Lorong 3D", "wheel3d" to "Roda 3D",
                    "line" to "Baris", "block" to "Blok", "word" to "Kata",
                    "cinema" to "Bioskop", "card" to "Kartu", "typewriter" to "Ketik"
                )
                styles.chunked(3).forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { (id, label) ->
                            val sel = cfg.lyricStyle == id
                            Box(
                                Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                    .background(if (sel) Color.White else Color.White.copy(alpha = 0.10f))
                                    .clickable { app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(lyricStyle = id)) } }
                                    .padding(vertical = 6.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(label, color = if (sel) Color.Black else Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                Text("Latar Panggung", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("coverflow3d" to "3D", "beams" to "Sorot", "aurora" to "Aurora", "minimal" to "Polos").forEach { (id, lbl) ->
                        val sel = cfg.backdropMode == id
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                .background(if (sel) Color.White else Color.White.copy(alpha = 0.10f))
                                .clickable { app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(backdropMode = id)) } }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center
                        ) { Text(lbl, color = if (sel) Color.Black else Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
                Text("Cahaya Tepi (SKSL)", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("burn" to "Bara", "veil" to "Aurora", "off" to "Mati").forEach { (id, lbl) ->
                        val sel = cfg.edgeStyle == id
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                .background(if (sel) Color.White else Color.White.copy(alpha = 0.10f))
                                .clickable { app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(edgeStyle = id, edgeGlow = id != "off")) } }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center
                        ) { Text(lbl, color = if (sel) Color.Black else Color.White, fontSize = 11.5.sp) }
                    }
                }
                StageToggle("Jam", cfg.showClock, pal) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showClock = v)) } }
                StageToggle("Antrean di kiri", cfg.showQueueLeft, pal) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showQueueLeft = v)) } }
                StageToggle("Lirik di kanan", cfg.showLyricsRight, pal) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showLyricsRight = v)) } }
            }
        }
    }
}

@Composable
private fun StageTimelineBar(app: AppController, modifier: Modifier) {
    val cur = app.playbackClock.currentTimeSec
    val dur = app.playbackClock.durationSec
    val progress = if (dur > 0.5) (cur / dur).toFloat().coerceIn(0f, 1f) else 0f
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(app.formatDuration(cur), color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
        SlimProgressBar(
            fraction = progress,
            onSeek = { ratio -> app.seekTo(ratio * dur) },
            modifier = Modifier.weight(1f).height(14.dp)
        )
        Text(app.formatDuration(dur), color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
    }
}

@Composable
private fun StageToggle(label: String, checked: Boolean, pal: com.auvadesk.ui.theme.AuvaPalette, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Color.White, fontSize = 12.5.sp)
        Switch(checked = checked, onCheckedChange = onChange, colors = auvaSwitchColors(pal))
    }
}

@Composable
private fun StageLyricsView(app: AppController, style: String, accent: Color, modifier: Modifier) {
    val lyr = app.currentLyrics
    val isSynced = lyr != null && lyr.synced.isNotEmpty()
    val lines = remember(lyr) {
        if (isSynced) lyr!!.synced
        else lyr?.plain?.lines()?.filter { it.isNotBlank() }?.map { LyricLine(0L, it) }.orEmpty()
    }

    val curMs = (app.playbackClock.currentTimeSec * 1000.0).toLong() + (lyr?.timingShiftMs ?: 0)
    val activeIdx by remember(lines, isSynced, lyr?.timingShiftMs) {
        derivedStateOf {
            if (!isSynced) 0
            else {
                val ms = (app.playbackClock.currentTimeSec * 1000.0).toLong() + (lyr?.timingShiftMs ?: 0)
                lines.indexOfLast { it.timeMs <= ms }.coerceAtLeast(0)
            }
        }
    }

    Column(
        modifier = modifier
            .liquidGlass(cornerRadius = 24.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.34f, forcePanelMode = true)
            .padding(20.dp),
        verticalArrangement = Arrangement.Center
    ) {
        if (lines.isEmpty()) {
            Text("Belum ada lirik untuk lagu ini.", color = Color.White.copy(alpha = 0.6f), fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            return
        }
        if (!isSynced) {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxSize()) {
                itemsIndexed(lines) { _, line ->
                    Text(line.text, color = Color.White.copy(alpha = 0.88f), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            return
        }

        val window = when (style) {
            "cinema" -> ((activeIdx - 1).coerceAtLeast(0)..(activeIdx + 1).coerceAtMost(lines.lastIndex))
            "line" -> (activeIdx..activeIdx)
            else -> ((activeIdx - 2).coerceAtLeast(0)..(activeIdx + 3).coerceAtMost(lines.lastIndex))
        }

        window.forEach { idx ->
            val line = lines[idx]
            val delta = idx - activeIdx
            val active = delta == 0
            val scale = when (style) {
                "tunnel3d" -> (1.16f - abs(delta) * 0.22f).coerceAtLeast(0.54f)
                "wheel3d" -> (1.08f - abs(delta) * 0.14f).coerceAtLeast(0.65f)
                "block" -> if (active) 1.04f else 0.96f
                else -> if (active) 1.08f else 0.92f
            }
            val rotX = when (style) {
                "stack3d" -> delta * -14f
                "wheel3d" -> delta * -24f
                else -> 0f
            }
            val nextMs = lines.getOrNull(idx + 1)?.timeMs ?: (line.timeMs + 3500L)
            val lineDur = (nextMs - line.timeMs).coerceAtLeast(400L)
            val prog = ((curMs - line.timeMs).toFloat() / lineDur).coerceIn(0f, 1f)

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = if (style == "card" || style == "block") 6.dp else 8.dp)
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                        rotationX = rotX
                        alpha = if (active) 1f else (0.58f - abs(delta) * 0.14f).coerceAtLeast(0.18f)
                    }
                    .then(
                        when {
                            style == "card" && active -> Modifier.clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.14f)).padding(12.dp)
                            style == "block" && active -> Modifier.clip(RoundedCornerShape(10.dp)).background(accent.copy(alpha = 0.26f)).padding(horizontal = 12.dp, vertical = 10.dp)
                            else -> Modifier
                        }
                    )
                    .clickable {
                        val seekSec = ((line.timeMs - (lyr?.timingShiftMs ?: 0)).coerceAtLeast(0L)) / 1000.0
                        app.seekTo(seekSec)
                    }
            ) {
                if (style == "word" && active) {
                    val annotated = buildAnnotatedString {
                        if (line.words.isNotEmpty()) {
                            line.words.forEachIndexed { wIdx, w ->
                                val lit = curMs >= w.timeMs
                                withStyle(SpanStyle(color = if (lit) Color.White else Color.White.copy(alpha = 0.42f))) {
                                    append(w.text)
                                    if (wIdx < line.words.lastIndex) append(" ")
                                }
                            }
                        } else {
                            val words = line.text.split(" ")
                            val litCount = (words.size * prog).toInt().coerceIn(1, words.size)
                            words.forEachIndexed { wIdx, w ->
                                withStyle(SpanStyle(color = if (wIdx < litCount) Color.White else Color.White.copy(alpha = 0.40f))) {
                                    append(w)
                                    if (wIdx < words.lastIndex) append(" ")
                                }
                            }
                        }
                    }
                    Text(
                        text = annotated,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.fillMaxWidth()
                    )
                } else {
                    val displayText = if (style == "typewriter" && active) {
                        line.text.take((line.text.length * prog).toInt().coerceAtLeast(1))
                    } else line.text
                    Text(
                        text = displayText,
                        color = if (active) Color.White else Color.White.copy(alpha = 0.72f),
                        fontSize = when {
                            style == "cinema" && active -> 26.sp
                            style == "line" -> 27.sp
                            active -> 23.sp
                            else -> 18.sp
                        },
                        fontWeight = if (active) FontWeight.ExtraBold else FontWeight.SemiBold,
                        textAlign = if (style == "cinema" || style == "wheel3d" || style == "line") TextAlign.Center else TextAlign.Start,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }
}

/**
 * Layar Santai (Idle Screensaver): Big clock + live active lyric line + floating cover background.
 * Dismisses cleanly on click or pointer movement (after a brief 800ms arming grace period).
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun ScreensaverOverlay(app: AppController) {
    if (!app.screensaverOpen) return
    var nowClock by remember { mutableStateOf(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))) }
    var armed by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        delay(800L)
        armed = true
        while (true) {
            nowClock = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
            delay(1000L)
        }
    }

    val activeLyric by remember(app.currentLyrics) {
        derivedStateOf {
            val lyr = app.currentLyrics ?: return@derivedStateOf null
            val curMs = (app.playbackClock.currentTimeSec * 1000.0).toLong() + lyr.timingShiftMs
            lyr.synced.lastOrNull { it.timeMs <= curMs }?.text
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onPointerEvent(PointerEventType.Move) { if (armed) app.screensaverOpen = false }
            .onPointerEvent(PointerEventType.Scroll) { ev -> ev.changes.forEach { it.consume() } }
            .clickable { app.screensaverOpen = false },
        contentAlignment = Alignment.Center
    ) {
        CoverArtImage(app.currentSong?.thumbnailUrl, null, Modifier.fillMaxSize().graphicsLayer { alpha = 0.25f })
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(nowClock, color = Color.White, fontSize = 96.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-3).sp)
            if (!activeLyric.isNullOrBlank()) {
                Text(activeLyric!!, color = Color.White.copy(alpha = 0.92f), fontSize = 24.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 760.dp))
            }
            app.currentSong?.let { s ->
                Text("${s.title} • ${s.artistNames}", color = Color.White.copy(alpha = 0.6f), fontSize = 15.sp)
            }
            Text("Gerakkan mouse atau klik di mana saja untuk kembali", color = Color.White.copy(alpha = 0.35f), fontSize = 12.sp)
        }
    }
}

/**
 * Timer Tidur & Jam Tidur Modal (live countdown + 4 stop modes + editable Bedtime HH:MM & 7-day chips).
 */
@Composable
fun SleepTimerModal(app: AppController) {
    if (!app.sleepTimerModalOpen) return
    val pal = LocalAuvaPalette.current
    val bt = app.settings.bedtime
    var nowMs by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(app.sleepTimerEndMs) {
        while (app.sleepTimerEndMs != null) {
            nowMs = System.currentTimeMillis()
            delay(1000L)
        }
    }

    val parts = bt.timeHHMM.split(":")
    val curHour = parts.getOrNull(0)?.toIntOrNull()?.coerceIn(0, 23) ?: 23
    val curMin = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 59) ?: 0
    fun updateBedtimeTime(h: Int, m: Int) {
        val hh = ((h % 24) + 24) % 24
        val mm = ((m % 60) + 60) % 60
        val fmt = String.format("%02d:%02d", hh, mm)
        app.updateSettings { it.copy(bedtime = it.bedtime.copy(timeHHMM = fmt)) }
    }

    AlertDialog(
        onDismissRequest = { app.sleepTimerModalOpen = false },
        containerColor = pal.bgElevated,
        title = { Text("Timer Tidur & Jam Tidur", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.width(420.dp)) {
                val endMs = app.sleepTimerEndMs
                if (endMs != null) {
                    val remSec = ((endMs - nowMs) / 1000L).coerceAtLeast(0L)
                    Box(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(pal.accent.copy(alpha = 0.20f)).padding(10.dp)
                    ) {
                        Text(
                            "Timer aktif: berhenti dalam ${app.formatDuration(remSec.toDouble())}",
                            color = pal.textPrimary,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                } else if (app.sleepAfterCurrentSong) {
                    Box(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(pal.accent.copy(alpha = 0.20f)).padding(10.dp)
                    ) {
                        Text("Timer aktif: berhenti setelah lagu ini selesai", color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }

                Text("Hentikan musik otomatis dalam:", color = pal.textSecondary, fontSize = 13.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    listOf(10, 15, 30, 45, 60).forEach { min ->
                        Button(
                            onClick = { app.setSleepTimerMinutes(min); app.sleepTimerModalOpen = false },
                            colors = ButtonDefaults.buttonColors(containerColor = pal.cardSurface, contentColor = pal.textPrimary),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                            modifier = Modifier.weight(1f)
                        ) { Text("${min}m", fontSize = 12.sp) }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { app.setSleepTimerMinutes(-1); app.sleepTimerModalOpen = false }) { Text("Setelah lagu ini") }
                    OutlinedButton(onClick = { app.setSleepTimerMinutes(null); app.sleepTimerModalOpen = false }) { Text("Matikan") }
                }

                HorizontalDivider(color = pal.divider)
                Text("Cara berhenti", color = pal.textSecondary, fontSize = 12.5.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("fade" to "Pudar", "finish_fading" to "Pudar akhir", "finish" to "Selesai lagu", "cut" to "Langsung").forEach { (id, lbl) ->
                        val sel = app.settings.sleepStopMode == id
                        Box(
                            Modifier.clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.activePillBg else pal.chipBg)
                                .clickable { app.updateSettings { it.copy(sleepStopMode = id) } }
                                .padding(horizontal = 8.dp, vertical = 6.dp)
                        ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 11.5.sp) }
                    }
                }

                HorizontalDivider(color = pal.divider)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column {
                        Text("Jam Tidur Terjadwal", color = pal.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp)
                        Text("Otomatis jeda tiap malam di hari aktif", color = pal.textSecondary, fontSize = 11.5.sp)
                    }
                    Switch(
                        checked = bt.enabled,
                        onCheckedChange = { v -> app.updateSettings { it.copy(bedtime = it.bedtime.copy(enabled = v)) } },
                        colors = auvaSwitchColors(pal)
                    )
                }

                // Editable HH:MM stepper
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Jam:", color = pal.textSecondary, fontSize = 12.sp)
                    StepperMiniBtn("-", pal) { updateBedtimeTime(curHour - 1, curMin) }
                    Text(String.format("%02d", curHour), color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    StepperMiniBtn("+", pal) { updateBedtimeTime(curHour + 1, curMin) }
                    Text(":", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                    StepperMiniBtn("-", pal) { updateBedtimeTime(curHour, curMin - 5) }
                    Text(String.format("%02d", curMin), color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    StepperMiniBtn("+", pal) { updateBedtimeTime(curHour, curMin + 5) }
                }

                // 7-day toggle chips (0=Min..6=Sab)
                val dayLabels = listOf(0 to "Min", 1 to "Sen", 2 to "Sel", 3 to "Rab", 4 to "Kam", 5 to "Jum", 6 to "Sab")
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    dayLabels.forEach { (dow, lbl) ->
                        val active = dow in bt.days
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (active) pal.accent else pal.chipBg)
                                .clickable {
                                    val nextDays = if (active) bt.days - dow else (bt.days + dow).distinct().sorted()
                                    app.updateSettings { it.copy(bedtime = it.bedtime.copy(days = nextDays)) }
                                }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(lbl, color = if (active) pal.onAccent else pal.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { app.sleepTimerModalOpen = false }) { Text("Tutup") }
        }
    )
}

@Composable
private fun StepperMiniBtn(label: String, pal: com.auvadesk.ui.theme.AuvaPalette, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(26.dp)
            .clip(RoundedCornerShape(7.dp))
            .background(pal.chipBg)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
    }
}

/**
 * Gambar Lirik Card Creator: 4 visually distinct templates (Sorot, Kutipan, Selotip, Pemutar)
 * x 4 aspect ratios -> real wrapped PNG export with album art on Dispatchers.IO!
 */
@Composable
fun LyricCardModal(app: AppController) {
    if (!app.lyricCardModalOpen) return
    val pal = LocalAuvaPalette.current
    val song = app.currentSong
    val scope = rememberCoroutineScope()
    var template by remember { mutableStateOf("Sorot") }
    var ratio by remember { mutableStateOf("9:16") }
    var saving by remember { mutableStateOf(false) }
    var textInput by remember(app.lyricCardInitialLines, song?.id) {
        mutableStateOf(app.lyricCardInitialLines.joinToString("\n").ifBlank { song?.title ?: "AuvaDesk" })
    }

    AlertDialog(
        onDismissRequest = { if (!saving) app.lyricCardModalOpen = false },
        containerColor = pal.bgElevated,
        title = { Text("Gambar Lirik & Kartu Lagu", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.width(440.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Sorot", "Kutipan", "Selotip", "Pemutar").forEach { t ->
                        val sel = template == t
                        Box(
                            Modifier.clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.activePillBg else pal.chipBg)
                                .clickable { template = t }
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        ) { Text(t, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("9:16", "4:5", "1:1", "16:9").forEach { r ->
                        val sel = ratio == r
                        Box(
                            Modifier.clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.accent else pal.chipBg)
                                .clickable { ratio = r }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) { Text(r, color = if (sel) pal.onAccent else pal.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }

                // Live distinct preview for all 4 templates
                val bgBrush = when (template) {
                    "Kutipan" -> Brush.verticalGradient(listOf(Color(0xFF14171D), app.coverDominantColor.copy(alpha = 0.85f)))
                    "Selotip" -> Brush.linearGradient(listOf(Color(0xFFECE4D8), Color(0xFFD9CBB7)))
                    "Pemutar" -> Brush.verticalGradient(listOf(app.coverDominantColor, Color(0xFF0A0F14)))
                    else -> Brush.linearGradient(listOf(app.coverDominantColor, app.coverAccentColor.copy(alpha = 0.72f), Color(0xFF0A1014)))
                }
                val cardFg = if (template == "Selotip") Color(0xFF1C1712) else Color.White

                Box(
                    modifier = Modifier.fillMaxWidth().height(190.dp).clip(RoundedCornerShape(18.dp))
                        .background(bgBrush)
                        .padding(18.dp)
                ) {
                    when (template) {
                        "Kutipan" -> {
                            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                                Text("\u201C", color = app.effectiveAccentColor(), fontSize = 36.sp, fontWeight = FontWeight.Black, lineHeight = 28.sp)
                                Text(textInput, color = cardFg, fontSize = 15.sp, fontStyle = FontStyle.Italic, fontWeight = FontWeight.SemiBold, maxLines = 4, overflow = TextOverflow.Ellipsis)
                                Text("${song?.title ?: "Lagu"} - ${song?.artistNames ?: "Artis"}", color = cardFg.copy(alpha = 0.78f), fontSize = 11.5.sp)
                            }
                        }
                        "Selotip" -> {
                            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                                Box(
                                    Modifier.align(Alignment.CenterHorizontally)
                                        .width(72.dp).height(14.dp)
                                        .clip(RoundedCornerShape(3.dp))
                                        .background(Color(0xB8C7B28E))
                                )
                                Box(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.78f)).padding(12.dp)
                                ) {
                                    Text(textInput, color = cardFg, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, maxLines = 3, overflow = TextOverflow.Ellipsis)
                                }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(song?.title ?: "Lagu", color = cardFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                    Text("AuvaDesk", color = cardFg.copy(alpha = 0.6f), fontSize = 11.sp)
                                }
                            }
                        }
                        "Pemutar" -> {
                            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    CoverArtImage(song?.thumbnailUrl, null, Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)))
                                    Column {
                                        Text(song?.title ?: "Lagu", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                        Text(song?.artistNames ?: "Artis", color = Color.White.copy(alpha = 0.72f), fontSize = 11.sp, maxLines = 1)
                                    }
                                }
                                Text(textInput, color = Color.White, fontSize = 14.5.sp, fontWeight = FontWeight.ExtraBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
                                Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color.White.copy(alpha = 0.25f))) {
                                    Box(Modifier.fillMaxWidth(0.55f).fillMaxHeight().background(Color.White))
                                }
                            }
                        }
                        else -> {
                            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                                Text(textInput, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, maxLines = 4, overflow = TextOverflow.Ellipsis)
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        CoverArtImage(song?.thumbnailUrl, null, Modifier.size(26.dp).clip(RoundedCornerShape(6.dp)))
                                        Text("${song?.title ?: "Lagu"} - ${song?.artistNames ?: "Artis"}", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp, maxLines = 1)
                                    }
                                    Text("AuvaDesk", color = Color.White.copy(alpha = 0.65f), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = textInput,
                    onValueChange = { textInput = it },
                    label = { Text("Baris lirik") },
                    maxLines = 4,
                    colors = auvaTextFieldColors(pal),
                    modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                )
            }
        },
        confirmButton = {
            Button(
                enabled = !saving,
                onClick = {
                    val (w, h) = when (ratio) {
                        "9:16" -> 1080 to 1920
                        "4:5" -> 1080 to 1350
                        "16:9" -> 1920 to 1080
                        else -> 1080 to 1080
                    }
                    val safeName = (song?.title ?: "lirik").replace(Regex("[^a-zA-Z0-9 _-]"), "").ifBlank { "lirik" }
                    val chooser = JFileChooser().apply {
                        selectedFile = File("$safeName.png")
                        fileFilter = FileNameExtensionFilter("PNG Image", "png")
                    }
                    if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                        val rawFile = chooser.selectedFile
                        val outFile = if (rawFile.name.endsWith(".png", ignoreCase = true)) rawFile else File(rawFile.parentFile, "${rawFile.name}.png")
                        val domColor = app.coverDominantColor
                        val accColor = app.effectiveAccentColor()
                        val selTemplate = template
                        val lyricsText = textInput
                        val songTitle = song?.title ?: "AuvaDesk"
                        val songArtist = song?.artistNames ?: ""
                        val thumbUrl = song?.thumbnailUrl
                        saving = true
                        scope.launch {
                            val ok = withContext(Dispatchers.IO) {
                                runCatching {
                                    renderLyricCardPng(outFile, w, h, selTemplate, lyricsText, songTitle, songArtist, thumbUrl, domColor, accColor)
                                    true
                                }.getOrDefault(false)
                            }
                            saving = false
                            if (ok) app.showToast("Gambar lirik disimpan: ${outFile.name}")
                            else app.showToast("Gagal menyimpan gambar lirik")
                            app.lyricCardModalOpen = false
                        }
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text(if (saving) "Menyimpan..." else "Simpan PNG") }
        },
        dismissButton = { TextButton(enabled = !saving, onClick = { app.lyricCardModalOpen = false }) { Text("Batal") } }
    )
}

private fun renderLyricCardPng(
    outFile: File,
    w: Int,
    h: Int,
    template: String,
    textInput: String,
    title: String,
    artist: String,
    thumbUrl: String?,
    dominant: Color,
    accent: Color
) {
    val img = BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB)
    val g = img.createGraphics()
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)

    val cDom = AwtColor((dominant.red * 255).toInt(), (dominant.green * 255).toInt(), (dominant.blue * 255).toInt())
    val cAcc = AwtColor((accent.red * 255).toInt(), (accent.green * 255).toInt(), (accent.blue * 255).toInt())

    when (template) {
        "Kutipan" -> g.paint = GradientPaint(0f, 0f, AwtColor(18, 22, 28), 0f, h.toFloat(), cDom)
        "Selotip" -> g.paint = GradientPaint(0f, 0f, AwtColor(238, 230, 218), w.toFloat(), h.toFloat(), AwtColor(214, 199, 179))
        "Pemutar" -> g.paint = GradientPaint(0f, 0f, cDom, 0f, h.toFloat(), AwtColor(10, 14, 19))
        else -> g.paint = GradientPaint(0f, 0f, cDom, w.toFloat(), h.toFloat(), AwtColor(10, 15, 22))
    }
    g.fillRect(0, 0, w, h)

    val coverImg: BufferedImage? = if (!thumbUrl.isNullOrBlank()) {
        runCatching {
            if (thumbUrl.startsWith("http")) ImageIO.read(URL(thumbUrl)) else ImageIO.read(File(thumbUrl))
        }.getOrNull()
    } else null

    val padX = (w * 0.09).toInt()
    val maxLineW = w - padX * 2
    val isLightCard = template == "Selotip"
    val fg = if (isLightCard) AwtColor(28, 23, 18) else AwtColor.WHITE

    if (template == "Selotip") {
        // Paper card & masking tape strip
        val cardX = (w * 0.07).toInt()
        val cardY = (h * 0.22).toInt()
        val cardW = w - cardX * 2
        val cardH = (h * 0.54).toInt()
        g.color = AwtColor(255, 255, 255, 215)
        g.fill(RoundRectangle2D.Float(cardX.toFloat(), cardY.toFloat(), cardW.toFloat(), cardH.toFloat(), 36f, 36f))
        g.color = AwtColor(199, 178, 142, 200)
        g.fill(RoundRectangle2D.Float(w * 0.36f, (cardY - 22).toFloat(), w * 0.28f, 44f, 10f, 10f))
    } else if (template == "Kutipan") {
        g.color = cAcc
        g.font = AwtFont("Serif", AwtFont.BOLD, (w * 0.14).toInt())
        g.drawString("\u201C", padX, (h * 0.26).toInt())
    } else if (template == "Pemutar" && coverImg != null) {
        val artSz = (w * 0.16).toInt()
        val artY = (h * 0.12).toInt()
        g.drawImage(coverImg, padX, artY, artSz, artSz, null)
        g.color = AwtColor.WHITE
        g.font = AwtFont("SansSerif", AwtFont.BOLD, (w * 0.036).toInt())
        g.drawString(title.take(36), padX + artSz + 26, artY + artSz / 2 - 4)
        g.color = AwtColor(255, 255, 255, 190)
        g.font = AwtFont("SansSerif", AwtFont.PLAIN, (w * 0.026).toInt())
        g.drawString(artist.take(40), padX + artSz + 26, artY + artSz / 2 + (w * 0.038).toInt())
    }

    // Word-wrap lyric lines cleanly
    val fontSize = (w * 0.046).toInt()
    val fontStyle = if (template == "Kutipan") AwtFont.BOLD or AwtFont.ITALIC else AwtFont.BOLD
    g.font = AwtFont("SansSerif", fontStyle, fontSize)
    val fm = g.fontMetrics
    val wrapped = mutableListOf<String>()
    for (rawLine in textInput.lines()) {
        if (rawLine.isBlank()) {
            wrapped.add("")
            continue
        }
        var current = ""
        for (word in rawLine.split(Regex("\\s+"))) {
            val cand = if (current.isEmpty()) word else "$current $word"
            if (fm.stringWidth(cand) <= maxLineW) {
                current = cand
            } else {
                if (current.isNotEmpty()) wrapped.add(current)
                current = word
            }
        }
        if (current.isNotEmpty()) wrapped.add(current)
    }

    g.color = fg
    val lineH = (fontSize * 1.42).toInt()
    var y = (h * 0.36).toInt()
    for (line in wrapped.take(9)) {
        g.drawString(line, padX, y)
        y += lineH
    }

    // Player progress bar on Pemutar template
    if (template == "Pemutar") {
        val barY = (h * 0.80).toInt()
        g.color = AwtColor(255, 255, 255, 70)
        g.stroke = BasicStroke(10f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND)
        g.drawLine(padX, barY, w - padX, barY)
        g.color = AwtColor.WHITE
        g.drawLine(padX, barY, padX + (maxLineW * 0.56).toInt(), barY)
    }

    // Footer metadata + embedded cover art on Sorot/Kutipan/Selotip
    val footerY = (h * 0.89).toInt()
    var textX = padX
    if (template != "Pemutar" && coverImg != null) {
        val artSz = (w * 0.085).toInt()
        g.drawImage(coverImg, padX, footerY - artSz + 10, artSz, artSz, null)
        textX += artSz + 22
    }
    g.font = AwtFont("SansSerif", AwtFont.BOLD, (w * 0.028).toInt())
    g.color = if (isLightCard) AwtColor(28, 23, 18, 220) else AwtColor(255, 255, 255, 225)
    g.drawString("$title - $artist".take(48), textX, footerY - 8)
    g.font = AwtFont("SansSerif", AwtFont.PLAIN, (w * 0.022).toInt())
    g.color = if (isLightCard) AwtColor(28, 23, 18, 150) else AwtColor(255, 255, 255, 150)
    g.drawString("AuvaDesk", textX, footerY + (w * 0.028).toInt())

    g.dispose()
    ImageIO.write(img, "png", outFile)
}

@Composable
fun CreatePlaylistModal(app: AppController) {
    if (!app.createPlaylistModalOpen) return
    val pal = LocalAuvaPalette.current
    var name by remember { mutableStateOf("") }

    val submit = {
        val created = app.db.createPlaylist(name.ifBlank { "Playlist Baru" })
        app.refreshLibraryFromDb()
        app.createPlaylistModalOpen = false
        app.navigate(NavRoute.PlaylistDetail(created.id))
    }

    AlertDialog(
        onDismissRequest = { app.createPlaylistModalOpen = false },
        containerColor = pal.bgElevated,
        title = { Text("Playlist baru", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                placeholder = { Text("Nama playlist") },
                singleLine = true,
                colors = auvaTextFieldColors(pal),
                modifier = Modifier
                    .fillMaxWidth()
                    .trackTextInputFocus(app)
                    .onPreviewKeyEvent { ev ->
                        if (ev.type == KeyEventType.KeyDown && ev.key == Key.Enter) {
                            submit()
                            true
                        } else false
                    }
            )
        },
        confirmButton = {
            Button(
                onClick = submit,
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text("Buat") }
        },
        dismissButton = { TextButton(onClick = { app.createPlaylistModalOpen = false }) { Text("Batal") } }
    )
}

@Composable
fun AddToPlaylistAndContextModals(app: AppController) {
    val pal = LocalAuvaPalette.current
    val ctxSong = app.contextMenuSong
    if (ctxSong != null) {
        val isLiked = ctxSong.id in app.likedIds
        AlertDialog(
            onDismissRequest = { app.contextMenuSong = null },
            containerColor = pal.bgElevated,
            title = { Text(ctxSong.title, color = pal.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(ctxSong.artistNames, color = pal.textSecondary, fontSize = 12.5.sp, modifier = Modifier.padding(bottom = 8.dp))
                    ContextAction("Putar setelah ini") { app.addToQueueNext(ctxSong); app.contextMenuSong = null }
                    ContextAction("Tambahkan ke antrean") { app.addToQueueEnd(ctxSong); app.contextMenuSong = null }
                    ContextAction("Putar radio serupa") { app.startRadioFromSong(ctxSong); app.contextMenuSong = null }
                    ContextAction(if (isLiked) "Batal suka" else "Suka") { app.toggleLike(ctxSong); app.contextMenuSong = null }
                    ContextAction("Tambahkan ke playlist") { app.addToPlaylistSong = ctxSong; app.contextMenuSong = null }
                    ContextAction("Unduh untuk offline") { app.downloadSong(ctxSong); app.contextMenuSong = null }
                    ContextAction("Buka di Studio DJ") { app.playSong(ctxSong); app.navigate(NavRoute.Studio("single")); app.contextMenuSong = null }
                    ContextAction("Buat Gambar Lirik") {
                        app.lyricCardInitialLines = listOf(ctxSong.title, ctxSong.artistNames)
                        app.lyricCardModalOpen = true
                        app.contextMenuSong = null
                    }
                    if (app.liveRoomState.active) {
                        ContextAction("Minta di ruang Dengar Bersama") { app.liveRoom.requestSong(ctxSong); app.contextMenuSong = null }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { app.contextMenuSong = null }) { Text("Tutup") } }
        )
    }

    val addSong = app.addToPlaylistSong
    if (addSong != null) {
        AlertDialog(
            onDismissRequest = { app.addToPlaylistSong = null },
            containerColor = pal.bgElevated,
            title = { Text("Tambahkan ke playlist", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
            text = {
                Column(
                    modifier = Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    if (app.playlists.isEmpty()) {
                        Text("Belum ada playlist. Buat playlist baru dulu.", color = pal.textSecondary, fontSize = 13.sp)
                    } else {
                        app.playlists.forEach { pl ->
                            Row(
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                    .background(pal.subtleBg)
                                    .clickable {
                                        val added = app.db.addSongToPlaylist(pl.id, addSong)
                                        app.refreshLibraryFromDb()
                                        app.showToast(if (added) "Ditambahkan ke ${pl.title}" else "Sudah ada di ${pl.title}")
                                        app.addToPlaylistSong = null
                                    }
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(pl.title, color = pal.textPrimary, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                Text("${pl.songCount} lagu", color = pal.textMuted, fontSize = 12.sp)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { app.addToPlaylistSong = null; app.createPlaylistModalOpen = true }) { Text("+ Playlist baru") }
            },
            dismissButton = { TextButton(onClick = { app.addToPlaylistSong = null }) { Text("Tutup") } }
        )
    }
}

@Composable
private fun ContextAction(label: String, onClick: () -> Unit) {
    val pal = LocalAuvaPalette.current
    Box(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 9.dp)
    ) {
        Text(label, color = pal.textPrimary, fontSize = 13.5.sp)
    }
}

/**
 * Keyboard Shortcuts Help Modal (Shift+? / ?).
 */
@Composable
fun ShortcutHelpModal(app: AppController) {
    if (!app.shortcutModalOpen) return
    val pal = LocalAuvaPalette.current
    val items = listOf(
        "Spasi" to "Putar / Jeda",
        "Ctrl + K" to "Buka Pencarian",
        "P" to "Mode Panggung",
        "L" to "Buka / Tutup Lirik",
        "Q" to "Buka / Tutup Antrean",
        "C" to "Buka / Tutup Chord",
        "M" to "Bisukan / Bunyikan",
        "S" to "Acak Antrean",
        "R" to "Mode Ulangi",
        "N / B" to "Lagu Berikutnya / Sebelumnya",
        "Panah Kiri / Kanan" to "Lompat -5d / +5d",
        "Panah Atas / Bawah" to "Volume +5% / -5%",
        "Alt + Kiri" to "Halaman Sebelumnya",
        "Esc" to "Tutup Dialog / Overlay",
        "?" to "Bantuan Pintasan"
    )
    AlertDialog(
        onDismissRequest = { app.shortcutModalOpen = false },
        containerColor = pal.bgElevated,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Rounded.Keyboard, null, tint = pal.accent, modifier = Modifier.size(20.dp))
                Text("Pintasan Keyboard", color = pal.textPrimary, fontWeight = FontWeight.Bold)
            }
        },
        text = {
            Column(
                modifier = Modifier.width(420.dp).heightIn(max = 380.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items.forEach { (key, desc) ->
                    Row(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(pal.subtleBg).padding(horizontal = 10.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(desc, color = pal.textPrimary, fontSize = 13.sp)
                        Box(
                            modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(pal.chipBg).padding(horizontal = 8.dp, vertical = 3.dp)
                        ) {
                            Text(key, color = pal.accent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { app.shortcutModalOpen = false }) { Text("Tutup") }
        }
    )
}
