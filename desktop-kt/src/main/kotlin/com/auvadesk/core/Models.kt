package com.auvadesk.core

import kotlinx.serialization.Serializable

/**
 * All 30+ application routes mirroring complete desktop architecture.
 */
sealed interface NavRoute {
    data object Home : NavRoute
    data object Search : NavRoute
    data object Library : NavRoute
    data object Liked : NavRoute
    data class PlaylistDetail(val playlistId: String) : NavRoute
    data object Social : NavRoute
    data class Studio(val initialTab: String = "single") : NavRoute
    data object You : NavRoute
    data class Settings(val section: String = "appearance") : NavRoute
    data object Sound : NavRoute
    data object Performance : NavRoute
    data object Stats : NavRoute
    data object Streak : NavRoute
    data object Recap : NavRoute
    data object History : NavRoute
    data object Downloads : NavRoute
    data object Cache : NavRoute
    data object LocalMusic : NavRoute
    data object ImportPlaylist : NavRoute
    data object GuessSong : NavRoute
    data object Account : NavRoute
    data class ArtistDetail(val browseId: String, val name: String = "", val thumbnailUrl: String? = null) : NavRoute
    data class AlbumDetail(val browseId: String, val title: String = "", val subtitle: String = "", val thumbnailUrl: String? = null) : NavRoute
    data object AllShelves : NavRoute
    data object NewReleases : NavRoute
    data object Charts : NavRoute
    data class CollectionGrid(val title: String, val items: List<ShelfItem>) : NavRoute
    data class ExternalPreview(val sourceUrl: String, val title: String = "", val sourceLabel: String = "Eksternal", val songs: List<Song> = emptyList()) : NavRoute
}

enum class RightDrawerTab { CLOSED, LYRICS, QUEUE, CHORDS, VERSIONS }
enum class RepeatMode { OFF, ALL, ONE }

@Serializable
data class Song(
    val id: String,
    val title: String,
    val artistNames: String,
    val artistIds: String = "",
    val albumId: String? = null,
    val albumTitle: String? = null,
    val durationSec: Int? = null,
    val thumbnailUrl: String? = null,
    val explicit: Boolean = false,
    val isVideo: Boolean = false,
    val likedAt: Long? = null,
    val addedAt: Long? = null,
    val source: String = "ytmusic", // "ytmusic" | "local"
    val localPath: String? = null,
    val codec: String? = null,
    val bitrateBps: Int? = null,
    val sampleRateHz: Int? = null,
    val blocked: Boolean = false
)

@Serializable
data class Playlist(
    val id: String,
    val title: String,
    val author: String? = null,
    val thumbnailUrl: String? = null,
    val remoteId: String? = null,
    val editable: Boolean = true,
    val pinned: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val importedFrom: String? = null,
    val songCount: Int = 0
)

@Serializable
data class ShelfItem(
    val id: String,
    val kind: String, // "song" | "playlist" | "album" | "artist"
    val title: String,
    val subtitle: String = "",
    val thumbnailUrl: String? = null,
    val durationSec: Int? = null,
    val explicit: Boolean = false,
    val browseId: String? = null
)

@Serializable
data class HomeSection(
    val id: String,
    val title: String,
    val kind: String = "carousel",
    val items: List<ShelfItem> = emptyList()
)

@Serializable
data class HomeFeed(
    val sections: List<HomeSection> = emptyList(),
    val moods: List<MoodChip> = emptyList(),
    val fetchedAt: Long = System.currentTimeMillis(),
    val offlineFallback: Boolean = false,
    val error: String? = null
)

@Serializable
data class MoodChip(val title: String, val params: String = "", val browseId: String = "")

@Serializable
data class SearchResult(
    val query: String,
    val songs: List<Song> = emptyList(),
    val albums: List<ShelfItem> = emptyList(),
    val artists: List<ShelfItem> = emptyList(),
    val playlists: List<ShelfItem> = emptyList(),
    val videos: List<Song> = emptyList(),
    val suggestions: List<String> = emptyList(),
    val error: String? = null
)

@Serializable
data class NewReleaseItem(
    val id: String,
    val browseId: String,
    val title: String,
    val artist: String,
    val year: String = "",
    val releaseType: String = "Album", // "Album" | "Single" | "EP"
    val thumbnailUrl: String? = null,
    val fromLibraryArtist: Boolean = false
)

@Serializable
data class StreamInfo(
    val songId: String,
    val url: String,
    val userAgent: String = "",
    val mimeType: String = "audio/webm",
    val codec: String = "opus",
    val bitrateBps: Int = 128000,
    val sampleRateHz: Int = 48000,
    val loudnessDb: Double? = null,
    val durationSec: Int? = null,
    val contentLength: Long = -1L,
    val source: String = "innertube",
    val expiresAt: Long = 0L,
    val error: String? = null
)

