package com.auvadesk

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.window.WindowDraggableArea
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.*
import com.auvadesk.core.NavRoute
import com.auvadesk.core.RightDrawerTab
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.*
import com.auvadesk.ui.screens.*
import com.auvadesk.ui.shaders.LiquidGlassBackdropHost
import com.auvadesk.ui.theme.AuvaDeskTheme
import com.auvadesk.ui.theme.LocalAuvaPalette
import kotlinx.coroutines.delay
import java.io.File
import javax.imageio.ImageIO

fun main(args: Array<String>) {
    if ("--self-test" in args) {
        runSelfTest()
        return
    }
    runDesktopApp(args)
}

private fun runSelfTest() = kotlinx.coroutines.runBlocking {
    println("=== AUVADESK v3.0.0 NATIVE KOTLIN/SKIA SELF-TEST ===")
    var failed = 0
    fun check(name: String, ok: Boolean, detail: String = "") {
        println(if (ok) "[PASS] $name${if (detail.isNotEmpty()) " :: $detail" else ""}" else "[FAIL] $name${if (detail.isNotEmpty()) " :: $detail" else ""}")
        if (!ok) failed++
    }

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

    // 2. Verify lossless DB migration on a safe sandboxed copy of existing user DB
    val db = com.auvadesk.core.AuvaDatabase()
    db.init()
    val backupExists = File(db.dbFile.parentFile, "auvadesk.v2-backup.db").exists()
    val liked = db.getLikedSongs()
    val pls = db.getPlaylists()
    val stats = db.getStats()
    val settings = db.getSettings()
    check("SQLite DB Load & v2 Backup", db.dbFile.exists() && backupExists, "liked=${liked.size}, playlists=${pls.size}, plays=${stats.totalPlays}, streak=${stats.currentStreakDays}, theme=${settings.themeMode}")

    // 3. Verify YouTube Music Home, Search, Charts, New Releases & Anti-57s Opus Concentus Decode!
    val ytm = com.auvadesk.core.YouTubeMusicClient()
    val home = ytm.fetchHome("ID", "id")
    check("YouTube Music Home Feed", home.sections.isNotEmpty(), "${home.sections.size} sections")
    val search = ytm.search("kita lewati berdua", "songs", "ID", "id")
    check("YouTube Music Search", search.songs.isNotEmpty(), "top=${search.songs.firstOrNull()?.title} (${search.songs.firstOrNull()?.id})")

    val testSong = search.songs.firstOrNull()
    if (testSong != null) {
        val stream = ytm.resolveAudioStream(testSong.id, "clear", preferOpus = false)
        check("Anti-57s Stream Resolver", stream.url.isNotBlank(), "src=${stream.source}, mime=${stream.mimeType}, codec=${stream.codec}, len=${stream.contentLength}")
        if (stream.url.isNotBlank()) {
            var maxSec = 0.0
            var totalFrames = 0L
            if (stream.mimeType.contains("webm") || stream.codec.contains("opus", true)) {
                com.auvadesk.core.AudioDecoders.RangeChunkedInputStream(ytm.httpClient, stream.url, stream.userAgent, stream.contentLength).use { input ->
                    com.auvadesk.core.AudioDecoders.decodeWebmOpus(input, 0.0, { maxSec >= 75.0 }) { _, frames, t ->
                        totalFrames += frames; if (t > maxSec) maxSec = t
                    }
                }
            } else {
                val m4aFile = File(db.cacheDir, "${testSong.id}_selftest.m4a")
                com.auvadesk.core.AudioDecoders.RangeChunkedInputStream(ytm.httpClient, stream.url, stream.userAgent, stream.contentLength).use { input ->
                    m4aFile.outputStream().use { out -> input.copyTo(out) }
                }
                check("Full-Length M4A Download (Anti-57s EOF)", m4aFile.length() >= (stream.contentLength * 0.95).toLong().coerceAtLeast(1_500_000L), "${m4aFile.length()} / ${stream.contentLength} bytes")
                com.auvadesk.core.AudioDecoders.decodeMp4AacFile(m4aFile, 0.0, { maxSec >= 90.0 }) { _, frames, t ->
                    totalFrames += frames; if (t > maxSec) maxSec = t
                }
            }
            check("Anti-57s Full Decode >= 80s (Zero 57s Stall!)", maxSec >= 80.0 && totalFrames > 3_500_000L, String.format("decoded=%.2fs, frames=%d", maxSec, totalFrames))
        }
        val lyricsEngine = com.auvadesk.core.LyricsAndChordsEngine(ytm.httpClient, db)
        val lyr = lyricsEngine.fetchLyrics(testSong)
        check("Lyrics Engine Multi-Source", lyr != null, "source=${lyr?.source}, lines=${lyr?.synced?.size ?: 0}")
    }

    val charts = ytm.fetchCharts("ID", "id")
    check("Charts ID", charts.first.isNotEmpty(), "${charts.first.size} songs")
    val releases = ytm.fetchNewReleases(emptySet(), "ID", "id")
    check("New Releases", releases.isNotEmpty(), "${releases.size} items")

    // 4. Verify DJ Studio WAV Export
    val dj = com.auvadesk.core.DjStudioEngine(db)
    val wavOut = File(db.mixesDir, "selftest_mix.wav")
    val saved = dj.exportMixWav("SelfTest", listOf("Test Track"), 8, emptyList(), outFile = wavOut)
    check("Studio WAV Export", wavOut.exists() && wavOut.length() > 100_000L, "${wavOut.length()} bytes (${saved.name})")

    db.close()
    println("=== SELF-TEST COMPLETE: failed=$failed ===")
    if (failed > 0) kotlin.system.exitProcess(1)
}

