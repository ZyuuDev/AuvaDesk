package com.auvadesk.state

import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
import com.auvadesk.core.*
import kotlinx.coroutines.*
import java.io.File
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Central reactive application state controller wiring DB, YouTube Music, AudioEngine,
 * DjStudioEngine, LyricsAndChordsEngine, ChromeOAuth, LiveRoom, ImporterExporter & Win32Native.
 */
class AppController {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val db = AuvaDatabase()
    val ytm = YouTubeMusicClient()
    val audio = AudioEngine(ytm, db)
    val dj = DjStudioEngine(db)
    val lyricsEngine = LyricsAndChordsEngine(ytm.httpClient, db)
    val oauth = ChromeOAuthClient(ytm.httpClient)
    val liveRoom = LiveRoomManager(ytm.httpClient)
    val io = ImporterExporter(db, ytm, ytm.httpClient)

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
    var currentTimeSec by mutableStateOf(0.0)
    var durationSec by mutableStateOf(0.0)
    var volume by mutableStateOf(0.85f)
    var muted by mutableStateOf(false)
    var shuffle by mutableStateOf(false)
    var repeatMode by mutableStateOf(RepeatMode.OFF)
    var spectrumBands by mutableStateOf(FloatArray(32))
    var liveBass by mutableStateOf(0f)
    var liveMid by mutableStateOf(0f)
    var liveTreble by mutableStateOf(0f)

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
    var dynamicIslandVisible by mutableStateOf(false)
    var miniPlayerVisible by mutableStateOf(false)

    // ---- Play tracking ----
    private var playSessionSongId: String? = null
    private var playSessionStartMs: Long = 0L
    private var playAccumulatedMs: Long = 0L
    private var lastTickMs: Long = System.currentTimeMillis()
    private var toastJob: Job? = null

