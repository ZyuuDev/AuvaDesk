package com.auvadesk.core

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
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
 * 100% lossless SQLite storage opening the existing %APPDATA%\auvadesk\auvadesk.db file.
 * Supports full backward-compatible reading of v2 keys (`main`, `queue_state`, `tebak_scores`,
 * `chord_analysis` startMs/endMs & chorusRatios, and `lyrics.translation`).
 * Creates a safe one-time v2 backup (.v2-backup.db) before first write.
 */
class AuvaDatabase(private val dataDir: File = PublishConfigManager.getAppDataDir()) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        isLenient = true
        coerceInputValues = true
    }

    val dbFile: File = File(dataDir, "auvadesk.db")
    val downloadsDir: File = File(dataDir, "downloads").apply { mkdirs() }
    val cacheDir: File = File(dataDir, "cache").apply { mkdirs() }
    val mixesDir: File = File(dataDir, "mixes").apply { mkdirs() }

    @Volatile
    private var conn: Connection? = null
    @Volatile
    private var isClosed = false
    private val lock = Any()

    fun init() {
        synchronized(lock) {
            isClosed = false
            dataDir.mkdirs()
            // Automatic one-time safety backup of existing database (including WAL sidecars if present)
            val v2Backup = File(dataDir, "auvadesk.v2-backup.db")
            if (dbFile.exists() && dbFile.length() > 0 && !v2Backup.exists()) {
                runCatching {
                    dbFile.copyTo(v2Backup, overwrite = false)
                    val wal = File(dataDir, "auvadesk.db-wal")
                    if (wal.exists()) wal.copyTo(File(dataDir, "auvadesk.v2-backup.db-wal"), overwrite = true)
                }
            }
            Class.forName("org.sqlite.JDBC")
            val c = DriverManager.getConnection("jdbc:sqlite:${dbFile.absolutePath}")
            c.createStatement().use { st ->
                st.execute("PRAGMA journal_mode=WAL;")
                st.execute("PRAGMA synchronous=NORMAL;")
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
        if (isClosed) throw IllegalStateException("AuvaDatabase is closed")
        return conn ?: synchronized(lock) {
            if (isClosed) throw IllegalStateException("AuvaDatabase is closed")
            if (conn == null) init()
            conn!!
        }
    }

    fun close() {
        synchronized(lock) {
            isClosed = true
            runCatching { conn?.close() }
            conn = null
        }
    }

    fun getDbSizeBytes(): Long = if (dbFile.exists()) dbFile.length() else 0L

    // ---- Settings (lossless fallback to v2 key `main`) ----
    fun getSettings(): AppSettings {
        synchronized(lock) {
            if (isClosed) return AppSettings()
            val raw = querySingleString("SELECT value FROM app_settings WHERE key = 'settings'")
                ?: querySingleString("SELECT value FROM app_settings WHERE key = 'main'")
            if (raw.isNullOrBlank()) return AppSettings()
            return runCatching { json.decodeFromString(AppSettings.serializer(), raw) }
                .getOrElse { AppSettings() }
        }
    }

    fun saveSettings(settings: AppSettings) {
        synchronized(lock) {
            if (isClosed) return
            val encoded = json.encodeToString(AppSettings.serializer(), settings)
            putRawSettingLocked("settings", encoded)
        }
    }

    fun putRawSetting(key: String, value: String) {
        synchronized(lock) {
            if (isClosed) return
            putRawSettingLocked(key, value)
        }
    }

    private fun putRawSettingLocked(key: String, value: String) {
        connection().prepareStatement(
            "INSERT INTO app_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
        ).use { ps ->
            ps.setString(1, key)
            ps.setString(2, value)
            ps.executeUpdate()
        }
    }

    fun getRawSetting(key: String): String? = synchronized(lock) {
        if (isClosed) return@synchronized null
        querySingleString("SELECT value FROM app_settings WHERE key = ?", key)
    }

    // ---- Queue persistence (lossless fallback to v2 key `queue_state` + metadata cleanup) ----
    fun loadPersistedQueue(): PersistedQueueState? {
        val raw = getRawSetting("persisted_queue") ?: getRawSetting("queue_state") ?: return null
        val parsed = runCatching { json.decodeFromString(PersistedQueueState.serializer(), raw) }.getOrNull() ?: return null
        val cleanedQueue = parsed.queue.map { sanitizeSongMeta(it) }
        return parsed.copy(queue = cleanedQueue)
    }

    fun savePersistedQueue(state: PersistedQueueState) {
        putRawSetting("persisted_queue", json.encodeToString(PersistedQueueState.serializer(), state))
    }

    private fun sanitizeSongMeta(song: Song): Song {
        // Fix legacy rows where duration ("• 3.25" or "• 3:25") leaked into artistNames and durationSec was null
        val m = Regex("^(.*?)\\s*[•·]\\s*(\\d{1,2})[:.](\\d{2})(?:[:.](\\d{2}))?\\s*$").find(song.artistNames.trim())
        if (m != null) {
            val cleanArtist = m.groupValues[1].trim().ifEmpty { song.artistNames }
            val a = m.groupValues[2].toIntOrNull()
            val b = m.groupValues[3].toIntOrNull()
            val c = m.groupValues[4].toIntOrNull()
            val parsedDur = if (a != null && b != null) {
                if (c != null) a * 3600 + b * 60 + c else a * 60 + b
            } else null
            return song.copy(
                artistNames = cleanArtist,
                durationSec = song.durationSec ?: parsedDur
            )
        }
        return song
    }

    // ---- Songs ----
    private fun rowToSong(rs: ResultSet): Song = sanitizeSongMeta(
        Song(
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
    )

    fun upsertSong(song: Song) {
        synchronized(lock) {
            if (isClosed) return
            upsertSongLocked(sanitizeSongMeta(song))
        }
    }

    private fun upsertSongLocked(song: Song) {
        connection().prepareStatement(
            """
            INSERT INTO song(id, title, artistNames, artistIds, albumId, albumTitle, durationSec, thumbnailUrl, explicit, isVideo, likedAt, addedAt, source, localPath)
            VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              title = CASE WHEN excluded.title != '' THEN excluded.title ELSE song.title END,
              artistNames = CASE WHEN excluded.artistNames != '' THEN excluded.artistNames ELSE song.artistNames END,
              artistIds = CASE WHEN excluded.artistIds != '' THEN excluded.artistIds ELSE song.artistIds END,
              albumId = COALESCE(excluded.albumId, song.albumId),
              albumTitle = COALESCE(excluded.albumTitle, song.albumTitle),
              durationSec = COALESCE(excluded.durationSec, song.durationSec),
              thumbnailUrl = COALESCE(excluded.thumbnailUrl, song.thumbnailUrl),
              explicit = CASE WHEN excluded.explicit = 1 THEN 1 ELSE song.explicit END,
              isVideo = CASE WHEN excluded.isVideo = 1 THEN 1 ELSE song.isVideo END,
              likedAt = COALESCE(song.likedAt, excluded.likedAt),
              source = CASE WHEN excluded.source != '' THEN excluded.source ELSE song.source END,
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

    fun getSong(songId: String): Song? = synchronized(lock) {
        if (isClosed) return@synchronized null
        connection().prepareStatement("SELECT * FROM song WHERE id = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs -> if (rs.next()) rowToSong(rs) else null }
        }
    }

    fun getLikedSongs(): List<Song> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
        val list = mutableListOf<Song>()
        connection().prepareStatement("SELECT * FROM song WHERE likedAt IS NOT NULL ORDER BY likedAt DESC").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    fun getLikedSongIds(): Set<String> = synchronized(lock) {
        if (isClosed) return@synchronized emptySet()
        val set = HashSet<String>()
        connection().prepareStatement("SELECT id FROM song WHERE likedAt IS NOT NULL").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) set.add(rs.getString(1)) }
        }
        set
    }

    fun toggleLike(song: Song): Boolean {
        synchronized(lock) {
            if (isClosed) return false
            upsertSongLocked(sanitizeSongMeta(song))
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
            if (isClosed) return
            upsertSongLocked(sanitizeSongMeta(song))
            connection().prepareStatement("UPDATE song SET likedAt = ? WHERE id = ?").use { ps ->
                if (liked) ps.setLong(1, System.currentTimeMillis()) else ps.setNull(1, java.sql.Types.INTEGER)
                ps.setString(2, song.id)
                ps.executeUpdate()
            }
        }
    }

    fun replaceAllLikes(songs: List<Song>) {
        synchronized(lock) {
            if (isClosed) return
            val c = connection()
            c.autoCommit = false
            try {
                c.createStatement().use { it.executeUpdate("UPDATE song SET likedAt = NULL") }
                songs.forEach { s ->
                    upsertSongLocked(sanitizeSongMeta(s))
                    c.prepareStatement("UPDATE song SET likedAt = ? WHERE id = ?").use { ps ->
                        ps.setLong(1, s.likedAt ?: System.currentTimeMillis())
                        ps.setString(2, s.id)
                        ps.executeUpdate()
                    }
                }
                c.commit()
            } catch (e: Exception) {
                runCatching { c.rollback() }
                throw e
            } finally {
                runCatching { c.autoCommit = true }
            }
        }
    }

    fun getLocalSongs(): List<Song> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
        val list = mutableListOf<Song>()
        connection().prepareStatement("SELECT * FROM song WHERE source = 'local' ORDER BY addedAt DESC").use { ps ->
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rowToSong(rs)) }
        }
        list
    }

    fun replaceLocalSongs(songs: List<Song>) {
        synchronized(lock) {
            if (isClosed) return
            val c = connection()
            val validIds = songs.map { it.id }.toSet()
            c.autoCommit = false
            try {
                songs.forEach { upsertSongLocked(it) }
                // Prune deleted local files that are not liked
                val existingLocalIds = mutableListOf<String>()
                c.prepareStatement("SELECT id FROM song WHERE source = 'local' AND likedAt IS NULL").use { ps ->
                    ps.executeQuery().use { rs -> while (rs.next()) existingLocalIds.add(rs.getString(1)) }
                }
                existingLocalIds.filter { it !in validIds }.forEach { deadId ->
                    c.prepareStatement("DELETE FROM song WHERE id = ?").use { ps ->
                        ps.setString(1, deadId)
                        ps.executeUpdate()
                    }
                }
                c.commit()
            } catch (e: Exception) {
                runCatching { c.rollback() }
                throw e
            } finally {
                runCatching { c.autoCommit = true }
            }
        }
    }

    fun getRecentUniqueSongs(limit: Int = 30): List<Song> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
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
        if (isClosed) return@synchronized emptyList()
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
            val cleanTitle = title.trim().ifEmpty { "Playlist Baru" }
            connection().prepareStatement(
                """
                INSERT INTO playlist(id, title, author, thumbnailUrl, remoteId, editable, pinned, createdAt, updatedAt, importedFrom, listedSongCount)
                VALUES(?, ?, ?, ?, NULL, 1, 0, ?, ?, ?, 0)
                """.trimIndent()
            ).use { ps ->
                ps.setString(1, id)
                ps.setString(2, cleanTitle)
                ps.setString(3, author)
                ps.setString(4, thumbnailUrl)
                ps.setLong(5, now)
                ps.setLong(6, now)
                ps.setString(7, importedFrom)
                ps.executeUpdate()
            }
            return Playlist(id = id, title = cleanTitle, author = author, thumbnailUrl = thumbnailUrl, createdAt = now, updatedAt = now, importedFrom = importedFrom, songCount = 0)
        }
    }

    fun renamePlaylist(playlistId: String, newTitle: String) {
        val clean = newTitle.trim()
        if (clean.isEmpty()) return
        synchronized(lock) {
            if (isClosed) return
            connection().prepareStatement("UPDATE playlist SET title = ?, updatedAt = ? WHERE id = ?").use { ps ->
                ps.setString(1, clean)
                ps.setLong(2, System.currentTimeMillis())
                ps.setString(3, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun setPlaylistCover(playlistId: String, coverUrlOrPath: String?) {
        synchronized(lock) {
            if (isClosed) return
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
            if (isClosed) return
            connection().prepareStatement("UPDATE playlist SET pinned = CASE WHEN pinned = 1 THEN 0 ELSE 1 END, updatedAt = ? WHERE id = ?").use { ps ->
                ps.setLong(1, System.currentTimeMillis())
                ps.setString(2, playlistId)
                ps.executeUpdate()
            }
        }
    }

    fun deletePlaylist(playlistId: String) {
        synchronized(lock) {
            if (isClosed) return
            val c = connection()
            c.autoCommit = false
            try {
                c.prepareStatement("DELETE FROM playlist_entry WHERE playlistId = ?").use { ps ->
                    ps.setString(1, playlistId)
                    ps.executeUpdate()
                }
                c.prepareStatement("DELETE FROM playlist WHERE id = ?").use { ps ->
                    ps.setString(1, playlistId)
                    ps.executeUpdate()
                }
                c.commit()
            } catch (e: Exception) {
                runCatching { c.rollback() }
                throw e
            } finally {
                runCatching { c.autoCommit = true }
            }
        }
    }

    fun getPlaylistSongs(playlistId: String): List<Song> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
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
            if (isClosed) return false
            val c = connection()
            c.autoCommit = false
            try {
                val cleanSong = sanitizeSongMeta(song)
                upsertSongLocked(cleanSong)
                val exists = c.prepareStatement("SELECT 1 FROM playlist_entry WHERE playlistId = ? AND songId = ?").use { ps ->
                    ps.setString(1, playlistId)
                    ps.setString(2, cleanSong.id)
                    ps.executeQuery().use { it.next() }
                }
                if (exists) {
                    c.rollback()
                    return false
                }
                val maxPos = c.prepareStatement("SELECT COALESCE(MAX(position), -1) FROM playlist_entry WHERE playlistId = ?").use { ps ->
                    ps.setString(1, playlistId)
                    ps.executeQuery().use { if (it.next()) it.getInt(1) else -1 }
                }
                val now = System.currentTimeMillis()
                c.prepareStatement("INSERT INTO playlist_entry(playlistId, position, songId, addedAt) VALUES(?, ?, ?, ?)").use { ps ->
                    ps.setString(1, playlistId)
                    ps.setInt(2, maxPos + 1)
                    ps.setString(3, cleanSong.id)
                    ps.setLong(4, now)
                    ps.executeUpdate()
                }
                c.prepareStatement(
                    "UPDATE playlist SET thumbnailUrl = COALESCE(thumbnailUrl, ?), updatedAt = ?, listedSongCount = COALESCE(listedSongCount, 0) + 1 WHERE id = ?"
                ).use { ps ->
                    ps.setString(1, cleanSong.thumbnailUrl?.takeIf { it.isNotBlank() })
                    ps.setLong(2, now)
                    ps.setString(3, playlistId)
                    ps.executeUpdate()
                }
                c.commit()
                return true
            } catch (e: Exception) {
                runCatching { c.rollback() }
                throw e
            } finally {
                runCatching { c.autoCommit = true }
            }
        }
    }

    fun removeSongFromPlaylist(playlistId: String, songId: String) {
        synchronized(lock) {
            if (isClosed) return
            val c = connection()
            c.autoCommit = false
            try {
                c.prepareStatement("DELETE FROM playlist_entry WHERE playlistId = ? AND songId = ?").use { ps ->
                    ps.setString(1, playlistId)
                    ps.setString(2, songId)
                    ps.executeUpdate()
                }
                c.prepareStatement("UPDATE playlist SET updatedAt = ? WHERE id = ?").use { ps ->
                    ps.setLong(1, System.currentTimeMillis())
                    ps.setString(2, playlistId)
                    ps.executeUpdate()
                }
                c.commit()
            } catch (e: Exception) {
                runCatching { c.rollback() }
                throw e
            } finally {
                runCatching { c.autoCommit = true }
            }
        }
    }

    // ---- Play History, Stats & Streak ----

    /**
     * Upserts a single play_event row per listening session so 30s live checkpoints update playedMs
     * in place instead of inflating totalPlays 8x per song!
     */
    fun upsertPlaySession(existingEventId: Long?, song: Song, totalPlayedMs: Long, startedAt: Long): Long? {
        if (totalPlayedMs < 3000L) return existingEventId
        synchronized(lock) {
            if (isClosed) return existingEventId
            upsertSongLocked(sanitizeSongMeta(song))
            if (existingEventId != null && existingEventId > 0L) {
                connection().prepareStatement("UPDATE play_event SET playedMs = ? WHERE id = ?").use { ps ->
                    ps.setLong(1, totalPlayedMs)
                    ps.setLong(2, existingEventId)
                    if (ps.executeUpdate() > 0) return existingEventId
                }
            }
            connection().prepareStatement(
                "INSERT INTO play_event(songId, startedAt, playedMs) VALUES(?, ?, ?)",
                java.sql.Statement.RETURN_GENERATED_KEYS
            ).use { ps ->
                ps.setString(1, song.id)
                ps.setLong(2, startedAt)
                ps.setLong(3, totalPlayedMs)
                ps.executeUpdate()
                ps.generatedKeys.use { keys ->
                    if (keys.next()) return keys.getLong(1)
                }
            }
            return existingEventId
        }
    }

    fun recordPlay(song: Song, playedMs: Long, startedAt: Long = System.currentTimeMillis()) {
        upsertPlaySession(null, song, playedMs, startedAt)
    }

    fun getPlayHistory(limit: Int = 200, query: String = ""): List<PlayHistoryItem> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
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
            if (isClosed) return
            connection().prepareStatement("DELETE FROM play_event WHERE id = ?").use { ps ->
                ps.setLong(1, eventId)
                ps.executeUpdate()
            }
        }
    }

    fun clearPlayHistory() {
        synchronized(lock) {
            if (isClosed) return
            connection().createStatement().use { it.executeUpdate("DELETE FROM play_event") }
        }
    }

    fun getStats(rangeDays: Int? = null): StatsSnapshot = synchronized(lock) {
        if (isClosed) return@synchronized StatsSnapshot()
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val nowMs = System.currentTimeMillis()
        val sinceMs = when {
            rangeDays == 1 -> today.atStartOfDay(zone).toInstant().toEpochMilli()
            rangeDays != null && rangeDays > 0 -> nowMs - rangeDays.toLong() * 86_400_000L
            else -> 0L
        }
        val since28dMs = nowMs - 28L * 86_400_000L
        val fmt = DateTimeFormatter.ISO_LOCAL_DATE

        val dayMsMap = HashMap<LocalDate, Long>()
        val dayPlayCount = HashMap<LocalDate, Int>()
        val hourly = IntArray(24)
        var totalPlays = 0
        var totalMs = 0L
        val songAgg = HashMap<String, Pair<Int, Long>>()
        val songAgg28d = HashMap<String, Pair<Int, Long>>()
        val artistAgg = HashMap<String, Triple<Int, Long, String?>>()
        val songMap = HashMap<String, Song>()
        val recentHistory = ArrayList<PlayHistoryItem>(30)

        connection().prepareStatement(
            """
            SELECT pe.id AS evId, pe.startedAt, pe.playedMs, s.*
            FROM play_event pe INNER JOIN song s ON s.id = pe.songId
            ORDER BY pe.startedAt DESC
            """.trimIndent()
        ).use { ps ->
            ps.executeQuery().use { rs ->
                while (rs.next()) {
                    val evId = rs.getLong("evId")
                    val started = rs.getLong("startedAt")
                    val played = rs.getLong("playedMs")
                    val song = rowToSong(rs)
                    if (recentHistory.size < 30) {
                        recentHistory.add(PlayHistoryItem(evId, song, started, played))
                    }
                    val zdt = Instant.ofEpochMilli(started).atZone(zone)
                    val d = zdt.toLocalDate()
                    dayMsMap[d] = (dayMsMap[d] ?: 0L) + played
                    dayPlayCount[d] = (dayPlayCount[d] ?: 0) + 1
                    songMap[song.id] = song

                    if (started >= since28dMs) {
                        val c28 = songAgg28d[song.id] ?: (0 to 0L)
                        songAgg28d[song.id] = (c28.first + 1) to (c28.second + played)
                    }

                    if (started >= sinceMs) {
                        totalPlays++
                        totalMs += played
                        hourly[zdt.hour]++
                        val curS = songAgg[song.id] ?: (0 to 0L)
                        songAgg[song.id] = (curS.first + 1) to (curS.second + played)

                        val primaryArtist = song.artistNames.split(",", "&", "•", "·").firstOrNull()?.trim().orEmpty().ifEmpty { "Unknown" }
                        val curA = artistAgg[primaryArtist] ?: Triple(0, 0L, song.thumbnailUrl)
                        artistAgg[primaryArtist] = Triple(curA.first + 1, curA.second + played, curA.third ?: song.thumbnailUrl)
                    }
                }
            }
        }

        // Streak calculation with real 15-minute 1-day Streak Recovery!
        val activeDays = dayMsMap.filter { it.value >= 15_000L }.keys.toMutableSet()
        val todayMs = dayMsMap[today] ?: 0L
        val yesterday = today.minusDays(1)
        val twoDaysAgo = today.minusDays(2)
        var recoveredToday = false
        if (!activeDays.contains(yesterday) && activeDays.contains(twoDaysAgo) && todayMs >= 15 * 60_000L) {
            activeDays.add(yesterday)
            recoveredToday = true
        }

        var currentStreak = 0
        var cursor = if (activeDays.contains(today)) today else yesterday
        while (activeDays.contains(cursor)) {
            currentStreak++
            cursor = cursor.minusDays(1)
        }
        var longestStreak = currentStreak
        val sortedDays = activeDays.sorted()
        var run = 0
        for (i in sortedDays.indices) {
            if (i == 0 || sortedDays[i] == sortedDays[i - 1].plusDays(1)) run++ else run = 1
            if (run > longestStreak) longestStreak = run
        }

        val monday = today.minusDays((today.dayOfWeek.value - 1).toLong())
        val weeklyMinutes = (0..6).map { offset ->
            val d = monday.plusDays(offset.toLong())
            ((dayMsMap[d] ?: 0L) / 60_000L).toInt()
        }
        val todayMin = (todayMs / 60_000L).toInt()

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

        val topSongs28d = songAgg28d.entries
            .sortedByDescending { it.value.first * 1000L + it.value.second / 60_000L }
            .take(10)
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
            topSongs28d = topSongs28d,
            topArtists = topArtists,
            streakRecoveredToday = recoveredToday,
            hourlyPlays = hourly.toList(),
            dailyPlays = daily14,
            recentHistory = recentHistory
        )
    }

    // ---- Search History ----
    fun recordSearch(query: String) {
        val q = query.trim()
        if (q.isEmpty()) return
        synchronized(lock) {
            if (isClosed) return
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
        if (isClosed) return@synchronized emptyList()
        val list = mutableListOf<String>()
        connection().prepareStatement("SELECT query FROM search_query ORDER BY usedAt DESC LIMIT ?").use { ps ->
            ps.setInt(1, limit)
            ps.executeQuery().use { rs -> while (rs.next()) list.add(rs.getString(1)) }
        }
        list
    }

    fun removeSearch(query: String) {
        synchronized(lock) {
            if (isClosed) return
            connection().prepareStatement("DELETE FROM search_query WHERE query = ?").use { ps ->
                ps.setString(1, query)
                ps.executeUpdate()
            }
        }
    }

    fun clearSearches() {
        synchronized(lock) {
            if (isClosed) return
            connection().createStatement().use { it.executeUpdate("DELETE FROM search_query") }
        }
    }

    // ---- Lyrics Cache (lossless v2 translation support) ----
    fun getCachedLyrics(songId: String): LyricsRecord? = synchronized(lock) {
        if (isClosed) return@synchronized null
        connection().prepareStatement("SELECT * FROM lyrics WHERE songId = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs ->
                if (!rs.next()) return@synchronized null
                val syncedRaw = rs.getString("synced")
                val rawLines = if (!syncedRaw.isNullOrBlank()) {
                    runCatching { json.decodeFromString<List<LyricLine>>(syncedRaw) }.getOrDefault(emptyList())
                } else emptyList()
                val trRaw = rs.getString("translation")
                val trList = if (!trRaw.isNullOrBlank()) {
                    runCatching { json.decodeFromString<List<String>>(trRaw) }
                        .getOrElse { trRaw.lines().takeIf { l -> l.isNotEmpty() } }
                } else null
                val mergedLines = if (trList != null && rawLines.isNotEmpty()) {
                    rawLines.mapIndexed { idx, line ->
                        if (line.translated.isNullOrBlank()) line.copy(translated = trList.getOrNull(idx)) else line
                    }
                } else rawLines
                LyricsRecord(
                    songId = songId,
                    source = rs.getString("source") ?: "Cache",
                    synced = mergedLines,
                    plain = rs.getString("plain"),
                    timingShiftMs = rs.getInt("timingShiftMs"),
                    fetchedAt = rs.getLong("fetchedAt"),
                    translationLang = rs.getString("translationLang"),
                    cachedTranslation = trList,
                    availableSources = LyricsAndChordsEngine.ALL_PROVIDERS,
                    hasWordTiming = mergedLines.any { it.words.isNotEmpty() }
                )
            }
        }
    }

    fun saveLyrics(rec: LyricsRecord) {
        synchronized(lock) {
            if (isClosed) return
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

    // ---- Chord Analysis (lossless v2 startMs/endMs & chorusRatios compatibility!) ----
    fun getChordAnalysis(songId: String): ChordAnalysisResult? = synchronized(lock) {
        if (isClosed) return@synchronized null
        connection().prepareStatement("SELECT * FROM chord_analysis WHERE songId = ?").use { ps ->
            ps.setString(1, songId)
            ps.executeQuery().use { rs ->
                if (!rs.next()) return@synchronized null
                val segRaw = rs.getString("segmentsJson") ?: "[]"
                val segs = parseChordSegmentsCompat(segRaw)
                if (segs.isEmpty()) return@synchronized null
                val chorusRaw = rs.getString("chorusJson") ?: "[]"
                val rawChorus = runCatching { json.decodeFromString<List<Double>>(chorusRaw) }.getOrDefault(emptyList())
                val maxEndSec = segs.maxOfOrNull { it.endSec } ?: 180.0
                // Convert v2 ratios (0..1) seamlessly to seconds
                val chorusSec = if (rawChorus.isNotEmpty() && rawChorus.all { it in 0.0..1.0 } && maxEndSec > 10.0) {
                    rawChorus.map { it * maxEndSec }
                } else rawChorus
                ChordAnalysisResult(
                    songId = songId,
                    keyLabel = rs.getString("keyLabel") ?: "C Major",
                    bpm = rs.getDouble("bpm").takeIf { it > 20.0 } ?: 110.0,
                    segments = segs,
                    chorusStartsSec = chorusSec,
                    analyzedAt = rs.getLong("analyzedAt")
                )
            }
        }
    }

    private fun parseChordSegmentsCompat(raw: String): List<ChordSegment> {
        return runCatching {
            val arr = json.parseToJsonElement(raw).jsonArray
            arr.mapNotNull { el ->
                val obj = el as? JsonObject ?: return@mapNotNull null
                val chord = obj["chord"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                val startSec = obj["startSec"]?.jsonPrimitive?.doubleOrNull
                    ?: obj["startMs"]?.jsonPrimitive?.doubleOrNull?.div(1000.0)
                    ?: return@mapNotNull null
                val endSec = obj["endSec"]?.jsonPrimitive?.doubleOrNull
                    ?: obj["endMs"]?.jsonPrimitive?.doubleOrNull?.div(1000.0)
                    ?: (startSec + 2.0)
                val conf = obj["confidence"]?.jsonPrimitive?.doubleOrNull ?: 0.85
                ChordSegment(startSec, endSec, chord, conf)
            }
        }.getOrDefault(emptyList())
    }

    fun saveChordAnalysis(res: ChordAnalysisResult) {
        synchronized(lock) {
            if (isClosed) return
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
        if (isClosed) return@synchronized emptyList()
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
                        sanitizeSongMeta(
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
            if (isClosed) return
            item.song?.let { upsertSongLocked(sanitizeSongMeta(it)) }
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
            if (isClosed) return
            val path = querySingleString("SELECT filePath FROM download WHERE songId = ?", songId)
            if (!path.isNullOrBlank()) {
                runCatching {
                    val f = File(path).canonicalFile
                    if (f.path.startsWith(downloadsDir.canonicalPath)) f.delete()
                }
            }
            connection().prepareStatement("DELETE FROM download WHERE songId = ?").use { ps ->
                ps.setString(1, songId)
                ps.executeUpdate()
            }
        }
    }

    fun getCachedSongs(): List<CachedSongItem> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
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
            if (isClosed) return
            upsertSongLocked(sanitizeSongMeta(song))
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

    fun deleteCachedSong(songId: String) {
        synchronized(lock) {
            if (isClosed) return
            connection().prepareStatement("DELETE FROM cached_song WHERE songId = ?").use { ps ->
                ps.setString(1, songId)
                ps.executeUpdate()
            }
            runCatching { File(cacheDir, "$songId.m4a").delete() }
            runCatching { File(cacheDir, "$songId.webm").delete() }
        }
    }

    fun enforceCacheLimit(maxMb: Int) {
        val maxBytes = maxMb.coerceIn(64, 8192).toLong() * 1024L * 1024L
        synchronized(lock) {
            if (isClosed) return
            val rows = mutableListOf<Pair<String, Long>>()
            var total = 0L
            connection().prepareStatement("SELECT songId, bytes FROM cached_song ORDER BY cachedAt ASC").use { ps ->
                ps.executeQuery().use { rs ->
                    while (rs.next()) {
                        val id = rs.getString(1)
                        val b = rs.getLong(2)
                        rows.add(id to b)
                        total += b
                    }
                }
            }
            if (total <= maxBytes) return
            for ((id, b) in rows) {
                if (total <= maxBytes) break
                val delM4a = File(cacheDir, "$id.m4a").let { !it.exists() || it.delete() }
                val delWebm = File(cacheDir, "$id.webm").let { !it.exists() || it.delete() }
                if (delM4a && delWebm) {
                    connection().prepareStatement("DELETE FROM cached_song WHERE songId = ?").use { ps ->
                        ps.setString(1, id)
                        ps.executeUpdate()
                    }
                    total -= b
                }
            }
        }
    }

    fun clearPlaybackCache() {
        synchronized(lock) {
            if (isClosed) return
            val keptIds = HashSet<String>()
            cacheDir.listFiles()?.filter { it.isFile }?.forEach { f ->
                val deleted = runCatching { f.delete() }.getOrDefault(false)
                if (!deleted) keptIds.add(f.nameWithoutExtension)
            }
            if (keptIds.isEmpty()) {
                connection().createStatement().use { it.executeUpdate("DELETE FROM cached_song") }
            } else {
                val all = getCachedSongs()
                all.filter { it.songId !in keptIds }.forEach { item ->
                    connection().prepareStatement("DELETE FROM cached_song WHERE songId = ?").use { ps ->
                        ps.setString(1, item.songId)
                        ps.executeUpdate()
                    }
                }
            }
        }
    }

    // ---- Tebak Lagu Scores (lossless v2 + v3 parser, atomic save) ----
    fun getTebakScores(): List<TebakScoreEntry> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
        val raw = querySingleString("SELECT value FROM app_settings WHERE key = 'tebak_scores'") ?: return@synchronized emptyList()
        runCatching {
            val arr = json.parseToJsonElement(raw).jsonArray
            arr.mapNotNull { el ->
                val o = el as? JsonObject ?: return@mapNotNull null
                val idStr = o["id"]?.jsonPrimitive?.contentOrNull ?: "tb_${System.currentTimeMillis()}"
                val score = o["score"]?.jsonPrimitive?.intOrNull ?: 0
                val totalRounds = o["totalRounds"]?.jsonPrimitive?.intOrNull ?: 10
                val correctCount = o["correctCount"]?.jsonPrimitive?.intOrNull ?: (score / 100).coerceIn(0, totalRounds)
                val snippetSec = o["snippetSec"]?.jsonPrimitive?.intOrNull ?: 3
                val bestStreak = o["bestStreak"]?.jsonPrimitive?.intOrNull ?: 0
                val avgSec = o["avgSec"]?.jsonPrimitive?.doubleOrNull
                val mode = o["mode"]?.jsonPrimitive?.contentOrNull ?: "standard"
                val playedAt = o["playedAt"]?.jsonPrimitive?.longOrNull ?: System.currentTimeMillis()
                TebakScoreEntry(idStr, score, correctCount, totalRounds, snippetSec, bestStreak, avgSec, mode, playedAt)
            }.sortedByDescending { it.score }
        }.getOrDefault(emptyList())
    }

    fun saveTebakScore(entry: TebakScoreEntry) {
        synchronized(lock) {
            if (isClosed) return
            val existing = getTebakScores()
            val stamped = entry.copy(id = entry.id.ifBlank { "tb_${System.currentTimeMillis()}" })
            val next = (listOf(stamped) + existing)
                .sortedByDescending { it.score }
                .take(50)
            putRawSettingLocked("tebak_scores", json.encodeToString(next))
        }
    }

    fun getSavedMixes(): List<SavedMixItem> = synchronized(lock) {
        if (isClosed) return@synchronized emptyList()
        val raw = querySingleString("SELECT value FROM app_settings WHERE key = 'saved_mixes'") ?: return@synchronized emptyList()
        runCatching { json.decodeFromString<List<SavedMixItem>>(raw) }.getOrDefault(emptyList())
    }

    fun addSavedMix(item: SavedMixItem) {
        synchronized(lock) {
            if (isClosed) return
            val updated = listOf(item) + getSavedMixes()
            putRawSettingLocked("saved_mixes", json.encodeToString(updated))
        }
    }

    fun saveSavedMixes(list: List<SavedMixItem>) {
        synchronized(lock) {
            if (isClosed) return
            putRawSettingLocked("saved_mixes", json.encodeToString(list))
        }
    }

    // ---- Blocked Songs ----
    fun blockSong(songId: String) {
        synchronized(lock) {
            if (isClosed) return
            connection().prepareStatement("INSERT OR REPLACE INTO blocked_song(songId, blockedAt) VALUES(?, ?)").use { ps ->
                ps.setString(1, songId)
                ps.setLong(2, System.currentTimeMillis())
                ps.executeUpdate()
            }
        }
    }

    fun getBlockedSongIds(): Set<String> = synchronized(lock) {
        if (isClosed) return@synchronized emptySet()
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
            )""",
            "CREATE INDEX IF NOT EXISTS idx_play_event_started ON play_event(startedAt DESC)",
            "CREATE INDEX IF NOT EXISTS idx_play_event_song ON play_event(songId)",
            "CREATE INDEX IF NOT EXISTS idx_song_liked ON song(likedAt)",
            "CREATE INDEX IF NOT EXISTS idx_song_source ON song(source)",
            "CREATE INDEX IF NOT EXISTS idx_playlist_entry_pl ON playlist_entry(playlistId, position)"
        )
    }
}