private fun runDesktopApp(args: Array<String>) = application {
    val app = remember { AppController().apply { initialize() } }
    DisposableEffect(Unit) { onDispose { app.shutdown() } }

    var windowVisible by remember { mutableStateOf(true) }
    val windowState = rememberWindowState(
        size = DpSize(1360.dp, 820.dp),
        position = WindowPosition.Aligned(Alignment.Center)
    )

    // Optional automated screenshot capture mode (--capture-dir=<path>) for visual verification!
    val captureDirArg = args.firstOrNull { it.startsWith("--capture-dir=") }?.substringAfter("=")

    // System Tray when closeToTray is enabled
    if (app.settings.closeToTray && !windowVisible) {
        Tray(
            icon = androidx.compose.ui.graphics.painter.ColorPainter(Color(0xFFD97736)),
            tooltip = "AuvaDesk v3.0.0",
            onAction = { windowVisible = true },
            menu = {
                Item("Buka AuvaDesk") { windowVisible = true }
                Item(if (app.isPlaying) "Jeda" else "Putar") { app.togglePlayPause() }
                Item("Berikutnya") { app.playNext() }
                Separator()
                Item("Keluar") { app.shutdown(); exitApplication() }
            }
        )
    }

    // Native Floating Always-On-Top Windows
    DynamicIslandDesktopWindow(app = app, onRestoreMain = { windowVisible = true })
    MiniPlayerDesktopWindow(app = app, onRestoreMain = { windowVisible = true })

    if (windowVisible) {
        Window(
            onCloseRequest = {
                if (app.settings.closeToTray) {
                    windowVisible = false
                } else {
                    app.shutdown()
                    exitApplication()
                }
            },
            state = windowState,
            undecorated = true,
            title = "AuvaDesk",
            onPreviewKeyEvent = { ev ->
                if (ev.type == KeyEventType.KeyDown) {
                    when {
                        ev.isCtrlPressed && ev.key == Key.K -> { app.navigate(NavRoute.Search); true }
                        ev.key == Key.Escape -> {
                            when {
                                app.screensaverOpen -> { app.screensaverOpen = false; true }
                                app.stageModeOpen -> { app.stageModeOpen = false; true }
                                app.rightDrawerTab != RightDrawerTab.CLOSED -> { app.rightDrawerTab = RightDrawerTab.CLOSED; true }
                                else -> false
                            }
                        }
                        ev.key == Key.P && !ev.isCtrlPressed && app.currentRoute !is NavRoute.Search && app.currentRoute !is NavRoute.Social -> {
                            app.stageModeOpen = !app.stageModeOpen; true
                        }
                        else -> false
                    }
                } else false
            }
        ) {
            // Optional live UI capture harness for automated multi-screen visual verification
            if (captureDirArg != null) {
                LaunchedEffect(Unit) {
                    val outDir = File(captureDirArg).apply { mkdirs() }
                    delay(2400L)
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
                        "10_semua_rak" to { app.navigate(NavRoute.AllShelves) }
                    )
                    val robot = java.awt.Robot()
                    for ((name, action) in routesToCapture) {
                        action()
                        delay(850L)
                        runCatching {
                            val loc = window.locationOnScreen
                            val rect = java.awt.Rectangle(loc.x, loc.y, window.width.coerceAtLeast(100), window.height.coerceAtLeast(100))
                            val img = robot.createScreenCapture(rect)
                            ImageIO.write(img, "png", File(outDir, "$name.png"))
                        }
                    }
                    app.shutdown()
                    exitApplication()
                }
            }

            AuvaDeskTheme(
                settings = app.settings,
                dominant = app.coverDominantColor,
                accent = app.effectiveAccentColor(),
                mutedSurface = app.coverMutedSurface
            ) {
                AuvaDeskShell(
                    app = app,
                    onMinimize = { windowState.isMinimized = true },
                    onMaximizeToggle = {
                        windowState.placement = if (windowState.placement == WindowPlacement.Maximized) {
                            WindowPlacement.Floating
                        } else {
                            WindowPlacement.Maximized
                        }
                    },
                    onClose = {
                        if (app.settings.closeToTray) windowVisible = false
                        else { app.shutdown(); exitApplication() }
                    },
                    draggableArea = { content -> WindowDraggableArea(content = content) }
                )
            }
        }
    }
}

