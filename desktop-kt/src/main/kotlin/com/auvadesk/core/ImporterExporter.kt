package com.auvadesk.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream

/**
 * Universal Importer / Exporter, Offline Audio Downloader, Local Music Scanner & GitHub Auto-Updater.
 * Supports:
 *  - CSV (Exportify, TuneMyMusic, Soundiiz) with column mapping, M3U/M3U8, TXT
 *  - Spotify / Apple Music / YouTube Music playlist links
 *  - Export playlist to CSV & M3U8, Backup & Restore (.auvadesk) with 1-click Undo
 *  - Full-length offline downloader + Save Copy (.m4a / .opus)
 *  - Local PC audio folder scanner (.mp3, .wav, .flac, .m4a, .webm, .ogg, .opus)
 *  - GitHub Releases v3.0.0 auto-update checker
 */
class ImporterExporter(
    private val db: AuvaDatabase,
    private val ytm: YouTubeMusicClient,
    private val http: OkHttpClient
) {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true; encodeDefaults = true }

    data class FileImportPreview(
        val fileName: String,
        val format: String,
        val headers: List<String>,
        val rows: List<List<String>>,
        val titleCol: Int,
        val artistCol: Int,
        val albumCol: Int
    )

    @Serializable
    private data class AuvaBackupBundle(
        val version: String = "3.0.0",
        val exportedAt: Long = System.currentTimeMillis(),
        val settings: AppSettings,
        val likedSongs: List<Song>,
        val playlists: List<BackupPlaylist>
    )

    @Serializable
    private data class BackupPlaylist(val playlist: Playlist, val songs: List<Song>)

    fun previewImportFile(file: File): FileImportPreview {
        val ext = file.extension.lowercase()
        val lines = file.readLines(Charsets.UTF_8).filter { it.isNotBlank() }
        if (ext == "m3u" || ext == "m3u8") {
            val rows = mutableListOf<List<String>>()
            var pendingInfo: String? = null
            for (line in lines) {
                if (line.startsWith("#EXTINF:")) {
                    pendingInfo = line.substringAfter(",", "").trim()
                } else if (!line.startsWith("#")) {
                    val info = pendingInfo ?: File(line).nameWithoutExtension
                    val parts = info.split(" - ", limit = 2)
                    if (parts.size == 2) rows.add(listOf(parts[1].trim(), parts[0].trim(), ""))
                    else rows.add(listOf(info.trim(), "", ""))
                    pendingInfo = null
                }
            }
            return FileImportPreview(file.name, "m3u", listOf("Judul", "Artis", "Album"), rows, 0, 1, 2)
        }
        if (ext == "csv") {
            fun splitCsv(row: String): List<String> {
                val out = mutableListOf<String>()
                val sb = StringBuilder()
                var inQ = false
                for (ch in row) {
                    when {
                        ch == '"' -> inQ = !inQ
                        ch == ',' && !inQ -> { out.add(sb.toString().trim()); sb.clear() }
                        else -> sb.append(ch)
                    }
                }
                out.add(sb.toString().trim())
                return out
            }
            val parsed = lines.map(::splitCsv)
            val headers = parsed.firstOrNull() ?: listOf("Title", "Artist", "Album")
            val rows = parsed.drop(1)
            val titleIdx = headers.indexOfFirst { it.contains("track", true) || it.contains("title", true) || it.contains("judul", true) || it.contains("name", true) }.takeIf { it >= 0 } ?: 0
            val artistIdx = headers.indexOfFirst { it.contains("artist", true) || it.contains("artis", true) }.takeIf { it >= 0 } ?: (if (headers.size > 1) 1 else 0)
            val albumIdx = headers.indexOfFirst { it.contains("album", true) }.takeIf { it >= 0 } ?: -1
            return FileImportPreview(file.name, "csv", headers, rows, titleIdx, artistIdx, albumIdx)
        }
        // TXT: "Artist - Title" or "Title"
        val rows = lines.map { line ->
            val parts = line.split(Regex("\\s+[-–]\\s+"), limit = 2)
            if (parts.size == 2) listOf(parts[1].trim(), parts[0].trim(), "") else listOf(line.trim(), "", "")
        }
        return FileImportPreview(file.name, "txt", listOf("Judul", "Artis", "Album"), rows, 0, 1, 2)
    }

    suspend fun commitImportedRows(
        playlistTitle: String,
        rows: List<List<String>>,
        titleCol: Int,
        artistCol: Int,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): Pair<Playlist, Int> = withContext(Dispatchers.IO) {
        val pl = db.createPlaylist(playlistTitle.ifBlank { "Playlist Impor" }, author = "Impor", importedFrom = "file")
        var matched = 0
        rows.take(100).forEachIndexed { idx, row ->
            val title = row.getOrNull(titleCol).orEmpty().trim()
            val artist = row.getOrNull(artistCol).orEmpty().trim()
            if (title.isNotEmpty()) {
                val res = ytm.search("$title $artist".trim(), filter = "songs")
                res.songs.firstOrNull()?.let { song ->
                    if (db.addSongToPlaylist(pl.id, song)) matched++
                }
            }
            onProgress(idx + 1, rows.size.coerceAtMost(100))
        }
        pl to matched
    }

    suspend fun resolveExternalLink(url: String): Triple<String, String, List<Song>> = withContext(Dispatchers.IO) {
        val trimmed = url.trim()
        // YouTube / YouTube Music playlist link
        val listId = Regex("[?&]list=([A-Za-z0-9_-]+)").find(trimmed)?.groupValues?.get(1)
        if (listId != null) {
            val col = ytm.fetchCollection(listId)
            return@withContext Triple(col.title, "YouTube Music", col.songs)
        }
        // Spotify / Apple Music web metadata scrape + YouTube Music matching
        val sourceLabel = when {
            trimmed.contains("spotify.com", true) -> "Spotify"
            trimmed.contains("music.apple.com", true) -> "Apple Music"
            else -> "Tautan"
        }
        val req = Request.Builder().url(trimmed).header("User-Agent", "Mozilla/5.0").get().build()
        val html = runCatching { http.newCall(req).execute().use { it.body?.string().orEmpty() } }.getOrDefault("")
        val pageTitle = Regex("<title>([^<]+)</title>", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)
            ?.replace(Regex("\\s*[-|]\\s*(Spotify|Apple Music).*$", RegexOption.IGNORE_CASE), "")?.trim()
            ?: "Playlist $sourceLabel"
        val queries = mutableListOf<String>()
        Regex("\"name\"\\s*:\\s*\"([^\"]{2,80})\"").findAll(html).take(25).forEach { m ->
            val t = m.groupValues[1].trim()
            if (t.isNotEmpty() && t !in queries) queries.add(t)
        }
        val songs = mutableListOf<Song>()
        val seen = HashSet<String>()
        for (q in queries.take(15)) {
            val r = ytm.search(q, filter = "songs")
            r.songs.firstOrNull()?.let { if (seen.add(it.id)) songs.add(it) }
        }
        Triple(pageTitle, sourceLabel, songs)
    }

    fun exportPlaylistCsv(playlist: Playlist, songs: List<Song>, outFile: File) {
        fun esc(s: String?) = "\"${(s ?: "").replace("\"", "\"\"")}\""
        val sb = StringBuilder("Title,Artist,Album,DurationSec,VideoId\n")
        for (s in songs) {
            sb.append("${esc(s.title)},${esc(s.artistNames)},${esc(s.albumTitle)},${s.durationSec ?: 0},${esc(s.id)}\n")
        }
        outFile.writeText(sb.toString(), Charsets.UTF_8)
    }

    fun exportPlaylistM3u8(playlist: Playlist, songs: List<Song>, outFile: File) {
        val sb = StringBuilder("#EXTM3U\n#PLAYLIST:${playlist.title}\n")
        for (s in songs) {
            sb.append("#EXTINF:${s.durationSec ?: -1},${s.artistNames} - ${s.title}\n")
            sb.append(s.localPath ?: "https://music.youtube.com/watch?v=${s.id}").append("\n")
        }
        outFile.writeText(sb.toString(), Charsets.UTF_8)
    }

    fun exportBackup(outFile: File): String {
        val pls = db.getPlaylists().map { BackupPlaylist(it, db.getPlaylistSongs(it.id)) }
        val bundle = AuvaBackupBundle(
            settings = db.getSettings(),
            likedSongs = db.getLikedSongs(),
            playlists = pls
        )
        outFile.writeText(json.encodeToString(bundle), Charsets.UTF_8)
        return "Cadangan tersimpan: ${bundle.likedSongs.size} lagu disukai, ${pls.size} playlist."
    }

    fun restoreBackup(inFile: File): String {
        // Save automatic pre-restore undo snapshot
        val undoFile = File(PublishConfigManager.getAppDataDir(), "pre-restore-undo.auvadesk")
        runCatching { exportBackup(undoFile) }

        val bundle = json.decodeFromString(AuvaBackupBundle.serializer(), inFile.readText(Charsets.UTF_8))
        db.saveSettings(bundle.settings)
        bundle.likedSongs.forEach { db.setSongLiked(it, true) }
        val existingTitles = db.getPlaylists().map { it.title }.toSet()
        var plAdded = 0
        for (bp in bundle.playlists) {
            if (bp.playlist.title !in existingTitles) {
                val created = db.createPlaylist(bp.playlist.title, bp.playlist.author, "backup", bp.playlist.thumbnailUrl)
                bp.songs.forEach { db.addSongToPlaylist(created.id, it) }
                plAdded++
            }
        }
        return "Cadangan dipulihkan: ${bundle.likedSongs.size} lagu disukai, $plAdded playlist baru."
    }

    fun canUndoRestore(): Boolean = File(PublishConfigManager.getAppDataDir(), "pre-restore-undo.auvadesk").exists()

    fun undoLastRestore(): String {
        val undoFile = File(PublishConfigManager.getAppDataDir(), "pre-restore-undo.auvadesk")
        if (!undoFile.exists()) return "Tidak ada cadangan sebelumnya."
        return restoreBackup(undoFile)
    }

    suspend fun downloadSongOffline(song: Song, onProgress: (DownloadItem) -> Unit): DownloadItem = withContext(Dispatchers.IO) {
        val initial = DownloadItem(song.id, song, "downloading", 0L, 0L)
        db.upsertDownload(initial)
        onProgress(initial)
        try {
            val stream = ytm.resolveAudioStream(song.id, "hifi", preferOpus = false)
            if (stream.url.isBlank()) error(stream.error ?: "Stream tidak tersedia")
            val ext = if (stream.mimeType.contains("webm")) "webm" else "m4a"
            val outFile = File(db.downloadsDir, "${song.id}.$ext")
            val total = stream.contentLength
            var written = 0L

            AudioDecoders.RangeChunkedInputStream(http, stream.url, stream.userAgent, total).use { input ->
                FileOutputStream(outFile).use { out ->
                    val buf = ByteArray(32768)
                    var lastEmit = 0L
                    while (true) {
                        val r = input.read(buf)
                        if (r <= 0) break
                        out.write(buf, 0, r)
                        written += r
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 250) {
                            lastEmit = now
                            onProgress(initial.copy(bytes = written, totalBytes = total.coerceAtLeast(written)))
                        }
                    }
                }
            }
            val done = DownloadItem(
                songId = song.id,
                song = song,
                state = "done",
                bytes = written,
                totalBytes = written,
                filePath = outFile.absolutePath,
                mimeType = stream.mimeType,
                doneAt = System.currentTimeMillis()
            )
            db.upsertDownload(done)
            onProgress(done)
            done
        } catch (e: Exception) {
            val fail = initial.copy(state = "error", error = e.message ?: "Gagal mengunduh")
            db.upsertDownload(fail)
            onProgress(fail)
            fail
        }
    }

    fun scanLocalFolders(folders: List<String>): List<Song> {
        val allowed = setOf("mp3", "wav", "flac", "m4a", "webm", "ogg", "opus")
        val found = mutableListOf<Song>()
        for (folderPath in folders) {
            val dir = File(folderPath)
            if (!dir.exists() || !dir.isDirectory) continue
            dir.walkTopDown().maxDepth(5).filter { it.isFile && it.extension.lowercase() in allowed }.forEach { f ->
                val base = f.nameWithoutExtension
                val parts = base.split(" - ", limit = 2)
                val artist = if (parts.size == 2) parts[0].trim() else (f.parentFile?.name ?: "Musik Lokal")
                val title = if (parts.size == 2) parts[1].trim() else base
                val song = Song(
                    id = "local_${f.absolutePath.hashCode().toUInt()}",
                    title = title,
                    artistNames = artist,
                    albumTitle = f.parentFile?.name,
                    durationSec = ((f.length() / 16000L).toInt()).coerceIn(10, 900),
                    source = "local",
                    localPath = f.absolutePath,
                    addedAt = f.lastModified()
                )
                db.upsertSong(song)
                found.add(song)
            }
        }
        return found
    }

    suspend fun checkGitHubUpdate(currentVersion: String = "3.0.0"): UpdateState = withContext(Dispatchers.IO) {
        val cfg = PublishConfigManager.getConfig()
        val url = "https://api.github.com/repos/${cfg.githubOwner}/${cfg.githubRepo}/releases/latest"
        runCatching {
            val req = Request.Builder().url(url).header("Accept", "application/vnd.github+json").header("User-Agent", "AuvaDesk/$currentVersion").get().build()
            http.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext UpdateState(status = "not-available", currentVersion = currentVersion)
                val body = res.body?.string() ?: "{}"
                val tag = Regex("\"tag_name\"\\s*:\\s*\"([^\"]+)\"").find(body)?.groupValues?.get(1)?.removePrefix("v") ?: currentVersion
                val notes = Regex("\"body\"\\s*:\\s*\"([^\"]*)\"").find(body)?.groupValues?.get(1)?.replace("\\n", "\n")
                val dl = Regex("\"browser_download_url\"\\s*:\\s*\"([^\"]+\\.exe)\"").find(body)?.groupValues?.get(1)
                val newer = tag != currentVersion && compareSemver(tag, currentVersion) > 0
                UpdateState(
                    status = if (newer) "available" else "not-available",
                    currentVersion = currentVersion,
                    latestVersion = tag,
                    releaseNotes = notes,
                    downloadUrl = dl
                )
            }
        }.getOrElse { UpdateState(status = "error", currentVersion = currentVersion, error = it.message) }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val diff = (pa.getOrElse(i) { 0 }) - (pb.getOrElse(i) { 0 })
            if (diff != 0) return diff
        }
        return 0
    }
}
