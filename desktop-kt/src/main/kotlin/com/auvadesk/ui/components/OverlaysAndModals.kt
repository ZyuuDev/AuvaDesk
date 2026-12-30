package com.auvadesk.ui.components

import androidx.compose.foundation.*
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.NavRoute
import com.auvadesk.core.Song
import com.auvadesk.state.AppController
import com.auvadesk.ui.shaders.StageConcertBeamsOverlay
import com.auvadesk.ui.shaders.StageEdgeGlowOverlay
import com.auvadesk.ui.shaders.liquidGlass
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.delay
import java.awt.Color as AwtColor
import java.awt.Font as AwtFont
import java.awt.GradientPaint
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import javax.imageio.ImageIO
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter
import kotlin.math.abs

/**
 * Mode Panggung (Press P): Fullscreen concert experience with SKSL edge fire/veil,
 * volumetric beams, 3D CoverFlow, and all 9 lyric presentation styles!
 */
@Composable
fun StageModeOverlay(app: AppController) {
    if (!app.stageModeOpen) return
    val cfg = app.settings.stageConfig
    val song = app.currentSong
    val accent = app.effectiveAccentColor()
    var settingsOpen by remember { mutableStateOf(false) }
    var nowClock by remember { mutableStateOf(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))) }

    LaunchedEffect(Unit) {
        while (true) {
            nowClock = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
            delay(5000L)
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF05070A))) {
        // Blurred darkened album cover backdrop
        CoverArtImage(
            url = song?.thumbnailUrl,
            contentDescription = null,
            modifier = Modifier.fillMaxSize().graphicsLayer { alpha = (1f - cfg.darkenBg).coerceIn(0.15f, 0.85f) }
        )
        Box(
            modifier = Modifier.fillMaxSize().background(
                Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.50f), Color.Black.copy(alpha = 0.35f), Color.Black.copy(alpha = 0.80f)))
            )
        )

        // Real GPU SKSL Volumetric Concert Beams & Edge Fire/Veil Shaders
        if (cfg.backdropMode == "beams" || cfg.backdropMode == "aurora" || cfg.backdropMode == "coverflow3d") {
            StageConcertBeamsOverlay(accentColor = accent, power = 0.85f + app.liveBass * 0.4f, modifier = Modifier.fillMaxSize())
        }
        if (cfg.edgeGlow) {
            StageEdgeGlowOverlay(
                style = cfg.edgeStyle,
                strength = cfg.glowStrength,
                accentColor = accent,
                bass = app.liveBass,
                mid = app.liveMid,
                treble = app.liveTreble,
                modifier = Modifier.fillMaxSize()
            )
        }

        Column(modifier = Modifier.fillMaxSize().padding(28.dp)) {
            // Top bar: Clock + Style badge + Atur panggung + Close
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                if (cfg.showClock) {
                    Text(nowClock, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.weight(1f))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .liquidGlass(cornerRadius = 18.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.50f)
                            .clip(RoundedCornerShape(18.dp))
                            .clickable { settingsOpen = !settingsOpen }
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Text("Atur panggung", color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .liquidGlass(cornerRadius = 18.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.55f)
                            .clip(CircleShape)
                            .clickable { app.stageModeOpen = false },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Rounded.Close, "Tutup Mode Panggung", tint = Color.White, modifier = Modifier.size(18.dp))
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            // Main Stage Grid: Left Queue | Center 3D CoverFlow + Song | Right 9-Style Lyrics
            Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                if (cfg.showQueueLeft) {
                    Column(
                        modifier = Modifier.width(240.dp).fillMaxHeight()
                            .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.36f)
                            .padding(14.dp)
                    ) {
                        Text("Antrean", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            itemsIndexed(app.queue) { idx, qSong ->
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

                // Center 3D CoverFlow Showcase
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
                            Modifier.size(270.dp).graphicsLayer {
                                val pulse = 1f + app.liveBass * 0.045f
                                scaleX = pulse; scaleY = pulse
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
                    Spacer(Modifier.height(18.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(22.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.SkipPrevious, "Prev", tint = Color.White, modifier = Modifier.size(30.dp).clickable { app.playPrevious() })
                        Box(
                            modifier = Modifier.size(56.dp).clip(CircleShape).background(Color.White).clickable { app.togglePlayPause() },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, "Play", tint = Color.Black, modifier = Modifier.size(32.dp))
                        }
                        Icon(Icons.Rounded.SkipNext, "Next", tint = Color.White, modifier = Modifier.size(30.dp).clickable { app.playNext() })
                    }
                }

                // Right 9-Style Lyrics Panel
                if (cfg.showLyricsRight) {
                    StageLyricsView(app = app, style = cfg.lyricStyle, modifier = Modifier.width(380.dp).fillMaxHeight())
                }
            }
        }

        // Slide-over Stage Settings drawer
        if (settingsOpen) {
            Column(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 80.dp, end = 28.dp)
                    .width(300.dp)
                    .liquidGlass(cornerRadius = 22.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.85f)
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
                StageToggle("Jam", cfg.showClock) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showClock = v)) } }
                StageToggle("Antrean di kiri", cfg.showQueueLeft) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showQueueLeft = v)) } }
                StageToggle("Lirik di kanan", cfg.showLyricsRight) { v -> app.updateSettings { it.copy(stageConfig = it.stageConfig.copy(showLyricsRight = v)) } }
            }
        }
    }
}