@Composable
private fun AuvaDeskShell(
    app: AppController,
    onMinimize: () -> Unit,
    onMaximizeToggle: () -> Unit,
    onClose: () -> Unit,
    draggableArea: @Composable (@Composable () -> Unit) -> Unit
) {
    val pal = LocalAuvaPalette.current
    val isStudio = app.currentRoute is NavRoute.Studio

    LiquidGlassBackdropHost(
        enabled = app.settings.liquidGlass,
        blurPx = app.settings.glassBlurPx.toFloat(),
        qualityTier = app.settings.performanceTier,
        modifier = Modifier.fillMaxSize().background(pal.bgBase),
        backdropContent = {
            if (!isStudio) {
                // Full-bleed atmospheric backdrop: sharp 2x2 mosaic on Beranda (ref_01_beranda.png), soft cover wash elsewhere!
                if (app.currentRoute is NavRoute.Home) {
                    HomeMosaicBackdrop(app)
                } else {
                    CoverWashBackdrop(app)
                }
            }

            // Active Route Screen
            when (val r = app.currentRoute) {
                is NavRoute.Home -> HomeScreen(app)
                is NavRoute.Search -> SearchScreen(app)
                is NavRoute.Library -> LibraryScreen(app)
                is NavRoute.Liked -> LikedSongsScreen(app)
                is NavRoute.PlaylistDetail -> PlaylistDetailScreen(app, r.playlistId)
                is NavRoute.Social -> SocialScreen(app)
                is NavRoute.Studio -> StudioScreen(app, r.initialTab)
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
                // Draggable Top Bar
                Box(Modifier.align(Alignment.TopCenter).fillMaxWidth()) {
                    draggableArea {
                        FloatingTopBar(app, onMinimize, onMaximizeToggle, onClose)
                    }
                }

                // Floating Left Liquid Glass Pill Rail (centered vertically on left!)
                FloatingLeftNavRail(
                    app = app,
                    modifier = Modifier.align(Alignment.CenterStart).padding(start = 18.dp)
                )

                // Floating Right Translucent Liquid Glass Drawer (Lirik/Antrean/Chord/Versi)
                FloatingRightDrawer(
                    app = app,
                    modifier = Modifier.align(Alignment.CenterEnd).padding(top = 68.dp, bottom = 92.dp, end = 18.dp)
                )

                // Floating Bottom-Center Liquid Glass Player Capsule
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
                        .background(Color(0xE8121820))
                        .padding(horizontal = 18.dp, vertical = 9.dp)
                ) {
                    Text(msg, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            // Fullscreen Overlays & Modals
            StageModeOverlay(app)
            ScreensaverOverlay(app)
            SleepTimerModal(app)
            LyricCardModal(app)
            CreatePlaylistModal(app)
            AddToPlaylistAndContextModals(app)
        }
    )
}

/**
 * Full-bleed 2x2 sharp mosaic backdrop for Beranda matching ref_01_beranda.png!
 */
@Composable
private fun HomeMosaicBackdrop(app: AppController) {
    val pal = LocalAuvaPalette.current
    val covers = remember(app.likedSongs, app.stats.recentHistory, app.homeFeed, app.currentSong) {
        (listOfNotNull(app.currentSong?.thumbnailUrl) +
            app.stats.recentHistory.mapNotNull { it.song.thumbnailUrl } +
            app.likedSongs.mapNotNull { it.thumbnailUrl } +
            app.homeFeed.sections.flatMap { it.items }.mapNotNull { it.thumbnailUrl })
            .distinct().take(4)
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
        // Subtle editorial dark vignette so giant white greeting pops crisply while mosaic remains rich & sharp!
        Box(
            Modifier.fillMaxSize().background(
                Brush.verticalGradient(
                    colors = listOf(
                        pal.bgBase.copy(alpha = 0.42f),
                        pal.bgBase.copy(alpha = 0.56f),
                        pal.bgBase.copy(alpha = 0.88f),
                        pal.bgBase.copy(alpha = 0.96f)
                    )
                )
            )
        )
    }
}

/**
 * Atmospheric cover-tinted wash backdrop for Kamu, Suara, Pustaka, Cari, Pengaturan!
 */
@Composable
private fun CoverWashBackdrop(app: AppController) {
    val pal = LocalAuvaPalette.current
    val art = app.currentSong?.thumbnailUrl ?: app.likedSongs.firstOrNull()?.thumbnailUrl
    Box(Modifier.fillMaxSize().background(pal.bgBase)) {
        if (!art.isNullOrBlank() && app.settings.followCoverColor) {
            CoverArtImage(
                art, null,
                Modifier.fillMaxWidth().fillMaxHeight(0.68f).graphicsLayer { alpha = 0.42f }
            )
        }
        Box(
            Modifier.fillMaxSize().background(
                Brush.verticalGradient(
                    colors = listOf(
                        pal.bgBase.copy(alpha = 0.40f),
                        pal.bgBase.copy(alpha = 0.84f),
                        pal.bgBase
                    )
                )
            )
        )
    }
}