@Serializable
data class LyricWord(val timeMs: Long, val endMs: Long? = null, val text: String)

@Serializable
data class LyricLine(
    val timeMs: Long,
    val text: String,
    val words: List<LyricWord> = emptyList(),
    val romanized: String? = null,
    val translated: String? = null,
    val isDuetAlt: Boolean = false
)

@Serializable
data class LyricsRecord(
    val songId: String,
    val source: String,
    val synced: List<LyricLine> = emptyList(),
    val plain: String? = null,
    val timingShiftMs: Int = 0,
    val fetchedAt: Long = System.currentTimeMillis(),
    val translationLang: String? = null,
    val cachedTranslation: List<String>? = null,
    val availableSources: List<String> = emptyList(),
    val hasWordTiming: Boolean = false
)

@Serializable
data class ChordSegment(
    val startSec: Double,
    val endSec: Double,
    val chord: String,
    val confidence: Double = 0.85
)

@Serializable
data class ChordAnalysisResult(
    val songId: String,
    val keyLabel: String,
    val bpm: Double,
    val segments: List<ChordSegment> = emptyList(),
    val chorusStartsSec: List<Double> = emptyList(),
    val analyzedAt: Long = System.currentTimeMillis()
)

@Serializable
data class PlayHistoryItem(
    val eventId: Long,
    val song: Song,
    val startedAt: Long,
    val playedMs: Long
)

@Serializable
data class TopSongStat(val song: Song, val plays: Int, val playedMs: Long)

@Serializable
data class TopArtistStat(val artist: String, val plays: Int, val playedMs: Long, val thumbnailUrl: String? = null)

@Serializable
data class DailyPlayStat(val day: String, val plays: Int, val minutes: Int)

@Serializable
data class StatsSnapshot(
    val totalPlays: Int = 0,
    val totalPlayedMs: Long = 0L,
    val uniqueSongs: Int = 0,
    val uniqueArtists: Int = 0,
    val likedCount: Int = 0,
    val playlistCount: Int = 0,
    val localCount: Int = 0,
    val currentStreakDays: Int = 0,
    val longestStreakDays: Int = 0,
    val todayMinutes: Int = 0,
    val weeklyMinutes: List<Int> = List(7) { 0 }, // Mon..Sun
    val activeDaySet: Set<String> = emptySet(),
    val topSongs: List<TopSongStat> = emptyList(),
    val topSongs28d: List<TopSongStat> = emptyList(),
    val topArtists: List<TopArtistStat> = emptyList(),
    val streakRecoveredToday: Boolean = false,
    val hourlyPlays: List<Int> = List(24) { 0 },
    val dailyPlays: List<DailyPlayStat> = emptyList(),
    val recentHistory: List<PlayHistoryItem> = emptyList()
)

@Serializable
data class DownloadItem(
    val songId: String,
    val song: Song? = null,
    val state: String = "queued", // queued | downloading | done | error
    val bytes: Long = 0L,
    val totalBytes: Long = 0L,
    val filePath: String? = null,
    val mimeType: String? = null,
    val error: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val doneAt: Long? = null
)

@Serializable
data class CachedSongItem(
    val songId: String,
    val song: Song? = null,
    val cachedAt: Long,
    val bytes: Long
)

@Serializable
data class BedtimeConfig(
    val enabled: Boolean = false,
    val timeHHMM: String = "23:00",
    val days: List<Int> = listOf(0, 1, 2, 3, 4, 5, 6),
    val stopMode: String = "fade", // fade | finish_fading | finish | cut
    val skippedDate: String? = null
)

@Serializable
data class RomanizeScripts(
    val korean: Boolean = true,
    val japanese: Boolean = true,
    val chinese: Boolean = true,
    val thai: Boolean = true,
    val cyrillic: Boolean = true,
    val devanagari: Boolean = true,
    val greek: Boolean = true,
    val arabic: Boolean = true
)

@Serializable
data class StageConfig(
    val lyricStyle: String = "stack3d", // stack3d | tunnel3d | wheel3d | line | block | word | cinema | card | typewriter
    val showClock: Boolean = true,
    val showQueueLeft: Boolean = true,
    val showLyricsRight: Boolean = true,
    val edgeGlow: Boolean = true,
    val edgeStyle: String = "burn", // burn | veil | string | off
    val glowStrength: Float = 0.75f,
    val darkenBg: Float = 0.45f,
    val liquidGlass: Boolean = true,
    val followCursor: Boolean = true,
    val backdropMode: String = "coverflow3d" // cover | coverflow3d | aurora | beams
)