    fun initialize() {
        db.init()
        settings = db.getSettings()
        audio.eqConfig = settings.eq
        audio.qualityTier = settings.audioQuality
        audio.selectedDeviceId = settings.audioOutputDeviceId
        dynamicIslandVisible = settings.islandConfig.enabled
        miniPlayerVisible = settings.miniPlayerConfig.enabled
        accountInfo = oauth.getAccountInfo()

        currentRoute = when (settings.startupPage) {
            "search" -> NavRoute.Search
            "library" -> NavRoute.Library
            "social" -> NavRoute.Social
            else -> NavRoute.Home
        }

        refreshLibraryFromDb()

        // Restore persisted queue safely
        if (settings.restoreQueue) {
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

        // Wire audio callbacks
        audio.onPosition = { cur, dur ->
            currentTimeSec = cur
            if (dur > 0) durationSec = dur
            liveRoom.syncPlayback(currentSong, isPlaying, cur)
        }
        audio.onStateChanged = { playing, loading, err ->
            isPlaying = playing
            isLoadingAudio = loading
            audioError = err
            if (err != null) showToast(err)
        }
        audio.onSpectrum = { bands, bass, mid, treble ->
            spectrumBands = bands
            liveBass = bass
            liveMid = mid
            liveTreble = treble
        }
        audio.onTrackEnded = {
            flushPlaySession()
            if (sleepAfterCurrentSong) {
                sleepAfterCurrentSong = false
                audio.stop()
                showToast("Timer tidur: berhenti setelah lagu selesai")
            } else {
                playNext(autoAdvance = true)
            }
        }

        liveRoom.onStateUpdated = { st -> liveRoomState = st }
        liveRoom.onHostShouldSkip = { playNext(autoAdvance = false) }

        // Background data fetch & periodic ticker
        loadHomeFeed()
        startTicker()
        if (settings.autoCheckUpdates) {
            scope.launch { updateState = io.checkGitHubUpdate() }
        }
    }

    fun shutdown() {
        flushPlaySession()
        persistQueueNow()
        audio.stop()
        liveRoom.stopRoom()
        oauth.cancelPending()
        db.close()
        scope.cancel()
    }

    private fun startTicker() {
        scope.launch {
            while (isActive) {
                delay(1000L)
                val now = System.currentTimeMillis()
                val dt = (now - lastTickMs).coerceIn(0L, 5000L)
                lastTickMs = now

                if (isPlaying && currentSong != null) {
                    if (playSessionSongId != currentSong?.id) {
                        flushPlaySession()
                        playSessionSongId = currentSong?.id
                        playSessionStartMs = now
                        playAccumulatedMs = 0L
                    }
                    playAccumulatedMs += dt
                    // Record progress every 30s so streak & stats update live
                    if (playAccumulatedMs >= 30_000L) {
                        flushPlaySession()
                        playSessionStartMs = now
                    }
                }

                // Check Sleep Timer
                val endMs = sleepTimerEndMs
                if (endMs != null && now >= endMs) {
                    sleepTimerEndMs = null
                    when (settings.sleepStopMode) {
                        "finish", "finish_fading" -> {
                            sleepAfterCurrentSong = true
                            showToast("Timer tidur: berhenti setelah lagu ini")
                        }
                        else -> {
                            audio.pause()
                            showToast("Timer tidur selesai")
                        }
                    }
                }

                // Check Bedtime schedule
                val bt = settings.bedtime
                if (bt.enabled && isPlaying) {
                    val todayStr = LocalDate.now().toString()
                    if (bt.skippedDate != todayStr) {
                        val dow = LocalDate.now().dayOfWeek.value % 7
                        val nowHHMM = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))
                        if (dow in bt.days && nowHHMM == bt.timeHHMM) {
                            updateSettings { it.copy(bedtime = it.bedtime.copy(skippedDate = todayStr)) }
                            audio.pause()
                            showToast("Jam tidur (${bt.timeHHMM}): pemutaran dijeda")
                        }
                    }
                }

                // Check Idle Screensaver ("Layar Santai")
                val idleMin = settings.idleScreensaverMin
                if (idleMin > 0 && isPlaying && !screensaverOpen && !stageModeOpen) {
                    val idleMs = Win32Native.getIdleDurationMs()
                    if (idleMs >= idleMin * 60_000L) {
                        screensaverOpen = true
                    }
                }

                // Check Auto Battery Saver (<20%)
                if (settings.autoBatterySaver) {
                    val pwr = Win32Native.getPowerInfo()
                    if (pwr.onBattery && pwr.batteryPercent in 1..20 && settings.performanceTier == "clear") {
                        updateSettings { it.copy(performanceTier = "saver") }
                        showToast("Baterai rendah (${pwr.batteryPercent}%): Performa Hemat aktif")
                    }
                }
            }
        }
    }

    private fun flushPlaySession() {
        val song = currentSong
        if (song != null && playSessionSongId == song.id && playAccumulatedMs >= 4000L && settings.saveHistory) {
            db.recordPlay(song, playAccumulatedMs, playSessionStartMs)
            playAccumulatedMs = 0L
            stats = db.getStats()
        }
    }

    fun refreshLibraryFromDb() {
        likedSongs = db.getLikedSongs()
        likedIds = db.getLikedSongIds()
        playlists = db.getPlaylists()
        localSongs = db.getLocalSongs()
        downloads = db.getDownloads()
        cachedSongs = db.getCachedSongs()
        recentSearches = db.getRecentSearches()
        stats = db.getStats()
        tebakScores = db.getTebakScores()
        savedMixes = db.getSavedMixes()
    }

    fun loadHomeFeed(force: Boolean = false) {
        if (homeLoading && !force) return
        homeLoading = true
        scope.launch {
            val feed = ytm.fetchHome(settings.contentCountry, settings.language)
            homeFeed = feed
            homeLoading = false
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
        toastJob = scope.launch {
            delay(3200L)
            if (toastMessage == msg) toastMessage = null
        }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val next = transform(settings)
        settings = next
        audio.eqConfig = next.eq
        audio.qualityTier = next.audioQuality
        audio.selectedDeviceId = next.audioOutputDeviceId
        dynamicIslandVisible = next.islandConfig.enabled
        miniPlayerVisible = next.miniPlayerConfig.enabled
        db.saveSettings(next)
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

    fun playSong(song: Song, contextQueue: List<Song>? = null, startIndex: Int = -1) {
        flushPlaySession()
        db.upsertSong(song)
        if (contextQueue != null && contextQueue.isNotEmpty()) {
            val dedup = if (settings.queueUnique) contextQueue.distinctBy { it.id } else contextQueue
            queue.clear()
            queue.addAll(dedup)
            queueIndex = if (startIndex in dedup.indices) startIndex else dedup.indexOfFirst { it.id == song.id }.coerceAtLeast(0)
        } else {
            val existingIdx = queue.indexOfFirst { it.id == song.id }
            if (existingIdx >= 0) {
                queueIndex = existingIdx
            } else {
                queue.add(song)
                queueIndex = queue.lastIndex
            }
        }
        startPlaybackAtCurrentIndex()
    }

    fun playQueue(songs: List<Song>, startIndex: Int = 0, shuffled: Boolean = false) {
        if (songs.isEmpty()) return
        flushPlaySession()
        val list = if (shuffled) {
            if (settings.smartShuffle) smartShuffleList(songs) else songs.shuffled()
        } else songs
        queue.clear()
        queue.addAll(list)
        queueIndex = startIndex.coerceIn(0, list.lastIndex)
        shuffle = shuffled
        startPlaybackAtCurrentIndex()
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
        db.upsertSong(song)
        val insertAt = (queueIndex + 1).coerceIn(0, queue.size)
        queue.add(insertAt, song)
        persistQueueNow()
        showToast("Diputar setelah ini: ${song.title}")
    }

    fun addToQueueEnd(song: Song) {
        db.upsertSong(song)
        if (!settings.queueUnique || queue.none { it.id == song.id }) {
            queue.add(song)
            persistQueueNow()
        }
        showToast("Ditambahkan ke antrean: ${song.title}")
    }

    fun removeFromQueue(idx: Int) {
        if (idx !in queue.indices) return
        queue.removeAt(idx)
        if (idx < queueIndex) queueIndex--
        else if (idx == queueIndex) {
            if (queue.isEmpty()) {
                queueIndex = -1
                audio.stop()
            } else {
                queueIndex = queueIndex.coerceIn(0, queue.lastIndex)
                startPlaybackAtCurrentIndex()
            }
        }
        persistQueueNow()
    }

    fun clearQueue() {
        val cur = currentSong
        queue.clear()
        if (cur != null) {
            queue.add(cur)
            queueIndex = 0
        } else {
            queueIndex = -1
        }
        persistQueueNow()
    }

    fun togglePlayPause() {
        if (currentSong == null) {
            val fallback = likedSongs.firstOrNull() ?: homeFeed.sections.firstOrNull()?.items?.firstOrNull { it.kind == "song" }?.let {
                Song(it.id, it.title, it.subtitle, durationSec = it.durationSec, thumbnailUrl = it.thumbnailUrl)
            }
            if (fallback != null) playSong(fallback)
            return
        }
        if (!isPlaying && !isLoadingAudio && currentTimeSec <= 0.01 && playSessionSongId != currentSong?.id) {
            startPlaybackAtCurrentIndex()
        } else {
            audio.togglePlayPause()
        }
    }

    fun playNext(autoAdvance: Boolean = false) {
        if (queue.isEmpty()) return
        if (repeatMode == RepeatMode.ONE && autoAdvance) {
            startPlaybackAtCurrentIndex()
            return
        }
        val nextIdx = if (shuffle && queue.size > 1) {
            val candidates = queue.indices.filter { it != queueIndex }
            candidates.random()
        } else {
            queueIndex + 1
        }
        if (nextIdx in queue.indices) {
            queueIndex = nextIdx
            startPlaybackAtCurrentIndex()
        } else if (repeatMode == RepeatMode.ALL) {
            queueIndex = 0
            startPlaybackAtCurrentIndex()
        } else if (settings.autoplay && currentSong != null) {
            val seed = currentSong!!
            scope.launch {
                val radio = ytm.fetchRadio(seed.id, settings.contentCountry, settings.language)
                val fresh = radio.filter { r -> queue.none { it.id == r.id } }
                if (fresh.isNotEmpty()) {
                    queue.addAll(fresh)
                    queueIndex = (queueIndex + 1).coerceIn(0, queue.lastIndex)
                    startPlaybackAtCurrentIndex()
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
        val prevIdx = if (queueIndex > 0) queueIndex - 1 else if (repeatMode == RepeatMode.ALL) queue.lastIndex else 0
        queueIndex = prevIdx
        startPlaybackAtCurrentIndex()
    }

    fun seekTo(sec: Double) {
        currentTimeSec = sec.coerceIn(0.0, max(durationSec, 1.0))
        audio.seekTo(currentTimeSec)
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
        persistQueueNow()
    }

    private fun startPlaybackAtCurrentIndex() {
        val song = currentSong ?: return
        playSessionSongId = song.id
        playSessionStartMs = System.currentTimeMillis()
        playAccumulatedMs = 0L
        currentTimeSec = 0.0
        durationSec = (song.durationSec ?: 0).toDouble()
        audio.playSong(song, 0.0)
        persistQueueNow()
        loadTrackAuxiliaryData(song)
    }

    private fun persistQueueNow() {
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

    fun loadTrackAuxiliaryData(song: Song, preferredLyricsSource: String? = null, customLyricsQuery: String? = null, forceLyrics: Boolean = false) {
        lyricsLoading = true
        currentChords = lyricsEngine.getOrAnalyzeChords(song)
        scope.launch {
            val lyr = lyricsEngine.fetchLyrics(song, preferredLyricsSource, customLyricsQuery, forceLyrics)
            if (currentSong?.id == song.id) {
                currentLyrics = lyr
                lyricsLoading = false
                if (lyr != null && settings.translationEnabled && lyr.synced.isNotEmpty() && lyr.cachedTranslation == null) {
                    translateCurrentLyrics()
                }
            }
        }
        if (rightDrawerTab == RightDrawerTab.VERSIONS) {
            loadSongVersions(song)
        }
    }

    fun loadSongVersions(song: Song) {
        songVersionsLoading = true
        scope.launch {
            val v = ytm.fetchSongVersions(song)
            if (currentSong?.id == song.id) {
                songVersions = v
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
            if (translated.isNotEmpty() && currentLyrics?.songId == rec.songId) {
                val updated = rec.copy(
                    translationLang = settings.translationTargetLang,
                    cachedTranslation = translated,
                    synced = rec.synced.mapIndexed { idx, line -> line.copy(translated = translated.getOrNull(idx)) }
                )
                currentLyrics = updated
                db.saveLyrics(updated)
            }
        }
    }

    fun adjustLyricsTiming(deltaMs: Int) {
        val rec = currentLyrics ?: return
        val next = rec.copy(timingShiftMs = (rec.timingShiftMs + deltaMs).coerceIn(-15000, 15000))
        currentLyrics = next
        db.saveLyrics(next)
    }

    fun toggleLike(song: Song) {
        val liked = db.toggleLike(song)
        refreshLibraryFromDb()
        showToast(if (liked) "Disimpan ke Lagu yang disukai" else "Dihapus dari Lagu yang disukai")
        if (liked && settings.autoDownloadLiked) {
            downloadSong(song)
        }
    }

    fun downloadSong(song: Song) {
        scope.launch {
            showToast("Mengunduh ${song.title}...")
            val res = io.downloadSongOffline(song) { item ->
                downloads = db.getDownloads()
            }
            refreshLibraryFromDb()
            if (res.state == "done") showToast("Selesai diunduh: ${song.title}")
            else showToast("Unduhan gagal: ${res.error ?: "kesalahan"}")
        }
    }

    fun setSleepTimerMinutes(minutes: Int?) {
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
            showToast("Membuat radio dari ${song.title}...")
            val tracks = ytm.fetchRadio(song.id, settings.contentCountry, settings.language)
            if (tracks.isNotEmpty()) {
                playQueue(listOf(song) + tracks, 0)
            } else {
                playSong(song)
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
            if (list.isNotEmpty()) {
                playQueue(list, 0)
                showToast("Memutar Stasiun ${when (kind) { "familiar" -> "Akrab"; "new" -> "Baru"; else -> "Campur" }}")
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
            showToast("Membuka Chrome untuk masuk ke akun Google...")
            val (ok, msg) = oauth.signInViaBrowser()
            accountInfo = oauth.getAccountInfo()
            if (ok && accountInfo.name != null) {
                updateSettings {
                    it.copy(
                        profileName = accountInfo.name ?: it.profileName,
                        profileHandle = accountInfo.handle ?: it.profileHandle,
                        profileAvatar = accountInfo.photoUrl ?: it.profileAvatar
                    )
                }
            }
            showToast(msg)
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
        // Compute deep, ultra-clean borderless card surface matching ref_10_kamu_real.png & ref_12_eq_real.png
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