@Composable
private fun StageToggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Color.White, fontSize = 12.5.sp)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun StageLyricsView(app: AppController, style: String, modifier: Modifier) {
    val lyr = app.currentLyrics
    val lines = lyr?.synced.orEmpty()
    val curMs = (app.currentTimeSec * 1000.0).toLong() + (lyr?.timingShiftMs ?: 0)
    val activeIdx = lines.indexOfLast { it.timeMs <= curMs }.coerceAtLeast(0)

    Column(
        modifier = modifier
            .liquidGlass(cornerRadius = 24.dp, tone = app.coverDominantColor, isDark = true, alpha = 0.34f)
            .padding(20.dp),
        verticalArrangement = Arrangement.Center
    ) {
        if (lines.isEmpty()) {
            Text("Belum ada lirik tersinkron.", color = Color.White.copy(alpha = 0.6f), fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            return
        }
        val window = ((activeIdx - 2).coerceAtLeast(0)..(activeIdx + 3).coerceAtMost(lines.lastIndex))
        window.forEach { idx ->
            val line = lines[idx]
            val delta = idx - activeIdx
            val active = delta == 0
            val scale = when (style) {
                "tunnel3d" -> (1.15f - abs(delta) * 0.20f).coerceAtLeast(0.55f)
                "wheel3d" -> (1.08f - abs(delta) * 0.14f).coerceAtLeast(0.65f)
                else -> if (active) 1.08f else 0.92f
            }
            val rotX = when (style) {
                "stack3d" -> delta * -14f
                "wheel3d" -> delta * -24f
                else -> 0f
            }
            val displayText = if (style == "typewriter" && active) {
                val nextMs = lines.getOrNull(idx + 1)?.timeMs ?: (line.timeMs + 3500L)
                val prog = ((curMs - line.timeMs).toFloat() / (nextMs - line.timeMs).coerceAtLeast(400L)).coerceIn(0.1f, 1f)
                line.text.take((line.text.length * prog).toInt().coerceAtLeast(1))
            } else line.text

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = if (style == "card") 6.dp else 8.dp)
                    .graphicsLayer {
                        scaleX = scale; scaleY = scale
                        rotationX = rotX
                        alpha = if (active) 1f else (0.58f - abs(delta) * 0.14f).coerceAtLeast(0.18f)
                    }
                    .then(
                        if (style == "card" && active) Modifier.clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.14f)).padding(12.dp)
                        else Modifier
                    )
                    .clickable { app.seekTo(line.timeMs / 1000.0) }
            ) {
                Text(
                    text = displayText,
                    color = if (active) Color.White else Color.White.copy(alpha = 0.72f),
                    fontSize = when {
                        style == "cinema" && active -> 26.sp
                        active -> 23.sp
                        else -> 18.sp
                    },
                    fontWeight = if (active) FontWeight.ExtraBold else FontWeight.SemiBold,
                    textAlign = if (style == "cinema" || style == "wheel3d") TextAlign.Center else TextAlign.Start,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

/**
 * Layar Santai (Idle Screensaver): Big clock + live active lyric line + floating cover background.
 */
@Composable
fun ScreensaverOverlay(app: AppController) {
    if (!app.screensaverOpen) return
    var nowClock by remember { mutableStateOf(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))) }
    LaunchedEffect(Unit) {
        while (true) {
            nowClock = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
            delay(1000L)
        }
    }
    val curMs = (app.currentTimeSec * 1000.0).toLong() + (app.currentLyrics?.timingShiftMs ?: 0)
    val activeLyric = app.currentLyrics?.synced?.lastOrNull { it.timeMs <= curMs }?.text

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .clickable { app.screensaverOpen = false },
        contentAlignment = Alignment.Center
    ) {
        CoverArtImage(app.currentSong?.thumbnailUrl, null, Modifier.fillMaxSize().graphicsLayer { alpha = 0.25f })
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(nowClock, color = Color.White, fontSize = 96.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-3).sp)
            if (!activeLyric.isNullOrBlank()) {
                Text(activeLyric, color = Color.White.copy(alpha = 0.92f), fontSize = 24.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 760.dp))
            }
            app.currentSong?.let { s ->
                Text("${s.title} • ${s.artistNames}", color = Color.White.copy(alpha = 0.6f), fontSize = 15.sp)
            }
            Text("Klik di mana saja untuk kembali", color = Color.White.copy(alpha = 0.35f), fontSize = 12.sp)
        }
    }
}

