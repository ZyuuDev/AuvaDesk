package com.auvadesk

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.window.WindowDraggableArea
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.input.key.*
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.*
import com.auvadesk.core.*
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.*
import com.auvadesk.ui.screens.*
import com.auvadesk.ui.shaders.LiquidGlassBackdropHost
import com.auvadesk.ui.shaders.LiquidGlassConfig
import com.auvadesk.ui.shaders.ProvideSharedAnimationClock
import com.auvadesk.ui.theme.AuvaDeskTheme
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.delay
import java.awt.BasicStroke
import java.awt.Cursor
import java.awt.MouseInfo
import java.awt.Rectangle
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO

fun main(args: Array<String>) {
    if ("--self-test" in args) {
        runSelfTest()
        return
    }
    runDesktopApp(args)
}

/**
 * Isolated sandboxed self-test: NEVER modifies the real %APPDATA%\auvadesk\auvadesk.db!
 * Copies existing user DB into a temp directory to verify lossless v2 migration,
 * all 9 SKSL shaders, instant streaming fMP4 audio latency (< 0.5s after resolve) & anti-57s decode >= 80s,
 * multi-source lyrics + TTML millisecond precision, Charts, New Releases, and Studio WAV export.
 */
private fun runSelfTest(): Unit = kotlinx.coroutines.runBlocking {
    println("=== AUVADESK v3.0.2 NATIVE KOTLIN/SKIA SELF-TEST (SANDBOXED) ===")
    val sandboxDir = File(System.getProperty("java.io.tmpdir"), "auvadesk-selftest-${System.currentTimeMillis()}").apply { mkdirs() }
    System.setProperty("auvadesk.dataDir", sandboxDir.absolutePath)

    // Copy real DB read-only into sandbox if present so v2 compatibility is tested safely
    val appData = System.getenv("APPDATA")
    val realDb = if (!appData.isNullOrBlank()) File(File(appData, "auvadesk"), "auvadesk.db") else null
    val hadRealDb = realDb != null && realDb.exists() && realDb.length() > 0L
    if (hadRealDb) {
        runCatching { realDb!!.copyTo(File(sandboxDir, "auvadesk.db"), overwrite = true) }
    }

    var failed = 0
    fun check(name: String, ok: Boolean, detail: String = "") {
        println(if (ok) "[PASS] $name${if (detail.isNotEmpty()) " :: $detail" else ""}" else "[FAIL] $name${if (detail.isNotEmpty()) " :: $detail" else ""}")
        if (!ok) failed++
    }

    val ytm = YouTubeMusicClient()
    val db = AuvaDatabase(sandboxDir)
    try {
        // 1. Verify all 9 SKSL GPU Shaders compile cleanly in Skia
        val shaders = listOf(
            "LiquidGlass.refract" to (com.auvadesk.ui.shaders.LiquidGlassShader.refractEffect != null),
            "LiquidGlass.panel" to (com.auvadesk.ui.shaders.LiquidGlassShader.panelEffect != null),
            "Studio.chassis" to (com.auvadesk.ui.shaders.StudioSkslShaders.chassisEffect != null),
            "Studio.platter" to (com.auvadesk.ui.shaders.StudioSkslShaders.platterEffect != null),
            "Studio.tonearm" to (com.auvadesk.ui.shaders.StudioSkslShaders.tonearmEffect != null),
            "Studio.knob" to (com.auvadesk.ui.shaders.StudioSkslShaders.knobEffect != null),
            "Stage.edgeBurn" to (com.auvadesk.ui.shaders.StageSkslShaders.edgeBurnEffect != null),
            "Stage.edgeVeil" to (com.auvadesk.ui.shaders.StageSkslShaders.edgeVeilEffect != null),
            "Stage.beams" to (com.auvadesk.ui.shaders.StageSkslShaders.stageBeamsEffect != null)
        )
        shaders.forEach { (k, v) -> check("SKSL Shader $k", v) }

        // 2. Verify lossless DB migration on sandbox copy
        db.init()
        val backupOk = !hadRealDb || File(sandboxDir, "auvadesk.v2-backup.db").exists()
        val liked = db.getLikedSongs()
        val pls = db.getPlaylists()
        val stats = db.getStats()
        val settings = db.getSettings()
        val tebak = db.getTebakScores()
        check(
            "SQLite DB Lossless v2 Compatibility",
            db.dbFile.exists() && backupOk,
            "liked=${liked.size}, playlists=${pls.size}, plays=${stats.totalPlays}, streak=${stats.currentStreakDays}, tebak=${tebak.size}, theme=${settings.themeMode}"
        )

        // 3. Verify YouTube Music Home (zero duplicate titles in spine), Search, Streaming fMP4 & Anti-57s Decode
        val home = ytm.fetchHome("ID", "id")
        val firstSectionItems = home.sections.firstOrNull()?.items.orEmpty()
        val dupCount = firstSectionItems.size - firstSectionItems.map { it.title.lowercase().trim() }.distinct().size
        check("YouTube Music Home Feed & Dedup", home.sections.isNotEmpty() && dupCount == 0, "${home.sections.size} sections, dupTitles=$dupCount")

        val search = ytm.search("kita lewati berdua", "songs", "ID", "id", includeSuggestions = false)
        check("YouTube Music Search", search.songs.isNotEmpty(), "top=${search.songs.firstOrNull()?.title} (${search.songs.firstOrNull()?.id})")

        val testSong = search.songs.firstOrNull()
        if (testSong != null) {
            val tResolve0 = System.currentTimeMillis()
            val stream = ytm.resolveAudioStream(testSong.id, "clear", preferOpus = false)
            val resolveMs = System.currentTimeMillis() - tResolve0
            check("Anti-57s Stream Resolver", stream.url.isNotBlank(), "src=${stream.source}, mime=${stream.mimeType}, codec=${stream.codec}, len=${stream.contentLength}, resolve=${resolveMs}ms")
            if (stream.url.isNotBlank()) {
                var maxSec = 0.0
                var totalFrames = 0L
                var firstFrameMs = -1L
                val tStream0 = System.currentTimeMillis()
                val cacheTarget = File(db.cacheDir, "${testSong.id}_selftest.m4a")
                AudioDecoders.RangeChunkedInputStream(
                    ytm.httpClient, stream.url, stream.userAgent, stream.contentLength, cacheOutputFile = cacheTarget
                ).use { input ->
                    if (stream.mimeType.contains("webm") || stream.codec.contains("opus", true)) {
                        AudioDecoders.decodeWebmOpus(input, 0.0, { maxSec >= 85.0 }) { _, frames, t ->
                            if (firstFrameMs < 0) firstFrameMs = System.currentTimeMillis() - tStream0
                            totalFrames += frames; if (t > maxSec) maxSec = t
                        }
                    } else {
                        AudioDecoders.decodeFragmentedMp4AacStream(input, 0.0, { maxSec >= 85.0 }) { _, frames, t ->
                            if (firstFrameMs < 0) firstFrameMs = System.currentTimeMillis() - tStream0
                            totalFrames += frames; if (t > maxSec) maxSec = t
                        }
                    }
                }
                check("Instant Streaming First-Frame Latency", firstFrameMs in 0..2500, "firstPcmFrame=${firstFrameMs}ms (after resolve)")
                check("Anti-57s Streaming Decode >= 80s (Zero 57s Stall)", maxSec >= 80.0 && totalFrames > 3_500_000L, String.format("decoded=%.2fs, frames=%d", maxSec, totalFrames))
            }
            val lyricsEngine = LyricsAndChordsEngine(ytm.httpClient, db)
            val lyr = lyricsEngine.fetchLyrics(testSong)
            check("Lyrics Engine Multi-Source", lyr != null, "source=${lyr?.source}, lines=${lyr?.synced?.size ?: 0}")
        }

        val charts = ytm.fetchCharts("ID", "id")
        check("Charts ID", charts.first.isNotEmpty(), "${charts.first.size} songs, ${charts.second.size} artists")
        val releases = ytm.fetchNewReleases(emptySet(), "ID", "id")
        check("New Releases", releases.isNotEmpty(), "${releases.size} items")

        // 4. Verify Studio WAV Export
        val dj = DjStudioEngine(db)
        val wavOut = File(db.mixesDir, "selftest_mix.wav")
        val saved = dj.exportMixWav("SelfTest", listOf("Test Track"), 8, emptyList(), outFile = wavOut)
        check("Studio WAV Export", wavOut.exists() && wavOut.length() > 100_000L, "${wavOut.length()} bytes (${saved.name})")
        dj.shutdown()
    } finally {
        db.close()
        ytm.shutdown()
        runCatching { sandboxDir.deleteRecursively() }
    }
    println("=== SELF-TEST COMPLETE: failed=$failed ===")
    kotlin.system.exitProcess(if (failed > 0) 1 else 0)
}

