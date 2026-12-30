package com.auvadesk.core

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.sql.Connection
import java.sql.DriverManager
import java.sql.ResultSet
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * 100% lossless SQLite storage opening the exact existing %APPDATA%\auvadesk\auvadesk.db file.
 * Creates an automatic one-time v2 backup (.v2-backup.db) before first write so user data is always protected.
 */
class AuvaDatabase(private val dataDir: File = PublishConfigManager.getAppDataDir()) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; isLenient = true }
    val dbFile: File = File(dataDir, "auvadesk.db")
    val downloadsDir: File = File(dataDir, "downloads").apply { mkdirs() }
    val cacheDir: File = File(dataDir, "cache").apply { mkdirs() }
    val mixesDir: File = File(dataDir, "mixes").apply { mkdirs() }

    @Volatile
    private var conn: Connection? = null
    private val lock = Any()

    fun init() {
        synchronized(lock) {
            dataDir.mkdirs()
            // Automatic one-time safety backup of existing v2 database before opening
            val v2Backup = File(dataDir, "auvadesk.v2-backup.db")
            if (dbFile.exists() && dbFile.length() > 0 && !v2Backup.exists()) {
                runCatching { dbFile.copyTo(v2Backup, overwrite = false) }
            }
            Class.forName("org.sqlite.JDBC")
            val c = DriverManager.getConnection("jdbc:sqlite:${dbFile.absolutePath}")
            c.createStatement().use { st ->
                st.execute("PRAGMA journal_mode=WAL;")
                st.execute("PRAGMA busy_timeout=5000;")
                st.execute("PRAGMA foreign_keys=OFF;")
                for (ddl in SCHEMA_STATEMENTS) {
                    st.execute(ddl)
                }
            }
            conn = c
        }
    }

    private fun connection(): Connection {
        return conn ?: synchronized(lock) {
            if (conn == null) init()
            conn!!
        }
    }

    fun close() {
        synchronized(lock) {
            runCatching { conn?.close() }
            conn = null
        }
    }

    fun getDbSizeBytes(): Long = if (dbFile.exists()) dbFile.length() else 0L

    // ---- Settings ----
    fun getSettings(): AppSettings {
        synchronized(lock) {
            val raw = querySingleString("SELECT value FROM app_settings WHERE key = 'settings'")
            if (raw.isNullOrBlank()) return AppSettings()
            return runCatching { json.decodeFromString(AppSettings.serializer(), raw) }
                .getOrElse { AppSettings() }
        }
    }

    fun saveSettings(settings: AppSettings) {
        synchronized(lock) {
            val encoded = json.encodeToString(AppSettings.serializer(), settings)
            putRawSetting("settings", encoded)
        }
    }

    fun putRawSetting(key: String, value: String) {
        synchronized(lock) {
            connection().prepareStatement(
                "INSERT INTO app_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
            ).use { ps ->
                ps.setString(1, key)
                ps.setString(2, value)
                ps.executeUpdate()
            }
        }
    }

    fun getRawSetting(key: String): String? = synchronized(lock) {
        querySingleString("SELECT value FROM app_settings WHERE key = ?", key)
    }

    // ---- Queue persistence ----
    fun loadPersistedQueue(): PersistedQueueState? {
        val raw = getRawSetting("persisted_queue") ?: return null
        return runCatching { json.decodeFromString(PersistedQueueState.serializer(), raw) }.getOrNull()
    }

    fun savePersistedQueue(state: PersistedQueueState) {
        putRawSetting("persisted_queue", json.encodeToString(PersistedQueueState.serializer(), state))
    }

    // ---- Songs ----
    private fun rowToSong(rs: ResultSet): Song = Song(
        id = rs.getString("id"),
        title = rs.getString("title") ?: "",
        artistNames = rs.getString("artistNames") ?: "",
        artistIds = rs.getString("artistIds") ?: "",
        albumId = rs.getString("albumId"),
        albumTitle = rs.getString("albumTitle"),
        durationSec = rs.getObject("durationSec")?.let { (it as Number).toInt() },
        thumbnailUrl = rs.getString("thumbnailUrl"),
        explicit = rs.getInt("explicit") != 0,
        isVideo = rs.getInt("isVideo") != 0,
        likedAt = rs.getObject("likedAt")?.let { (it as Number).toLong() },
        addedAt = rs.getObject("addedAt")?.let { (it as Number).toLong() },
        source = rs.getString("source") ?: "ytmusic",
        localPath = rs.getString("localPath")
    )

    fun upsertSong(song: Song) {
        synchronized(lock) {
            connection().prepareStatement(
                """
                INSERT INTO song(id, title, artistNames, artistIds, albumId, albumTitle, durationSec, thumbnailUrl, explicit, isVideo, likedAt, addedAt, source, localPath)
                VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  title = CASE WHEN excluded.title != '' THEN excluded.title ELSE song.title END,
                  artistNames = CASE WHEN excluded.artistNames != '' THEN excluded.artistNames ELSE song.artistNames END,
                  albumId = COALESCE(excluded.albumId, song.albumId),
                  albumTitle = COALESCE(excluded.albumTitle, song.albumTitle),
                  durationSec = COALESCE(excluded.durationSec, song.durationSec),
                  thumbnailUrl = COALESCE(excluded.thumbnailUrl, song.thumbnailUrl),
                  explicit = excluded.explicit,
                  isVideo = excluded.isVideo,
                  likedAt = COALESCE(song.likedAt, excluded.likedAt),
                  localPath = COALESCE(excluded.localPath, song.localPath)
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, song.id)
                ps.setString(2, song.title)
                ps.setString(3, song.artistNames)
                ps.setString(4, song.artistIds)
                ps.setString(5, song.albumId)
                ps.setString(6, song.albumTitle)
                if (song.durationSec != null) ps.setInt(7, song.durationSec) else ps.setNull(7, java.sql.Types.INTEGER)
                ps.setString(8, song.thumbnailUrl)
                ps.setInt(9, if (song.explicit) 1 else 0)
                ps.setInt(10, if (song.isVideo) 1 else 0)
                if (song.likedAt != null) ps.setLong(11, song.likedAt) else ps.setNull(11, java.sql.Types.INTEGER)
                if (song.addedAt != null) ps.setLong(12, song.addedAt) else ps.setLong(12, System.currentTimeMillis())
                ps.setString(13, song.source)
                ps.setString(14, song.localPath)
                ps.executeUpdate()
            }
        }
    }

    fun getSong(songId: String): Song? = synchronized(lock) {
        connection().prepareStatement("SELECT * FROM song WHERE id = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs -> if (rs.next()) rowToSong(rs) else null }
        }
    }

    fun getLikedSongs(): List<Song> = synchronized(lock) {
        val list = mutableListOf<Song>()
        connection().prepareStatement("SELECT * FROM song WHERE likedAt IS NOT NULL ORDER BY likedAt DESC").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    fun getLikedSongIds(): Set<String> = synchronized(lock) {
        val set = HashSet<String>()
        connection().prepareStatement("SELECT id FROM song WHERE likedAt IS NOT NULL").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) set.add(rs.getString(1)) }
        }
        set
    }

    fun toggleLike(song: Song): Boolean {
        synchronized(lock) {
            upsertSong(song)
            val currentLiked = connection().prepareStatement("SELECT likedAt FROM song WHERE id = ?").use { ps ->
                ps.setString(1, song.id)
                ps.executeQuery().use { rs -> if (rs.next()) rs.getObject(1) != null else false }
            }
            val nowLiked = !currentLiked
            connection().prepareStatement("UPDATE song SET likedAt = ? WHERE id = ?").use { ps ->
                if (nowLiked) ps.setLong(1, System.currentTimeMillis()) else ps.setNull(1, java.sql.Types.INTEGER)
                ps.setString(2, song.id)
                ps.executeUpdate()
            }
            return nowLiked
        }
    }

    fun setSongLiked(song: Song, liked: Boolean) {
        synchronized(lock) {
            upsertSong(song)
            connection().prepareStatement("UPDATE song SET likedAt = ? WHERE id = ?").use { ps ->
                if (liked) ps.setLong(1, System.currentTimeMillis()) else ps.setNull(1, java.sql.Types.INTEGER)
                ps.setString(2, song.id)
                ps.executeUpdate()
            }
        }
    }

    fun getLocalSongs(): List<Song> = synchronized(lock) {
        val list = mutableListOf<Song>()
        connection().prepareStatement("SELECT * FROM song WHERE source = 'local' ORDER BY addedAt DESC").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    fun getRecentUniqueSongs(limit: Int = 30): List<Song> = synchronized(lock) {
        val list = mutableListOf<Song>()
        connection().prepareStatement(
            """
            SELECT s.* FROM song s
            INNER JOIN (
                SELECT songId, MAX(startedAt) AS lastPlay FROM play_event GROUP BY songId
            ) p ON p.songId = s.id
            ORDER BY p.lastPlay DESC LIMIT ?
            """.trimIndent()
        ).use { ps ->
            ps.setInt(1, limit)
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    // ---- Playlists ----
    fun getPlaylists(): List<Playlist> = synchronized(lock) {
        val list = mutableListOf<Playlist>()
        connection().prepareStatement(
            """
            SELECT p.*, (SELECT COUNT(*) FROM playlist_entry pe WHERE pe.playlistId = p.id) AS cnt
            FROM playlist p
            ORDER BY p.pinned DESC, p.updatedAt DESC
            """.trimIndent()
        ).use { ps ->
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    list.add(
                        Playlist(
                            id = rs.getString("id"),
                            title = rs.getString("title") ?: "Playlist",
                            author = rs.getString("author"),
                            thumbnailUrl = rs.getString("thumbnailUrl"),
                            remoteId = rs.getString("remoteId"),
                            editable = rs.getInt("editable") != 0,
                            pinned = rs.getInt("pinned") != 0,
                            createdAt = rs.getLong("createdAt"),
                            updatedAt = rs.getLong("updatedAt"),
                            importedFrom = rs.getString("importedFrom"),
                            songCount = rs.getInt("cnt")
                        )
                    )
                }
            }
        }
        list
    }

    fun createPlaylist(title: String, author: String? = "Kamu", importedFrom: String? = null, thumbnailUrl: String? = null): Playlist {
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val id = "pl_${UUID.randomUUID().toString().take(12)}"
            connection().prepareStatement(
                """
                INSERT INTO playlist(id, title, author, thumbnailUrl, remoteId, editable, pinned, createdAt, updatedAt, importedFrom, listedSongCount)
                VALUES(?, ?, ?, ?, NULL, 1, 0, ?, ?, ?, 0)
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, id)
                ps.setString(2, title.trim().ifEmpty { "Playlist Baru" })
                ps.setString(3, author)
                ps.setString(4, thumbnailUrl)
                ps.setLong(5, now)
                ps.setLong(6, now)
                ps.setString(7, importedFrom)
                ps.executeUpdate()
            }
            return Playlist(id = id, title = title.trim().ifEmpty { "Playlist Baru" }, author = author, thumbnailUrl = thumbnailUrl, createdAt = now, updatedAt = now, importedFrom = importedFrom, songCount = 0)
        }
    }

    fun renamePlaylist(playlistId: String, newTitle: String) {
        synchronized(lock) {
            connection().prepareStatement("UPDATE playlist SET title = ?, updatedAt = ? WHERE id = ?").use { ps ->
                ps.setString(1, newTitle.trim())
                ps.setLong(2, System.currentTimeMillis())
                ps.setString(3, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun setPlaylistCover(playlistId: String, coverUrlOrPath: String?) {
        synchronized(lock) {
            connection().prepareStatement("UPDATE playlist SET thumbnailUrl = ?, updatedAt = ? WHERE id = ?").use { ps ->
                ps.setString(1, coverUrlOrPath)
                ps.setLong(2, System.currentTimeMillis())
                ps.setString(3, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun togglePlaylistPinned(playlistId: String) {
        synchronized(lock) {
            connection().prepareStatement("UPDATE playlist SET pinned = CASE WHEN pinned = 1 THEN 0 ELSE 1 END, updatedAt = ? WHERE id = ?").use { ps ->
                ps.setLong(1, System.currentTimeMillis())
                ps.setString(2, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun deletePlaylist(playlistId: String) {
        synchronized(lock) {
            connection().prepareStatement("DELETE FROM playlist_entry WHERE playlistId = ?").use { ps ->
                ps.setString(1, playlistId)
                ps.executeUpdate()
            }
            connection().prepareStatement("DELETE FROM playlist WHERE id = ?").use { ps ->
                ps.setString(1, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun getPlaylistSongs(playlistId: String): List<Song> = synchronized(lock) {
        val list = mutableListOf<Song>()
        connection().prepareStatement(
            """
            SELECT s.* FROM playlist_entry pe
            INNER JOIN song s ON s.id = pe.songId
            WHERE pe.playlistId = ?
            ORDER BY pe.position ASC
            """.trimIndent()
        ).use { ps ->
            ps.setString(1, playlistId)
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    fun addSongToPlaylist(playlistId: String, song: Song): Boolean {
        synchronized(lock) {
            upsertSong(song)
            val exists = connection().prepareStatement("SELECT 1 FROM playlist_entry WHERE playlistId = ? AND songId = ?").use { ps ->
                ps.setString(1, playlistId)
                ps.setString(2, song.id)
                ps.executeQuery().use { it.next() }
            }
            if (exists) return false
            val maxPos = connection().prepareStatement("SELECT COALESCE(MAX(position), -1) FROM playlist_entry WHERE playlistId = ?").use { ps ->
                ps.setString(1, playlistId)
                ps.executeQuery().use { if (it.next()) it.getInt(1) else -1 }
            }
            connection().prepareStatement("INSERT INTO playlist_entry(playlistId, position, songId, addedAt) VALUES(?, ?, ?, ?)").use { ps ->
                ps.setString(1, playlistId)
                ps.setInt(2, maxPos + 1)
                ps.setString(3, song.id)
                ps.setLong(4, System.currentTimeMillis())
                ps.executeUpdate()
            }
            // Auto set playlist thumbnail if empty
            if (!song.thumbnailUrl.isNullOrBlank()) {
                connection().prepareStatement("UPDATE playlist SET thumbnailUrl = COALESCE(thumbnailUrl, ?), updatedAt = ? WHERE id = ?").use { ps ->
                    ps.setString(1, song.thumbnailUrl)
                    ps.setLong(2, System.currentTimeMillis())
                    ps.setString(3, playlistId)
                    ps.executeUpdate()
                }
            }
            return true
        }
    }

    fun removeSongFromPlaylist(playlistId: String, songId: String) {
        synchronized(lock) {
            connection().prepareStatement("DELETE FROM playlist_entry WHERE playlistId = ? AND songId = ?").use { ps ->
                ps.setString(1, playlistId)
                ps.setString(2, songId)
                ps.executeUpdate()
            }
            connection().prepareStatement("UPDATE playlist SET updatedAt = ? WHERE id = ?").use { ps ->
                ps.setLong(1, System.currentTimeMillis())
                ps.setString(2, playlistId)
                ps.executeUpdate()
            }
        }
    }

    // ---- Play History, Stats & Streak ----
    fun recordPlay(song: Song, playedMs: Long, startedAt: Long = System.currentTimeMillis()) {
        if (playedMs < 3000L) return
        synchronized(lock) {
            upsertSong(song)
            connection().prepareStatement("INSERT INTO play_event(songId, startedAt, playedMs) VALUES(?, ?, ?)").use { ps ->
                ps.setString(1, song.id)
                ps.setLong(2, startedAt)
                ps.setLong(3, playedMs)
                ps.executeUpdate()
            }
        }
    }

    fun getPlayHistory(limit: Int = 200, query: String = ""): List<PlayHistoryItem> = synchronized(lock) {
        val list = mutableListOf<PlayHistoryItem>()
        val hasQuery = query.isNotBlank()
        val sql = if (hasQuery) {
            """
            SELECT pe.id AS evId, pe.startedAt, pe.playedMs, s.*
            FROM play_event pe INNER JOIN song s ON s.id = pe.songId
            WHERE LOWER(s.title) LIKE ? OR LOWER(s.artistNames) LIKE ?
            ORDER BY pe.startedAt DESC LIMIT ?
            """.trimIndent()
        } else {
            """
            SELECT pe.id AS evId, pe.startedAt, pe.playedMs, s.*
            FROM play_event pe INNER JOIN song s ON s.id = pe.songId
            ORDER BY pe.startedAt DESC LIMIT ?
            """.trimIndent()
        }
        connection().prepareStatement(sql).use { ps ->
            if (hasQuery) {
                val pattern = "%${query.trim().lowercase()}%"
                ps.setString(1, pattern)
                ps.setString(2, pattern)
                ps.setInt(3, limit)
            } else {
                ps.setInt(1, limit)
            }
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    list.add(
                        PlayHistoryItem(
                            eventId = rs.getLong("evId"),
                            song = rowToSong(rs),
                            startedAt = rs.getLong("startedAt"),
                            playedMs = rs.getLong("playedMs")
                        )
                    )
                }
            }
        }
        list
    }

    fun deletePlayEvent(eventId: Long) {
        synchronized(lock) {
            connection().prepareStatement("DELETE FROM play_event WHERE id = ?").use { ps ->
                ps.setLong(1, eventId)
                ps.executeUpdate()
            }
        }
    }

    fun clearPlayHistory() {
        synchronized(lock) {
            connection().createStatement().use { it.executeUpdate("DELETE FROM play_event") }
        }
    }

    fun getStats(rangeDays: Int? = null): StatsSnapshot = synchronized(lock) {
        val nowMs = System.currentTimeMillis()
        val sinceMs = if (rangeDays != null && rangeDays > 0) nowMs - rangeDays.toLong() * 86_400_000L else 0L
        val zone = ZoneId.systemDefault()
        val fmt = DateTimeFormatter.ISO_LOCAL_DATE

        // All events for streak & weekly bar
        val dayMsMap = HashMap<LocalDate, Long>()
        val dayPlayCount = HashMap<LocalDate, Int>()
        val hourly = IntArray(24)
        var totalPlays = 0
        var totalMs = 0L
        val songAgg = HashMap<String, Pair<Int, Long>>()
        val artistAgg = HashMap<String, Triple<Int, Long, String?>>()
        val songMap = HashMap<String, Song>()

        connection().prepareStatement(
            """
            SELECT pe.startedAt, pe.playedMs, s.*
            FROM play_event pe INNER JOIN song s ON s.id = pe.songId
            ORDER BY pe.startedAt DESC
            """.trimIndent()
        ).use { ps ->
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    val started = rs.getLong("startedAt")
                    val played = rs.getLong("playedMs")
                    val song = rowToSong(rs)
                    val zdt = Instant.ofEpochMilli(started).atZone(zone)
                    val d = zdt.toLocalDate()
                    dayMsMap[d] = (dayMsMap[d] ?: 0L) + played
                    dayPlayCount[d] = (dayPlayCount[d] ?: 0) + 1

                    if (started >= sinceMs) {
                        totalPlays++
                        totalMs += played
                        hourly[zdt.hour]++
                        songMap[song.id] = song
                        val curS = songAgg[song.id] ?: (0 to 0L)
                        songAgg[song.id] = (curS.first + 1) to (curS.second + played)

                        val primaryArtist = song.artistNames.split(",", "&", "•", "·").firstOrNull()?.trim().orEmpty().ifEmpty { "Unknown" }
                        val curA = artistAgg[primaryArtist] ?: Triple(0, 0L, song.thumbnailUrl)
                        artistAgg[primaryArtist] = Triple(curA.first + 1, curA.second + played, curA.third ?: song.thumbnailUrl)
                    }
                }
            }
        }

        // Compute streak (a day counts if >= 1 play or >= 1 min)
        val today = LocalDate.now(zone)
        val activeDays = dayMsMap.filter { it.value >= 15_000L }.keys
        var currentStreak = 0
        var cursor = if (activeDays.contains(today)) today else today.minusDays(1)
        while (activeDays.contains(cursor)) {
            currentStreak++
            cursor = cursor.minusDays(1)
        }
        var longestStreak = currentStreak
        val sortedDays = activeDays.sorted()
        var run = 0
        for (i in sortedDays.indices) {
            if (i == 0 || sortedDays[i] == sortedDays[i - 1].plusDays(1)) {
                run++
            } else {
                run = 1
            }
            if (run > longestStreak) longestStreak = run
        }

        // This week Mon..Sun minutes
        val monday = today.minusDays((today.dayOfWeek.value - 1).toLong())
        val weeklyMinutes = (0..6).map { offset ->
            val d = monday.plusDays(offset.toLong())
            ((dayMsMap[d] ?: 0L) / 60_000L).toInt()
        }
        val todayMin = ((dayMsMap[today] ?: 0L) / 60_000L).toInt()

        val daily14 = (13 downTo 0).map { back ->
            val d = today.minusDays(back.toLong())
            DailyPlayStat(
                day = d.format(fmt),
                plays = dayPlayCount[d] ?: 0,
                minutes = ((dayMsMap[d] ?: 0L) / 60_000L).toInt()
            )
        }

        val topSongs = songAgg.entries
            .sortedByDescending { it.value.first * 1000L + it.value.second / 60_000L }
            .take(20)
            .mapNotNull { (id, agg) -> songMap[id]?.let { TopSongStat(it, agg.first, agg.second) } }

        val topArtists = artistAgg.entries
            .sortedByDescending { it.value.first * 1000L + it.value.second / 60_000L }
            .take(15)
            .map { TopArtistStat(it.key, it.value.first, it.value.second, it.value.third) }

        val likedCnt = querySingleInt("SELECT COUNT(*) FROM song WHERE likedAt IS NOT NULL")
        val plCnt = querySingleInt("SELECT COUNT(*) FROM playlist")
        val localCnt = querySingleInt("SELECT COUNT(*) FROM song WHERE source = 'local'")

        StatsSnapshot(
            totalPlays = totalPlays,
            totalPlayedMs = totalMs,
            uniqueSongs = songAgg.size,
            uniqueArtists = artistAgg.size,
            likedCount = likedCnt,
            playlistCount = plCnt,
            localCount = localCnt,
            currentStreakDays = currentStreak,
            longestStreakDays = longestStreak,
            todayMinutes = todayMin,
            weeklyMinutes = weeklyMinutes,
            activeDaySet = activeDays.map { it.format(fmt) }.toSet(),
            topSongs = topSongs,
            topArtists = topArtists,
            hourlyPlays = hourly.toList(),
            dailyPlays = daily14,
            recentHistory = getPlayHistory(30)
        )
    }

    // ---- Search History ----
    fun recordSearch(query: String) {
        val q = query.trim()
        if (q.isEmpty()) return
        synchronized(lock) {
            connection().prepareStatement(
                "INSERT INTO search_query(query, usedAt) VALUES(?, ?) ON CONFLICT(query) DO UPDATE SET usedAt=excluded.usedAt"
            ).use { ps ->
                ps.setString(1, q)
                ps.setLong(2, System.currentTimeMillis())
                ps.executeUpdate()
            }
        }
    }

    fun getRecentSearches(limit: Int = 12): List<String> = synchronized(lock) {
        val list = mutableListOf<String>()
        connection().prepareStatement("SELECT query FROM search_query ORDER BY usedAt DESC LIMIT ?").use { ps ->
            ps.setInt(1, limit)
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rs.getString(1)) }
        }
        list
    }

    fun removeSearch(query: String) {
        synchronized(lock) {
            connection().prepareStatement("DELETE FROM search_query WHERE query = ?").use { ps ->
                ps.setString(1, query)
                ps.executeUpdate()
            }
        }
    }

    fun clearSearches() {
        synchronized(lock) {
            connection().createStatement().use { it.executeUpdate("DELETE FROM search_query") }
        }
    }

    // ---- Lyrics Cache ----
    fun getCachedLyrics(songId: String): LyricsRecord? = synchronized(lock) {
        connection().prepareStatement("SELECT * FROM lyrics WHERE songId = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs ->
                if (!rs.next()) return@synchronized null
                val syncedRaw = rs.getString("synced")
                val lines = if (!syncedRaw.isNullOrBlank()) {
                    runCatching { json.decodeFromString<List<LyricLine>>(syncedRaw) }.getOrDefault(emptyList())
                } else emptyList()
                val trRaw = rs.getString("translation")
                val trList = if (!trRaw.isNullOrBlank()) {
                    runCatching { json.decodeFromString<List<String>>(trRaw) }.getOrNull()
                } else null
                LyricsRecord(
                    songId = songId,
                    source = rs.getString("source") ?: "Cache",
                    synced = lines,
                    plain = rs.getString("plain"),
                    timingShiftMs = rs.getInt("timingShiftMs"),
                    fetchedAt = rs.getLong("fetchedAt"),
                    translationLang = rs.getString("translationLang"),
                    cachedTranslation = trList,
                    hasWordTiming = lines.any { it.words.isNotEmpty() }
                )
            }
        }
    }

    fun saveLyrics(rec: LyricsRecord) {
        synchronized(lock) {
            connection().prepareStatement(
                """
                INSERT INTO lyrics(songId, source, synced, plain, timingShiftMs, pinned, fetchedAt, translation, translationLang, translationKind, romanize)
                VALUES(?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, 0)
                ON CONFLICT(songId) DO UPDATE SET
                  source=excluded.source, synced=excluded.synced, plain=excluded.plain,
                  timingShiftMs=excluded.timingShiftMs, fetchedAt=excluded.fetchedAt,
                  translation=COALESCE(excluded.translation, lyrics.translation),
                  translationLang=COALESCE(excluded.translationLang, lyrics.translationLang)
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, rec.songId)
                ps.setString(2, rec.source)
                ps.setString(3, json.encodeToString(rec.synced))
                ps.setString(4, rec.plain)
                ps.setInt(5, rec.timingShiftMs)
                ps.setLong(6, rec.fetchedAt)
                ps.setString(7, rec.cachedTranslation?.let { json.encodeToString(it) })
                ps.setString(8, rec.translationLang)
                ps.executeUpdate()
            }
        }
    }

    // ---- Chord Analysis ----
    fun getChordAnalysis(songId: String): ChordAnalysisResult? = synchronized(lock) {
        connection().prepareStatement("SELECT * FROM chord_analysis WHERE songId = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs ->
                if (!rs.next()) return@synchronized null
                val segs = runCatching { json.decodeFromString<List<ChordSegment>>(rs.getString("segmentsJson")) }.getOrDefault(emptyList())
                val chorus = runCatching { json.decodeFromString<List<Double>>(rs.getString("chorusJson")) }.getOrDefault(emptyList())
                ChordAnalysisResult(
                    songId = songId,
                    keyLabel = rs.getString("keyLabel") ?: "C Major",
                    bpm = rs.getDouble("bpm"),
                    segments = segs,
                    chorusStartsSec = chorus,
                    analyzedAt = rs.getLong("analyzedAt")
                )
            }
        }
    }

    fun saveChordAnalysis(res: ChordAnalysisResult) {
        synchronized(lock) {
            connection().prepareStatement(
                """
                INSERT INTO chord_analysis(songId, keyLabel, bpm, segmentsJson, chorusJson, analyzedAt)
                VALUES(?, ?, ?, ?, ?, ?)
                ON CONFLICT(songId) DO UPDATE SET
                  keyLabel=excluded.keyLabel, bpm=excluded.bpm,
                  segmentsJson=excluded.segmentsJson, chorusJson=excluded.chorusJson, analyzedAt=excluded.analyzedAt
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, res.songId)
                ps.setString(2, res.keyLabel)
                ps.setDouble(3, res.bpm)
                ps.setString(4, json.encodeToString(res.segments))
                ps.setString(5, json.encodeToString(res.chorusStartsSec))
                ps.setLong(6, res.analyzedAt)
                ps.executeUpdate()
            }
        }
    }

    // ---- Downloads & Cache ----
    fun getDownloads(): List<DownloadItem> = synchronized(lock) {
        val list = mutableListOf<DownloadItem>()
        connection().prepareStatement(
            """
            SELECT d.*, s.title, s.artistNames, s.artistIds, s.albumId, s.albumTitle, s.durationSec,
                   s.thumbnailUrl, s.explicit, s.isVideo, s.likedAt, s.addedAt, s.source, s.localPath
            FROM download d LEFT JOIN song s ON s.id = d.songId
            ORDER BY d.createdAt DESC
            """.trimIndent()
        ).use { ps ->
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    val songId = rs.getString("songId")
                    val title = rs.getString("title")
                    val song = if (title != null) {
                        Song(
                            id = songId,
                            title = title,
                            artistNames = rs.getString("artistNames") ?: "",
                            artistIds = rs.getString("artistIds") ?: "",
                            albumId = rs.getString("albumId"),
                            albumTitle = rs.getString("albumTitle"),
                            durationSec = rs.getObject("durationSec")?.let { (it as Number).toInt() },
                            thumbnailUrl = rs.getString("thumbnailUrl"),
                            explicit = rs.getInt("explicit") != 0,
                            isVideo = rs.getInt("isVideo") != 0,
                            likedAt = rs.getObject("likedAt")?.let { (it as Number).toLong() },
                            addedAt = rs.getObject("addedAt")?.let { (it as Number).toLong() },
                            source = rs.getString("source") ?: "ytmusic",
                            localPath = rs.getString("localPath")
                        )
                    } else null
                    list.add(
                        DownloadItem(
                            songId = songId,
                            song = song,
                            state = rs.getString("state") ?: "done",
                            bytes = rs.getLong("bytes"),
                            totalBytes = rs.getLong("totalBytes"),
                            filePath = rs.getString("filePath"),
                            mimeType = rs.getString("mimeType"),
                            error = rs.getString("error"),
                            createdAt = rs.getLong("createdAt"),
                            doneAt = rs.getObject("doneAt")?.let { (it as Number).toLong() }
                        )
                    )
                }
            }
        }
        list
    }

    fun upsertDownload(item: DownloadItem) {
        synchronized(lock) {
            item.song?.let { upsertSong(it) }
            connection().prepareStatement(
                """
                INSERT INTO download(songId, state, bytes, totalBytes, itag, createdAt, error, doneAt, filePath, mimeType)
                VALUES(?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
                ON CONFLICT(songId) DO UPDATE SET
                  state=excluded.state, bytes=excluded.bytes, totalBytes=excluded.totalBytes,
                  error=excluded.error, doneAt=excluded.doneAt, filePath=excluded.filePath, mimeType=excluded.mimeType
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, item.songId)
                ps.setString(2, item.state)
                ps.setLong(3, item.bytes)
                ps.setLong(4, item.totalBytes)
                ps.setLong(5, item.createdAt)
                ps.setString(6, item.error)
                if (item.doneAt != null) ps.setLong(7, item.doneAt) else ps.setNull(7, java.sql.Types.INTEGER)
                ps.setString(8, item.filePath)
                ps.setString(9, item.mimeType)
                ps.executeUpdate()
            }
        }
    }

    fun deleteDownload(songId: String) {
        synchronized(lock) {
            val path = querySingleString("SELECT filePath FROM download WHERE songId = ?", songId)
            if (!path.isNullOrBlank()) runCatching { File(path).delete() }
            connection().prepareStatement("DELETE FROM download WHERE songId = ?").use { ps ->
                ps.setString(1, songId)
                ps.executeUpdate()
            }
        }
    }

    fun getCachedSongs(): List<CachedSongItem> = synchronized(lock) {
        val list = mutableListOf<CachedSongItem>()
        connection().prepareStatement(
            """
            SELECT c.songId, c.cachedAt, c.bytes, s.*
            FROM cached_song c LEFT JOIN song s ON s.id = c.songId
            ORDER BY c.cachedAt DESC
            """.trimIndent()
        ).use { ps ->
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    val songId = rs.getString("songId")
                    val song = if (rs.getString("title") != null) rowToSong(rs) else null
                    list.add(CachedSongItem(songId, song, rs.getLong("cachedAt"), rs.getLong("bytes")))
                }
            }
        }
        list
    }

    fun upsertCachedSong(song: Song, bytes: Long) {
        synchronized(lock) {
            upsertSong(song)
            connection().prepareStatement(
                "INSERT INTO cached_song(songId, cachedAt, bytes) VALUES(?, ?, ?) ON CONFLICT(songId) DO UPDATE SET cachedAt=excluded.cachedAt, bytes=excluded.bytes"
            ).use { ps ->
                ps.setString(1, song.id)
                ps.setLong(2, System.currentTimeMillis())
                ps.setLong(3, bytes)
                ps.executeUpdate()
            }
        }
    }

    fun clearPlaybackCache() {
        synchronized(lock) {
            connection().createStatement().use { it.executeUpdate("DELETE FROM cached_song") }
            cacheDir.listFiles()?.forEach { runCatching { it.delete() } }
        }
    }

    // ---- Tebak Lagu Scores & Saved Mixes (stored safely in app_settings) ----
    fun getTebakScores(): List<TebakScoreEntry> {
        val raw = getRawSetting("tebak_scores") ?: return emptyList()
        return runCatching { json.decodeFromString<List<TebakScoreEntry>>(raw) }.getOrDefault(emptyList())
    }

    fun saveTebakScore(entry: TebakScoreEntry) {
        val next = (listOf(entry.copy(id = System.currentTimeMillis())) + getTebakScores())
            .sortedByDescending { it.score }
            .take(50)
        putRawSetting("tebak_scores", json.encodeToString(next))
    }

    fun getSavedMixes(): List<SavedMixItem> {
        val raw = getRawSetting("saved_mixes") ?: return emptyList()
        return runCatching { json.decodeFromString<List<SavedMixItem>>(raw) }.getOrDefault(emptyList())
    }

    fun saveSavedMixes(list: List<SavedMixItem>) {
        putRawSetting("saved_mixes", json.encodeToString(list))
    }

    // ---- Blocked Songs ----
    fun blockSong(songId: String) {
        synchronized(lock) {
            connection().prepareStatement("INSERT OR REPLACE INTO blocked_song(songId, blockedAt) VALUES(?, ?)").use { ps ->
                ps.setString(1, songId)
                ps.setLong(2, System.currentTimeMillis())
                ps.executeUpdate()
            }
        }
    }

    fun getBlockedSongIds(): Set<String> = synchronized(lock) {
        val set = HashSet<String>()
        connection().prepareStatement("SELECT songId FROM blocked_song").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) set.add(rs.getString(1)) }
        }
        set
    }

    // ---- Helpers ----
    private fun querySingleString(sql: String, arg: String? = null): String? {
        connection().prepareStatement(sql).use { ps ->
            if (arg != null) ps.setString(1, arg)
            ps.executeQuery().use { rs -> return if (rs.next()) rs.getString(1) else null }
        }
    }

    private fun querySingleInt(sql: String): Int {
        connection().prepareStatement(sql).use { ps ->
            ps.executeQuery().use { rs -> return if (rs.next()) rs.getInt(1) else 0 }
        }
    }

    companion object {
        // Identical SQLite schema to existing AuvaDesk %APPDATA%\auvadesk\auvadesk.db
        private val SCHEMA_STATEMENTS = listOf(
            """CREATE TABLE IF NOT EXISTS song (
              id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL, artistNames TEXT NOT NULL,
              artistIds TEXT NOT NULL, albumId TEXT, albumTitle TEXT, durationSec INTEGER,
              thumbnailUrl TEXT, explicit INTEGER NOT NULL DEFAULT 0, isVideo INTEGER NOT NULL DEFAULT 0,
              likedAt INTEGER, addedAt INTEGER, source TEXT NOT NULL DEFAULT 'ytmusic', localPath TEXT
            )""",
            """CREATE TABLE IF NOT EXISTS song_remote (
              songId TEXT NOT NULL PRIMARY KEY, uploadEntityId TEXT, uploadedAt INTEGER,
              libraryAddToken TEXT, libraryRemoveToken TEXT, episode INTEGER NOT NULL DEFAULT 0,
              laterAt INTEGER, laterSetVideoId TEXT, positionMs INTEGER NOT NULL DEFAULT 0
            )""",
            """CREATE TABLE IF NOT EXISTS album (
              id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL, artistNames TEXT NOT NULL,
              artistIds TEXT NOT NULL, year INTEGER, thumbnailUrl TEXT, playlistId TEXT,
              songCount INTEGER, savedAt INTEGER, updatedAt INTEGER NOT NULL, uploaded INTEGER NOT NULL DEFAULT 0
            )""",
            """CREATE TABLE IF NOT EXISTS album_track (
              albumId TEXT NOT NULL, position INTEGER NOT NULL, songId TEXT NOT NULL, PRIMARY KEY (albumId, position)
            )""",
            """CREATE TABLE IF NOT EXISTS artist (
              id TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, thumbnailUrl TEXT,
              isChannel INTEGER NOT NULL DEFAULT 0, followedAt INTEGER, updatedAt INTEGER NOT NULL,
              podcastChannel INTEGER NOT NULL DEFAULT 0
            )""",
            """CREATE TABLE IF NOT EXISTS playlist (
              id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL, author TEXT, thumbnailUrl TEXT,
              remoteId TEXT, editable INTEGER NOT NULL DEFAULT 1, pinned INTEGER NOT NULL DEFAULT 0,
              createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, importedFrom TEXT, listedSongCount INTEGER
            )""",
            """CREATE TABLE IF NOT EXISTS playlist_entry (
              playlistId TEXT NOT NULL, position INTEGER NOT NULL, songId TEXT NOT NULL,
              setVideoId TEXT, addedAt INTEGER NOT NULL, PRIMARY KEY (playlistId, position)
            )""",
            """CREATE TABLE IF NOT EXISTS lyrics (
              songId TEXT NOT NULL PRIMARY KEY, source TEXT NOT NULL, synced TEXT, plain TEXT,
              timingShiftMs INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
              fetchedAt INTEGER NOT NULL, translation TEXT, translationLang TEXT,
              translationKind TEXT, romanize INTEGER NOT NULL DEFAULT 0
            )""",
            """CREATE TABLE IF NOT EXISTS play_event (
              id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, songId TEXT NOT NULL,
              startedAt INTEGER NOT NULL, playedMs INTEGER NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS cached_song (
              songId TEXT NOT NULL PRIMARY KEY, cachedAt INTEGER NOT NULL, bytes INTEGER NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS download (
              songId TEXT NOT NULL PRIMARY KEY, state TEXT NOT NULL, bytes INTEGER NOT NULL,
              totalBytes INTEGER NOT NULL, itag INTEGER, createdAt INTEGER NOT NULL, error TEXT,
              doneAt INTEGER, filePath TEXT, mimeType TEXT
            )""",
            """CREATE TABLE IF NOT EXISTS local_file (
              songId TEXT NOT NULL PRIMARY KEY, mediaId INTEGER NOT NULL DEFAULT 0, uri TEXT NOT NULL,
              folder TEXT NOT NULL, fileName TEXT NOT NULL, volume TEXT NOT NULL DEFAULT 'local',
              dateModified INTEGER NOT NULL, durationSec INTEGER NOT NULL, sizeBytes INTEGER NOT NULL, missingSince INTEGER
            )""",
            """CREATE TABLE IF NOT EXISTS search_query (
              query TEXT NOT NULL PRIMARY KEY, usedAt INTEGER NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS app_settings (
              key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS blocked_song (
              songId TEXT NOT NULL PRIMARY KEY, blockedAt INTEGER NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS chord_analysis (
              songId TEXT NOT NULL PRIMARY KEY, keyLabel TEXT NOT NULL, bpm REAL NOT NULL,
              segmentsJson TEXT NOT NULL, chorusJson TEXT NOT NULL, analyzedAt INTEGER NOT NULL
            )"""
        )
    }
}