@Serializable
data class IslandConfig(
    val enabled: Boolean = false,
    val skin: String = "glass", // black | cover | light | theme | glass | blur_cover
    val leftSlot: String = "cover", // cover | eq | title | time | empty | artist | remaining | clock | play
    val rightSlot: String = "eq",
    val coverShape: String = "vinyl", // square | circle | vinyl
    val visualizer: String = "bars", // bars | wave | dots | off
    val progressStyle: String = "edge", // none | edge | ring
    val lyricsMode: String = "line", // off | line | word
    val wheelAction: String = "volume", // volume | track | seek | none
    val idleMode: String = "clock", // hide | clock
    val notchCurve: Boolean = true,
    val marqueeTitle: Boolean = true,
    val edgeGlow: Boolean = true,
    val hideFromCapture: Boolean = false,
    val openOn: String = "hover", // hover | click
    val hotkey: String = "Ctrl+Alt+I",
    val position: String = "center" // left | center | right
)

@Serializable
data class MiniPlayerConfig(
    val enabled: Boolean = false,
    val shape: String = "card", // card | compact | lyrics | cover | pill
    val skin: String = "glass", // glass | blur_cover | cover | black | theme
    val coverShape: String = "square", // square | circle | vinyl
    val tilt3d: Boolean = true,
    val snapEdge: Boolean = true,
    val lockPosition: Boolean = false,
    val alwaysOnTop: Boolean = true,
    val autoDimSec: Int = 0,
    val wheelAction: String = "volume",
    val hideFromCapture: Boolean = false,
    val showLyricsInTitle: Boolean = false
)