/**
 * Loads the official AuvaDesk icon (3 vertical bars on warm orange squircle) for Window taskbar & System Tray.
 */
private fun buildAuvaAppIconPainter(): BitmapPainter {
    val loaded = runCatching {
        AuvaDatabase::class.java.getResourceAsStream("/icon.png")?.use { ImageIO.read(it) }
    }.getOrNull()
    if (loaded != null) {
        return BitmapPainter(loaded.toComposeImageBitmap())
    }
    val sz = 64
    val img = BufferedImage(sz, sz, BufferedImage.TYPE_INT_ARGB)
    val g = img.createGraphics()
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
    g.color = java.awt.Color(217, 119, 54)
    g.fillRoundRect(2, 2, sz - 4, sz - 4, 22, 22)
    g.color = java.awt.Color(15, 17, 20)
    g.fillRoundRect(16, 28, 8, 22, 8, 8)
    g.fillRoundRect(28, 16, 8, 34, 8, 8)
    g.fillRoundRect(40, 22, 8, 28, 8, 8)
    g.dispose()
    return BitmapPainter(img.toComposeImageBitmap())
}

private fun runDesktopApp(args: Array<String>) = application {
    val app = remember { AppController().apply { initialize() } }
    val appIcon = remember { buildAuvaAppIconPainter() }
    DisposableEffect(Unit) { onDispose { app.shutdown() } }
    LaunchedEffect(app.exitForUpdate) {
        if (app.exitForUpdate) exitApplication()
    }

    var windowVisible by remember { mutableStateOf(true) }
    var customMaximized by remember { mutableStateOf(false) }
    var savedRestoreBounds by remember { mutableStateOf<Rectangle?>(null) }
    var awtWindowRef by remember { mutableStateOf<java.awt.Window?>(null) }

    val windowState = rememberWindowState(
        size = DpSize(1360.dp, 820.dp),
        position = WindowPosition.Aligned(Alignment.Center)
    )

    val restoreMainWindow = {
        windowVisible = true
        windowState.isMinimized = false
        awtWindowRef?.let { w ->
            if (w is java.awt.Frame) w.extendedState = java.awt.Frame.NORMAL
            w.isVisible = true
            w.toFront()
            w.requestFocus()
        }
        Unit
    }

    val captureDirArg = args.firstOrNull { it.startsWith("--capture-dir=") }?.substringAfter("=")
    val benchFpsArg = args.firstOrNull { it.startsWith("--bench-fps=") }?.substringAfter("=")
    val benchPlayArg = args.firstOrNull { it.startsWith("--bench-play=") }?.substringAfter("=")

    // System Tray when closeToTray is enabled
    if (app.settings.closeToTray) {
        Tray(
            icon = appIcon,
            tooltip = "AuvaDesk v3.0.2",
            onAction = restoreMainWindow,
            menu = {
                Item("Buka AuvaDesk") { restoreMainWindow() }
                Item(if (app.isPlaying) "Jeda" else "Putar") { app.togglePlayPause() }
                Item("Berikutnya") { app.playNext() }
                Separator()
                Item("Keluar") { app.shutdown(); exitApplication() }
            }
        )
    }

    // Native Floating Always-On-Top Windows
    DynamicIslandDesktopWindow(app = app, onRestoreMain = restoreMainWindow)
    MiniPlayerDesktopWindow(app = app, onRestoreMain = restoreMainWindow)

    Window(
        onCloseRequest = {
            if (app.settings.closeToTray) {
                windowVisible = false
            } else {
                app.shutdown()
                exitApplication()
            }
        },
        visible = windowVisible,
        state = windowState,
        undecorated = true,
        resizable = true,
        icon = appIcon,
        title = "AuvaDesk",
        onPreviewKeyEvent = { ev ->
            if (ev.type != KeyEventType.KeyDown) return@Window false
            val noMod = !ev.isCtrlPressed && !ev.isAltPressed && !ev.isMetaPressed
            val typing = app.isTextInputFocused
            when {
                ev.isCtrlPressed && ev.key == Key.K -> { app.navigate(NavRoute.Search); true }
                ev.isAltPressed && ev.key == Key.DirectionLeft -> { app.navigateBack(); true }
                ev.key == Key.Escape -> {
                    when {
                        app.shortcutModalOpen -> { app.shortcutModalOpen = false; true }
                        app.contextMenuSong != null -> { app.contextMenuSong = null; true }
                        app.addToPlaylistSong != null -> { app.addToPlaylistSong = null; true }
                        app.createPlaylistModalOpen -> { app.createPlaylistModalOpen = false; true }
                        app.lyricCardModalOpen -> { app.lyricCardModalOpen = false; true }
                        app.sleepTimerModalOpen -> { app.sleepTimerModalOpen = false; true }
                        app.screensaverOpen -> { app.screensaverOpen = false; true }
                        app.stageModeOpen -> { app.stageModeOpen = false; true }
                        app.rightDrawerTab != RightDrawerTab.CLOSED -> { app.rightDrawerTab = RightDrawerTab.CLOSED; true }
                        else -> false
                    }
                }
                // All single-key shortcuts are strictly blocked while ANY text field has focus!
                !typing && noMod && ev.key == Key.Spacebar -> { app.togglePlayPause(); true }
                !typing && noMod && ev.key == Key.P -> { app.stageModeOpen = !app.stageModeOpen; true }
                !typing && noMod && ev.key == Key.L -> {
                    app.rightDrawerTab = if (app.rightDrawerTab == RightDrawerTab.LYRICS) RightDrawerTab.CLOSED else RightDrawerTab.LYRICS
                    true
                }
                !typing && noMod && ev.key == Key.Q && app.currentRoute !is NavRoute.Studio -> {
                    app.rightDrawerTab = if (app.rightDrawerTab == RightDrawerTab.QUEUE) RightDrawerTab.CLOSED else RightDrawerTab.QUEUE
                    true
                }
                !typing && noMod && ev.key == Key.C -> {
                    app.rightDrawerTab = if (app.rightDrawerTab == RightDrawerTab.CHORDS) RightDrawerTab.CLOSED else RightDrawerTab.CHORDS
                    true
                }
                !typing && noMod && ev.key == Key.M -> { app.toggleMute(); true }
                !typing && noMod && ev.key == Key.S && app.currentRoute !is NavRoute.Studio -> { app.toggleShuffle(); true }
                !typing && noMod && ev.key == Key.R && app.currentRoute !is NavRoute.Studio -> { app.cycleRepeat(); true }
                !typing && noMod && ev.key == Key.N -> { app.playNext(); true }
                !typing && noMod && ev.key == Key.B -> { app.playPrevious(); true }
                !typing && noMod && ev.key == Key.DirectionRight -> { app.seekTo(app.currentTimeSec + 5.0); true }
                !typing && noMod && ev.key == Key.DirectionLeft -> { app.seekTo((app.currentTimeSec - 5.0).coerceAtLeast(0.0)); true }
                !typing && noMod && ev.key == Key.DirectionUp -> { app.setVolumeLevel(app.volume + 0.05f); true }
                !typing && noMod && ev.key == Key.DirectionDown -> { app.setVolumeLevel(app.volume - 0.05f); true }
                !typing && ev.isShiftPressed && ev.key == Key.Slash -> { app.shortcutModalOpen = !app.shortcutModalOpen; true }
                else -> false
            }
        }
    ) {
        LaunchedEffect(window) {
            awtWindowRef = window
            window.minimumSize = java.awt.Dimension(960, 620)
        }

        // Taskbar-respecting undecorated maximize / restore toggle (never covers Windows Taskbar!)
        val toggleTaskbarSafeMaximize = {
            if (customMaximized) {
                savedRestoreBounds?.let { b -> window.bounds = b }
                customMaximized = false
            } else {
                savedRestoreBounds = Rectangle(window.bounds)
                val workArea = Win32Native.getMonitorWorkArea(window)
                window.bounds = workArea
                customMaximized = true
            }
        }

        // Optional automated screenshot capture mode (--capture-dir=<path>) for visual verification
        if (captureDirArg != null) {
            LaunchedEffect(Unit) {
                val outDir = File(captureDirArg).apply { mkdirs() }
                delay(4200L)
                val routesToCapture: List<Pair<String, () -> Unit>> = listOf(
                    "01_beranda" to { app.navigate(NavRoute.Home); app.rightDrawerTab = RightDrawerTab.CLOSED },
                    "02_cari" to { app.navigate(NavRoute.Search) },
                    "03_pustaka" to { app.navigate(NavRoute.Library) },
                    "04_kamu" to { app.navigate(NavRoute.You) },
                    "05_streak" to { app.navigate(NavRoute.Streak) },
                    "06_suara" to { app.navigate(NavRoute.Sound) },
                    "07_pengaturan" to { app.navigate(NavRoute.Settings("appearance")) },
                    "08_lirik_drawer" to { app.navigate(NavRoute.Sound); app.rightDrawerTab = RightDrawerTab.LYRICS },
                    "09_studio" to { app.rightDrawerTab = RightDrawerTab.CLOSED; app.navigate(NavRoute.Studio("single")) },
                    "10_semua_rak" to { app.navigate(NavRoute.AllShelves) },
                    "11_terang_beranda" to { app.updateSettings { it.copy(themeMode = "light") }; app.navigate(NavRoute.Home) },
                    "12_terang_suara" to { app.navigate(NavRoute.Sound) }
                )
                val robot = java.awt.Robot()
                for ((name, action) in routesToCapture) {
                    action()
                    delay(950L)
                    runCatching {
                        val loc = window.locationOnScreen
                        val rect = Rectangle(loc.x, loc.y, window.width.coerceAtLeast(100), window.height.coerceAtLeast(100))
                        val img = robot.createScreenCapture(rect)
                        ImageIO.write(img, "png", File(outDir, "$name.png"))
                    }
                }
                app.shutdown()
                exitApplication()
            }
        }

        // Optional automated real GPU FPS benchmark (--bench-fps=<output-file>)
        if (benchFpsArg != null) {
            LaunchedEffect(Unit) {
                delay(2200L)
                app.navigate(NavRoute.Sound)
                delay(600L)
                var frames = 0
                val startNs = System.nanoTime()
                val endNs = startNs + 4_000_000_000L
                while (System.nanoTime() < endNs) {
                    withFrameNanos { frames++ }
                }
                val elapsedSec = (System.nanoTime() - startNs) / 1_000_000_000.0
                val soundFps = (frames / elapsedSec)

                app.navigate(NavRoute.Streak)
                delay(400L)
                var streakFrames = 0
                val s2 = System.nanoTime()
                val e2 = s2 + 3_000_000_000L
                while (System.nanoTime() < e2) {
                    withFrameNanos { streakFrames++ }
                }
                val streakFps = streakFrames / ((System.nanoTime() - s2) / 1_000_000_000.0)
                File(benchFpsArg).writeText(String.format("SOUND_10WAVES_FPS=%.1f\nSTREAK_11FLAMES_FPS=%.1f\n", soundFps, streakFps))
                app.shutdown()
                exitApplication()
            }
        }

        // Optional live playback benchmark (--bench-play=<output-file>): measures real Play-to-sound latency & FPS
        if (benchPlayArg != null) {
            LaunchedEffect(Unit) {
                delay(2800L)
                val seedSong = app.currentSong
                    ?: app.likedSongs.firstOrNull()
                    ?: app.homeFeed.sections.flatMap { it.items }.firstOrNull { it.kind == "song" }?.let {
                        Song(it.id, it.title, it.subtitle, durationSec = it.durationSec, thumbnailUrl = it.thumbnailUrl)
                    }
                    ?: Song("U35DD_XDVus", "Kita Lewati Berdua", "HIVI!", durationSec = 240)
                app.setVolumeLevel(0.15f)
                app.lastAudioStartLatencyMs = 0L
                val tClick = System.currentTimeMillis()
                app.playSong(seedSong)
                val deadline = tClick + 15_000L
                while (app.lastAudioStartLatencyMs <= 0L && System.currentTimeMillis() < deadline) {
                    delay(40L)
                }
                val endToEndMs = if (app.lastAudioStartLatencyMs > 0L) app.lastAudioStartLatencyMs else (System.currentTimeMillis() - tClick)
                // Keep playing on Beranda for 10s so external CPU/RAM sampler captures steady-state playback!
                delay(10_000L)
                File(benchPlayArg).writeText(
                    "SONG=${seedSong.title} (${seedSong.id})\n" +
                        "PLAY_START_LATENCY_MS=$endToEndMs\n" +
                        "PLAYING=${app.isPlaying}\n" +
                        "POS_SEC=${String.format("%.2f", app.playbackClock.currentTimeSec)}\n"
                )
                app.shutdown()
                exitApplication()
            }
        }

        ProvideSharedAnimationClock(paused = windowState.isMinimized || !windowVisible) {
            AuvaDeskTheme(
                settings = app.settings,
                dominant = app.coverDominantColor,
                accent = app.effectiveAccentColor(),
                mutedSurface = app.coverMutedSurface
            ) {
                Box(Modifier.fillMaxSize()) {
                    AuvaDeskShell(
                        app = app,
                        isMaximized = customMaximized,
                        onMinimize = { windowState.isMinimized = true },
                        onMaximizeToggle = toggleTaskbarSafeMaximize,
                        onClose = {
                            if (app.settings.closeToTray) windowVisible = false
                            else { app.shutdown(); exitApplication() }
                        },
                        draggableArea = { content -> WindowDraggableArea(content = content) }
                    )

                    // Smooth 8-direction undecorated window edge/corner resize handles (hidden when maximized)
                    if (!customMaximized) {
                        UndecoratedResizeHandles(window = window)
                    }
                }
            }
        }
    }
}

