package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.DjStudioEngine
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.components.rememberRemoteImage
import com.auvadesk.ui.shaders.StudioMetalChassis
import com.auvadesk.ui.shaders.StudioMetalKnob
import com.auvadesk.ui.shaders.StudioVinylDeck
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.delay
import java.io.File
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * AuvaDesk Studio matching ref_07_pengaturan.png 1:1 with real Skia GPU SKSL Shaders:
 *  - Clean dark brushed-metal fullscreen console with top tabs: Satu lagu | Dua lagu | Video lirik | Mix tersimpan | Potong .WAV
 *  - Top BPM indicator + Undo/Redo + Simpan file (.WAV)
 *  - 3-lane interactive DAW timeline (Lagu waveform + Filter High pass/Low pass draggable curve + Efek events)
 *  - Bottom 3 SKSL cast-aluminum modules:
 *     1) Left: Loop 4 (-/+) + Rewind/Play recessed buttons + SKSL 96-dot Vinyl Platter + Articulated Metallic Tonearm
 *     2) Center: Switchable Efek (12-pad 2x6 matrix Q..Y / A..H) | Cue (Hot Cues 1-4) | Sampler (10 PCM sounds) + Auto DJ + Rekam
 *     3) Right: SKSL 22-flute Brushed-Metal Filter, High, Mid, Low, Gain knobs + Key lock + Nada (- 0 +) + calibrated vertical Tempo fader!
 */