/**
 * Timer Tidur & Jam Tidur Modal (4 stop modes + per-day Bedtime schedule).
 */
@Composable
fun SleepTimerModal(app: AppController) {
    if (!app.sleepTimerModalOpen) return
    val pal = LocalAuvaPalette.current
    val bt = app.settings.bedtime

    AlertDialog(
        onDismissRequest = { app.sleepTimerModalOpen = false },
        containerColor = pal.bgElevated,
        title = { Text("Timer Tidur & Jam Tidur", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Hentikan musik otomatis dalam:", color = pal.textSecondary, fontSize = 13.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(10, 15, 30, 45, 60).forEach { min ->
                        Button(
                            onClick = { app.setSleepTimerMinutes(min); app.sleepTimerModalOpen = false },
                            colors = ButtonDefaults.buttonColors(containerColor = pal.cardSurface, contentColor = pal.textPrimary),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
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
                                .background(if (sel) pal.activePillBg else pal.cardSurface)
                                .clickable { app.updateSettings { it.copy(sleepStopMode = id) } }
                                .padding(horizontal = 8.dp, vertical = 6.dp)
                        ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 11.5.sp) }
                    }
                }

                HorizontalDivider(color = pal.divider)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column {
                        Text("Jam Tidur Terjadwal (${bt.timeHHMM})", color = pal.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp)
                        Text("Otomatis jeda tiap malam di hari aktif", color = pal.textSecondary, fontSize = 11.5.sp)
                    }
                    Switch(checked = bt.enabled, onCheckedChange = { v -> app.updateSettings { it.copy(bedtime = it.bedtime.copy(enabled = v)) } })
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { app.sleepTimerModalOpen = false }) { Text("Tutup") }
        }
    )
}

/**
 * Gambar Lirik Card Creator (4 templates x 4 aspect ratios -> real PNG file export!).
 */
