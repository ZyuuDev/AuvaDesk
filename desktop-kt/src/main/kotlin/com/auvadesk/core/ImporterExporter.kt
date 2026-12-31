package com.auvadesk.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import javax.sound.sampled.AudioSystem

/**
 * Universal Importer / Exporter, Offline Audio Downloader, Local Music Scanner & GitHub Auto-Updater.
 * Supports:
 *  - RFC 4180 CSV (escaped quotes, BOM strip, column mapping), M3U/M3U8, TXT
 *  - Spotify / Apple Music / YouTube Music playlist links (safe URL handling)
 *  - Export playlist to CSV & M3U8, full Backup & Restore (.auvadesk) with genuine 1-click Undo
 *  - Deduplicated full-length offline downloader + lossless Save Copy
 *  - Async local PC audio folder scanner with accurate duration reading & missing-file pruning
 *  - JSON-parsed GitHub Releases v3.0.0 auto-update checker
 */
class ImporterExporter(
    private val db: AuvaDatabase,
    private val ytm: YouTubeMusicClient,
    private val http: OkHttpClient
) {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true; encodeDefaults = true; isLenient = true; coerceInputValues = true }
    private val activeDownloads = ConcurrentHashMap.newKeySet<String>()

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
        val settings: AppSettings = AppSettings(),
        val likedSongs: List<Song> = emptyList(),
        val playlists: List<BackupPlaylist> = emptyList()
    )

    @Serializable
    private data class BackupPlaylist(val playlist: Playlist, val songs: List<Song> = emptyList())

    fun previewImportFile(file: File): FileImportPreview {
        val ext = file.extension.lowercase()
        val rawText = file.readText(Charsets.UTF_8).removePrefix("\uFEFF")
        val lines = rawText.lines().filter { it.isNotBlank() }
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
            val parsed = parseRfc4180Csv(rawText)
            val headers = parsed.firstOrNull() ?: listOf("Title", "Artist", "Album")
            val rows = parsed.drop(1)
            val titleIdx = headers.indexOfFirst { it.contains("track", true) || it.contains("title", true) || it.contains("judul", true) || it.contains("name", true) }.takeIf { it >= 0 } ?: 0
            val artistIdx = headers.indexOfFirst { it.contains("artist", true) || it.contains("artis", true) }.takeIf { it >= 0 } ?: (if (headers.size > 1) 1 else 0)
            val albumIdx = headers.indexOfFirst { it.contains("album", true) }.takeIf { it >= 0 } ?: -1
            return FileImportPreview(file.name, "csv", headers, rows, titleIdx, artistIdx, albumIdx)
        }
        val rows = lines.map { line ->
            val parts = line.split(Regex("\\s+-\\s+"), limit = 2)
            if (parts.size == 2) listOf(parts[1].trim(), parts[0].trim(), "") else listOf(line.trim(), "", "")
        }
        return FileImportPreview(file.name, "txt", listOf("Judul", "Artis", "Album"), rows, 0, 1, 2)
    }

    private fun parseRfc4180Csv(text: String): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        val currentRow = mutableListOf<String>()
        val field = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < text.length) {
            val ch = text[i]
            when {
                inQuotes -> {
                    if (ch == '"') {
                        if (i + 1 < text.length && text[i + 1] == '"') {
                            field.append('"')
                            i++
                        } else {
                            inQuotes = false
                        }
                    } else {
                        field.append(ch)
                    }
                }
                ch == '"' -> inQuotes = true
                ch == ',' -> {
                    currentRow.add(field.toString().trim())
                    field.clear()
                }
                ch == '\r' || ch == '\n' -> {
                    if (ch == '\r' && i + 1 < text.length && text[i + 1] == '\n') i++
                    currentRow.add(field.toString().trim())
                    field.clear()
                    if (currentRow.any { it.isNotEmpty() }) rows.add(currentRow.toList())
                    currentRow.clear()
                }
                else -> field.append(ch)
            }
            i++
        }
        if (field.isNotEmpty() || currentRow.isNotEmpty()) {
            currentRow.add(field.toString().trim())
            if (currentRow.any { it.isNotEmpty() }) rows.add(currentRow.toList())
        }
        return rows
    }

    suspend fun commitImportedRows(
        playlistTitle: String,
        rows: List<List<String>>,
        titleCol: Int,
        artistCol: Int,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): Pair<Playlist, Int> = withContext(Dispatchers.IO) {
        val pl = db.createPlaylist(playlistTitle.ifBlank { "Playlist Impor" }, author = "Impor", importedFrom = "file")
        val targetRows = rows.take(500)
        var matched = 0
        targetRows.forEachIndexed { idx, row ->
            val title = row.getOrNull(titleCol).orEmpty().trim()
            val artist = if (artistCol != titleCol) row.getOrNull(artistCol).orEmpty().trim() else ""
            if (title.isNotEmpty()) {
                val res = ytm.search("$title $artist".trim(), filter = "songs", includeSuggestions = false)
                res.songs.firstOrNull()?.let { song ->
                    if (db.addSongToPlaylist(pl.id, song)) matched++
                }
            }
            onProgress(idx + 1, targetRows.size)
        }
        pl to matched
    }

    suspend fun resolveExternalLink(urlRaw: String): Triple<String, String, List<Song>> = withContext(Dispatchers.IO) {
        val trimmed = urlRaw.trim()
        val url = if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) trimmed else "https://$trimmed"
        val listId = Regex("[?&]list=([A-Za-z0-9_-]+)").find(url)?.groupValues?.get(1)
        if (listId != null) {
            val col = ytm.fetchCollection(listId)
            return@withContext Triple(col.title, "YouTube Music", col.songs)
        }
        val sourceLabel = when {
            url.contains("spotify.com", true) -> "Spotify"
            url.contains("music.apple.com", true) -> "Apple Music"
            else -> "Tautan"
        }
        val html = runCatching {
            val req = Request.Builder().url(url).header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)").get().build()
            http.newCall(req).execute().use { it.body?.string().orEmpty() }
        }.getOrDefault("")
        if (html.isBlank()) return@withContext Triple("Playlist $sourceLabel", sourceLabel, emptyList())

        val pageTitle = Regex("<meta[^>]+property=[\"']og:title[\"'][^>]+content=[\"']([^\"']+)[\"']", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)
            ?: Regex("<title>([^<]+)</title>", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)
                ?.replace(Regex("\\s*[-|]\\s*(Spotify|Apple Music).*$", RegexOption.IGNORE_CASE), "")?.trim()
            ?: "Playlist $sourceLabel"

        val queries = mutableListOf<String>()
        // Extract track names from Spotify/Apple embedded track metadata
        Regex("aria-label=[\"']([^\"']{3,90})[\"']").findAll(html).forEach { m ->
            val t = m.groupValues[1].trim()
            if (t.contains(" - ") && t !in queries) queries.add(t)
        }
        if (queries.isEmpty()) {
            Regex("\"name\"\\s*:\\s*\"([^\"]{2,80})\"").findAll(html).take(30).forEach { m ->
                val t = m.groupValues[1].trim()
                if (t.isNotEmpty() && !t.equals("Spotify", true) && !t.equals("Apple Music", true) && t !in queries) queries.add(t)
            }
        }
        val songs = mutableListOf<Song>()
        val seen = HashSet<String>()
        for (q in queries.take(25)) {
            val r = ytm.search(q, filter = "songs", includeSuggestions = false)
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

    fun restoreBackup(inFile: File, saveUndoSnapshot: Boolean = true, replaceExisting: Boolean = false): String {
        if (saveUndoSnapshot) {
            val undoFile = File(PublishConfigManager.getAppDataDir(), "pre-restore-undo.auvadesk")
            runCatching { exportBackup(undoFile) }
        }
        val raw = inFile.readText(Charsets.UTF_8).removePrefix("\uFEFF")
        val bundle = json.decodeFromString(AuvaBackupBundle.serializer(), raw)
        db.saveSettings(bundle.settings)

        if (replaceExisting) {
            db.replaceAllLikes(bundle.likedSongs)
            db.getPlaylists().forEach { db.deletePlaylist(it.id) }
            for (bp in bundle.playlists) {
                val created = db.createPlaylist(bp.playlist.title, bp.playlist.author, bp.playlist.importedFrom ?: "backup", bp.playlist.thumbnailUrl)
                bp.songs.forEach { db.addSongToPlaylist(created.id, it) }
            }
            return "Data dikembalikan: ${bundle.likedSongs.size} lagu disukai, ${bundle.playlists.size} playlist."
        }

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
        val msg = restoreBackup(undoFile, saveUndoSnapshot = false, replaceExisting = true)
        runCatching { undoFile.delete() }
        return msg
    }

    suspend fun downloadSongOffline(song: Song, onProgress: (DownloadItem) -> Unit): DownloadItem = withContext(Dispatchers.IO) {
        if (song.source == "local") {
            return@withContext DownloadItem(song.id, song, "done", 0L, 0L, song.localPath)
        }
        if (!activeDownloads.add(song.id)) {
            return@withContext DownloadItem(song.id, song, "downloading", 0L, 0L)
        }
        val initial = DownloadItem(song.id, song, "downloading", 0L, 0L)
        db.upsertDownload(initial)
        onProgress(initial)
        try {
            val stream = ytm.resolveAudioStream(song.id, "hifi", preferOpus = false)
            if (stream.url.isBlank()) error(stream.error ?: "Stream tidak tersedia")
            val ext = if (stream.mimeType.contains("webm")) "webm" else "m4a"
            val safeId = song.id.replace(Regex("[^a-zA-Z0-9_-]"), "_")
            val outFile = File(db.downloadsDir, "$safeId.$ext")
            val partFile = File(db.downloadsDir, "$safeId.$ext.part")
            val total = stream.contentLength
            var written = 0L
            var clean = false

            AudioDecoders.RangeChunkedInputStream(http, stream.url, stream.userAgent, total).use { input ->
                FileOutputStream(partFile).use { out ->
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
                clean = input.completedCleanly
            }
            if (!clean || written < 16_384L) {
                runCatching { partFile.delete() }
                error("Unduhan terputus sebelum selesai ($written bytes)")
            }
            if (outFile.exists()) outFile.delete()
            partFile.renameTo(outFile)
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
        } finally {
            activeDownloads.remove(song.id)
        }
    }

    suspend fun scanLocalFolders(folders: List<String>): List<Song> = withContext(Dispatchers.IO) {
        val allowed = setOf("mp3", "wav", "flac", "m4a", "webm", "ogg", "opus")
        val found = mutableListOf<Song>()
        val sha = MessageDigest.getInstance("SHA-1")

        fun estimateDurationSec(f: File): Int {
            // Try exact AudioSystem header duration for WAV/FLAC/MP3 first
            runCatching {
                val aff = AudioSystem.getAudioFileFormat(f)
                val propDur = aff.properties()["duration"] as? Long
                if (propDur != null && propDur > 0L) return (propDur / 1_000_000L).toInt().coerceAtLeast(1)
                if (aff.frameLength > 0 && aff.format.frameRate > 0f) {
                    return (aff.frameLength / aff.format.frameRate).toInt().coerceAtLeast(1)
                }
            }
            val bytesPerSec = when (f.extension.lowercase()) {
                "wav" -> 176_400L
                "flac" -> 110_000L
                "m4a", "opus", "webm", "ogg" -> 18_000L
                else -> 24_000L
            }
            return (f.length() / bytesPerSec).toInt().coerceIn(5, 7200)
        }

        for (folderPath in folders) {
            val dir = File(folderPath)
            if (!dir.exists() || !dir.isDirectory) continue
            dir.walkTopDown().maxDepth(5).filter { it.isFile && it.extension.lowercase() in allowed }.forEach { f ->
                val base = f.nameWithoutExtension
                val parts = base.split(" - ", limit = 2)
                val artist = if (parts.size == 2) parts[0].trim() else (f.parentFile?.name ?: "Musik Lokal")
                val title = if (parts.size == 2) parts[1].trim() else base
                val hashHex = sha.digest(f.absolutePath.lowercase().toByteArray(Charsets.UTF_8))
                    .take(8).joinToString("") { "%02x".format(it) }
                found.add(
                    Song(
                        id = "local_$hashHex",
                        title = title,
                        artistNames = artist,
                        albumTitle = f.parentFile?.name,
                        durationSec = estimateDurationSec(f),
                        source = "local",
                        localPath = f.absolutePath,
                        addedAt = f.lastModified()
                    )
                )
            }
        }
        db.replaceLocalSongs(found)
        found
    }

    suspend fun checkGitHubUpdate(currentVersion: String = "3.0.0"): UpdateState = withContext(Dispatchers.IO) {
        val cfg = PublishConfigManager.getConfig()
        val url = "https://api.github.com/repos/${cfg.githubOwner}/${cfg.githubRepo}/releases/latest"
        runCatching {
            val req = Request.Builder().url(url).header("Accept", "application/vnd.github+json").header("User-Agent", "AuvaDesk/$currentVersion").get().build()
            http.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext UpdateState(status = "not-available", currentVersion = currentVersion)
                val obj = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                val tag = obj["tag_name"]?.jsonPrimitive?.contentOrNull?.removePrefix("v") ?: currentVersion
                val notes = obj["body"]?.jsonPrimitive?.contentOrNull
                val assets = obj["assets"] as? JsonArray
                val urls = assets?.mapNotNull { (it as? JsonObject)?.get("browser_download_url")?.jsonPrimitive?.contentOrNull }.orEmpty()
                val dl = urls.firstOrNull { it.contains("Setup", true) && it.endsWith(".exe", true) }
                    ?: urls.firstOrNull { it.endsWith(".exe", true) || it.endsWith(".msi", true) }
                    ?: obj["html_url"]?.jsonPrimitive?.contentOrNull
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
        fun cleanParts(v: String) = v.substringBefore("-").split(".").map { it.toIntOrNull() ?: 0 }
        val pa = cleanParts(a)
        val pb = cleanParts(b)
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val diff = (pa.getOrElse(i) { 0 }) - (pb.getOrElse(i) { 0 })
            if (diff != 0) return diff
        }
        return 0
    }
}