@Composable
fun StudioScreen(app: AppController, initialTab: String = "single") {
    val pal = LocalAuvaPalette.current
    val song = app.currentSong
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }
    var bpm by remember(song?.id) { mutableStateOf((app.currentChords?.bpm ?: 122.0).toFloat()) }
    var tempoPct by remember { mutableStateOf(0f) } // -20..+20%
    var keyLock by remember { mutableStateOf(true) }
    var pitchSemi by remember { mutableStateOf(0) }
    var loopBeats by remember { mutableStateOf(4) }
    var loopActive by remember { mutableStateOf(false) }

    // Rotary hardware knobs (-1f..1f)
    var filterVal by remember { mutableStateOf(0f) }
    var highVal by remember { mutableStateOf(0f) }
    var midVal by remember { mutableStateOf(0f) }
    var lowVal by remember { mutableStateOf(0f) }
    var gainVal by remember { mutableStateOf(0f) }

    // Center deck mode: efek | cue | sampler
    var padMode by remember { mutableStateOf("efek") }
    var activeFxId by remember { mutableStateOf<String?>(null) }
    var autoDjOn by remember { mutableStateOf(false) }
    var recording by remember { mutableStateOf(false) }

    // Timeline data + undo/redo stacks
    val fxEvents = remember { mutableStateListOf<DjStudioEngine.TimelineFxEvent>() }
    val redoStack = remember { mutableStateListOf<DjStudioEngine.TimelineFxEvent>() }
    val filterPoints = remember {
        mutableStateListOf(
            DjStudioEngine.FilterPoint(0f, 0f),
            DjStudioEngine.FilterPoint(0.25f, 0f),
            DjStudioEngine.FilterPoint(0.50f, 0f),
            DjStudioEngine.FilterPoint(0.75f, 0f),
            DjStudioEngine.FilterPoint(1f, 0f)
        )
    }
    val hotCues = remember { mutableStateListOf<Double?>(null, null, null, null) }

    // Dual deck Automix state
    var crossfader by remember { mutableStateOf(0.5f) }
    var automixTransition by remember { mutableStateOf("Otomatis") }
    var deckBSong by remember { mutableStateOf(app.queue.getOrNull(app.queueIndex + 1) ?: app.likedSongs.lastOrNull()) }

    // Video Lirik Studio state
    var clipLenSec by remember { mutableStateOf(30) }
    var clipStyle by remember { mutableStateOf("Tumpuk 3D") }
    var clipFx by remember { mutableStateOf("Film") }
    var clipPalette by remember { mutableStateOf("Sampul") }

    // Audio Trimmer state
    var trimStart by remember { mutableStateOf(0.10f) }
    var trimEnd by remember { mutableStateOf(0.85f) }
    var trimFadeIn by remember { mutableStateOf(true) }
    var trimFadeOut by remember { mutableStateOf(true) }
    var trimStem by remember { mutableStateOf("Utuh") }

    // Spinning vinyl angle at 33.3 RPM (real 60fps!)
    var platterAngle by remember { mutableStateOf(0f) }
    LaunchedEffect(app.isPlaying, tempoPct) {
        var last = System.nanoTime()
        while (app.isPlaying) {
            delay(16L)
            val now = System.nanoTime()
            val dt = ((now - last) / 1_000_000_000f).coerceIn(0f, 0.05f)
            last = now
            val speedFactor = 1f + tempoPct / 100f
            platterAngle += dt * (3.49f * speedFactor) // 33.3 RPM in rad/s
        }
    }

    val coverBitmap = rememberRemoteImage(song?.thumbnailUrl)
    val progress = if (app.durationSec > 1.0) (app.currentTimeSec / app.durationSec).toFloat().coerceIn(0f, 1f) else 0f

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0B0D))
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // ---- TOP CONSOLE BAR (matching ref_07_pengaturan.png!) ----
        Row(modifier = Modifier.fillMaxWidth().height(42.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(32.dp).clip(CircleShape).background(Color(0xFF1A1C20)).clickable { app.navigateBack() },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Rounded.ChevronLeft, "Keluar", tint = Color.White, modifier = Modifier.size(18.dp)) }
            Spacer(Modifier.width(10.dp))
            Text("AuvaDesk Studio", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(16.dp))

            // Mode tabs
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf(
                    "single" to "Satu lagu",
                    "dual" to "Dua lagu",
                    "video" to "Video lirik",
                    "mixes" to "Mix tersimpan",
                    "trim" to "Potong .WAV"
                ).forEach { (id, lbl) ->
                    val sel = activeTab == id
                    Box(
                        Modifier.clip(RoundedCornerShape(10.dp))
                            .background(if (sel) Color(0xFF282B30) else Color.Transparent)
                            .clickable { activeTab = id }
                            .padding(horizontal = 12.dp, vertical = 7.dp)
                    ) { Text(lbl, color = if (sel) Color.White else Color(0xFF8C929C), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
                }
            }

            Spacer(Modifier.weight(1f))

            // Center-right beat dots + BPM adjuster
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val activeBeat = ((app.currentTimeSec * (bpm / 60.0)).toInt()) % 4
                for (b in 0..3) {
                    Box(
                        Modifier.width(if (b == activeBeat && app.isPlaying) 14.dp else 10.dp).height(4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(if (b == activeBeat && app.isPlaying) pal.accent else Color(0xFF343840))
                    )
                }
                Spacer(Modifier.width(6.dp))
                SmallStudioBtn("-") { bpm = (bpm - 1f).coerceIn(60f, 200f) }
                Text("${bpm.roundToInt()} BPM", color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                SmallStudioBtn("+") { bpm = (bpm + 1f).coerceIn(60f, 200f) }
            }

            Spacer(Modifier.width(16.dp))

            // Undo, Redo, Simpan file (.WAV)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                SmallStudioIconBtn(Icons.Rounded.Undo, "Undo") {
                    if (fxEvents.isNotEmpty()) redoStack.add(fxEvents.removeLast())
                }
                SmallStudioIconBtn(Icons.Rounded.Redo, "Redo") {
                    if (redoStack.isNotEmpty()) fxEvents.add(redoStack.removeLast())
                }
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(Color(0xFF23262B))
                        .clickable {
                            val chooser = JFileChooser().apply {
                                selectedFile = File("${(song?.title ?: "AuvaDesk_Mix").replace(Regex("[^a-zA-Z0-9 _-]"), "")}.wav")
                                fileFilter = FileNameExtensionFilter("WAV Audio", "wav")
                            }
                            if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                                val saved = app.dj.exportMixWav(
                                    mixName = song?.title ?: "AuvaDesk Mix",
                                    songTitles = listOfNotNull(song?.title, deckBSong?.title),
                                    durationSec = song?.durationSec ?: 60,
                                    fxEvents = fxEvents.toList(),
                                    trimStartRatio = trimStart,
                                    trimEndRatio = trimEnd,
                                    fadeIn = trimFadeIn,
                                    fadeOut = trimFadeOut,
                                    outFile = chooser.selectedFile
                                )
                                app.refreshLibraryFromDb()
                                app.showToast("Mix diekspor: ${saved.name}.wav")
                            }
                        }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Rounded.Download, null, tint = Color.White, modifier = Modifier.size(15.dp))
                    Text("Simpan file", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // ---- ACTIVE SONG INFO BAR ----
        Row(
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF131518)).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            CoverArtImage(song?.thumbnailUrl, song?.title, Modifier.size(36.dp).clip(RoundedCornerShape(7.dp)))
            Column(Modifier.weight(1f)) {
                Text(song?.title ?: "Pilih lagu dari Beranda / Pustaka", color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(song?.artistNames ?: "Siap dimixing di AuvaDesk Studio", color = Color(0xFF9096A0), fontSize = 11.5.sp, maxLines = 1)
            }
            Text("${app.formatDuration(app.currentTimeSec)} / ${app.formatDuration(app.durationSec)}", color = Color(0xFFA8B0BC), fontSize = 12.sp)
        }

        // ---- BODY BY ACTIVE TAB ----
        when (activeTab) {
            "single" -> {
                // 3-LANE INTERACTIVE DAW TIMELINE (Lagu | Filter High pass/Low pass | Efek)
                Column(
                    modifier = Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(14.dp)).background(Color(0xFF0E1013)).border(1.dp, Color(0xFF1F2228), RoundedCornerShape(14.dp))
                ) {
                    // Lane 1: Lagu Waveform
                    Row(Modifier.fillMaxWidth().weight(1.6f)) {
                        Box(Modifier.width(74.dp).fillMaxHeight().background(Color(0xFF131519)).padding(10.dp)) {
                            Text("Lagu", color = Color(0xFFC8CDD6), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Canvas(
                            modifier = Modifier.weight(1f).fillMaxHeight()
                                .pointerInput(Unit) {
                                    detectTapGestures { off ->
                                        if (size.width > 0 && app.durationSec > 0) app.seekTo((off.x / size.width) * app.durationSec)
                                    }
                                }
                        ) {
                            val bars = 120
                            val bw = size.width / bars
                            val midY = size.height * 0.5f
                            val seed = (song?.id?.hashCode() ?: 42)
                            for (i in 0 until bars) {
                                val u = i.toFloat() / bars
                                val amp = (0.25f + 0.65f * abs(sin(u * 26f + seed % 17) * sin(u * 9f + 1.3f))) * (size.height * 0.42f)
                                val played = u <= progress
                                drawLine(
                                    color = if (played) pal.accent else Color(0xFF3E4450),
                                    start = Offset(i * bw + bw * 0.5f, midY - amp),
                                    end = Offset(i * bw + bw * 0.5f, midY + amp),
                                    strokeWidth = (bw * 0.58f).coerceAtLeast(1.5f),
                                    cap = StrokeCap.Round
                                )
                            }
                            // Playhead vertical line
                            val px = size.width * progress
                            drawLine(Color.White, Offset(px, 0f), Offset(px, size.height), strokeWidth = 2f)
                        }
                    }

                    HorizontalDivider(color = Color(0xFF1E2127))

                    // Lane 2: Interactive Filter High pass / Low pass Automation Curve
                    Row(Modifier.fillMaxWidth().weight(0.95f)) {
                        Column(Modifier.width(74.dp).fillMaxHeight().background(Color(0xFF131519)).padding(10.dp), verticalArrangement = Arrangement.SpaceBetween) {
                            Text("Filter", color = Color(0xFFC8CDD6), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text("High pass", color = Color(0xFF7D838E), fontSize = 10.sp)
                            Text("Low pass", color = Color(0xFF7D838E), fontSize = 10.sp)
                        }
                        Canvas(
                            modifier = Modifier.weight(1f).fillMaxHeight()
                                .pointerInput(Unit) {
                                    detectDragGestures { change, _ ->
                                        change.consume()
                                        val rx = (change.position.x / size.width).coerceIn(0f, 1f)
                                        val ry = (1f - (change.position.y / size.height) * 2f).coerceIn(-1f, 1f)
                                        val nearest = filterPoints.indices.minByOrNull { abs(filterPoints[it].xRatio - rx) } ?: 0
                                        filterPoints[nearest] = filterPoints[nearest].copy(yNorm = ry)
                                        filterVal = ry
                                    }
                                }
                        ) {
                            val midY = size.height * 0.5f
                            drawLine(Color(0xFF23272F), Offset(0f, midY), Offset(size.width, midY), 1f)
                            val path = Path()
                            filterPoints.forEachIndexed { idx, pt ->
                                val x = pt.xRatio * size.width
                                val y = midY - pt.yNorm * (size.height * 0.42f)
                                if (idx == 0) path.moveTo(x, y) else path.lineTo(x, y)
                            }
                            drawPath(path, Color(0xFF5FA8FF), style = Stroke(width = 2.4f, cap = StrokeCap.Round))
                            filterPoints.forEach { pt ->
                                val x = pt.xRatio * size.width
                                val y = midY - pt.yNorm * (size.height * 0.42f)
                                drawCircle(Color.White, 4.5f, Offset(x, y))
                            }
                            drawLine(Color.White.copy(alpha = 0.7f), Offset(size.width * progress, 0f), Offset(size.width * progress, size.height), 1.5f)
                        }
                    }

                    HorizontalDivider(color = Color(0xFF1E2127))

                    // Lane 3: Recorded Efek Events Lane
                    Row(Modifier.fillMaxWidth().weight(0.75f)) {
                        Box(Modifier.width(74.dp).fillMaxHeight().background(Color(0xFF131519)).padding(10.dp)) {
                            Text("Efek", color = Color(0xFFC8CDD6), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Box(Modifier.weight(1f).fillMaxHeight().padding(vertical = 8.dp, horizontal = 4.dp)) {
                            if (fxEvents.isEmpty()) {
                                Text("Tahan tombol efek atau klik Auto DJ untuk mengisi garis waktu", color = Color(0xFF4A505B), fontSize = 11.5.sp, modifier = Modifier.align(Alignment.Center))
                            } else {
                                Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    fxEvents.takeLast(8).forEach { ev ->
                                        Box(
                                            Modifier.clip(RoundedCornerShape(8.dp))
                                                .background(Color(ev.colorHex).copy(alpha = 0.30f))
                                                .border(1.dp, Color(ev.colorHex), RoundedCornerShape(8.dp))
                                                .padding(horizontal = 10.dp, vertical = 4.dp)
                                        ) { Text(ev.label, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }
                                    }
                                }
                            }
                        }
                    }
                }

                // ---- BOTTOM 3 HARDWARE SKSL MODULES (exact ref_07_pengaturan.png!) ----
                Row(modifier = Modifier.fillMaxWidth().height(292.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    // MODULE 1: Turntable Deck with SKSL Cast-Aluminum Chassis + Platter Well + 96-dot Vinyl + Tonearm
                    Box(modifier = Modifier.weight(1.05f).fillMaxHeight()) {
                        StudioMetalChassis(
                            modifier = Modifier.fillMaxSize(),
                            cornerRadiusPx = 18f,
                            isDark = true,
                            wellCenterRatio = Offset(0.57f, 0.50f),
                            wellRadiusRatio = 0.44f
                        )
                        Row(Modifier.fillMaxSize().padding(14.dp)) {
                            // Left transport controls: Loop 4 (-/+), Rewind, Play/Pause
                            Column(
                                modifier = Modifier.width(74.dp).fillMaxHeight(),
                                verticalArrangement = Arrangement.SpaceBetween,
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Box(
                                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                            .background(if (loopActive) pal.accent else Color(0xFF1F2227))
                                            .clickable { loopActive = !loopActive }
                                            .padding(vertical = 8.dp),
                                        contentAlignment = Alignment.Center
                                    ) { Text("Loop $loopBeats", color = Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.Bold) }
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1B1E23))
                                                .clickable { loopBeats = (loopBeats / 2).coerceAtLeast(1) }.padding(vertical = 5.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text("-", color = Color.White, fontWeight = FontWeight.Bold) }
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1B1E23))
                                                .clickable { loopBeats = (loopBeats * 2).coerceAtMost(16) }.padding(vertical = 5.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text("+", color = Color.White, fontWeight = FontWeight.Bold) }
                                    }
                                }

                                // Recessed Rewind & Play hardware buttons
                                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Box(
                                        Modifier.size(48.dp).clip(CircleShape).background(Color(0xFF121418)).border(1.dp, Color(0xFF2B2F36), CircleShape)
                                            .clickable { app.seekTo(0.0) },
                                        contentAlignment = Alignment.Center
                                    ) { Icon(Icons.Rounded.FastRewind, "Ke awal", tint = Color.White, modifier = Modifier.size(22.dp)) }

                                    Box(
                                        Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF121418)).border(1.5.dp, if (app.isPlaying) pal.accent else Color(0xFF333842), CircleShape)
                                            .clickable { app.togglePlayPause() },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            if (app.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                            "Putar", tint = Color.White, modifier = Modifier.size(28.dp)
                                        )
                                    }
                                }
                            }

                            // Photorealistic SKSL Vinyl Platter + Articulated Tonearm
                            StudioVinylDeck(
                                angleRad = platterAngle,
                                progressRatio = progress,
                                isPlaying = app.isPlaying,
                                coverBitmap = coverBitmap,
                                accentColor = pal.accent,
                                onScratchDelta = { delta ->
                                    platterAngle += delta * 2.5f
                                    if (app.durationSec > 1.0) app.seekTo((app.currentTimeSec + delta * 1.5).coerceIn(0.0, app.durationSec))
                                },
                                modifier = Modifier.weight(1f).fillMaxHeight()
                            )
                        }
                    }

                    // MODULE 2: 12-Pad FX Matrix (Q..Y / A..H) + Cue + Sampler + Auto DJ + Rekam
                    Box(modifier = Modifier.weight(1.45f).fillMaxHeight()) {
                        StudioMetalChassis(modifier = Modifier.fillMaxSize(), cornerRadiusPx = 18f, isDark = true)
                        Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    listOf("efek" to "Efek", "cue" to "Cue", "sampler" to "Sampler").forEach { (id, lbl) ->
                                        val sel = padMode == id
                                        Box(
                                            Modifier.clip(RoundedCornerShape(8.dp))
                                                .background(if (sel) Color(0xFF2B2F37) else Color.Transparent)
                                                .clickable { padMode = id }
                                                .padding(horizontal = 10.dp, vertical = 5.dp)
                                        ) { Text(lbl, color = if (sel) Color.White else Color(0xFF8C929C), fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
                                    }
                                }
                                Spacer(Modifier.width(8.dp))
                                Text("Tahan tombol untuk memakai efek", color = Color(0xFF7B818C), fontSize = 11.sp, modifier = Modifier.weight(1f))
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Box(
                                        Modifier.clip(RoundedCornerShape(9.dp))
                                            .background(if (autoDjOn) pal.accent else Color(0xFF202329))
                                            .clickable {
                                                autoDjOn = !autoDjOn
                                                if (autoDjOn) {
                                                    val picks = DjStudioEngine.FX_PADS.shuffled().take(4)
                                                    picks.forEachIndexed { i, p ->
                                                        fxEvents.add(DjStudioEngine.TimelineFxEvent("auto_${System.currentTimeMillis()}_$i", p.id, p.label, 0.15f + i * 0.2f, 0.25f + i * 0.2f, p.colorHex))
                                                    }
                                                    app.showToast("Auto DJ aktif: 4 efek ditambahkan ke garis waktu")
                                                }
                                            }
                                            .padding(horizontal = 10.dp, vertical = 6.dp)
                                    ) { Text("Auto DJ", color = Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                                    Box(
                                        Modifier.clip(RoundedCornerShape(9.dp))
                                            .background(if (recording) Color(0xFFDC2626) else Color(0xFF202329))
                                            .clickable {
                                                recording = !recording
                                                app.showToast(if (recording) "Merekam aksi efek ke garis waktu..." else "Rekaman efek selesai")
                                            }
                                            .padding(horizontal = 10.dp, vertical = 6.dp)
                                    ) { Text(if (recording) "● Berhenti" else "● Rekam", color = if (recording) Color.White else Color(0xFFF87171), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                                }
                            }

                            when (padMode) {
                                "efek" -> {
                                    DjStudioEngine.FX_PADS.chunked(6).forEach { row ->
                                        Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            row.forEach { pad ->
                                                val lit = activeFxId == pad.id
                                                Column(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .fillMaxHeight()
                                                        .clip(RoundedCornerShape(10.dp))
                                                        .background(if (lit) Color(pad.colorHex).copy(alpha = 0.28f) else Color(0xFF15171B))
                                                        .border(1.dp, if (lit) Color(pad.colorHex) else Color(0xFF262A31), RoundedCornerShape(10.dp))
                                                        .pointerInput(pad.id) {
                                                            detectTapGestures(onPress = {
                                                                activeFxId = pad.id
                                                                val startP = progress
                                                                // Apply real live audio DSP effect while pressed!
                                                                when (pad.id) {
                                                                    "reverb", "echo", "echo_out" -> app.updateSettings { it.copy(eq = it.eq.copy(roomWet = 0.50f)) }
                                                                    "bitcrush", "radio" -> app.updateSettings { it.copy(eq = it.eq.copy(soundStyle = "lofi")) }
                                                                    "half_time", "tape_stop" -> app.updateSettings { it.copy(eq = it.eq.copy(playbackRate = 0.65f)) }
                                                                }
                                                                tryAwaitRelease()
                                                                activeFxId = null
                                                                app.updateSettings { it.copy(eq = it.eq.copy(roomWet = 0f, soundStyle = "asli", playbackRate = 1.0f + tempoPct / 100f)) }
                                                                if (recording) {
                                                                    fxEvents.add(DjStudioEngine.TimelineFxEvent("ev_${System.currentTimeMillis()}", pad.id, pad.label, startP, (startP + 0.08f).coerceAtMost(1f), pad.colorHex))
                                                                }
                                                            })
                                                        }
                                                        .padding(8.dp),
                                                    verticalArrangement = Arrangement.SpaceBetween
                                                ) {
                                                    Text(pad.keyChar, color = Color(0xFF6B717C), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                                    Column {
                                                        Text(pad.label, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                                        Text(pad.paramLabel, color = Color(0xFF8C929C), fontSize = 10.5.sp)
                                                    }
                                                    Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(Color(pad.colorHex).copy(alpha = if (lit) 1f else 0.72f)))
                                                }
                                            }
                                        }
                                    }
                                }
                                "cue" -> {
                                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                        val cueColors = listOf(Color(0xFF38BDF8), Color(0xFF34D399), Color(0xFFFBBF24), Color(0xFFF472B6))
                                        for (i in 0..3) {
                                            val savedSec = hotCues[i]
                                            Column(
                                                Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(12.dp))
                                                    .background(Color(0xFF15171B)).border(1.5.dp, if (savedSec != null) cueColors[i] else Color(0xFF282C34), RoundedCornerShape(12.dp))
                                                    .clickable {
                                                        if (savedSec == null) {
                                                            hotCues[i] = app.currentTimeSec
                                                            app.showToast("Hot Cue ${i + 1} disetel di ${app.formatDuration(app.currentTimeSec)}")
                                                        } else {
                                                            app.seekTo(savedSec)
                                                        }
                                                    }.padding(12.dp),
                                                verticalArrangement = Arrangement.SpaceBetween
                                            ) {
                                                Text("HOT CUE ${i + 1}", color = cueColors[i], fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                                Text(savedSec?.let { app.formatDuration(it) } ?: "Ketuk untuk simpan", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                                if (savedSec != null) {
                                                    Text("Hapus", color = Color(0xFF8C929C), fontSize = 11.sp, modifier = Modifier.clickable { hotCues[i] = null })
                                                }
                                            }
                                        }
                                    }
                                }
                                "sampler" -> {
                                    DjStudioEngine.SAMPLER_PADS.chunked(5).forEach { row ->
                                        Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            row.forEach { sampleName ->
                                                Box(
                                                    Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(10.dp))
                                                        .background(Color(0xFF171A20)).border(1.dp, Color(0xFF2B303A), RoundedCornerShape(10.dp))
                                                        .clickable { app.dj.triggerSamplerSound(sampleName) },
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Text(sampleName, color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // MODULE 3: SKSL 22-Flute Brushed-Metal Knobs (Filter, High, Mid, Low, Gain) + Key lock + Nada + Vertical Tempo Fader
                    Box(modifier = Modifier.weight(1.05f).fillMaxHeight()) {
                        StudioMetalChassis(modifier = Modifier.fillMaxSize(), cornerRadiusPx = 18f, isDark = true)
                        Row(Modifier.fillMaxSize().padding(14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            // Big Filter Knob
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center, modifier = Modifier.width(96.dp)) {
                                StudioMetalKnob(value = filterVal, accentColor = Color(0xFF34D399), onValueChange = { filterVal = it }, modifier = Modifier.size(92.dp))
                                Spacer(Modifier.height(6.dp))
                                Text("Filter", color = Color(0xFFA0A6B0), fontSize = 11.5.sp)
                            }

                            // 2x2 EQ/Gain Knobs: High, Mid / Low, Gain
                            Column(verticalArrangement = Arrangement.spacedBy(14.dp), horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.weight(1f)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    LabeledSmallKnob("High", highVal, pal.accent) { v ->
                                        highVal = v
                                        app.updateSettings { s ->
                                            val b = s.eq.bands.toMutableList()
                                            b[7] = v * 9f; b[8] = v * 9f; b[9] = v * 9f
                                            s.copy(eq = s.eq.copy(enabled = true, bands = b))
                                        }
                                    }
                                    LabeledSmallKnob("Mid", midVal, pal.accent) { v ->
                                        midVal = v
                                        app.updateSettings { s ->
                                            val b = s.eq.bands.toMutableList()
                                            b[4] = v * 9f; b[5] = v * 9f; b[6] = v * 9f
                                            s.copy(eq = s.eq.copy(enabled = true, bands = b))
                                        }
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    LabeledSmallKnob("Low", lowVal, pal.accent) { v ->
                                        lowVal = v
                                        app.updateSettings { s ->
                                            val b = s.eq.bands.toMutableList()
                                            b[0] = v * 9f; b[1] = v * 9f; b[2] = v * 9f
                                            s.copy(eq = s.eq.copy(enabled = true, bands = b))
                                        }
                                    }
                                    LabeledSmallKnob("Gain", gainVal, pal.accent) { v ->
                                        gainVal = v
                                        app.updateSettings { s -> s.copy(eq = s.eq.copy(preampDb = v * 6f)) }
                                    }
                                }
                            }

                            // Right Column: Key lock + Nada (- 0 +) + Calibrated Vertical Tempo Fader
                            Column(
                                modifier = Modifier.width(74.dp).fillMaxHeight(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.SpaceBetween
                            ) {
                                Box(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp))
                                        .background(if (keyLock) Color(0xFF2B303A) else Color(0xFF171A1E))
                                        .clickable {
                                            keyLock = !keyLock
                                            app.updateSettings { it.copy(eq = it.eq.copy(preservesPitch = keyLock)) }
                                        }.padding(vertical = 6.dp),
                                    contentAlignment = Alignment.Center
                                ) { Text("Key lock", color = if (keyLock) Color.White else Color(0xFF8C929C), fontSize = 11.sp, fontWeight = FontWeight.SemiBold) }

                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("-", color = Color.White, fontWeight = FontWeight.Bold, modifier = Modifier.clickable {
                                            pitchSemi = (pitchSemi - 1).coerceIn(-6, 6)
                                            app.updateSettings { it.copy(eq = it.eq.copy(pitchSemitones = pitchSemi)) }
                                        }.padding(4.dp))
                                        Text("$pitchSemi", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        Text("+", color = Color.White, fontWeight = FontWeight.Bold, modifier = Modifier.clickable {
                                            pitchSemi = (pitchSemi + 1).coerceIn(-6, 6)
                                            app.updateSettings { it.copy(eq = it.eq.copy(pitchSemitones = pitchSemi)) }
                                        }.padding(4.dp))
                                    }
                                    Text("Nada", color = Color(0xFF8C929C), fontSize = 10.sp)
                                }

                                // Vertical Tempo Fader
                                Canvas(
                                    modifier = Modifier.width(42.dp).weight(1f).padding(vertical = 4.dp)
                                        .pointerInput(Unit) {
                                            detectDragGestures { change, _ ->
                                                change.consume()
                                                val norm = ((change.position.y / size.height) * 2f - 1f).coerceIn(-1f, 1f)
                                                tempoPct = (norm * 20f).roundToInt().toFloat()
                                                app.updateSettings { it.copy(eq = it.eq.copy(playbackRate = (1f + tempoPct / 100f).coerceIn(0.75f, 1.35f))) }
                                            }
                                        }
                                ) {
                                    val cx = size.width * 0.5f
                                    // Calibration ticks
                                    for (i in 0..10) {
                                        val y = size.height * (i / 10f)
                                        drawLine(Color(0xFF3E4450), Offset(cx - 14f, y), Offset(cx - 7f, y), 1.2f)
                                        drawLine(Color(0xFF3E4450), Offset(cx + 7f, y), Offset(cx + 14f, y), 1.2f)
                                    }
                                    // Fader groove
                                    drawLine(Color(0xFF050608), Offset(cx, 0f), Offset(cx, size.height), strokeWidth = 4f, cap = StrokeCap.Round)
                                    // Metallic fader cap
                                    val fy = size.height * (0.5f + tempoPct / 40f).coerceIn(0.06f, 0.94f)
                                    drawRoundRect(
                                        color = Color(0xFF303540),
                                        topLeft = Offset(cx - 16f, fy - 9f),
                                        size = androidx.compose.ui.geometry.Size(32f, 18f),
                                        cornerRadius = androidx.compose.ui.geometry.CornerRadius(4f, 4f)
                                    )
                                    drawLine(Color.White, Offset(cx - 12f, fy), Offset(cx + 12f, fy), strokeWidth = 2f)
                                }
                                Text("Tempo ${if (tempoPct >= 0) "+" else ""}${tempoPct.toInt()}%", color = Color(0xFF9EA5B0), fontSize = 10.sp)
                            }
                        }
                    }
                }
            }

            "dual" -> {
                // ---- DUAL-DECK AUTOMIX (Sisi A & Sisi B + Crossfader + 7 Transitions) ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text("Meja DJ Dua Lagu & Automix (7 Transisi)", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        DeckCard("Sisi A", song, pal.accent, Modifier.weight(1f)) { song?.let { app.playSong(it) } }
                        DeckCard("Sisi B", deckBSong, Color(0xFF34D399), Modifier.weight(1f)) { deckBSong?.let { app.playSong(it) } }
                    }
                    Text("Transisi Automix:", color = Color(0xFFA0A6B0), fontSize = 12.5.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DjStudioEngine.AUTOMIX_TRANSITIONS.forEach { tr ->
                            val sel = automixTransition == tr
                            Box(
                                Modifier.clip(RoundedCornerShape(12.dp))
                                    .background(if (sel) Color.White else Color(0xFF1F2229))
                                    .clickable { automixTransition = tr }
                                    .padding(horizontal = 14.dp, vertical = 7.dp)
                            ) { Text(tr, color = if (sel) Color.Black else Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Sisi A", color = pal.accent, fontWeight = FontWeight.Bold)
                        Slider(value = crossfader, onValueChange = { crossfader = it }, modifier = Modifier.weight(1f))
                        Text("Sisi B", color = Color(0xFF34D399), fontWeight = FontWeight.Bold)
                        Button(
                            onClick = {
                                if (deckBSong != null) {
                                    app.playSong(deckBSong!!)
                                    app.showToast("Automix ($automixTransition) -> ${deckBSong!!.title}")
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black)
                        ) { Text("Mulai Transisi", fontWeight = FontWeight.Bold) }
                    }
                }
            }

            "video" -> {
                // ---- VIDEO LIRIK STUDIO (9 styles x 7 video FX x 6 palettes x 15/30/60s) ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("Studio Video Lirik", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                        // Preview viewport
                        Box(
                            Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(18.dp)).background(Color(0xFF07090C)).padding(20.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("$clipStyle • $clipFx • $clipPalette (${clipLenSec}s)", color = pal.accent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                Text(
                                    app.currentLyrics?.synced?.firstOrNull()?.text ?: song?.title ?: "Pratinjau Video Lirik",
                                    color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold
                                )
                                Text(song?.artistNames ?: "AuvaDesk Studio", color = Color(0xFF9EA5B0), fontSize = 14.sp)
                            }
                        }
                        // Controls
                        Column(Modifier.width(340.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Durasi potongan", color = Color(0xFFA0A6B0), fontSize = 12.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(15, 30, 60).forEach { sLen ->
                                    Box(
                                        Modifier.clip(RoundedCornerShape(10.dp)).background(if (clipLenSec == sLen) Color.White else Color(0xFF1E2229))
                                            .clickable { clipLenSec = sLen }.padding(horizontal = 14.dp, vertical = 7.dp)
                                    ) { Text("$sLen dtk", color = if (clipLenSec == sLen) Color.Black else Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                                }
                            }
                            Text("Gaya lirik (9 Mode)", color = Color(0xFFA0A6B0), fontSize = 12.sp)
                            listOf("Tumpuk 3D", "Lorong 3D", "Roda 3D", "Baris", "Blok", "Kata", "Bioskop", "Kartu", "Ketik").chunked(3).forEach { r ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    r.forEach { st ->
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(9.dp)).background(if (clipStyle == st) Color.White else Color(0xFF1E2229))
                                                .clickable { clipStyle = st }.padding(vertical = 6.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text(st, color = if (clipStyle == st) Color.Black else Color.White, fontSize = 11.sp) }
                                    }
                                }
                            }
                            Text("Efek visual (7 Efek)", color = Color(0xFFA0A6B0), fontSize = 12.sp)
                            listOf("Film", "VHS", "RGB split", "Cahaya", "Light leak", "Debu", "Zoom beat").chunked(4).forEach { r ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    r.forEach { fx ->
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(9.dp)).background(if (clipFx == fx) pal.accent else Color(0xFF1E2229))
                                                .clickable { clipFx = fx }.padding(vertical = 6.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text(fx, color = Color.White, fontSize = 10.5.sp) }
                                    }
                                }
                            }
                            Button(
                                onClick = { app.lyricCardModalOpen = true },
                                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                                modifier = Modifier.fillMaxWidth()
                            ) { Text("Ekspor Kartu / Poster Lirik", fontWeight = FontWeight.Bold) }
                        }
                    }
                }
            }

            "mixes" -> {
                // ---- MIX TERSIMPAN ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Mix tersimpan (${app.savedMixes.size})", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    if (app.savedMixes.isEmpty()) {
                        Text("Belum ada mix. Tekan Simpan file untuk mengekspor hasil mix ke .WAV.", color = Color(0xFF8C929C))
                    } else {
                        app.savedMixes.forEach { mix ->
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF1A1D23)).padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(mix.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("${mix.songTitles.joinToString(" + ")} • ${mix.durationSec} dtk • ${mix.filePath}", color = Color(0xFF8C929C), fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                TextButton(onClick = {
                                    val updated = app.savedMixes.filterNot { it.id == mix.id }
                                    app.db.saveSavedMixes(updated)
                                    app.refreshLibraryFromDb()
                                }) { Text("Hapus", color = Color(0xFFF87171)) }
                            }
                        }
                    }
                }
            }

            "trim" -> {
                // ---- POTONG .WAV EDITOR ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("Editor Potong Lagu (.WAV)", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Text("Mulai: ${(trimStart * 100).roundToInt()}%  •  Akhir: ${(trimEnd * 100).roundToInt()}%", color = Color(0xFFA0A6B0))
                    Slider(value = trimStart, onValueChange = { trimStart = it.coerceAtMost(trimEnd - 0.05f) })
                    Slider(value = trimEnd, onValueChange = { trimEnd = it.coerceAtLeast(trimStart + 0.05f) })
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf("Utuh", "Vokal saja", "Musik saja", "Bisu segmen").forEach { m ->
                            Box(
                                Modifier.clip(RoundedCornerShape(10.dp)).background(if (trimStem == m) Color.White else Color(0xFF1F232A))
                                    .clickable { trimStem = m }.padding(horizontal = 12.dp, vertical = 7.dp)
                            ) { Text(m, color = if (trimStem == m) Color.Black else Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                        }
                        Spacer(Modifier.weight(1f))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = trimFadeIn, onCheckedChange = { trimFadeIn = it })
                            Text("Fade in", color = Color.White, fontSize = 12.sp)
                            Spacer(Modifier.width(8.dp))
                            Checkbox(checked = trimFadeOut, onCheckedChange = { trimFadeOut = it })
                            Text("Fade out", color = Color.White, fontSize = 12.sp)
                        }
                    }
                    Button(
                        onClick = {
                            val saved = app.dj.exportMixWav(
                                mixName = "${song?.title ?: "Potongan"}_${trimStem}",
                                songTitles = listOfNotNull(song?.title),
                                durationSec = song?.durationSec ?: 60,
                                fxEvents = emptyList(),
                                trimStartRatio = trimStart,
                                trimEndRatio = trimEnd,
                                fadeIn = trimFadeIn,
                                fadeOut = trimFadeOut
                            )
                            app.refreshLibraryFromDb()
                            app.showToast("Potongan disimpan ke ${saved.filePath}")
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black)
                    ) { Text("Ekspor Potongan .WAV", fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}

@Composable
private fun DeckCard(label: String, song: com.auvadesk.core.Song?, accent: Color, modifier: Modifier, onPlay: () -> Unit) {
    Column(modifier.fillMaxHeight().clip(RoundedCornerShape(16.dp)).background(Color(0xFF181B21)).padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CoverArtImage(song?.thumbnailUrl, song?.title, Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)))
            Column(Modifier.weight(1f)) {
                Text(song?.title ?: "Kosong", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(song?.artistNames ?: "Pilih lagu", color = Color(0xFF9096A0), fontSize = 12.sp, maxLines = 1)
            }
        }
        Button(onClick = onPlay, colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = Color.Black)) {
            Text("Putar $label", fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun LabeledSmallKnob(label: String, value: Float, accent: Color, onChange: (Float) -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        StudioMetalKnob(value = value, accentColor = accent, onValueChange = onChange, modifier = Modifier.size(56.dp))
        Spacer(Modifier.height(3.dp))
        Text(label, color = Color(0xFFA0A6B0), fontSize = 11.sp)
    }
}

@Composable
private fun SmallStudioBtn(text: String, onClick: () -> Unit) {
    Box(
        Modifier.size(26.dp).clip(RoundedCornerShape(7.dp)).background(Color(0xFF1F2229)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Text(text, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp) }
}

@Composable
private fun SmallStudioIconBtn(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, onClick: () -> Unit) {
    Box(
        Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1F2229)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Icon(icon, desc, tint = Color.White, modifier = Modifier.size(16.dp)) }
}