@Composable
fun LyricCardModal(app: AppController) {
    if (!app.lyricCardModalOpen) return
    val pal = LocalAuvaPalette.current
    val song = app.currentSong
    var template by remember { mutableStateOf("Sorot") }
    var ratio by remember { mutableStateOf("9:16") }
    var textInput by remember { mutableStateOf(app.lyricCardInitialLines.joinToString("\n").ifBlank { song?.title ?: "AuvaDesk" }) }

    AlertDialog(
        onDismissRequest = { app.lyricCardModalOpen = false },
        containerColor = pal.bgElevated,
        title = { Text("Gambar Lirik & Kartu Lagu", color = pal.textPrimary, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.width(440.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Sorot", "Kutipan", "Selotip", "Pemutar").forEach { t ->
                        val sel = template == t
                        Box(
                            Modifier.clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.activePillBg else pal.cardSurface)
                                .clickable { template = t }
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        ) { Text(t, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp) }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("9:16", "4:5", "1:1", "16:9").forEach { r ->
                        val sel = ratio == r
                        Box(
                            Modifier.clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.accent else pal.cardSurface)
                                .clickable { ratio = r }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) { Text(r, color = Color.White, fontSize = 11.5.sp) }
                    }
                }
                // Live preview card
                Box(
                    modifier = Modifier.fillMaxWidth().height(170.dp).clip(RoundedCornerShape(18.dp))
                        .background(Brush.linearGradient(listOf(app.coverDominantColor, app.coverAccentColor.copy(alpha = 0.7f), Color(0xFF0A1014))))
                        .padding(18.dp)
                ) {
                    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
                        Text(textInput, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, maxLines = 4, overflow = TextOverflow.Ellipsis)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("${song?.title ?: "Lagu"} - ${song?.artistNames ?: "Artis"}", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp)
                            Text("AuvaDesk ($template)", color = Color.White.copy(alpha = 0.6f), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
                OutlinedTextField(
                    value = textInput,
                    onValueChange = { textInput = it },
                    label = { Text("Baris lirik") },
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val (w, h) = when (ratio) {
                        "9:16" -> 1080 to 1920
                        "4:5" -> 1080 to 1350
                        "16:9" -> 1920 to 1080
                        else -> 1080 to 1080
                    }
                    val chooser = JFileChooser().apply {
                        selectedFile = File("${(song?.title ?: "lirik").replace(Regex("[^a-zA-Z0-9 _-]"), "")}.png")
                        fileFilter = FileNameExtensionFilter("PNG Image", "png")
                    }
                    if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                        val img = BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB)
                        val g = img.createGraphics()
                        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
                        val c1 = AwtColor((app.coverDominantColor.red * 255).toInt(), (app.coverDominantColor.green * 255).toInt(), (app.coverDominantColor.blue * 255).toInt())
                        val c2 = AwtColor(12, 16, 22)
                        g.paint = GradientPaint(0f, 0f, c1, w.toFloat(), h.toFloat(), c2)
                        g.fillRect(0, 0, w, h)
                        g.color = AwtColor.WHITE
                        g.font = AwtFont("SansSerif", AwtFont.BOLD, (w * 0.048).toInt())
                        var y = (h * 0.34).toInt()
                        textInput.lines().take(6).forEach { line ->
                            g.drawString(line, (w * 0.09).toInt(), y)
                            y += (w * 0.068).toInt()
                        }
                        g.font = AwtFont("SansSerif", AwtFont.PLAIN, (w * 0.028).toInt())
                        g.color = AwtColor(255, 255, 255, 200)
                        g.drawString("${song?.title ?: ""} - ${song?.artistNames ?: ""}  |  AuvaDesk", (w * 0.09).toInt(), (h * 0.88).toInt())
                        g.dispose()
                        ImageIO.write(img, "png", chooser.selectedFile)
                        app.showToast("Gambar lirik disimpan: ${chooser.selectedFile.name}")
                    }
                    app.lyricCardModalOpen = false
                },
                colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
            ) { Text("Simpan PNG") }
        },
        dismissButton = { TextButton(onClick = { app.lyricCardModalOpen = false }) { Text("Batal") } }
    )
}

@Composable
fun CreatePlaylistModal(app: AppController) {
    if (!app.createPlaylistModalOpen) return
    val pal = LocalAuvaPalette.current
    var name by remember { mutableStateOf("") }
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
                modifier = Modifier.fillMaxWidth()
            )
        },
        confirmButton = {
            Button(
                onClick = {
                    val created = app.db.createPlaylist(name.ifBlank { "Playlist Baru" })
                    app.refreshLibraryFromDb()
                    app.createPlaylistModalOpen = false
                    app.navigate(NavRoute.PlaylistDetail(created.id))
                },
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
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (app.playlists.isEmpty()) {
                        Text("Belum ada playlist. Buat playlist baru dulu.", color = pal.textSecondary, fontSize = 13.sp)
                    } else {
                        app.playlists.forEach { pl ->
                            Row(
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                    .clickable {
                                        app.db.addSongToPlaylist(pl.id, addSong)
                                        app.refreshLibraryFromDb()
                                        app.showToast("Ditambahkan ke ${pl.title}")
                                        app.addToPlaylistSong = null
                                    }
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(pl.title, color = pal.textPrimary, fontWeight = FontWeight.SemiBold)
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