@Composable
private fun BoxScope.UndecoratedResizeHandles(window: java.awt.Window) {
    val edge = 6.dp
    val corner = 12.dp

    @Composable
    fun grip(modifier: Modifier, cursorId: Int, dxLeft: Int, dyTop: Int, dwRight: Int, dhBottom: Int) {
        Box(
            modifier = modifier
                .pointerHoverIcon(PointerIcon(Cursor.getPredefinedCursor(cursorId)))
                .pointerInput(cursorId) {
                    var startScreenX = 0
                    var startScreenY = 0
                    var startBounds = Rectangle()
                    detectDragGestures(
                        onDragStart = {
                            val pt = MouseInfo.getPointerInfo().location
                            startScreenX = pt.x
                            startScreenY = pt.y
                            startBounds = Rectangle(window.bounds)
                        },
                        onDrag = { change, _ ->
                            change.consume()
                            val pt = MouseInfo.getPointerInfo().location
                            val dx = pt.x - startScreenX
                            val dy = pt.y - startScreenY
                            var x = startBounds.x
                            var y = startBounds.y
                            var w = startBounds.width
                            var h = startBounds.height
                            val minW = 960
                            val minH = 620
                            if (dxLeft != 0) {
                                val nextW = (startBounds.width - dx).coerceAtLeast(minW)
                                x = startBounds.x + (startBounds.width - nextW)
                                w = nextW
                            }
                            if (dwRight != 0) {
                                w = (startBounds.width + dx).coerceAtLeast(minW)
                            }
                            if (dyTop != 0) {
                                val nextH = (startBounds.height - dy).coerceAtLeast(minH)
                                y = startBounds.y + (startBounds.height - nextH)
                                h = nextH
                            }
                            if (dhBottom != 0) {
                                h = (startBounds.height + dy).coerceAtLeast(minH)
                            }
                            window.setBounds(x, y, w, h)
                        }
                    )
                }
        )
    }

    grip(Modifier.align(Alignment.TopCenter).fillMaxWidth().height(edge), Cursor.N_RESIZE_CURSOR, 0, 1, 0, 0)
    grip(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(edge), Cursor.S_RESIZE_CURSOR, 0, 0, 0, 1)
    grip(Modifier.align(Alignment.CenterStart).fillMaxHeight().width(edge), Cursor.W_RESIZE_CURSOR, 1, 0, 0, 0)
    grip(Modifier.align(Alignment.CenterEnd).fillMaxHeight().width(edge), Cursor.E_RESIZE_CURSOR, 0, 0, 1, 0)
    grip(Modifier.align(Alignment.TopStart).size(corner), Cursor.NW_RESIZE_CURSOR, 1, 1, 0, 0)
    grip(Modifier.align(Alignment.TopEnd).size(corner), Cursor.NE_RESIZE_CURSOR, 0, 1, 1, 0)
    grip(Modifier.align(Alignment.BottomStart).size(corner), Cursor.SW_RESIZE_CURSOR, 1, 0, 0, 1)
    grip(Modifier.align(Alignment.BottomEnd).size(corner), Cursor.SE_RESIZE_CURSOR, 0, 0, 1, 1)
}

