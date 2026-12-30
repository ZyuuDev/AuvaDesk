package com.auvadesk.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Clean-room YouTube Music InnerTube client on OkHttp 4.12.
 * Supports Home feed, Search with filters + suggestions, Radio/Next, Albums, Artists,
 * Playlists, New Releases, Charts (6 countries), Song Versions, and full-length anti-57s Stream Resolution.
 */
class YouTubeMusicClient {
    companion object {
        private const val YTM_BASE = "https://music.youtube.com/youtubei/v1"
        private const val YT_BASE = "https://www.youtube.com/youtubei/v1"
        private const val WEB_REMIX_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

        // Search filter params matching YouTube Music web remix
        private val FILTER_PARAMS = mapOf(
            "songs" to "EgWKAQIIAWoSEAQQAxAFEAkQChAVEA4QEBAR",
            "videos" to "EgWKAQIQAWoSEAQQAxAFEAkQChAVEA4QEBAR",
            "albums" to "EgWKAQIYAWoSEAQQAxAFEAkQChAVEA4QEBAR",
            "artists" to "EgWKAQIgAWoSEAQQAxAFEAkQChAVEA4QEBAR",
            "playlists" to "EgeKAQQoAEABahIQBBADEAUQCRAKEBUQDhAQEBE%3D"
        )

        private data class PlayerClientProfile(
            val name: String,
            val clientName: String,
            val clientVersion: String,
            val deviceMake: String,
            val deviceModel: String,
            val osName: String,
            val osVersion: String,
            val androidSdk: Int? = null,
            val userAgent: String,
            val headerName: String,
            val headerVersion: String,
            val preferOpus: Boolean = false
        )

        // Primary anti-57s client order:
        // 1) IOS_PRODUCER serves full-length M4A/AAC (itag 140/139) with HTTP 206 all the way to 100% EOF (ZERO 57s / 403 cap!)
        // 2) ANDROID_VR serves WebM/Opus (itag 251/250/249) for Concentus Opus decoding
        // 3) IOS fallback
        private val PLAYER_CLIENTS = listOf(
            PlayerClientProfile(
                name = "IOS_PRODUCER",
                clientName = "IOS_PRODUCER",
                clientVersion = "0.147.945",
                deviceMake = "Apple",
                deviceModel = "iPhone16,2",
                osName = "iPhone",
                osVersion = "18.3.2.22D82",
                userAgent = "com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
                headerName = "93",
                headerVersion = "0.147.945",
                preferOpus = false
            ),
            PlayerClientProfile(
                name = "ANDROID_VR",
                clientName = "ANDROID_VR",
                clientVersion = "1.65.10",
                deviceMake = "Oculus",
                deviceModel = "Quest 3",
                osName = "Android",
                osVersion = "12L",
                androidSdk = 32,
                userAgent = "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
                headerName = "28",
                headerVersion = "1.65.10",
                preferOpus = true
            ),
            PlayerClientProfile(
                name = "IOS",
                clientName = "IOS",
                clientVersion = "20.10.4",
                deviceMake = "Apple",
                deviceModel = "iPhone16,2",
                osName = "iPhone",
                osVersion = "18.3.2.22D82",
                userAgent = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
                headerName = "5",
                headerVersion = "20.10.4",
                preferOpus = false
            )
        )
    }

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(12, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    @Volatile
    private var visitorData: String = ""
    private val streamCache = ConcurrentHashMap<String, StreamInfo>()

    fun clearStreamCache() = streamCache.clear()

    private fun ensureVisitorData(): String {
        if (visitorData.isNotBlank()) return visitorData
        runCatching {
            val payload = buildJsonObject {
                putJsonObject("context") {
                    putJsonObject("client") {
                        put("clientName", "WEB_REMIX")
                        put("clientVersion", "1.20250312.01.00")
                        put("hl", "id")
                        put("gl", "ID")
                    }
                }
            }.toString()
            val req = Request.Builder()
                .url("$YTM_BASE/visitor_id?prettyPrint=false")
                .header("User-Agent", WEB_REMIX_UA)
                .header("Origin", "https://music.youtube.com")
                .header("Referer", "https://music.youtube.com/")
                .post(payload.toRequestBody(JSON_MEDIA))
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val root = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                    val vd = root["responseContext"]?.jsonObject?.get("visitorData")?.jsonPrimitive?.contentOrNull
                    if (!vd.isNullOrBlank()) visitorData = vd
                }
            }
        }
        return visitorData
    }

    private fun ytmPost(endpoint: String, extraBody: JsonObjectBuilder.() -> Unit, gl: String = "ID", hl: String = "id"): JsonObject {
        val vd = ensureVisitorData()
        val payload = buildJsonObject {
            putJsonObject("context") {
                putJsonObject("client") {
                    put("clientName", "WEB_REMIX")
                    put("clientVersion", "1.20250312.01.00")
                    put("gl", gl)
                    put("hl", hl)
                    if (vd.isNotBlank()) put("visitorData", vd)
                }
            }
            extraBody()
        }.toString()
        val reqBuilder = Request.Builder()
            .url("$YTM_BASE/$endpoint?prettyPrint=false")
            .header("User-Agent", WEB_REMIX_UA)
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .header("X-YouTube-Client-Name", "67")
            .header("X-YouTube-Client-Version", "1.20250312.01.00")
            .post(payload.toRequestBody(JSON_MEDIA))
        if (vd.isNotBlank()) reqBuilder.header("X-Goog-Visitor-Id", vd)
        httpClient.newCall(reqBuilder.build()).execute().use { res ->
            if (!res.isSuccessful) throw RuntimeException("YouTube Music HTTP ${res.code}")
            val bodyStr = res.body?.string() ?: "{}"
            return json.parseToJsonElement(bodyStr).jsonObject
        }
    }

    // ---- JSON Parsing Helpers ----
    private fun getRunsText(el: JsonElement?): String {
        val obj = el as? JsonObject ?: return ""
        obj["simpleText"]?.jsonPrimitive?.contentOrNull?.let { return it }
        val runs = obj["runs"] as? JsonArray ?: return ""
        return runs.mapNotNull { (it as? JsonObject)?.get("text")?.jsonPrimitive?.contentOrNull }.joinToString("")
    }

    private fun getBestThumb(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        val thumbs = (obj["thumbnails"] as? JsonArray)
            ?: (obj["musicThumbnailRenderer"] as? JsonObject)?.get("thumbnail")?.jsonObject?.get("thumbnails")?.jsonArray
            ?: (obj["thumbnail"] as? JsonObject)?.get("thumbnails")?.jsonArray
            ?: return null
        val best = thumbs.mapNotNull { it as? JsonObject }
            .maxByOrNull { it["width"]?.jsonPrimitive?.intOrNull ?: 0 }
        val url = best?.get("url")?.jsonPrimitive?.contentOrNull ?: return null
        val fixed = if (url.startsWith("//")) "https:$url" else url
        return fixed.replace(Regex("=w\\d+-h\\d+"), "=w544-h544")
    }

    private fun parseDurationSec(text: String): Int? {
        val m = Regex("^(\\d{1,2})[:.](\\d{2})(?:[:.](\\d{2}))?$").find(text.trim()) ?: return null
        val a = m.groupValues[1].toIntOrNull() ?: return null
        val b = m.groupValues[2].toIntOrNull() ?: return null
        val c = m.groupValues[3].toIntOrNull()
        return if (c != null) a * 3600 + b * 60 + c else a * 60 + b
    }

    private fun walkObjects(el: JsonElement?, onObj: (JsonObject) -> Unit) {
        when (el) {
            is JsonObject -> {
                onObj(el)
                for (v in el.values) walkObjects(v, onObj)
            }
            is JsonArray -> {
                for (item in el) walkObjects(item, onObj)
            }
            else -> Unit
        }
    }

    private fun parseResponsiveItem(renderer: JsonObject): Pair<Song?, ShelfItem?> {
        val flexCols = renderer["flexColumns"] as? JsonArray ?: JsonArray(emptyList())
        val fixedCols = renderer["fixedColumns"] as? JsonArray ?: JsonArray(emptyList())
        val col0 = (flexCols.getOrNull(0) as? JsonObject)?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject?.get("text")
        val col1 = (flexCols.getOrNull(1) as? JsonObject)?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject?.get("text")
        val col2 = (flexCols.getOrNull(2) as? JsonObject)?.get("musicResponsiveListItemFlexColumnRenderer")?.jsonObject?.get("text")

        val title = getRunsText(col0).trim()
        if (title.isEmpty()) return null to null
        val thumb = getBestThumb(renderer["thumbnail"])

        var videoId = renderer["playlistItemData"]?.jsonObject?.get("videoId")?.jsonPrimitive?.contentOrNull
        if (videoId == null) {
            videoId = renderer["overlay"]?.jsonObject
                ?.get("musicItemThumbnailOverlayRenderer")?.jsonObject
                ?.get("content")?.jsonObject
                ?.get("musicPlayButtonRenderer")?.jsonObject
                ?.get("playNavigationEndpoint")?.jsonObject
                ?.get("watchEndpoint")?.jsonObject
                ?.get("videoId")?.jsonPrimitive?.contentOrNull
        }
        if (videoId == null) {
            val runs0 = (col0 as? JsonObject)?.get("runs") as? JsonArray
            videoId = (runs0?.firstOrNull() as? JsonObject)
                ?.get("navigationEndpoint")?.jsonObject
                ?.get("watchEndpoint")?.jsonObject
                ?.get("videoId")?.jsonPrimitive?.contentOrNull
        }

        val browseId = renderer["navigationEndpoint"]?.jsonObject
            ?.get("browseEndpoint")?.jsonObject
            ?.get("browseId")?.jsonPrimitive?.contentOrNull

        val subRuns = (col1 as? JsonObject)?.get("runs") as? JsonArray ?: JsonArray(emptyList())
        val parts = subRuns.flatMap { r ->
            ((r as? JsonObject)?.get("text")?.jsonPrimitive?.contentOrNull ?: "").split("•", "·")
        }.map { it.trim() }.filter { it.isNotEmpty() }

        var durationSec: Int? = null
        for (fc in fixedCols) {
            val t = getRunsText((fc as? JsonObject)?.get("musicResponsiveListItemFixedColumnRenderer")?.jsonObject?.get("text"))
            parseDurationSec(t)?.let { durationSec = it }
        }
        val cleanParts = mutableListOf<String>()
        val noiseRx = Regex("^(Song|Video|Lagu|Album|Single|EP|Playlist|Artist|Artis|Podcast|\\d[\\d.,\\s]*(?:jt|rb|M|K|B)?\\s*(?:x\\s*)?(?:plays|views|diputar|tayangan|ditonton|pemutaran))$", RegexOption.IGNORE_CASE)
        for (p in parts) {
            val d = parseDurationSec(p)
            if (d != null) durationSec = d
            else if (!noiseRx.matches(p)) cleanParts.add(p)
        }
        val artistNames = cleanParts.firstOrNull() ?: parts.firstOrNull() ?: "Artis"
        val albumTitle = cleanParts.getOrNull(1) ?: getRunsText(col2).trim().takeIf { it.isNotEmpty() }
        val explicit = renderer["badges"]?.toString()?.contains("MUSIC_EXPLICIT_BADGE") == true
        val isVideo = parts.any { it.equals("video", ignoreCase = true) }

        if (videoId != null) {
            val song = Song(
                id = videoId,
                title = title,
                artistNames = artistNames,
                albumTitle = albumTitle,
                durationSec = durationSec,
                thumbnailUrl = thumb,
                explicit = explicit,
                isVideo = isVideo,
                source = "ytmusic"
            )
            val shelf = ShelfItem(
                id = videoId,
                kind = "song",
                title = title,
                subtitle = artistNames,
                thumbnailUrl = thumb,
                durationSec = durationSec,
                explicit = explicit
            )
            return song to shelf
        }
        if (browseId != null) {
            val kind = when {
                browseId.startsWith("UC") -> "artist"
                browseId.startsWith("MPRE") -> "album"
                else -> "playlist"
            }
            return null to ShelfItem(
                id = browseId,
                browseId = browseId,
                kind = kind,
                title = title,
                subtitle = cleanParts.joinToString(" · ").ifEmpty { parts.joinToString(" · ") },
                thumbnailUrl = thumb
            )
        }
        return null to null
    }

    private fun parseTwoRowItem(renderer: JsonObject): ShelfItem? {
        val title = getRunsText(renderer["title"]).trim()
        if (title.isEmpty()) return null
        val subtitle = getRunsText(renderer["subtitle"]).trim()
        val thumb = getBestThumb(renderer["thumbnailRenderer"]) ?: getBestThumb(renderer["thumbnail"])
        val nav = renderer["navigationEndpoint"]?.jsonObject
        val watchId = nav?.get("watchEndpoint")?.jsonObject?.get("videoId")?.jsonPrimitive?.contentOrNull
        val browseId = nav?.get("browseEndpoint")?.jsonObject?.get("browseId")?.jsonPrimitive?.contentOrNull
            ?: nav?.get("watchPlaylistEndpoint")?.jsonObject?.get("playlistId")?.jsonPrimitive?.contentOrNull

        if (watchId != null) {
            return ShelfItem(id = watchId, kind = "song", title = title, subtitle = subtitle, thumbnailUrl = thumb)
        }
        if (browseId != null) {
            val kind = when {
                browseId.startsWith("UC") -> "artist"
                browseId.startsWith("MPRE") -> "album"
                else -> "playlist"
            }
            return ShelfItem(id = browseId, browseId = browseId, kind = kind, title = title, subtitle = subtitle, thumbnailUrl = thumb)
        }
        return null
    }

    // ---- Public API ----

    suspend fun fetchHome(country: String = "ID", lang: String = "id"): HomeFeed = withContext(Dispatchers.IO) {
        try {
            val data = ytmPost("browse", { put("browseId", "FEmusic_home") }, gl = country, hl = lang)
            val sections = mutableListOf<HomeSection>()
            val moods = mutableListOf<MoodChip>()
            val seenTitles = HashSet<String>()

            walkObjects(data) { obj ->
                val carousel = obj["musicCarouselShelfRenderer"] as? JsonObject
                if (carousel != null) {
                    val hdr = carousel["header"]?.jsonObject?.get("musicCarouselShelfBasicHeaderRenderer")?.jsonObject
                    val title = getRunsText(hdr?.get("title")).trim().ifEmpty { "Saran kamu" }
                    val contents = carousel["contents"] as? JsonArray ?: JsonArray(emptyList())
                    val items = mutableListOf<ShelfItem>()
                    val seenIds = HashSet<String>()

                    for (el in contents) {
                        val itemObj = el as? JsonObject ?: continue
                        itemObj["musicResponsiveListItemRenderer"]?.jsonObject?.let { r ->
                            parseResponsiveItem(r).second?.let { si ->
                                if (seenIds.add(si.id)) items.add(si)
                            }
                        }
                        itemObj["musicTwoRowItemRenderer"]?.jsonObject?.let { r ->
                            parseTwoRowItem(r)?.let { si ->
                                if (seenIds.add(si.id)) items.add(si)
                            }
                        }
                        itemObj["musicNavigationButtonRenderer"]?.jsonObject?.let { btn ->
                            val chipTitle = getRunsText(btn["buttonText"]).trim()
                            val b = btn["clickCommand"]?.jsonObject?.get("browseEndpoint")?.jsonObject
                            val bid = b?.get("browseId")?.jsonPrimitive?.contentOrNull ?: ""
                            val params = b?.get("params")?.jsonPrimitive?.contentOrNull ?: ""
                            if (chipTitle.isNotEmpty() && moods.none { it.title == chipTitle }) {
                                moods.add(MoodChip(chipTitle, params, bid))
                            }
                        }
                    }

                    val normTitle = title.lowercase()
                    if (items.isNotEmpty() && seenTitles.add(normTitle)) {
                        val kind = if (items.all { it.kind == "song" } && sections.isEmpty()) "quick_picks" else "carousel"
                        sections.add(HomeSection(id = "sec_${sections.size}", title = title, kind = kind, items = items))
                    }
                }
            }
            HomeFeed(sections = sections, moods = moods, fetchedAt = System.currentTimeMillis(), offlineFallback = false)
        } catch (e: Exception) {
            HomeFeed(offlineFallback = true, error = e.message)
        }
    }

    suspend fun search(query: String, filter: String = "all", country: String = "ID", lang: String = "id"): SearchResult = withContext(Dispatchers.IO) {
        val q = query.trim()
        if (q.isEmpty()) return@withContext SearchResult(query = "")
        try {
            val data = ytmPost("search", {
                put("query", q)
                FILTER_PARAMS[filter]?.let { put("params", it) }
            }, gl = country, hl = lang)

            val songs = mutableListOf<Song>()
            val videos = mutableListOf<Song>()
            val albums = mutableListOf<ShelfItem>()
            val artists = mutableListOf<ShelfItem>()
            val playlists = mutableListOf<ShelfItem>()
            val seenSongs = HashSet<String>()
            val seenItems = HashSet<String>()

            walkObjects(data) { obj ->
                // Top result card
                obj["musicCardShelfRenderer"]?.jsonObject?.let { card ->
                    val title = getRunsText(card["title"]).trim()
                    val subtitle = getRunsText(card["subtitle"]).trim()
                    val thumb = getBestThumb(card["thumbnail"])
                    val nav = card["title"]?.jsonObject?.get("runs")?.jsonArray?.firstOrNull()?.jsonObject?.get("navigationEndpoint")?.jsonObject
                    val vid = nav?.get("watchEndpoint")?.jsonObject?.get("videoId")?.jsonPrimitive?.contentOrNull
                    val bid = nav?.get("browseEndpoint")?.jsonObject?.get("browseId")?.jsonPrimitive?.contentOrNull
                    if (vid != null && seenSongs.add(vid)) {
                        songs.add(0, Song(id = vid, title = title, artistNames = subtitle.substringAfter("•", subtitle).trim(), thumbnailUrl = thumb))
                    } else if (bid != null && seenItems.add(bid)) {
                        val kind = when {
                            bid.startsWith("UC") -> "artist"
                            bid.startsWith("MPRE") -> "album"
                            else -> "playlist"
                        }
                        val item = ShelfItem(id = bid, browseId = bid, kind = kind, title = title, subtitle = subtitle, thumbnailUrl = thumb)
                        when (kind) {
                            "artist" -> artists.add(0, item)
                            "album" -> albums.add(0, item)
                            else -> playlists.add(0, item)
                        }
                    }
                }
                obj["musicResponsiveListItemRenderer"]?.jsonObject?.let { r ->
                    val (song, shelf) = parseResponsiveItem(r)
                    if (song != null && seenSongs.add(song.id)) {
                        if (song.isVideo) videos.add(song)
                        songs.add(song)
                    } else if (shelf != null && shelf.kind != "song" && seenItems.add(shelf.id)) {
                        when (shelf.kind) {
                            "artist" -> artists.add(shelf)
                            "album" -> albums.add(shelf)
                            "playlist" -> playlists.add(shelf)
                        }
                    }
                }
            }
            val suggestions = fetchSearchSuggestions(q, country, lang)
            SearchResult(
                query = q,
                songs = songs,
                albums = albums,
                artists = artists,
                playlists = playlists,
                videos = videos,
                suggestions = suggestions
            )
        } catch (e: Exception) {
            SearchResult(query = q, error = e.message)
        }
    }

    suspend fun fetchSearchSuggestions(query: String, country: String = "ID", lang: String = "id"): List<String> = withContext(Dispatchers.IO) {
        if (query.trim().length < 2) return@withContext emptyList()
        runCatching {
            val data = ytmPost("music/get_search_suggestions", { put("input", query.trim()) }, gl = country, hl = lang)
            val out = mutableListOf<String>()
            walkObjects(data) { obj ->
                obj["searchSuggestionRenderer"]?.jsonObject?.let { r ->
                    val text = getRunsText(r["suggestion"]).trim()
                    if (text.isNotEmpty() && text !in out) out.add(text)
                }
            }
            out.take(8)
        }.getOrDefault(emptyList())
    }

    suspend fun fetchRadio(videoId: String, country: String = "ID", lang: String = "id"): List<Song> = withContext(Dispatchers.IO) {
        runCatching {
            val data = ytmPost("next", {
                put("videoId", videoId)
                put("playlistId", "RDAMVM$videoId")
                put("isAudioOnly", true)
                put("enablePersistentPlaylistPanel", true)
            }, gl = country, hl = lang)
            val list = mutableListOf<Song>()
            val seen = HashSet<String>().apply { add(videoId) }
            walkObjects(data) { obj ->
                obj["playlistPanelVideoRenderer"]?.jsonObject?.let { r ->
                    val vid = r["videoId"]?.jsonPrimitive?.contentOrNull ?: return@let
                    if (!seen.add(vid)) return@let
                    val title = getRunsText(r["title"]).trim()
                    if (title.isEmpty()) return@let
                    val artist = getRunsText(r["shortBylineText"]).trim().ifEmpty { getRunsText(r["longBylineText"]).trim() }
                    val dur = parseDurationSec(getRunsText(r["lengthText"]))
                    val thumb = getBestThumb(r["thumbnail"])
                    list.add(Song(id = vid, title = title, artistNames = artist.ifEmpty { "Artis" }, durationSec = dur, thumbnailUrl = thumb))
                }
            }
            list.take(25)
        }.getOrDefault(emptyList())
    }

    suspend fun fetchSongVersions(song: Song): List<Song> = withContext(Dispatchers.IO) {
        val q = "${song.title} ${song.artistNames.split(",", "&").firstOrNull().orEmpty()}"
        val res = search(q, filter = "songs")
        res.songs.filter { it.id != song.id }.take(12)
    }

    data class CollectionResult(
        val title: String,
        val subtitle: String,
        val thumbnailUrl: String?,
        val songs: List<Song>,
        val albums: List<ShelfItem> = emptyList(),
        val singles: List<ShelfItem> = emptyList(),
        val relatedArtists: List<ShelfItem> = emptyList()
    )

    suspend fun fetchCollection(browseId: String, country: String = "ID", lang: String = "id"): CollectionResult = withContext(Dispatchers.IO) {
        val normalized = if (browseId.startsWith("PL") || browseId.startsWith("OLAK") || browseId.startsWith("RD")) {
            "VL$browseId"
        } else browseId
        val data = ytmPost("browse", { put("browseId", normalized) }, gl = country, hl = lang)
        var title = ""
        var subtitle = ""
        var thumb: String? = null
        val songs = mutableListOf<Song>()
        val albums = mutableListOf<ShelfItem>()
        val related = mutableListOf<ShelfItem>()
        val seenSongs = HashSet<String>()
        val seenItems = HashSet<String>()

        walkObjects(data) { obj ->
            val hdr = (obj["musicResponsiveHeaderRenderer"] as? JsonObject)
                ?: (obj["musicDetailHeaderRenderer"] as? JsonObject)
                ?: (obj["musicImmersiveHeaderRenderer"] as? JsonObject)
            if (hdr != null && title.isEmpty()) {
                title = getRunsText(hdr["title"]).trim()
                subtitle = getRunsText(hdr["subtitle"]).trim().ifEmpty { getRunsText(hdr["description"]).trim() }
                thumb = getBestThumb(hdr["thumbnail"])
            }
            obj["musicResponsiveListItemRenderer"]?.jsonObject?.let { r ->
                val (s, _) = parseResponsiveItem(r)
                if (s != null && seenSongs.add(s.id)) {
                    songs.add(s.copy(thumbnailUrl = s.thumbnailUrl ?: thumb, albumTitle = s.albumTitle ?: title.takeIf { it.isNotEmpty() }))
                }
            }
            obj["musicTwoRowItemRenderer"]?.jsonObject?.let { r ->
                parseTwoRowItem(r)?.let { si ->
                    if (seenItems.add(si.id)) {
                        when (si.kind) {
                            "artist" -> related.add(si)
                            "album", "playlist" -> albums.add(si)
                        }
                    }
                }
            }
        }
        CollectionResult(title.ifEmpty { "Koleksi" }, subtitle, thumb, songs, albums, emptyList(), related)
    }

    suspend fun fetchNewReleases(knownArtists: Set<String> = emptySet(), country: String = "ID", lang: String = "id"): List<NewReleaseItem> = withContext(Dispatchers.IO) {
        runCatching {
            val data = ytmPost("browse", { put("browseId", "FEmusic_new_releases_albums") }, gl = country, hl = lang)
            val list = mutableListOf<NewReleaseItem>()
            val seen = HashSet<String>()
            walkObjects(data) { obj ->
                obj["musicTwoRowItemRenderer"]?.jsonObject?.let { r ->
                    val si = parseTwoRowItem(r) ?: return@let
                    val bid = si.browseId ?: return@let
                    if (!seen.add(bid)) return@let
                    val parts = si.subtitle.split("•", "·").map { it.trim() }.filter { it.isNotEmpty() }
                    val year = parts.firstOrNull { Regex("^(19|20)\\d{2}$").matches(it) } ?: ""
                    val type = parts.firstOrNull { it.equals("Single", true) || it.equals("EP", true) || it.equals("Album", true) } ?: "Album"
                    val artist = parts.filter { it != year && !it.equals(type, true) }.joinToString(", ").ifEmpty { si.subtitle }
                    val fromLib = knownArtists.any { ka -> ka.length >= 2 && artist.contains(ka, ignoreCase = true) }
                    list.add(NewReleaseItem(si.id, bid, si.title, artist, year, type, si.thumbnailUrl, fromLib))
                }
            }
            list.sortedByDescending { it.fromLibraryArtist }.take(40)
        }.getOrDefault(emptyList())
    }

    suspend fun fetchCharts(country: String = "ID", lang: String = "id"): Pair<List<Song>, List<ShelfItem>> = withContext(Dispatchers.IO) {
        runCatching {
            val gl = if (country == "ZZ") "US" else country
            val data = ytmPost("browse", { put("browseId", "FEmusic_charts") }, gl = gl, hl = lang)
            val songs = mutableListOf<Song>()
            val artists = mutableListOf<ShelfItem>()
            val seenS = HashSet<String>()
            val seenA = HashSet<String>()
            walkObjects(data) { obj ->
                obj["musicResponsiveListItemRenderer"]?.jsonObject?.let { r ->
                    val (s, si) = parseResponsiveItem(r)
                    if (s != null && seenS.add(s.id)) songs.add(s)
                    else if (si != null && si.kind == "artist" && seenA.add(si.id)) artists.add(si)
                }
                obj["musicTwoRowItemRenderer"]?.jsonObject?.let { r ->
                    val si = parseTwoRowItem(r) ?: return@let
                    if (si.kind == "song" && seenS.add(si.id)) {
                        songs.add(Song(id = si.id, title = si.title, artistNames = si.subtitle, thumbnailUrl = si.thumbnailUrl))
                    } else if (si.kind == "artist" && seenA.add(si.id)) {
                        artists.add(si)
                    }
                }
            }
            if (songs.isEmpty()) {
                val countryLabel = mapOf("ID" to "Indonesia", "US" to "USA", "JP" to "Japan", "KR" to "Korea", "GB" to "UK", "ZZ" to "Global")[country] ?: country
                val fallback = search("Top 50 $countryLabel", "songs", gl, lang)
                songs.addAll(fallback.songs)
            }
            songs.take(50) to artists.take(20)
        }.getOrDefault(emptyList<Song>() to emptyList())
    }

    /**
     * Full-length anti-57s audio stream resolver.
     * Supports Opus (WebM, decoded directly via Concentus 1.0.2) and M4A/AAC (decoded via Windows Media Foundation).
     */
    suspend fun resolveAudioStream(videoId: String, quality: String = "clear", preferOpus: Boolean = false): StreamInfo = withContext(Dispatchers.IO) {
        val key = "${videoId}__${quality}__${preferOpus}"
        val cached = streamCache[key]
        if (cached != null && cached.expiresAt > System.currentTimeMillis() + 60_000L && cached.url.isNotBlank()) {
            return@withContext cached
        }
        val vd = ensureVisitorData()
        val orderedClients = if (preferOpus) listOf(PLAYER_CLIENTS[1], PLAYER_CLIENTS[0], PLAYER_CLIENTS[2]) else PLAYER_CLIENTS
        var lastError = "No playable audio stream returned"

        for (profile in orderedClients) {
            runCatching {
                val payload = buildJsonObject {
                    put("videoId", videoId)
                    put("contentCheckOk", true)
                    put("racyCheckOk", true)
                    putJsonObject("context") {
                        putJsonObject("client") {
                            put("clientName", profile.clientName)
                            put("clientVersion", profile.clientVersion)
                            put("deviceMake", profile.deviceMake)
                            put("deviceModel", profile.deviceModel)
                            put("osName", profile.osName)
                            put("osVersion", profile.osVersion)
                            profile.androidSdk?.let { put("androidSdkVersion", it) }
                            put("hl", "en")
                            put("gl", "US")
                            if (vd.isNotBlank()) put("visitorData", vd)
                        }
                    }
                }.toString()

                val reqBuilder = Request.Builder()
                    .url("$YT_BASE/player?prettyPrint=false")
                    .header("User-Agent", profile.userAgent)
                    .header("X-YouTube-Client-Name", profile.headerName)
                    .header("X-YouTube-Client-Version", profile.headerVersion)
                    .post(payload.toRequestBody(JSON_MEDIA))
                if (vd.isNotBlank()) reqBuilder.header("X-Goog-Visitor-Id", vd)

                httpClient.newCall(reqBuilder.build()).execute().use { res ->
                    if (!res.isSuccessful) {
                        lastError = "${profile.name} HTTP ${res.code}"
                        return@use
                    }
                    val root = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                    val sd = root["streamingData"]?.jsonObject ?: run {
                        lastError = root["playabilityStatus"]?.jsonObject?.get("reason")?.jsonPrimitive?.contentOrNull
                            ?: "${profile.name}: no streamingData"
                        return@use
                    }
                    val formats = buildList {
                        (sd["adaptiveFormats"] as? JsonArray)?.forEach { (it as? JsonObject)?.let(::add) }
                        (sd["formats"] as? JsonArray)?.forEach { (it as? JsonObject)?.let(::add) }
                    }.filter { f ->
                        val url = f["url"]?.jsonPrimitive?.contentOrNull
                        val mime = f["mimeType"]?.jsonPrimitive?.contentOrNull ?: ""
                        !url.isNullOrBlank() && mime.startsWith("audio/")
                    }
                    if (formats.isEmpty()) {
                        lastError = "${profile.name}: no direct audio URL"
                        return@use
                    }
                    val opusPool = formats.filter {
                        val m = it["mimeType"]?.jsonPrimitive?.contentOrNull ?: ""
                        m.contains("webm") || m.contains("opus")
                    }.sortedByDescending { it["averageBitrate"]?.jsonPrimitive?.intOrNull ?: it["bitrate"]?.jsonPrimitive?.intOrNull ?: 0 }
                    val allSorted = formats.sortedByDescending {
                        it["averageBitrate"]?.jsonPrimitive?.intOrNull ?: it["bitrate"]?.jsonPrimitive?.intOrNull ?: 0
                    }
                    val pool = if (preferOpus && opusPool.isNotEmpty()) opusPool else allSorted
                    val chosen = when (quality) {
                        "saver" -> pool.last()
                        "balanced" -> pool.firstOrNull { (it["averageBitrate"]?.jsonPrimitive?.intOrNull ?: 0) <= 135_000 } ?: pool.first()
                        else -> pool.first()
                    }
                    val mimeRaw = chosen["mimeType"]?.jsonPrimitive?.contentOrNull ?: "audio/webm"
                    val mimeBase = mimeRaw.substringBefore(";")
                    val codec = Regex("codecs=\"([^\"]+)\"").find(mimeRaw)?.groupValues?.get(1) ?: mimeBase.substringAfter("/")
                    val expiresSec = sd["expiresInSeconds"]?.jsonPrimitive?.longOrNull ?: 18_000L
                    val lengthSec = root["videoDetails"]?.jsonObject?.get("lengthSeconds")?.jsonPrimitive?.intOrNull
                        ?: chosen["approxDurationMs"]?.jsonPrimitive?.longOrNull?.let { (it / 1000L).toInt() }
                    val loudness = root["playerConfig"]?.jsonObject?.get("audioConfig")?.jsonObject?.get("loudnessDb")?.jsonPrimitive?.doubleOrNull

                    val info = StreamInfo(
                        songId = videoId,
                        url = chosen["url"]!!.jsonPrimitive.content,
                        userAgent = profile.userAgent,
                        mimeType = mimeBase,
                        codec = codec,
                        bitrateBps = chosen["averageBitrate"]?.jsonPrimitive?.intOrNull
                            ?: chosen["bitrate"]?.jsonPrimitive?.intOrNull ?: 128_000,
                        sampleRateHz = chosen["audioSampleRate"]?.jsonPrimitive?.intOrNull ?: 48_000,
                        loudnessDb = loudness,
                        durationSec = lengthSec,
                        contentLength = chosen["contentLength"]?.jsonPrimitive?.longOrNull ?: -1L,
                        source = "innertube:${profile.name}",
                        expiresAt = System.currentTimeMillis() + expiresSec * 1000L
                    )
                    streamCache[key] = info
                    return@withContext info
                }
            }.onFailure { lastError = it.message ?: lastError }
        }
        StreamInfo(songId = videoId, url = "", error = lastError)
    }
}