@Serializable
data class EqUserPreset(
    val id: String,
    val name: String,
    val preampDb: Float = 0f,
    val bands: List<Float> = List(10) { 0f },
    val bassWarmthDb: Float = 0f,
    val roomWet: Float = 0f,
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class EqConfig(
    val enabled: Boolean = false,
    val presetId: String = "flat",
    val presetName: String = "Flat (Original)",
    val preampDb: Float = 0f,
    val bands: List<Float> = List(10) { 0f },
    val playbackRate: Float = 1.0f,
    val pitchSemitones: Int = 0,
    val preservesPitch: Boolean = true,
    val roomWet: Float = 0f,
    val bassWarmthDb: Float = 0f,
    val loudnessNormalize: Boolean = true,
    val soundStyle: String = "asli", // asli | bass_tebal | jernih | lirih | konser | keliling | lofi | slowed_reverb | sped_up | nightcore
    val speakerProfile: String = "none", // none | laptop_speaker | earphone | street | talk | long_hours | old_recordings
    val stemMode: String = "full", // full | vocal | music | no_bass
    val loudnessTargetLufs: Int = -16
)

@Serializable
data class AppSettings(
    val language: String = "id",
    val themeMode: String = "dark", // dark | light | black
    val accentPreset: String = "senja",
    val customAccentHex: String = "#d97736",
    val followCoverColor: Boolean = true,
    val coverGlow: Boolean = true,
    val liquidGlass: Boolean = true,
    val glassBlurPx: Int = 18,
    val glassRefraction: Boolean = true,
    val glassWaterRipple: Boolean = true,
    val glassWaterMode: String = "strong", // off | soft | strong
    val movingCover: Boolean = true,
    val startupPage: String = "home", // home | search | library | social
    val boldText: Boolean = false,
    val performanceTier: String = "clear", // saver | balanced | clear
    val autoBatterySaver: Boolean = true,
    val idleScreensaverMin: Int = 10,
    val fontFamily: String = "Plus Jakarta Sans",
    val displayScale: Float = 1.0f,
    val smoothMotion: Boolean = true,
    val miniPlayerMaterial: String = "frosted",
    val chorusMarks: Boolean = true,
    val audioQuality: String = "clear", // saver | balanced | clear | hifi
    val audioOutputDeviceId: String = "default",
    val pauseOnHeadphoneUnplug: Boolean = true,
    val crossfadeSec: Int = 0,
    val gapless: Boolean = true,
    val autoplay: Boolean = true,
    val smartShuffle: Boolean = true,
    val restoreQueue: Boolean = true,
    val queueUnique: Boolean = true,
    val queueLocked: Boolean = false,
    val sleepFadeOut: Boolean = true,
    val sleepStopMode: String = "fade",
    val bedtime: BedtimeConfig = BedtimeConfig(),
    val hideExplicit: Boolean = false,
    val contentCountry: String = "ID",
    val saveHistory: Boolean = true,
    val saveSearches: Boolean = true,
    val lyricsFontSize: Int = 22,
    val lyricsLineGap: Int = 18,
    val lyricsAlign: String = "left",
    val lyricsFollowSung: Boolean = true,
    val lyricsSoftOthers: Boolean = true,
    val lyricsDotsInPauses: Boolean = true,
    val lyricsProvidersOrder: List<String> = listOf(
        "File", "BetterLyrics", "LrcLib", "LyricsPlus"
    ),
    val romanizeMode: String = "under",
    val romanizeScripts: RomanizeScripts = RomanizeScripts(),
    val translationEnabled: Boolean = false,
    val translationProvider: String = "free",
    val translationDisplayMode: String = "under",
    val autoTranslateForeign: Boolean = false,
    val translationTargetLang: String = "id",
    val translationApiKey: String = "",
    val translationModel: String = "gpt-4o-mini",
    val translationEndpoint: String = "",
    val chordInstrument: String = "guitar", // guitar | piano | pianika
    val chordLeftHanded: Boolean = false,
    val chordSimplifyMode: String = "original", // original | easy | key_c
    val chordKeyLabels: String = "numbers", // letters | numbers | solfege
    val chordSyncPitch: Boolean = false,
    val chordScrollSpeed: Float = 1.0f,
    val localFolders: List<String> = emptyList(),
    val autoCheckUpdates: Boolean = true,
    val autoDownloadLiked: Boolean = false,
    val downloadCopyFormat: String = "m4a",
    val cacheMb: Int = 512,
    val closeToTray: Boolean = false,
    val startWithWindows: Boolean = false,
    val globalMediaKeys: Boolean = true,
    val homeShelfOrder: List<String> = listOf(
        "recent", "quick_picks", "stations", "most_played", "time_vibe",
        "mood_mix", "unfinished", "pinned", "new_releases", "discover"
    ),
    val hiddenHomeShelves: List<String> = emptyList(),
    val islandConfig: IslandConfig = IslandConfig(),
    val miniPlayerConfig: MiniPlayerConfig = MiniPlayerConfig(),
    val stageConfig: StageConfig = StageConfig(),
    val profileName: String = "Pendengar AuvaDesk",
    val profileHandle: String = "@auvadesk",
    val profileAvatar: String = "",
    val userEqPresets: List<EqUserPreset> = emptyList(),
    val eq: EqConfig = EqConfig()
)

@Serializable
data class AccountInfo(
    val signedIn: Boolean = false,
    val name: String? = null,
    val handle: String? = null,
    val photoUrl: String? = null,
    val authMode: String? = null,
    val oauthConfigured: Boolean = false
)

@Serializable
data class PublishConfig(
    val googleOAuthClientId: String = "",
    val googleOAuthClientSecret: String = "",
    val githubOwner: String = "ZyuuDev",
    val githubRepo: String = "AuvaDesk"
)

@Serializable
data class UpdateState(
    val status: String = "idle", // idle | checking | available | not-available | downloading | downloaded | error
    val currentVersion: String = "3.0.0",
    val latestVersion: String? = null,
    val releaseNotes: String? = null,
    val downloadUrl: String? = null,
    val progressPct: Int = 0,
    val error: String? = null
)

@Serializable
data class SavedMixItem(
    val id: String,
    val name: String,
    val songTitles: List<String>,
    val durationSec: Int,
    val filePath: String,
    val createdAt: Long
)

@Serializable
data class TebakScoreEntry(
    val id: String = "",
    val score: Int = 0,
    val correctCount: Int = 0,
    val totalRounds: Int = 10,
    val snippetSec: Int = 3,
    val bestStreak: Int = 0,
    val avgSec: Double? = null,
    val mode: String = "standard",
    val playedAt: Long = System.currentTimeMillis()
)

@Serializable
data class LiveRoomMessage(
    val id: String,
    val sender: String,
    val text: String,
    val timeMs: Long = System.currentTimeMillis(),
    val isSystem: Boolean = false
)

@Serializable
data class LiveSongRequest(
    val id: String,
    val requester: String,
    val song: Song,
    val status: String = "pending" // pending | accepted | rejected
)

@Serializable
data class LiveRoomState(
    val active: Boolean = false,
    val isHost: Boolean = false,
    val roomCode: String = "",
    val roomName: String = "Ruang AuvaDesk",
    val hostUrl: String = "",
    val username: String = "Pendengar",
    val members: List<String> = emptyList(),
    val currentSong: Song? = null,
    val isPlaying: Boolean = false,
    val positionSec: Double = 0.0,
    val skipVotes: Set<String> = emptySet(),
    val messages: List<LiveRoomMessage> = emptyList(),
    val requests: List<LiveSongRequest> = emptyList()
)

@Serializable
data class PersistedQueueState(
    val queue: List<Song> = emptyList(),
    val queueIndex: Int = -1,
    val currentTimeSec: Double = 0.0,
    val shuffle: Boolean = false,
    val repeat: String = "off",
    val updatedAt: Long = System.currentTimeMillis()
)
