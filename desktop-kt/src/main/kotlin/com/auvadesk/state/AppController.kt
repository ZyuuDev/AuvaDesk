package com.auvadesk.state

import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
import com.auvadesk.core.*
import kotlinx.coroutines.*
import kotlinx.coroutines.swing.Swing
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Isolated high-frequency playback clock so ticking currentTimeSec only recomposes leaf progress/lyric/chord widgets,
 * never the entire app shell, player capsule, studio screen, or stage overlay!
 */
@Stable
class PlaybackClockState {
    var currentTimeSec by mutableDoubleStateOf(0.0)
    var durationSec by mutableDoubleStateOf(0.0)
}

/**
 * Central reactive application state controller wiring DB, YouTube Music, AudioEngine,
 * DjStudioEngine, LyricsAndChordsEngine, ChromeOAuth, LiveRoom, ImporterExporter & Win32Native.
 * All Compose state mutations happen safely on Dispatchers.Swing; all heavy DB/network I/O runs on Dispatchers.IO.
 */
class AppController {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Swing)

    val db = AuvaDatabase()
    val ytm = YouTubeMusicClient()
    val audio = AudioEngine(ytm, db)
    val dj = DjStudioEngine(db)
    val lyricsEngine = LyricsAndChordsEngine(ytm.httpClient, db)
    val oauth = ChromeOAuthClient(ytm.httpClient)
    val liveRoom = LiveRoomManager(ytm.httpClient)
    val io = ImporterExporter(db, ytm, ytm.httpClient)
    private val updater = WindowsUpdater(ytm.httpClient, PublishConfigManager.getAppDataDir().resolve("updates"))

    val playbackClock = PlaybackClockState()

    // ---- Text Input Focus Guard (prevents global single-key shortcuts while typing!) ----
    var focusedTextInputs by mutableIntStateOf(0)
    val isTextInputFocused: Boolean get() = focusedTextInputs > 0

    // ---- Navigation ----
    var currentRoute by mutableStateOf<NavRoute>(NavRoute.Home)
    val routeHistory = mutableStateListOf<NavRoute>()
    var rightDrawerTab by mutableStateOf(RightDrawerTab.CLOSED)

    // ---- Global Overlays & Modals ----
    var stageModeOpen by mutableStateOf(false)
    var screensaverOpen by mutableStateOf(false)
    var sleepTimerModalOpen by mutableStateOf(false)
    var lyricCardModalOpen by mutableStateOf(false)
    var lyricCardInitialLines by mutableStateOf<List<String>>(emptyList())
    var createPlaylistModalOpen by mutableStateOf(false)
    var addToPlaylistSong by mutableStateOf<Song?>(null)
    var contextMenuSong by mutableStateOf<Song?>(null)
    var shortcutModalOpen by mutableStateOf(false)
    var toastMessage by mutableStateOf<String?>(null)
    var tebakRoundActive by mutableStateOf(false)

    // ---- Settings & Dynamic Cover Theme ----
    var settings by mutableStateOf(AppSettings())
    var coverDominantColor by mutableStateOf(Color(0xFF0A2426))
    var coverAccentColor by mutableStateOf(Color(0xFF3E90A8))
    var coverMutedSurface by mutableStateOf(Color(0xFF0B2023))

    // ---- Playback State ----
    val queue = mutableStateListOf<Song>()
    var queueIndex by mutableStateOf(-1)
    val currentSong: Song? get() = queue.getOrNull(queueIndex)
    var isPlaying by mutableStateOf(false)
    var isLoadingAudio by mutableStateOf(false)
    var audioError by mutableStateOf<String?>(null)
    var volume by mutableStateOf(0.85f)
    var muted by mutableStateOf(false)
    var shuffle by mutableStateOf(false)
    var repeatMode by mutableStateOf(RepeatMode.OFF)
    var lastAudioStartLatencyMs by mutableLongStateOf(0L)

    // Convenience accessors delegating to isolated PlaybackClockState
    var currentTimeSec: Double
        get() = playbackClock.currentTimeSec
        set(value) { playbackClock.currentTimeSec = value }
    var durationSec: Double
        get() = playbackClock.durationSec
        set(value) { playbackClock.durationSec = value }

    // ---- Library, Feed, Lyrics, Chords, Stats ----
    var homeFeed by mutableStateOf(HomeFeed())
    var homeLoading by mutableStateOf(false)
    var likedSongs by mutableStateOf<List<Song>>(emptyList())
    var likedIds by mutableStateOf<Set<String>>(emptySet())
    var playlists by mutableStateOf<List<Playlist>>(emptyList())
    var localSongs by mutableStateOf<List<Song>>(emptyList())
    var downloads by mutableStateOf<List<DownloadItem>>(emptyList())
    var cachedSongs by mutableStateOf<List<CachedSongItem>>(emptyList())
    var recentSearches by mutableStateOf<List<String>>(emptyList())
    var stats by mutableStateOf(StatsSnapshot())
    var tebakScores by mutableStateOf<List<TebakScoreEntry>>(emptyList())
    var savedMixes by mutableStateOf<List<SavedMixItem>>(emptyList())

    var currentLyrics by mutableStateOf<LyricsRecord?>(null)
    var lyricsLoading by mutableStateOf(false)
    var currentChords by mutableStateOf<ChordAnalysisResult?>(null)
    var songVersions by mutableStateOf<List<Song>>(emptyList())
    var songVersionsLoading by mutableStateOf(false)

    // ---- Sleep Timer & Account & LiveRoom & Updater ----
    var sleepTimerEndMs by mutableStateOf<Long?>(null)
    var sleepAfterCurrentSong by mutableStateOf(false)
    var accountInfo by mutableStateOf(AccountInfo())
    var liveRoomState by mutableStateOf(LiveRoomState())
    var updateState by mutableStateOf(UpdateState())
        private set
    var updateNoticeVisible by mutableStateOf(false)
        private set
    var exitForUpdate by mutableStateOf(false)
        private set
    private var availableUpdate: WindowsUpdate? = null
    private var updateJob: Job? = null
    var dynamicIslandVisible by mutableStateOf(false)
    var miniPlayerVisible by mutableStateOf(false)

    // ---- Internal Tracking & Jobs ----
    private val playLock = Any()
    private var playSessionSongId: String? = null
    private var playSessionEventId: Long? = null
    private var playSessionStartMs: Long = 0L
    private var playAccumulatedMs: Long = 0L
    private var lastTickMs: Long = System.currentTimeMillis()
    private val shufflePlayedIndices = HashSet<Int>()
    private val playHistoryStack = ArrayDeque<Int>()

    private var toastJob: Job? = null
    private var settingsSaveJob: Job? = null
    private var queueSaveJob: Job? = null
    private var lyricsFetchJob: Job? = null
    private var versionsFetchJob: Job? = null
    private var autoplayJob: Job? = null
    private var sleepFadeJob: Job? = null

    fun initialize() {
        db.init()
        val loadedSettings = db.getSettings()
        settings = loadedSettings
        applySettingsToEngine(loadedSettings)
        accountInfo = oauth.getAccountInfo()

        currentRoute = when (loadedSettings.startupPage) {
            "search" -> NavRoute.Search
            "library" -> NavRoute.Library
            "social" -> NavRoute.Social
            else -> NavRoute.Home
        }

        // Load core library lists asynchronously so window renders immediately!
        refreshLibraryFromDb()

        // Restore persisted queue safely (including v2 queue_state fallback)
        if (loadedSettings.restoreQueue) {
            db.loadPersistedQueue()?.let { pq ->
                if (pq.queue.isNotEmpty()) {
                    queue.clear()
                    queue.addAll(pq.queue)
                    queueIndex = pq.queueIndex.coerceIn(0, pq.queue.lastIndex)
                    currentTimeSec = pq.currentTimeSec
                    durationSec = (currentSong?.durationSec ?: 0).toDouble()
                    shuffle = pq.shuffle
                    repeatMode = when (pq.repeat) {
                        "all" -> RepeatMode.ALL
                        "one" -> RepeatMode.ONE
                        else -> RepeatMode.OFF
                    }
                    currentSong?.let { loadTrackAuxiliaryData(it) }
                }
            }
        }

        // Wire audio callbacks safely onto Swing EDT (zero snapshot thread races!)
        audio.onPosition = { cur, dur ->
            uiScope.launch {
                playbackClock.currentTimeSec = cur
                if (dur > 0.0) playbackClock.durationSec = dur
            }
            liveRoom.syncPlayback(currentSong, isPlaying, cur)
        }
        audio.onFirstAudioReady = { latMs ->
            uiScope.launch { lastAudioStartLatencyMs = latMs }
        }
        audio.onStateChanged = { playing, loading, err ->
            uiScope.launch {
                isPlaying = playing
                isLoadingAudio = loading
                audioError = err
                if (err != null) showToast(err)
            }
        }
        audio.onTrackEnded = {
            uiScope.launch {
                flushPlaySessionAsync()
                if (sleepAfterCurrentSong) {
                    sleepAfterCurrentSong = false
                    audio.stop()
                    showToast("Timer tidur: berhenti setelah lagu selesai")
                } else {
                    playNext(autoAdvance = true)
                }
            }
        }

        liveRoom.onStateUpdated = { st ->
            uiScope.launch { liveRoomState = st }
        }
        liveRoom.onHostShouldSkip = {
            uiScope.launch { playNext(autoAdvance = false) }
        }
        liveRoom.onGuestRemotePlayback = { remoteSong, remotePlaying, remotePos ->
            uiScope.launch {
                if (remoteSong != null && currentSong?.id != remoteSong.id) {
                    playSong(remoteSong, startAtSec = remotePos)
                    if (!remotePlaying) audio.pause()
                } else if (remoteSong != null) {
                    if (remotePlaying && !isPlaying) audio.resume()
                    else if (!remotePlaying && isPlaying) audio.pause()
                    if (kotlin.math.abs(currentTimeSec - remotePos) > 3.5) {
                        seekTo(remotePos)
                    }
                }
            }
        }

        loadHomeFeed()
        startTicker()
        if (loadedSettings.autoCheckUpdates) checkForUpdate()
    }

    fun checkForUpdate() = runUpdateAction("checking") {
        availableUpdate = null
        updateState = updateState.copy(latestVersion = null, progressPct = 0)
        val update = updater.check(updateState.currentVersion)
        availableUpdate = update
        updateState = updateState.copy(
            status = if (update == null) "not-available" else "available",
            latestVersion = update?.version,
            progressPct = 0
        )
        updateNoticeVisible = update != null
    }

    fun dismissUpdateNotice() {
        updateNoticeVisible = false
    }

    fun downloadUpdate() {
        val update = availableUpdate ?: return
        runUpdateAction("downloading") {
            updateState = updateState.copy(progressPct = 0)
            updater.download(update) { progress ->
                withContext(Dispatchers.Swing) { updateState = updateState.copy(progressPct = progress) }
            }
            updateState = updateState.copy(status = "downloaded")
        }
    }

    fun installUpdate() {
        val update = availableUpdate ?: return
        if (updateState.status != "downloaded") return
        runUpdateAction("installing") {
            updater.startInstaller(update)
            exitForUpdate = true
        }
    }

    private fun runUpdateAction(status: String, action: suspend () -> Unit) {
        if (updateJob?.isActive == true || updateState.status == "installing") return
        updateState = updateState.copy(status = status, error = null)
        updateJob = uiScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                updateState = updateState.copy(status = "error", error = error.message ?: "Pembaruan gagal.")
            }
        }
    }

    private fun applySettingsToEngine(s: AppSettings) {
        audio.eqConfig = s.eq
        audio.qualityTier = s.audioQuality
        audio.selectedDeviceId = s.audioOutputDeviceId
        audio.cacheMaxMb = s.cacheMb
        dynamicIslandVisible = s.islandConfig.enabled
        miniPlayerVisible = s.miniPlayerConfig.enabled
        if (!s.followCoverColor) {
            coverDominantColor = Color(0xFF0A2426)
            coverAccentColor = Color(0xFF3E90A8)
            coverMutedSurface = Color(0xFF0B2023)
        }
    }

    fun reloadSettingsFromDb() {
        val fresh = db.getSettings()
        settings = fresh
        applySettingsToEngine(fresh)
    }

    fun shutdown() {
        flushPlaySessionBlocking()
        settingsSaveJob?.cancel()
        queueSaveJob?.cancel()
        runCatching { db.saveSettings(settings) }
        runCatching {
            db.savePersistedQueue(
                PersistedQueueState(
                    queue = queue.toList(),
                    queueIndex = queueIndex,
                    currentTimeSec = currentTimeSec,
                    shuffle = shuffle,
                    repeat = when (repeatMode) {
                        RepeatMode.ALL -> "all"
                        RepeatMode.ONE -> "one"
                        RepeatMode.OFF -> "off"
                    }
                )
            )
        }
        audio.stop()
        dj.shutdown()
        liveRoom.shutdown()
        oauth.cancelPending()
        ytm.shutdown()
        db.close()
        scope.cancel()
        uiScope.cancel()
    }

    private fun startTicker() {
        scope.launch {
            var secCounter = 0
            while (isActive) {
                delay(1000L)
                secCounter++
                val now = System.currentTimeMillis()
                val dt = (now - lastTickMs).coerceIn(0L, 5000L)
                lastTickMs = now

                val activeSong = currentSong
                if (isPlaying && activeSong != null) {
                    var shouldCheckpoint = false
                    synchronized(playLock) {
                        if (playSessionSongId != activeSong.id) {
                            playSessionSongId = activeSong.id
                            playSessionEventId = null
                            playSessionStartMs = now
                            playAccumulatedMs = 0L
                        }
                        playAccumulatedMs += dt
                        if (playAccumulatedMs >= 30_000L && (playAccumulatedMs % 30_000L) < 1200L) {
                            shouldCheckpoint = true
                        }
                    }
                    if (shouldCheckpoint) {
                        flushPlaySessionAsync()
                    }
                }

                // Check Sleep Timer (with smooth volume fade-out if mode is "fade" or "finish_fading"!)
                val endMs = sleepTimerEndMs
                if (endMs != null) {
                    val remainingMs = endMs - now
                    if (settings.sleepStopMode == "fade" && remainingMs in 1L..5000L && isPlaying) {
                        audio.fadeMultiplier = (remainingMs / 5000f).coerceIn(0.05f, 1f)
                    }
                    if (remainingMs <= 0L) {
                        withContext(Dispatchers.Swing) { sleepTimerEndMs = null }
                        when (settings.sleepStopMode) {
                            "finish", "finish_fading" -> {
                                withContext(Dispatchers.Swing) {
                                    sleepAfterCurrentSong = true
                                    showToast("Timer tidur: berhenti setelah lagu ini")
                                }
                            }
                            "fade" -> {
                                startSleepFadeOut("Timer tidur selesai")
                            }
                            else -> {
                                audio.fadeMultiplier = 1f
                                audio.pause()
                                withContext(Dispatchers.Swing) { showToast("Timer tidur selesai") }
                            }
                        }
                    }
                }

                // Check Bedtime schedule (once every 15s)
                if (secCounter % 15 == 0) {
                    val bt = settings.bedtime
                    if (bt.enabled && isPlaying) {
                        val todayStr = LocalDate.now().toString()
                        if (bt.skippedDate != todayStr) {
                            val dow = LocalDate.now().dayOfWeek.value % 7
                            val nowHHMM = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
                            if (dow in bt.days && nowHHMM == bt.timeHHMM) {
                                withContext(Dispatchers.Swing) {
                                    updateSettings { it.copy(bedtime = it.bedtime.copy(skippedDate = todayStr)) }
                                }
                                when (bt.stopMode) {
                                    "finish", "finish_fading" -> withContext(Dispatchers.Swing) {
                                        sleepAfterCurrentSong = true
                                        showToast("Jam tidur (${bt.timeHHMM}): berhenti setelah lagu ini")
                                    }
                                    "fade" -> startSleepFadeOut("Jam tidur (${bt.timeHHMM}): pemutaran dijeda")
                                    else -> {
                                        audio.pause()
                                        withContext(Dispatchers.Swing) { showToast("Jam tidur (${bt.timeHHMM}): pemutaran dijeda") }
                                    }
                                }
                            }
                        }
                    }
                }

                // Check Idle Screensaver ("Layar Santai") every 5s
                if (secCounter % 5 == 0) {
                    val idleMin = settings.idleScreensaverMin
                    if (idleMin > 0 && isPlaying && !screensaverOpen && !stageModeOpen) {
                        val idleMs = Win32Native.getIdleDurationMs()
                        if (idleMs >= idleMin * 60_000L) {
                            withContext(Dispatchers.Swing) { screensaverOpen = true }
                        }
                    }
                }

                // Check Auto Battery Saver (<20%) every 30s (eliminates 1Hz JNA Structure churn)
                if (secCounter % 30 == 0 && settings.autoBatterySaver) {
                    val pwr = Win32Native.getPowerInfo()
                    if (pwr.onBattery && pwr.batteryPercent in 1..20 && settings.performanceTier == "clear") {
                        withContext(Dispatchers.Swing) {
                            updateSettings { it.copy(performanceTier = "saver") }
                            showToast("Baterai rendah (${pwr.batteryPercent}%): Performa Hemat aktif")
                        }
                    }
                }
            }
        }
    }

    private fun startSleepFadeOut(toastMsg: String) {
        sleepFadeJob?.cancel()
        sleepFadeJob = scope.launch {
            for (step in 20 downTo 0) {
                audio.fadeMultiplier = step / 20f
                delay(150L)
            }
            audio.pause()
            audio.fadeMultiplier = 1.0f
            withContext(Dispatchers.Swing) { showToast(toastMsg) }
        }
    }

    private fun flushPlaySessionAsync() {
        val song = currentSong ?: return
        if (!settings.saveHistory) return
        val (evId, accMs, startMs) = synchronized(playLock) {
            if (playSessionSongId != song.id || playAccumulatedMs < 4000L) return
            Triple(playSessionEventId, playAccumulatedMs, playSessionStartMs)
        }
        scope.launch {
            val savedId = runCatching { db.upsertPlaySession(evId, song, accMs, startMs) }.getOrNull()
            synchronized(playLock) {
                if (playSessionSongId == song.id && savedId != null) playSessionEventId = savedId
            }
            val freshStats = runCatching { db.getStats() }.getOrNull()
            if (freshStats != null) {
                withContext(Dispatchers.Swing) { stats = freshStats }
            }
        }
    }

    private fun flushPlaySessionBlocking() {
        val song = currentSong ?: return
        if (!settings.saveHistory) return
        val (evId, accMs, startMs) = synchronized(playLock) {
            if (playSessionSongId != song.id || playAccumulatedMs < 4000L) return
            Triple(playSessionEventId, playAccumulatedMs, playSessionStartMs)
        }
        runCatching { db.upsertPlaySession(evId, song, accMs, startMs) }
    }

    fun refreshLibraryFromDb() {
        scope.launch {
            val likes = db.getLikedSongs()
            val likeIds = db.getLikedSongIds()
            val pls = db.getPlaylists()
            val local = db.getLocalSongs()
            val dls = db.getDownloads()
            val cached = db.getCachedSongs()
            val searches = db.getRecentSearches()
            val snap = db.getStats()
            val scores = db.getTebakScores()
            val mixes = db.getSavedMixes()
            withContext(Dispatchers.Swing) {
                likedSongs = likes
                likedIds = likeIds
                playlists = pls
                localSongs = local
                downloads = dls
                cachedSongs = cached
                recentSearches = searches
                stats = snap
                tebakScores = scores
                savedMixes = mixes
            }
        }
    }

    fun loadHomeFeed(force: Boolean = false) {
        if (homeLoading && !force) return
        homeLoading = true
        scope.launch {
            val feed = ytm.fetchHome(settings.contentCountry, settings.language)
            withContext(Dispatchers.Swing) {
                homeFeed = feed
                homeLoading = false
            }
        }
    }

    fun navigate(route: NavRoute) {
        if (currentRoute != route) {
            routeHistory.add(currentRoute)
            if (routeHistory.size > 30) routeHistory.removeFirst()
            currentRoute = route
        }
    }

    fun navigateBack(): Boolean {
        if (routeHistory.isEmpty()) return false
        currentRoute = routeHistory.removeLast()
        return true
    }

    fun showToast(msg: String) {
        toastMessage = msg
        toastJob?.cancel()
        toastJob = uiScope.launch {
            delay(3200L)
            if (toastMessage == msg) toastMessage = null
        }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val next = transform(settings)
        settings = next
        applySettingsToEngine(next)
        // Debounced async SQLite commit so dragging sliders stays silky-smooth at 60fps!
        settingsSaveJob?.cancel()
        settingsSaveJob = scope.launch {
            delay(250L)
            runCatching { db.saveSettings(next) }
        }
    }

    fun setVolumeLevel(v: Float) {
        val clamped = v.coerceIn(0f, 1f)
        volume = clamped
        audio.volume = clamped
        if (clamped > 0f && muted) {
            muted = false
            audio.muted = false
        }
    }

    fun toggleMute() {
        muted = !muted
        audio.muted = muted
    }

    // ---- Playback Controls ----

    fun playSong(song: Song, contextQueue: List<Song>? = null, startIndex: Int = -1, startAtSec: Double = 0.0) {
        if (settings.hideExplicit && song.explicit) {
            showToast("Lagu eksplisit disembunyikan (ubah di Pengaturan -> Konten)")
            return
        }
        flushPlaySessionAsync()
        sleepAfterCurrentSong = false
        scope.launch { runCatching { db.upsertSong(song) } }
        if (contextQueue != null && contextQueue.isNotEmpty()) {
            val filtered = if (settings.hideExplicit) contextQueue.filterNot { it.explicit }.ifEmpty { contextQueue } else contextQueue
            val dedup = if (settings.queueUnique) filtered.distinctBy { it.id } else filtered
            queue.clear()
            queue.addAll(dedup)
            queueIndex = if (!settings.queueUnique && startIndex in dedup.indices && dedup[startIndex].id == song.id) {
                startIndex
            } else {
                dedup.indexOfFirst { it.id == song.id }.coerceAtLeast(0)
            }
            shufflePlayedIndices.clear()
        } else {
            val existingIdx = queue.indexOfFirst { it.id == song.id }
            if (existingIdx >= 0) {
                queueIndex = existingIdx
            } else {
                queue.add(song)
                queueIndex = queue.lastIndex
            }
        }
        startPlaybackAtCurrentIndex(startAtSec)
    }

    fun playQueue(songs: List<Song>, startIndex: Int = 0, shuffled: Boolean = false) {
        if (songs.isEmpty()) return
        flushPlaySessionAsync()
        sleepAfterCurrentSong = false
        val filtered = if (settings.hideExplicit) songs.filterNot { it.explicit }.ifEmpty { songs } else songs
        val base = if (settings.queueUnique) filtered.distinctBy { it.id } else filtered
        val targetStart = base.getOrNull(startIndex.coerceIn(0, base.lastIndex))
        val list = if (shuffled) {
            val rest = if (targetStart != null && startIndex > 0) base.filterNot { it.id == targetStart.id } else base
            val shuf = if (settings.smartShuffle) smartShuffleList(rest) else rest.shuffled()
            if (targetStart != null && startIndex > 0) listOf(targetStart) + shuf else shuf
        } else base
        queue.clear()
        queue.addAll(list)
        queueIndex = if (shuffled) 0 else startIndex.coerceIn(0, list.lastIndex)
        shuffle = shuffled
        shufflePlayedIndices.clear()
        playHistoryStack.clear()
        startPlaybackAtCurrentIndex(0.0)
    }

    private fun smartShuffleList(songs: List<Song>): List<Song> {
        val pool = songs.shuffled().toMutableList()
        val out = mutableListOf<Song>()
        while (pool.isNotEmpty()) {
            val lastArtist = out.lastOrNull()?.artistNames
            val pickIdx = pool.indexOfFirst { it.artistNames != lastArtist }.takeIf { it >= 0 } ?: 0
            out.add(pool.removeAt(pickIdx))
        }
        return out
    }

    fun addToQueueNext(song: Song) {
        if (settings.queueLocked) { showToast("Antrean terkunci"); return }
        scope.launch { runCatching { db.upsertSong(song) } }
        if (settings.queueUnique) {
            val existingIdx = queue.indexOfFirst { it.id == song.id }
            if (existingIdx >= 0 && existingIdx != queueIndex) {
                queue.removeAt(existingIdx)
                if (existingIdx < queueIndex) queueIndex--
            }
        }
        val insertAt = (queueIndex + 1).coerceIn(0, queue.size)
        queue.add(insertAt, song)
        persistQueueNow()
        showToast("Diputar setelah ini: ${song.title}")
    }

    fun addToQueueEnd(song: Song, silent: Boolean = false) {
        if (settings.queueLocked) { if (!silent) showToast("Antrean terkunci"); return }
        scope.launch { runCatching { db.upsertSong(song) } }
        if (!settings.queueUnique || queue.none { it.id == song.id }) {
            queue.add(song)
            persistQueueNow()
        }
        if (!silent) showToast("Ditambahkan ke antrean: ${song.title}")
    }

    fun addBatchToQueueEnd(songs: List<Song>) {
        if (settings.queueLocked) { showToast("Antrean terkunci"); return }
        var added = 0
        songs.forEach { song ->
            if (!settings.queueUnique || queue.none { it.id == song.id }) {
                queue.add(song)
                added++
            }
        }
        scope.launch { songs.forEach { runCatching { db.upsertSong(it) } } }
        persistQueueNow()
        showToast("$added lagu ditambahkan ke antrean")
    }

    fun moveQueueItem(fromIdx: Int, toIdx: Int) {
        if (settings.queueLocked) { showToast("Antrean terkunci"); return }
        if (fromIdx !in queue.indices || toIdx !in queue.indices || fromIdx == toIdx) return
        val item = queue.removeAt(fromIdx)
        queue.add(toIdx, item)
        queueIndex = when {
            queueIndex == fromIdx -> toIdx
            fromIdx < queueIndex && toIdx >= queueIndex -> queueIndex - 1
            fromIdx > queueIndex && toIdx <= queueIndex -> queueIndex + 1
            else -> queueIndex
        }
        persistQueueNow()
    }

    fun removeFromQueue(idx: Int) {
        if (settings.queueLocked) { showToast("Antrean terkunci"); return }
        if (idx !in queue.indices) return
        queue.removeAt(idx)
        if (idx < queueIndex) queueIndex--
        else if (idx == queueIndex) {
            if (queue.isEmpty()) {
                queueIndex = -1
                audio.stop()
            } else {
                queueIndex = queueIndex.coerceIn(0, queue.lastIndex)
                startPlaybackAtCurrentIndex(0.0)
            }
        }
        persistQueueNow()
    }

    fun clearQueue() {
        if (settings.queueLocked) { showToast("Antrean terkunci"); return }
        val cur = currentSong
        queue.clear()
        shufflePlayedIndices.clear()
        if (cur != null) {
            queue.add(cur)
            queueIndex = 0
        } else {
            queueIndex = -1
        }
        persistQueueNow()
    }

    fun togglePlayPause() {
        val cur = currentSong
        if (cur == null) {
            val fallback = likedSongs.firstOrNull()
                ?: homeFeed.sections.firstOrNull()?.items?.firstOrNull { it.kind == "song" }?.let {
                    Song(it.id, it.title, it.subtitle, durationSec = it.durationSec, thumbnailUrl = it.thumbnailUrl)
                }
            if (fallback != null) playSong(fallback)
            return
        }
        // Resume mid-track restored queue smoothly!
        if (!isPlaying && !isLoadingAudio && !audio.hasLoadedTrack(cur.id)) {
            startPlaybackAtCurrentIndex(currentTimeSec.coerceAtLeast(0.0))
        } else {
            audio.togglePlayPause()
        }
    }

    fun playNext(autoAdvance: Boolean = false) {
        if (queue.isEmpty()) return
        if (repeatMode == RepeatMode.ONE && autoAdvance) {
            startPlaybackAtCurrentIndex(0.0)
            return
        }
        if (queueIndex in queue.indices) {
            playHistoryStack.addLast(queueIndex)
            if (playHistoryStack.size > 50) playHistoryStack.removeFirst()
            shufflePlayedIndices.add(queueIndex)
        }

        val nextIdx: Int = if (shuffle && queue.size > 1) {
            val remaining = queue.indices.filter { it != queueIndex && it !in shufflePlayedIndices }
            if (remaining.isNotEmpty()) {
                val curArtist = currentSong?.artistNames
                val diffArtist = if (settings.smartShuffle) remaining.filter { queue[it].artistNames != curArtist } else emptyList()
                (if (diffArtist.isNotEmpty()) diffArtist else remaining).random()
            } else if (repeatMode == RepeatMode.ALL) {
                shufflePlayedIndices.clear()
                queue.indices.filter { it != queueIndex }.random()
            } else {
                -1
            }
        } else {
            if (queueIndex + 1 in queue.indices) queueIndex + 1
            else if (repeatMode == RepeatMode.ALL) 0
            else -1
        }

        if (nextIdx in queue.indices) {
            queueIndex = nextIdx
            startPlaybackAtCurrentIndex(0.0)
        } else if (settings.autoplay && currentSong != null) {
            val seed = currentSong!!
            autoplayJob?.cancel()
            autoplayJob = scope.launch {
                val radio = ytm.fetchRadio(seed.id, settings.contentCountry, settings.language)
                withContext(Dispatchers.Swing) {
                    if (currentSong?.id != seed.id) return@withContext
                    val fresh = radio.filter { r -> queue.none { it.id == r.id } && (!settings.hideExplicit || !r.explicit) }
                    if (fresh.isNotEmpty()) {
                        queue.addAll(fresh)
                        queueIndex = (queueIndex + 1).coerceIn(0, queue.lastIndex)
                        startPlaybackAtCurrentIndex(0.0)
                    }
                }
            }
        }
    }

    fun playPrevious() {
        if (queue.isEmpty()) return
        if (currentTimeSec > 4.0) {
            seekTo(0.0)
            return
        }
        val prevIdx = if (playHistoryStack.isNotEmpty()) {
            playHistoryStack.removeLast().coerceIn(0, queue.lastIndex)
        } else if (queueIndex > 0) {
            queueIndex - 1
        } else if (repeatMode == RepeatMode.ALL) {
            queue.lastIndex
        } else {
            0
        }
        queueIndex = prevIdx
        startPlaybackAtCurrentIndex(0.0)
    }

    fun seekTo(sec: Double) {
        val upper = if (durationSec > 1.0) durationSec else max(sec, 1.0)
        val target = sec.coerceIn(0.0, upper)
        currentTimeSec = target
        audio.seekTo(target)
    }

    fun cycleRepeat() {
        repeatMode = when (repeatMode) {
            RepeatMode.OFF -> RepeatMode.ALL
            RepeatMode.ALL -> RepeatMode.ONE
            RepeatMode.ONE -> RepeatMode.OFF
        }
        persistQueueNow()
    }

    fun toggleShuffle() {
        shuffle = !shuffle
        shufflePlayedIndices.clear()
        persistQueueNow()
    }

    private fun startPlaybackAtCurrentIndex(startAtSec: Double = 0.0) {
        val song = currentSong ?: return
        synchronized(playLock) {
            playSessionSongId = song.id
            playSessionEventId = null
            playSessionStartMs = System.currentTimeMillis()
            playAccumulatedMs = 0L
        }
        currentTimeSec = startAtSec
        durationSec = (song.durationSec ?: 0).toDouble()
        audio.studioLoopStartSec = -1.0
        audio.studioLoopEndSec = -1.0
        audio.playSong(song, startAtSec)
        persistQueueNow()
        loadTrackAuxiliaryData(song)
    }

    private fun persistQueueNow() {
        val snapshot = PersistedQueueState(
            queue = queue.toList(),
            queueIndex = queueIndex,
            currentTimeSec = currentTimeSec,
            shuffle = shuffle,
            repeat = when (repeatMode) {
                RepeatMode.ALL -> "all"
                RepeatMode.ONE -> "one"
                RepeatMode.OFF -> "off"
            }
        )
        queueSaveJob?.cancel()
        queueSaveJob = scope.launch {
            delay(200L)
            runCatching { db.savePersistedQueue(snapshot) }
        }
    }

    fun loadTrackAuxiliaryData(
        song: Song,
        preferredLyricsSource: String? = null,
        customLyricsQuery: String? = null,
        forceLyrics: Boolean = false
    ) {
        lyricsFetchJob?.cancel()
        lyricsLoading = true
        lyricsFetchJob = scope.launch {
            val chords = runCatching { lyricsEngine.getOrAnalyzeChords(song) }.getOrNull()
            withContext(Dispatchers.Swing) {
                if (currentSong?.id == song.id) currentChords = chords
            }
            val lyr = lyricsEngine.fetchLyrics(
                song = song,
                preferredSource = preferredLyricsSource,
                customQuery = customLyricsQuery,
                forceRefresh = forceLyrics,
                providersOrder = settings.lyricsProvidersOrder
            )
            withContext(Dispatchers.Swing) {
                if (currentSong?.id == song.id) {
                    currentLyrics = lyr
                    lyricsLoading = false
                    if (lyr != null && settings.translationEnabled &&
                        (lyr.cachedTranslation == null || lyr.translationLang != settings.translationTargetLang)
                    ) {
                        translateCurrentLyrics()
                    }
                }
            }
        }
        if (rightDrawerTab == RightDrawerTab.VERSIONS) {
            loadSongVersions(song)
        }
    }

    fun loadSongVersions(song: Song) {
        versionsFetchJob?.cancel()
        songVersionsLoading = true
        versionsFetchJob = scope.launch {
            val v = ytm.fetchSongVersions(song)
            withContext(Dispatchers.Swing) {
                if (currentSong?.id == song.id) {
                    songVersions = v
                }
                songVersionsLoading = false
            }
        }
    }

    fun translateCurrentLyrics() {
        val rec = currentLyrics ?: return
        val texts = if (rec.synced.isNotEmpty()) rec.synced.map { it.text } else rec.plain?.lines().orEmpty()
        if (texts.isEmpty()) return
        scope.launch {
            val translated = lyricsEngine.translateLines(texts, settings)
            if (translated.isNotEmpty()) {
                val updated = rec.copy(
                    translationLang = settings.translationTargetLang,
                    cachedTranslation = translated,
                    synced = rec.synced.mapIndexed { idx, line -> line.copy(translated = translated.getOrNull(idx)) }
                )
                runCatching { db.saveLyrics(updated) }
                withContext(Dispatchers.Swing) {
                    if (currentLyrics?.songId == rec.songId) {
                        currentLyrics = updated
                    }
                }
            }
        }
    }

    fun adjustLyricsTiming(deltaMs: Int) {
        val rec = currentLyrics ?: return
        val next = rec.copy(timingShiftMs = (rec.timingShiftMs + deltaMs).coerceIn(-15000, 15000))
        currentLyrics = next
        scope.launch { runCatching { db.saveLyrics(next) } }
    }

    fun toggleLike(song: Song) {
        scope.launch {
            val liked = db.toggleLike(song)
            val likes = db.getLikedSongs()
            val ids = db.getLikedSongIds()
            withContext(Dispatchers.Swing) {
                likedSongs = likes
                likedIds = ids
                showToast(if (liked) "Disimpan ke Lagu yang disukai" else "Dihapus dari Lagu yang disukai")
                if (liked && settings.autoDownloadLiked) {
                    downloadSong(song)
                }
            }
        }
    }

    fun downloadSong(song: Song) {
        scope.launch {
            withContext(Dispatchers.Swing) { showToast("Mengunduh ${song.title}...") }
            val res = io.downloadSongOffline(song) { progressItem ->
                uiScope.launch {
                    val existing = downloads.toMutableList()
                    val idx = existing.indexOfFirst { it.songId == progressItem.songId }
                    if (idx >= 0) existing[idx] = progressItem else existing.add(0, progressItem)
                    downloads = existing
                }
            }
            refreshLibraryFromDb()
            withContext(Dispatchers.Swing) {
                if (res.state == "done") showToast("Selesai diunduh: ${song.title}")
                else showToast("Unduhan gagal: ${res.error ?: "kesalahan"}")
            }
        }
    }

    fun setSleepTimerMinutes(minutes: Int?) {
        sleepFadeJob?.cancel()
        audio.fadeMultiplier = 1.0f
        if (minutes == null) {
            sleepTimerEndMs = null
            sleepAfterCurrentSong = false
            showToast("Timer tidur dimatikan")
        } else if (minutes == -1) {
            sleepTimerEndMs = null
            sleepAfterCurrentSong = true
            showToast("Berhenti setelah lagu ini")
        } else {
            sleepAfterCurrentSong = false
            sleepTimerEndMs = System.currentTimeMillis() + minutes * 60_000L
            showToast("Timer tidur aktif: $minutes menit")
        }
    }

    fun startRadioFromSong(song: Song) {
        scope.launch {
            withContext(Dispatchers.Swing) { showToast("Membuat radio dari ${song.title}...") }
            val tracks = ytm.fetchRadio(song.id, settings.contentCountry, settings.language)
            withContext(Dispatchers.Swing) {
                if (tracks.isNotEmpty()) playQueue(listOf(song) + tracks, 0)
                else playSong(song)
            }
        }
    }

    fun startStation(kind: String) {
        val seed = likedSongs.randomOrNull() ?: stats.topSongs.firstOrNull()?.song
        if (seed == null) {
            showToast("Putar beberapa lagu dulu untuk membuka Stasiun")
            return
        }
        scope.launch {
            val radio = ytm.fetchRadio(seed.id, settings.contentCountry, settings.language)
            val list = when (kind) {
                "familiar" -> (likedSongs.shuffled().take(15) + radio.take(5)).distinctBy { it.id }
                "new" -> radio.filter { it.id !in likedIds }.ifEmpty { radio }
                else -> (likedSongs.shuffled().take(8) + radio.take(12)).shuffled().distinctBy { it.id }
            }
            withContext(Dispatchers.Swing) {
                if (list.isNotEmpty()) {
                    playQueue(list, 0)
                    showToast("Memutar Stasiun ${when (kind) { "familiar" -> "Akrab"; "new" -> "Baru"; else -> "Campur" }}")
                }
            }
        }
    }

    fun openShelfItem(item: ShelfItem) {
        when (item.kind) {
            "song" -> {
                val song = Song(
                    id = item.id,
                    title = item.title,
                    artistNames = item.subtitle.ifBlank { "Artis" },
                    durationSec = item.durationSec,
                    thumbnailUrl = item.thumbnailUrl,
                    explicit = item.explicit
                )
                playSong(song)
            }
            "artist" -> navigate(NavRoute.ArtistDetail(item.browseId ?: item.id, item.title, item.thumbnailUrl))
            "album", "playlist" -> navigate(NavRoute.AlbumDetail(item.browseId ?: item.id, item.title, item.subtitle, item.thumbnailUrl))
        }
    }

    fun signInGoogleViaChrome() {
        scope.launch {
            withContext(Dispatchers.Swing) { showToast("Membuka Chrome untuk masuk ke akun Google...") }
            val (ok, msg) = oauth.signInViaBrowser()
            val info = oauth.getAccountInfo()
            withContext(Dispatchers.Swing) {
                accountInfo = info
                if (ok && info.name != null) {
                    updateSettings {
                        it.copy(
                            profileName = info.name ?: it.profileName,
                            profileHandle = info.handle ?: it.profileHandle,
                            profileAvatar = info.photoUrl ?: it.profileAvatar
                        )
                    }
                }
                showToast(msg)
            }
        }
    }

    fun signOutGoogle() {
        oauth.signOut()
        accountInfo = oauth.getAccountInfo()
        showToast("Keluar dari akun Google")
    }

    fun updateCoverColors(dominant: Color, accent: Color) {
        if (!settings.followCoverColor) return
        coverDominantColor = dominant
        coverAccentColor = accent
        coverMutedSurface = Color(
            red = (dominant.red * 0.28f + 0.03f).coerceIn(0.03f, 0.22f),
            green = (dominant.green * 0.28f + 0.05f).coerceIn(0.04f, 0.26f),
            blue = (dominant.blue * 0.30f + 0.05f).coerceIn(0.04f, 0.28f),
            alpha = 0.88f
        )
    }

    fun effectiveAccentColor(): Color {
        if (settings.accentPreset == "custom") {
            return parseHexColor(settings.customAccentHex) ?: Color(0xFFD97736)
        }
        if (settings.followCoverColor && settings.accentPreset == "senja") {
            return coverAccentColor
        }
        return when (settings.accentPreset) {
            "matcha" -> Color(0xFF4ADE80)
            "ocean" -> Color(0xFF38BDF8)
            "sakura" -> Color(0xFFF472B6)
            "kopi" -> Color(0xFFC28E5C)
            "ruby" -> Color(0xFFFB7185)
            "gold" -> Color(0xFFFBBF24)
            "mono" -> Color(0xFFE5E7EB)
            else -> Color(0xFFD97736)
        }
    }

    fun formatDuration(sec: Double): String {
        val total = sec.roundToInt().coerceAtLeast(0)
        val m = total / 60
        val s = total % 60
        return "$m:${s.toString().padStart(2, '0')}"
    }
}

fun parseHexColor(hex: String): Color? {
    val clean = hex.trim().removePrefix("#")
    return runCatching {
        when (clean.length) {
            6 -> Color(0xFF000000L or clean.toLong(16))
            8 -> Color(clean.toLong(16))
            else -> null
        }
    }.getOrNull()
}
