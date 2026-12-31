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
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.DjStudioEngine
import com.auvadesk.core.Song
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.components.rememberRemoteImage
import com.auvadesk.ui.shaders.StudioMetalChassis
import com.auvadesk.ui.shaders.StudioMetalKnob
import com.auvadesk.ui.shaders.StudioVinylDeck
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sin

@Stable
private class StudioPlatterHolder {
    var angleRad by mutableFloatStateOf(0f)
    var scratchOffsetSec by mutableDoubleStateOf(0.0)
}

/**
 * AuvaDesk Studio Console with real Skia GPU SKSL Shaders:
 *  - Dark brushed-metal fullscreen console with top tabs: Satu lagu | Dua lagu | Video lirik | Mix tersimpan | Potong .WAV
 *  - Draggable titlebar strip + compact window controls (Minimize / Maximize-Restore / Close)
 *  - Zero-recomposition VSync spinning 96-dot vinyl platter & isolated playback timeline
 *  - Non-destructive Studio DSP (Filter, all 12 FX pads + Q..Y/A..H keys, Tempo, Beat Loop)
 *  - Real async 16-bit 48kHz .WAV exporter & trimmer decoding actual song audio
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun StudioScreen(
    app: AppController,
    initialTab: String = "single",
    isMaximized: Boolean = false,
    onMinimize: () -> Unit = {},
    onMaximizeToggle: () -> Unit = {},
    onClose: () -> Unit = {},
    draggableArea: @Composable (@Composable () -> Unit) -> Unit = { it() }
) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    val studioFocusRequester = remember { FocusRequester() }
    val song = app.currentSong
    var activeTab by remember(initialTab) { mutableStateOf(initialTab) }
    var bpm by remember(song?.id) { mutableStateOf((app.currentChords?.bpm ?: 122.0).toFloat()) }
    var tempoPct by remember { mutableStateOf(0f) } // -20..+20%
    var keyLock by remember { mutableStateOf(app.settings.eq.preservesPitch) }
    var pitchSemi by remember { mutableStateOf(app.settings.eq.pitchSemitones) }
    var loopBeats by remember { mutableStateOf(4) }
    var loopActive by remember { mutableStateOf(false) }
    var exporting by remember { mutableStateOf(false) }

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
    val latestRecording by rememberUpdatedState(recording)

    // Timeline data + undo/redo stacks
    val fxEvents = remember(song?.id) { mutableStateListOf<DjStudioEngine.TimelineFxEvent>() }
    val redoStack = remember(song?.id) { mutableStateListOf<DjStudioEngine.TimelineFxEvent>() }
    val filterPoints = remember(song?.id) {
        mutableStateListOf(
            DjStudioEngine.FilterPoint(0f, 0f),
            DjStudioEngine.FilterPoint(0.25f, 0f),
            DjStudioEngine.FilterPoint(0.50f, 0f),
            DjStudioEngine.FilterPoint(0.75f, 0f),
            DjStudioEngine.FilterPoint(1f, 0f)
        )
    }
    val hotCues = remember(song?.id) { mutableStateListOf<Double?>(null, null, null, null) }

    // Dual deck Automix state
    var crossfader by remember { mutableStateOf(0.5f) }
    var automixTransition by remember { mutableStateOf("Otomatis") }
    var deckBSong by remember(song?.id, app.queue.size) {
        mutableStateOf(app.queue.getOrNull(app.queueIndex + 1) ?: app.likedSongs.firstOrNull { it.id != song?.id })
    }
    var deckBPickerOpen by remember { mutableStateOf(false) }
    var automixBusy by remember { mutableStateOf(false) }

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

    // Sync non-destructive Studio DSP overrides and cleanly reset when leaving Studio!
    DisposableEffect(Unit) {
        onDispose {
            app.audio.studioFilterNorm = 0f
            app.audio.studioActiveFx = null
            app.audio.studioTempoPct = 0f
            app.audio.studioLoopStartSec = -1.0
            app.audio.studioLoopEndSec = -1.0
            app.audio.fadeMultiplier = 1f
        }
    }

    LaunchedEffect(filterVal) { app.audio.studioFilterNorm = filterVal }
    LaunchedEffect(tempoPct) { app.audio.studioTempoPct = tempoPct }
    LaunchedEffect(activeFxId) { app.audio.studioActiveFx = activeFxId }

    // Real Beat Loop sync into AudioEngine
    fun applyBeatLoop(active: Boolean, beats: Int) {
        if (!active) {
            app.audio.studioLoopStartSec = -1.0
            app.audio.studioLoopEndSec = -1.0
        } else {
            val start = app.playbackClock.currentTimeSec.coerceAtLeast(0.0)
            val span = (60.0 / bpm.coerceIn(60f, 200f)) * beats.coerceIn(1, 16)
            app.audio.studioLoopStartSec = start
            app.audio.studioLoopEndSec = start + span
        }
    }

    // Isolated VSync platter rotation (runs ONLY on Single tab while playing -> 0 recompositions/sec!)
    val platter = remember { StudioPlatterHolder() }
    val latestTempoPct by rememberUpdatedState(tempoPct)
    LaunchedEffect(activeTab == "single", app.isPlaying) {
        if (activeTab != "single" || !app.isPlaying) return@LaunchedEffect
        var lastNs = 0L
        while (true) {
            withFrameNanos { nowNs ->
                if (lastNs != 0L) {
                    val dt = ((nowNs - lastNs) / 1_000_000_000f).coerceIn(0f, 0.05f)
                    val speedFactor = 1f + latestTempoPct / 100f
                    platter.angleRad += dt * (3.49f * speedFactor) // 33.3 RPM
                }
                lastNs = nowNs
            }
        }
    }

    val coverBitmap = rememberRemoteImage(song?.thumbnailUrl)
    val filterPath = remember { Path() }

    val keyToPad = remember {
        mapOf(
            Key.Q to "echo", Key.W to "echo_out", Key.E to "reverb",
            Key.R to "flanger", Key.T to "phaser", Key.Y to "stutter",
            Key.A to "gate", Key.S to "tape_stop", Key.D to "reverse",
            Key.F to "half_time", Key.G to "radio", Key.H to "bitcrush"
        )
    }

    LaunchedEffect(activeTab, padMode) {
        if (activeTab == "single" && padMode == "efek") {
            runCatching { studioFocusRequester.requestFocus() }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0B0D))
            .focusRequester(studioFocusRequester)
            .focusable()
            .onKeyEvent { ev ->
                if (activeTab != "single" || padMode != "efek" || app.isTextInputFocused) return@onKeyEvent false
                val padId = keyToPad[ev.key] ?: return@onKeyEvent false
                val pad = DjStudioEngine.FX_PADS.firstOrNull { it.id == padId } ?: return@onKeyEvent false
                when (ev.type) {
                    KeyEventType.KeyDown -> {
                        if (activeFxId != pad.id) {
                            activeFxId = pad.id
                            if (latestRecording) {
                                val dur = app.playbackClock.durationSec
                                val p = if (dur > 1.0) (app.playbackClock.currentTimeSec / dur).toFloat().coerceIn(0f, 1f) else 0f
                                fxEvents.add(DjStudioEngine.TimelineFxEvent("ev_${System.currentTimeMillis()}", pad.id, pad.label, p, (p + 0.08f).coerceAtMost(1f), pad.colorHex))
                            }
                        }
                        true
                    }
                    KeyEventType.KeyUp -> {
                        if (activeFxId == pad.id) activeFxId = null
                        true
                    }
                    else -> false
                }
            }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // ---- TOP CONSOLE BAR + DRAGGABLE TITLEBAR + WINDOW CONTROLS ----
        Row(modifier = Modifier.fillMaxWidth().height(42.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(32.dp).clip(CircleShape).background(Color(0xFF1A1C20)).clickable { app.navigateBack() },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Rounded.ChevronLeft, "Keluar", tint = Color.White, modifier = Modifier.size(18.dp)) }
            Spacer(Modifier.width(10.dp))
            Text("AuvaDesk Studio", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(14.dp))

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
                            .padding(horizontal = 11.dp, vertical = 7.dp)
                    ) { Text(lbl, color = if (sel) Color.White else Color(0xFF8C929C), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
                }
            }

            // Draggable spacer strip with double-click maximize
            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                draggableArea {
                    Box(
                        Modifier.fillMaxSize().pointerInput(Unit) {
                            detectTapGestures(onDoubleTap = { onMaximizeToggle() })
                        }
                    )
                }
            }

            // Isolated leaf beat indicator + BPM adjuster
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioBeatIndicator(app = app, bpm = bpm, accent = pal.accent)
                Spacer(Modifier.width(6.dp))
                SmallStudioBtn("-") {
                    bpm = (bpm - 1f).coerceIn(60f, 200f)
                    if (loopActive) applyBeatLoop(true, loopBeats)
                }
                Text("${bpm.roundToInt()} BPM", color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                SmallStudioBtn("+") {
                    bpm = (bpm + 1f).coerceIn(60f, 200f)
                    if (loopActive) applyBeatLoop(true, loopBeats)
                }
            }

            Spacer(Modifier.width(12.dp))

            // Undo, Redo, Simpan file (.WAV)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                SmallStudioIconBtn(Icons.Rounded.Undo, "Undo") {
                    if (fxEvents.isNotEmpty()) redoStack.add(fxEvents.removeLast())
                }
                SmallStudioIconBtn(Icons.Rounded.Redo, "Redo") {
                    if (redoStack.isNotEmpty()) fxEvents.add(redoStack.removeLast())
                }
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(10.dp))
                        .background(if (exporting) pal.accent.copy(alpha = 0.35f) else Color(0xFF23262B))
                        .clickable(enabled = !exporting) {
                            val baseName = (song?.title ?: "AuvaDesk_Mix").replace(Regex("[^a-zA-Z0-9 _-]"), "").ifBlank { "AuvaDesk_Mix" }
                            val chooser = JFileChooser().apply {
                                selectedFile = File("$baseName.wav")
                                fileFilter = FileNameExtensionFilter("WAV Audio", "wav")
                            }
                            if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                                val raw = chooser.selectedFile
                                val outFile = if (raw.name.endsWith(".wav", true)) raw else File(raw.parentFile, "${raw.name}.wav")
                                exporting = true
                                app.showToast("Mengekspor audio nyata ke .WAV...")
                                scope.launch {
                                    val res = withContext(Dispatchers.IO) {
                                        runCatching {
                                            app.dj.exportMixWav(
                                                mixName = song?.title ?: "AuvaDesk Mix",
                                                songTitles = listOfNotNull(song?.title, deckBSong?.title),
                                                durationSec = song?.durationSec ?: 60,
                                                fxEvents = fxEvents.toList(),
                                                trimStartRatio = 0f,
                                                trimEndRatio = 1f,
                                                fadeIn = trimFadeIn,
                                                fadeOut = trimFadeOut,
                                                outFile = outFile,
                                                sourceSong = song,
                                                stemMode = "Utuh",
                                                ytm = app.ytm
                                            )
                                        }
                                    }
                                    exporting = false
                                    res.onSuccess { saved ->
                                        app.refreshLibraryFromDb()
                                        app.showToast("Mix diekspor: ${File(saved.filePath).name}")
                                    }.onFailure {
                                        app.showToast("Gagal mengekspor WAV: ${it.message ?: "kesalahan"}")
                                    }
                                }
                            }
                        }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Rounded.Download, null, tint = Color.White, modifier = Modifier.size(15.dp))
                    Text(if (exporting) "Mengekspor..." else "Simpan file", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }

                Spacer(Modifier.width(4.dp))
                StudioWindowCtrlBtn(Icons.Rounded.Remove, "Kecilkan", onMinimize)
                StudioWindowCtrlBtn(if (isMaximized) Icons.Rounded.FilterNone else Icons.Rounded.CropSquare, "Ukuran", onMaximizeToggle)
                StudioWindowCtrlBtn(Icons.Rounded.Close, "Tutup", onClose, isClose = true)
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
            StudioTimeLabel(app = app)
        }

        // ---- BODY BY ACTIVE TAB ----
        when (activeTab) {
            "single" -> {
                // 3-LANE INTERACTIVE DAW TIMELINE (Lagu | Filter High pass/Low pass | Efek)
                Column(
                    modifier = Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(14.dp)).background(Color(0xFF0E1013)).border(1.dp, Color(0xFF1F2228), RoundedCornerShape(14.dp))
                ) {
                    // Lane 1: Lagu Waveform (isolated leaf reading PlaybackClock)
                    Row(Modifier.fillMaxWidth().weight(1.6f)) {
                        Box(Modifier.width(74.dp).fillMaxHeight().background(Color(0xFF131519)).padding(10.dp)) {
                            Text("Lagu", color = Color(0xFFC8CDD6), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        StudioWaveformLane(
                            app = app,
                            songId = song?.id,
                            accent = pal.accent,
                            modifier = Modifier.weight(1f).fillMaxHeight()
                        )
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
                                        if (size.width <= 0 || size.height <= 0) return@detectDragGestures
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
                            filterPath.rewind()
                            filterPoints.forEachIndexed { idx, pt ->
                                val x = pt.xRatio * size.width
                                val y = midY - pt.yNorm * (size.height * 0.42f)
                                if (idx == 0) filterPath.moveTo(x, y) else filterPath.lineTo(x, y)
                            }
                            drawPath(filterPath, Color(0xFF5FA8FF), style = Stroke(width = 2.4f, cap = StrokeCap.Round))
                            filterPoints.forEach { pt ->
                                val x = pt.xRatio * size.width
                                val y = midY - pt.yNorm * (size.height * 0.42f)
                                drawCircle(Color.White, 4.5f, Offset(x, y))
                            }
                            val dur = app.playbackClock.durationSec
                            val prog = if (dur > 1.0) (app.playbackClock.currentTimeSec / dur).toFloat().coerceIn(0f, 1f) else 0f
                            drawLine(Color.White.copy(alpha = 0.7f), Offset(size.width * prog, 0f), Offset(size.width * prog, size.height), 1.5f)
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
                                Text("Tahan tombol efek (atau Q..Y / A..H) atau klik Auto DJ untuk mengisi garis waktu", color = Color(0xFF4A505B), fontSize = 11.5.sp, modifier = Modifier.align(Alignment.Center))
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

                // ---- BOTTOM 3 HARDWARE SKSL MODULES ----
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
                            Column(
                                modifier = Modifier.width(74.dp).fillMaxHeight(),
                                verticalArrangement = Arrangement.SpaceBetween,
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Box(
                                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                            .background(if (loopActive) pal.accent else Color(0xFF1F2227))
                                            .clickable {
                                                loopActive = !loopActive
                                                applyBeatLoop(loopActive, loopBeats)
                                                app.showToast(if (loopActive) "Loop $loopBeats ketukan aktif" else "Loop dimatikan")
                                            }
                                            .padding(vertical = 8.dp),
                                        contentAlignment = Alignment.Center
                                    ) { Text("Loop $loopBeats", color = if (loopActive) pal.onAccent else Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.Bold) }
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1B1E23))
                                                .clickable {
                                                    loopBeats = (loopBeats / 2).coerceAtLeast(1)
                                                    if (loopActive) applyBeatLoop(true, loopBeats)
                                                }.padding(vertical = 5.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text("-", color = Color.White, fontWeight = FontWeight.Bold) }
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1B1E23))
                                                .clickable {
                                                    loopBeats = (loopBeats * 2).coerceAtMost(16)
                                                    if (loopActive) applyBeatLoop(true, loopBeats)
                                                }.padding(vertical = 5.dp),
                                            contentAlignment = Alignment.Center
                                        ) { Text("+", color = Color.White, fontWeight = FontWeight.Bold) }
                                    }
                                }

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

                            // Photorealistic SKSL 96-dot Vinyl Platter + Articulated Tonearm (0 recompositions/sec!)
                            StudioVinylDeck(
                                angleProvider = { platter.angleRad },
                                progressProvider = {
                                    val dur = app.playbackClock.durationSec
                                    if (dur > 1.0) ((app.playbackClock.currentTimeSec + platter.scratchOffsetSec) / dur).toFloat().coerceIn(0f, 1f) else 0f
                                },
                                isPlaying = app.isPlaying,
                                coverBitmap = coverBitmap,
                                accentColor = pal.accent,
                                onScratchDelta = { dAngle ->
                                    platter.angleRad += dAngle
                                    platter.scratchOffsetSec += dAngle * 0.85
                                },
                                onScratchEnd = {
                                    val deltaSec = platter.scratchOffsetSec
                                    platter.scratchOffsetSec = 0.0
                                    if (abs(deltaSec) > 0.05 && app.playbackClock.durationSec > 1.0) {
                                        app.seekTo((app.playbackClock.currentTimeSec + deltaSec).coerceIn(0.0, app.playbackClock.durationSec))
                                    }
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
                                Text("Tahan tombol atau keyboard Q..Y / A..H", color = Color(0xFF7B818C), fontSize = 11.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                                    ) { Text("Auto DJ", color = if (autoDjOn) pal.onAccent else Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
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
                                                                val dur = app.playbackClock.durationSec
                                                                val startP = if (dur > 1.0) (app.playbackClock.currentTimeSec / dur).toFloat().coerceIn(0f, 1f) else 0f
                                                                activeFxId = pad.id
                                                                try {
                                                                    tryAwaitRelease()
                                                                } finally {
                                                                    if (activeFxId == pad.id) activeFxId = null
                                                                    if (latestRecording) {
                                                                        val endP = if (dur > 1.0) (app.playbackClock.currentTimeSec / dur).toFloat().coerceIn(startP + 0.03f, 1f) else (startP + 0.08f).coerceAtMost(1f)
                                                                        fxEvents.add(DjStudioEngine.TimelineFxEvent("ev_${System.currentTimeMillis()}", pad.id, pad.label, startP, endP, pad.colorHex))
                                                                    }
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
                                                            val t = app.playbackClock.currentTimeSec
                                                            hotCues[i] = t
                                                            app.showToast("Hot Cue ${i + 1} disetel di ${app.formatDuration(t)}")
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
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center, modifier = Modifier.width(96.dp)) {
                                StudioMetalKnob(value = filterVal, accentColor = Color(0xFF34D399), onValueChange = { filterVal = it }, modifier = Modifier.size(92.dp))
                                Spacer(Modifier.height(6.dp))
                                Text("Filter", color = Color(0xFFA0A6B0), fontSize = 11.5.sp)
                            }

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
                                            b[3] = v * 9f; b[4] = v * 9f; b[5] = v * 9f; b[6] = v * 9f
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

                            // Right Column: Key lock + Nada (- 0 +) + Calibrated Vertical Tempo Fader (double-click resets to 0%)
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
                                            keyLock = false
                                            app.updateSettings { it.copy(eq = it.eq.copy(pitchSemitones = pitchSemi, preservesPitch = false)) }
                                        }.padding(4.dp))
                                        Text("$pitchSemi", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        Text("+", color = Color.White, fontWeight = FontWeight.Bold, modifier = Modifier.clickable {
                                            pitchSemi = (pitchSemi + 1).coerceIn(-6, 6)
                                            keyLock = false
                                            app.updateSettings { it.copy(eq = it.eq.copy(pitchSemitones = pitchSemi, preservesPitch = false)) }
                                        }.padding(4.dp))
                                    }
                                    Text("Nada", color = Color(0xFF8C929C), fontSize = 10.sp)
                                }

                                Canvas(
                                    modifier = Modifier.width(42.dp).weight(1f).padding(vertical = 4.dp)
                                        .pointerInput(Unit) {
                                            detectTapGestures(onDoubleTap = { tempoPct = 0f })
                                        }
                                        .pointerInput(Unit) {
                                            detectDragGestures { change, _ ->
                                                change.consume()
                                                if (size.height > 0) {
                                                    val norm = ((change.position.y / size.height) * 2f - 1f).coerceIn(-1f, 1f)
                                                    tempoPct = (norm * 20f).roundToInt().toFloat()
                                                }
                                            }
                                        }
                                ) {
                                    val cx = size.width * 0.5f
                                    for (i in 0..10) {
                                        val y = size.height * (i / 10f)
                                        drawLine(Color(0xFF3E4450), Offset(cx - 14f, y), Offset(cx - 7f, y), 1.2f)
                                        drawLine(Color(0xFF3E4450), Offset(cx + 7f, y), Offset(cx + 14f, y), 1.2f)
                                    }
                                    drawLine(Color(0xFF050608), Offset(cx, 0f), Offset(cx, size.height), strokeWidth = 4f, cap = StrokeCap.Round)
                                    val fy = size.height * (0.5f + tempoPct / 40f).coerceIn(0.06f, 0.94f)
                                    drawRoundRect(
                                        color = Color(0xFF303540),
                                        topLeft = Offset(cx - 16f, fy - 9f),
                                        size = Size(32f, 18f),
                                        cornerRadius = CornerRadius(4f, 4f)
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
                // ---- DUAL-DECK AUTOMIX (Sisi A & Sisi B + Track Picker + Smooth Crossfade Transition) ----
                val candidates = remember(app.queue.size, app.likedSongs.size, song?.id) {
                    (app.queue.toList() + app.likedSongs).distinctBy { it.id }.filter { it.id != song?.id }.take(15)
                }
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Meja DJ Dua Lagu & Automix (7 Transisi)", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Box {
                            OutlinedButton(onClick = { deckBPickerOpen = true }) { Text("Pilih Lagu Sisi B") }
                            DropdownMenu(expanded = deckBPickerOpen, onDismissRequest = { deckBPickerOpen = false }) {
                                if (candidates.isEmpty()) {
                                    DropdownMenuItem(text = { Text("Belum ada lagu lain di antrean/suka") }, onClick = { deckBPickerOpen = false })
                                } else {
                                    candidates.forEach { cand ->
                                        DropdownMenuItem(
                                            text = { Text("${cand.title} - ${cand.artistNames}", maxLines = 1) },
                                            onClick = { deckBSong = cand; deckBPickerOpen = false }
                                        )
                                    }
                                }
                            }
                        }
                    }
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
                            enabled = deckBSong != null && !automixBusy,
                            onClick = {
                                val nextSong = deckBSong ?: return@Button
                                automixBusy = true
                                scope.launch {
                                    // Smooth real audio crossfade ramp matching selected transition
                                    if (automixTransition == "Echo") app.audio.studioActiveFx = "echo_out"
                                    else if (automixTransition == "Rem") app.audio.studioActiveFx = "tape_stop"
                                    val steps = if (automixTransition == "Potong") 1 else 14
                                    for (i in steps downTo 0) {
                                        app.audio.fadeMultiplier = (i.toFloat() / steps).coerceIn(0.05f, 1f)
                                        crossfader = 1f - (i.toFloat() / steps)
                                        delay(95L)
                                    }
                                    app.audio.studioActiveFx = null
                                    app.playSong(nextSong)
                                    for (i in 1..steps) {
                                        app.audio.fadeMultiplier = (i.toFloat() / steps).coerceIn(0.05f, 1f)
                                        delay(80L)
                                    }
                                    app.audio.fadeMultiplier = 1f
                                    automixBusy = false
                                    app.showToast("Automix ($automixTransition) selesai -> ${nextSong.title}")
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black)
                        ) { Text(if (automixBusy) "Transisi..." else "Mulai Transisi", fontWeight = FontWeight.Bold) }
                    }
                }
            }

            "video" -> {
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("Studio Video Lirik", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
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
                                        ) { Text(fx, color = if (clipFx == fx) pal.onAccent else Color.White, fontSize = 10.5.sp) }
                                    }
                                }
                            }
                            Button(
                                onClick = {
                                    app.lyricCardInitialLines = app.currentLyrics?.synced?.take(4)?.map { it.text }.orEmpty()
                                    app.lyricCardModalOpen = true
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                                modifier = Modifier.fillMaxWidth()
                            ) { Text("Ekspor Kartu / Poster Lirik", fontWeight = FontWeight.Bold) }
                        }
                    }
                }
            }

            "mixes" -> {
                // ---- MIX TERSIMPAN (Play directly + delete both DB & .wav file!) ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Mix tersimpan (${app.savedMixes.size})", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    if (app.savedMixes.isEmpty()) {
                        Text("Belum ada mix. Tekan Simpan file atau Potong .WAV untuk menyimpan hasil mix.", color = Color(0xFF8C929C))
                    } else {
                        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            app.savedMixes.forEach { mix ->
                                Row(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF1A1D23)).padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(mix.name, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("${mix.songTitles.joinToString(" + ")} • ${mix.durationSec} dtk • ${mix.filePath}", color = Color(0xFF8C929C), fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    TextButton(onClick = {
                                        val f = File(mix.filePath)
                                        if (f.exists()) {
                                            app.playSong(Song(id = mix.id, title = mix.name, artistNames = "AuvaDesk Studio Mix", durationSec = mix.durationSec, localPath = f.absolutePath))
                                        } else {
                                            app.showToast("File WAV tidak ditemukan di disk")
                                        }
                                    }) { Text("Putar", color = pal.accent, fontWeight = FontWeight.Bold) }
                                    TextButton(onClick = {
                                        app.dj.deleteSavedMix(mix)
                                        app.refreshLibraryFromDb()
                                        app.showToast("Mix dihapus")
                                    }) { Text("Hapus", color = Color(0xFFF87171)) }
                                }
                            }
                        }
                    }
                }
            }

            "trim" -> {
                // ---- POTONG .WAV EDITOR (REAL AUDIO DECODE + ASYNC EXPORT!) ----
                Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF121418)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("Editor Potong Lagu (.WAV)", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    val totalDur = (song?.durationSec ?: app.playbackClock.durationSec.toInt()).coerceAtLeast(1)
                    Text(
                        "Mulai: ${(trimStart * 100).roundToInt()}% (${app.formatDuration(totalDur * trimStart.toDouble())})  •  Akhir: ${(trimEnd * 100).roundToInt()}% (${app.formatDuration(totalDur * trimEnd.toDouble())})",
                        color = Color(0xFFA0A6B0)
                    )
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
                        enabled = !exporting,
                        onClick = {
                            exporting = true
                            app.showToast("Memotong audio nyata ke .WAV...")
                            scope.launch {
                                val res = withContext(Dispatchers.IO) {
                                    runCatching {
                                        app.dj.exportMixWav(
                                            mixName = "${song?.title ?: "Potongan"}_$trimStem",
                                            songTitles = listOfNotNull(song?.title),
                                            durationSec = song?.durationSec ?: 60,
                                            fxEvents = emptyList(),
                                            trimStartRatio = trimStart,
                                            trimEndRatio = trimEnd,
                                            fadeIn = trimFadeIn,
                                            fadeOut = trimFadeOut,
                                            sourceSong = song,
                                            stemMode = trimStem,
                                            ytm = app.ytm
                                        )
                                    }
                                }
                                exporting = false
                                res.onSuccess { saved ->
                                    app.refreshLibraryFromDb()
                                    app.showToast("Potongan disimpan ke ${File(saved.filePath).name}")
                                }.onFailure {
                                    app.showToast("Gagal memotong WAV: ${it.message ?: "kesalahan"}")
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black)
                    ) { Text(if (exporting) "Memproses .WAV..." else "Ekspor Potongan .WAV", fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}

@Composable
private fun StudioBeatIndicator(app: AppController, bpm: Float, accent: Color) {
    val activeBeat = ((app.playbackClock.currentTimeSec * (bpm / 60.0)).toInt()) % 4
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        for (b in 0..3) {
            Box(
                Modifier.width(if (b == activeBeat && app.isPlaying) 14.dp else 10.dp).height(4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(if (b == activeBeat && app.isPlaying) accent else Color(0xFF343840))
            )
        }
    }
}

@Composable
private fun StudioTimeLabel(app: AppController) {
    val cur = app.playbackClock.currentTimeSec
    val dur = app.playbackClock.durationSec
    Text("${app.formatDuration(cur)} / ${app.formatDuration(dur)}", color = Color(0xFFA8B0BC), fontSize = 12.sp)
}

@Composable
private fun StudioWaveformLane(app: AppController, songId: String?, accent: Color, modifier: Modifier) {
    val cur = app.playbackClock.currentTimeSec
    val dur = app.playbackClock.durationSec
    val progress = if (dur > 1.0) (cur / dur).toFloat().coerceIn(0f, 1f) else 0f
    val seed = remember(songId) { songId?.hashCode() ?: 42 }

    Canvas(
        modifier = modifier.pointerInput(Unit) {
            detectTapGestures { off ->
                val d = app.playbackClock.durationSec
                if (size.width > 0 && d > 0) app.seekTo((off.x / size.width) * d)
            }
        }
    ) {
        val bars = 120
        val bw = size.width / bars
        val midY = size.height * 0.5f
        for (i in 0 until bars) {
            val u = i.toFloat() / bars
            val amp = (0.25f + 0.65f * abs(sin(u * 26f + seed % 17) * sin(u * 9f + 1.3f))) * (size.height * 0.42f)
            val played = u <= progress
            drawLine(
                color = if (played) accent else Color(0xFF3E4450),
                start = Offset(i * bw + bw * 0.5f, midY - amp),
                end = Offset(i * bw + bw * 0.5f, midY + amp),
                strokeWidth = (bw * 0.58f).coerceAtLeast(1.5f),
                cap = StrokeCap.Round
            )
        }
        val px = size.width * progress
        drawLine(Color.White, Offset(px, 0f), Offset(px, size.height), strokeWidth = 2f)
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun StudioWindowCtrlBtn(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, onClick: () -> Unit, isClose: Boolean = false) {
    var hovered by remember { mutableStateOf(false) }
    val bg = when {
        hovered && isClose -> Color(0xFFD93848)
        hovered -> Color(0xFF282C34)
        else -> Color(0xFF1A1C20)
    }
    Box(
        modifier = Modifier
            .size(28.dp)
            .clip(CircleShape)
            .background(bg)
            .onPointerEvent(PointerEventType.Enter) { hovered = true }
            .onPointerEvent(PointerEventType.Exit) { hovered = false }
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, desc, tint = Color.White, modifier = Modifier.size(14.dp))
    }
}

@Composable
private fun DeckCard(label: String, song: Song?, accent: Color, modifier: Modifier, onPlay: () -> Unit) {
    Column(modifier.fillMaxHeight().clip(RoundedCornerShape(16.dp)).background(Color(0xFF181B21)).padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CoverArtImage(song?.thumbnailUrl, song?.title, Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)))
            Column(Modifier.weight(1f)) {
                Text(song?.title ?: "Kosong", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(song?.artistNames ?: "Pilih lagu", color = Color(0xFF9096A0), fontSize = 12.sp, maxLines = 1)
            }
        }
        Button(onClick = onPlay, enabled = song != null, colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = Color.Black)) {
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