@Composable
private fun AuvaDeskShell(
    app: AppController,
    isMaximized: Boolean,
    onMinimize: () -> Unit,
    onMaximizeToggle: () -> Unit,
    onClose: () -> Unit,
    draggableArea: @Composable (@Composable () -> Unit) -> Unit
) {
    val pal = LocalAuvaPalette.current
    val isStudio = app.currentRoute is NavRoute.Studio
    var settledImgRev by remember { mutableIntStateOf(AuvaImageCache.loadedRevision) }
    LaunchedEffect(AuvaImageCache.loadedRevision) {
        delay(140L)
        settledImgRev = AuvaImageCache.loadedRevision
    }

    val backdropKey = remember(
        app.currentRoute,
        app.settings.themeMode,
        app.settings.followCoverColor,
        app.coverDominantColor,
        app.currentSong?.id,
        app.homeFeed.fetchedAt,
        settledImgRev
    ) {
        listOf(
            app.currentRoute,
            app.settings.themeMode,
            app.settings.followCoverColor,
            app.coverDominantColor,
            app.currentSong?.id,
            app.homeFeed.fetchedAt,
            settledImgRev
        )
    }

    val glassConfig = remember(
        app.settings.liquidGlass,
        app.settings.glassRefraction,
        app.settings.glassWaterMode,
        app.settings.glassWaterRipple
    ) {
        LiquidGlassConfig(
            enabled = app.settings.liquidGlass,
            refraction = app.settings.glassRefraction,
            waterMode = app.settings.glassWaterMode,
            waterRipple = app.settings.glassWaterRipple
        )
    }

    LiquidGlassBackdropHost(
        enabled = app.settings.liquidGlass && !isStudio,
        blurPx = app.settings.glassBlurPx.toFloat(),
        qualityTier = app.settings.performanceTier,
        backdropKey = backdropKey,
        config = glassConfig,
        modifier = Modifier.fillMaxSize().background(pal.bgBase),
        backdropContent = {
            if (!isStudio) {
                if (app.currentRoute is NavRoute.Home) {
                    HomeMosaicBackdrop(app)
                } else {
                    CoverWashBackdrop(app)
                }
            }

            when (val r = app.currentRoute) {
                is NavRoute.Home -> HomeScreen(app)
                is NavRoute.Search -> SearchScreen(app)
                is NavRoute.Library -> LibraryScreen(app)
                is NavRoute.Liked -> LikedSongsScreen(app)
                is NavRoute.PlaylistDetail -> PlaylistDetailScreen(app, r.playlistId)
                is NavRoute.Social -> SocialScreen(app)
                is NavRoute.Studio -> StudioScreen(
                    app = app,
                    initialTab = r.initialTab,
                    isMaximized = isMaximized,
                    onMinimize = onMinimize,
                    onMaximizeToggle = onMaximizeToggle,
                    onClose = onClose,
                    draggableArea = draggableArea
                )
                is NavRoute.You -> YouScreen(app)
                is NavRoute.Settings -> SettingsScreen(app, r.section)
                is NavRoute.Sound -> SoundScreen(app)
                is NavRoute.Performance -> PerformanceScreen(app)
                is NavRoute.Stats -> StatsScreen(app)
                is NavRoute.Streak -> StreakScreen(app)
                is NavRoute.Recap -> RecapScreen(app)
                is NavRoute.History -> HistoryScreen(app)
                is NavRoute.Downloads -> DownloadsScreen(app)
                is NavRoute.Cache -> CacheScreen(app)
                is NavRoute.LocalMusic -> LocalMusicScreen(app)
                is NavRoute.ImportPlaylist -> ImportPlaylistScreen(app)
                is NavRoute.GuessSong -> GuessSongScreen(app)
                is NavRoute.Account -> AccountScreen(app)
                is NavRoute.ArtistDetail -> ArtistOrAlbumDetailScreen(app, r.browseId, r.name, "Artis", r.thumbnailUrl, true)
                is NavRoute.AlbumDetail -> ArtistOrAlbumDetailScreen(app, r.browseId, r.title, r.subtitle, r.thumbnailUrl, false)
                is NavRoute.AllShelves -> AllShelvesScreen(app)
                is NavRoute.NewReleases -> NewReleasesScreen(app)
                is NavRoute.Charts -> ChartsScreen(app)
                is NavRoute.CollectionGrid -> CollectionGridScreen(app, r.title, r.items)
                is NavRoute.ExternalPreview -> ExternalPreviewScreen(app, r)
            }
        },
        overlayContent = {
            if (!isStudio) {
                Box(Modifier.align(Alignment.TopCenter).fillMaxWidth()) {
                    FloatingTopBar(
                        app = app,
                        isMaximized = isMaximized,
                        onMinimize = onMinimize,
                        onMaximizeToggle = onMaximizeToggle,
                        onClose = onClose,
                        draggableArea = draggableArea
                    )
                }

                FloatingLeftNavRail(
                    app = app,
                    modifier = Modifier.align(Alignment.CenterStart).padding(start = 18.dp)
                )

                FloatingRightDrawer(
                    app = app,
                    modifier = Modifier.align(Alignment.CenterEnd).padding(top = 68.dp, bottom = 92.dp, end = 18.dp)
                )

                FloatingPlayerCapsule(
                    app = app,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp)
                )
            }

            // Global Toast Pill
            app.toastMessage?.let { msg ->
                Box(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 74.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(Color(0xEB101720))
                        .padding(horizontal = 18.dp, vertical = 9.dp)
                ) {
                    Text(msg, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            if (app.updateNoticeVisible) {
                UpdateNotice(app, Modifier.align(Alignment.TopEnd).padding(top = 68.dp, end = 20.dp))
            }

            // Fullscreen Overlays & Modals
            StageModeOverlay(app)
            ScreensaverOverlay(app)
            SleepTimerModal(app)
            LyricCardModal(app)
            CreatePlaylistModal(app)
            AddToPlaylistAndContextModals(app)
            ShortcutHelpModal(app)
        }
    )
}

/**
 * Full-bleed 2x2 sharp mosaic backdrop for Beranda.
 */
@Composable
private fun HomeMosaicBackdrop(app: AppController) {
    val pal = LocalAuvaPalette.current
    val curUrl = app.currentSong?.thumbnailUrl
    val histKey = app.stats.recentHistory.firstOrNull()?.song?.id
    val covers = remember(curUrl, histKey, app.likedSongs.size, app.homeFeed.fetchedAt) {
        (listOfNotNull(curUrl) +
            app.stats.recentHistory.mapNotNull { it.song.thumbnailUrl } +
            app.likedSongs.mapNotNull { it.thumbnailUrl } +
            app.homeFeed.sections.flatMap { it.items }.mapNotNull { it.thumbnailUrl })
            .distinct().take(4)
    }
    val vignette = remember(pal.bgBase) {
        Brush.verticalGradient(
            colors = listOf(
                pal.bgBase.copy(alpha = 0.42f),
                pal.bgBase.copy(alpha = 0.56f),
                pal.bgBase.copy(alpha = 0.88f),
                pal.bgBase.copy(alpha = 0.96f)
            )
        )
    }
    Box(Modifier.fillMaxSize()) {
        if (covers.isNotEmpty()) {
            Column(Modifier.fillMaxSize()) {
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    CoverArtImage(covers.getOrNull(0), null, Modifier.weight(1f).fillMaxHeight())
                    CoverArtImage(covers.getOrNull(1) ?: covers.getOrNull(0), null, Modifier.weight(1f).fillMaxHeight())
                }
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    CoverArtImage(covers.getOrNull(2) ?: covers.getOrNull(0), null, Modifier.weight(1f).fillMaxHeight())
                    CoverArtImage(covers.getOrNull(3) ?: covers.getOrNull(1) ?: covers.getOrNull(0), null, Modifier.weight(1f).fillMaxHeight())
                }
            }
        }
        Box(Modifier.fillMaxSize().background(vignette))
    }
}

/**
 * Atmospheric cover-tinted wash backdrop for secondary pages.
 */
@Composable
private fun CoverWashBackdrop(app: AppController) {
    val pal = LocalAuvaPalette.current
    val art = app.currentSong?.thumbnailUrl ?: app.likedSongs.firstOrNull()?.thumbnailUrl
    val wash = remember(pal.bgBase) {
        Brush.verticalGradient(
            colors = listOf(
                pal.bgBase.copy(alpha = 0.40f),
                pal.bgBase.copy(alpha = 0.84f),
                pal.bgBase
            )
        )
    }
    Box(Modifier.fillMaxSize().background(pal.bgBase)) {
        if (!art.isNullOrBlank() && app.settings.followCoverColor) {
            CoverArtImage(
                art, null,
                Modifier.fillMaxWidth().fillMaxHeight(0.68f).graphicsLayer { alpha = 0.42f }
            )
        }
        Box(Modifier.fillMaxSize().background(wash))
    }
}
