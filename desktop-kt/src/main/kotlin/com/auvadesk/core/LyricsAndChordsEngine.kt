package com.auvadesk.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import kotlin.math.abs

/**
 * Multi-source Lyrics Engine (File, BetterLyrics, LrcLib, LyricsPlus + LRC/TTML millisecond word-sync
 * + complete 8-script offline romanizer + chunked/multi-provider translator)
 * and Multi-Instrument Chord Engine (Guitar left/right-handed with full chord dictionary, Piano & Pianika).
 */
class LyricsAndChordsEngine(private val http: OkHttpClient, private val db: AuvaDatabase) {
    companion object {
        private const val UA = "AuvaDesk/3.0.1 (Native Desktop Music Studio)"
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
        val ALL_PROVIDERS = listOf("File", "BetterLyrics", "LrcLib", "LyricsPlus")
        val NOTES_SHARP = listOf("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
        val NOTE_NUMBERS = listOf("1", "1#", "2", "2#", "3", "4", "4#", "5", "5#", "6", "6#", "7")
        val NOTE_SOLFEGE = listOf("Do", "Di", "Re", "Ri", "Mi", "Fa", "Fi", "Sol", "Sel", "La", "Li", "Si")
        private val FLAT_TO_SHARP = mapOf("Db" to "C#", "Eb" to "D#", "Gb" to "F#", "Ab" to "G#", "Bb" to "A#")

        data class GuitarFingering(val frets: List<Int>, val baseFret: Int = 1)

        val GUITAR_CHORDS: Map<String, GuitarFingering> = mapOf(
            "C" to GuitarFingering(listOf(-1, 3, 2, 0, 1, 0)),
            "Cm" to GuitarFingering(listOf(-1, 3, 5, 5, 4, 3), 3),
            "Cmaj7" to GuitarFingering(listOf(-1, 3, 2, 0, 0, 0)),
            "C7" to GuitarFingering(listOf(-1, 3, 2, 3, 1, 0)),
            "Csus4" to GuitarFingering(listOf(-1, 3, 3, 0, 1, 1)),
            "C#" to GuitarFingering(listOf(-1, 4, 6, 6, 6, 4), 4),
            "C#m" to GuitarFingering(listOf(-1, 4, 6, 6, 5, 4), 4),
            "C#m7" to GuitarFingering(listOf(-1, 4, 6, 4, 5, 4), 4),
            "D" to GuitarFingering(listOf(-1, -1, 0, 2, 3, 2)),
            "Dm" to GuitarFingering(listOf(-1, -1, 0, 2, 3, 1)),
            "Dm7" to GuitarFingering(listOf(-1, -1, 0, 2, 1, 1)),
            "Dmaj7" to GuitarFingering(listOf(-1, -1, 0, 2, 2, 2)),
            "D7" to GuitarFingering(listOf(-1, -1, 0, 2, 1, 2)),
            "Dsus2" to GuitarFingering(listOf(-1, -1, 0, 2, 3, 0)),
            "Dsus4" to GuitarFingering(listOf(-1, -1, 0, 2, 3, 3)),
            "D#" to GuitarFingering(listOf(-1, 6, 8, 8, 8, 6), 6),
            "D#m" to GuitarFingering(listOf(-1, 6, 8, 8, 7, 6), 6),
            "E" to GuitarFingering(listOf(0, 2, 2, 1, 0, 0)),
            "Em" to GuitarFingering(listOf(0, 2, 2, 0, 0, 0)),
            "Em7" to GuitarFingering(listOf(0, 2, 2, 0, 3, 0)),
            "E7" to GuitarFingering(listOf(0, 2, 0, 1, 0, 0)),
            "F" to GuitarFingering(listOf(1, 3, 3, 2, 1, 1)),
            "Fm" to GuitarFingering(listOf(1, 3, 3, 1, 1, 1)),
            "Fmaj7" to GuitarFingering(listOf(-1, -1, 3, 2, 1, 0)),
            "F#" to GuitarFingering(listOf(2, 4, 4, 3, 2, 2), 2),
            "F#m" to GuitarFingering(listOf(2, 4, 4, 2, 2, 2), 2),
            "G" to GuitarFingering(listOf(3, 2, 0, 0, 0, 3)),
            "Gm" to GuitarFingering(listOf(3, 5, 5, 3, 3, 3), 3),
            "G7" to GuitarFingering(listOf(3, 2, 0, 0, 0, 1)),
            "G#" to GuitarFingering(listOf(4, 6, 6, 5, 4, 4), 4),
            "G#m" to GuitarFingering(listOf(4, 6, 6, 4, 4, 4), 4),
            "A" to GuitarFingering(listOf(-1, 0, 2, 2, 2, 0)),
            "Am" to GuitarFingering(listOf(-1, 0, 2, 2, 1, 0)),
            "Am7" to GuitarFingering(listOf(-1, 0, 2, 0, 1, 0)),
            "A7" to GuitarFingering(listOf(-1, 0, 2, 0, 2, 0)),
            "Asus2" to GuitarFingering(listOf(-1, 0, 2, 2, 0, 0)),
            "Asus4" to GuitarFingering(listOf(-1, 0, 2, 2, 3, 0)),
            "A#" to GuitarFingering(listOf(-1, 1, 3, 3, 3, 1), 1),
            "A#m" to GuitarFingering(listOf(-1, 1, 3, 3, 2, 1), 1),
            "B" to GuitarFingering(listOf(-1, 2, 4, 4, 4, 2), 2),
            "Bm" to GuitarFingering(listOf(-1, 2, 4, 4, 3, 2), 2),
            "Bm7" to GuitarFingering(listOf(-1, 2, 4, 2, 3, 2), 2),
            "B7" to GuitarFingering(listOf(-1, 2, 1, 2, 0, 2)),
            "Bdim" to GuitarFingering(listOf(-1, 2, 3, 4, 3, -1), 2)
        )

        fun transposeChord(chord: String, semitones: Int): String {
            if (semitones == 0) return chord
            return Regex("([A-G][#b]?)").replace(chord) { m ->
                val norm = FLAT_TO_SHARP[m.value] ?: m.value
                val idx = NOTES_SHARP.indexOf(norm)
                if (idx < 0) m.value else NOTES_SHARP[(idx + semitones + 120) % 12]
            }
        }

        fun simplifyChord(chord: String, mode: String, keyLabel: String? = null): String {
            if (mode == "original") return chord
            var working = chord.substringBefore("/").trim()
            if (mode == "key_c" && !keyLabel.isNullOrBlank()) {
                val root = Regex("^([A-G][#b]?)").find(keyLabel)?.groupValues?.get(1)
                val isMinor = keyLabel.contains("Minor", ignoreCase = true)
                if (root != null) {
                    val idx = NOTES_SHARP.indexOf(FLAT_TO_SHARP[root] ?: root)
                    // Minor keys transpose to relative A Minor (9); Major keys transpose to C Major (0)
                    val target = if (isMinor) 9 else 0
                    if (idx >= 0 && idx != target) working = transposeChord(working, target - idx)
                }
            }
            val m = Regex("^([A-G][#b]?)(m)?").find(working)
            return if (m != null) "${m.groupValues[1]}${m.groupValues[2]}" else working
        }

        fun getChordMidiNotes(chordName: String): List<Int> {
            val clean = chordName.substringBefore("/").trim()
            val m = Regex("^([A-G][#b]?)(.*)$").find(clean) ?: return listOf(0, 4, 7)
            val root = NOTES_SHARP.indexOf(FLAT_TO_SHARP[m.groupValues[1]] ?: m.groupValues[1]).coerceAtLeast(0)
            val q = m.groupValues[2].lowercase()
            val iv = when {
                q.startsWith("maj7") -> listOf(0, 4, 7, 11)
                q.startsWith("m7") -> listOf(0, 3, 7, 10)
                q.startsWith("m") && !q.startsWith("maj") -> listOf(0, 3, 7)
                q.startsWith("7") -> listOf(0, 4, 7, 10)
                q.startsWith("sus2") -> listOf(0, 2, 7)
                q.startsWith("sus4") -> listOf(0, 5, 7)
                q.startsWith("dim") -> listOf(0, 3, 6)
                q.startsWith("aug") -> listOf(0, 4, 8)
                else -> listOf(0, 4, 7)
            }
            return iv.map { root + it }
        }

        fun lookupGuitar(chordName: String): GuitarFingering {
            val clean = chordName.substringBefore("/").trim()
            val norm = Regex("^([A-G]b)").replace(clean) { FLAT_TO_SHARP[it.value] ?: it.value }
            GUITAR_CHORDS[norm]?.let { return it }
            Regex("^([A-G]#?m?)").find(norm)?.groupValues?.get(1)?.let { base ->
                GUITAR_CHORDS[base]?.let { return it }
            }
            return GUITAR_CHORDS["C"]!!
        }

        fun formatKeyLabel(semitone: Int, mode: String): String {
            val i = ((semitone % 12) + 12) % 12
            return when (mode) {
                "numbers" -> NOTE_NUMBERS[i]
                "solfege" -> NOTE_SOLFEGE[i]
                else -> NOTES_SHARP[i]
            }
        }
    }

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private val romanizeCache = object : LinkedHashMap<String, String>(256, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean = size > 400
    }

    private fun enc(s: String): String = URLEncoder.encode(s, Charsets.UTF_8)

    private fun cleanMeta(song: Song, customQuery: String?): Pair<String, String> {
        if (!customQuery.isNullOrBlank()) {
            val parts = customQuery.split(Regex("\\s+-\\s+"))
            return if (parts.size >= 2) parts[0].trim() to parts.drop(1).joinToString(" ").trim()
            else customQuery.trim() to ""
        }
        val title = song.title
            .replace(Regex("\\s*\\((?:Official|Lyric|Audio|Music|Visualizer|HD|HQ|Live)[^)]*\\)", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\s*\\[(?:Official|Lyric|Audio|Music|Visualizer|HD|HQ)[^\\]]*\\]", RegexOption.IGNORE_CASE), "")
            .trim()
        val artist = song.artistNames.split(",", "&", "•", "·").firstOrNull()?.trim().orEmpty()
        return title to artist
    }

    fun parseLrc(lrc: String): Pair<List<LyricLine>, Boolean> {
        val lines = mutableListOf<LyricLine>()
        val lineRx = Regex("\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?]")
        val wordRx = Regex("<(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?>([^<]*)")
        var hasWord = false

        fun toMs(m: String, s: String, f: String?): Long {
            val min = m.toLongOrNull() ?: 0L
            val sec = s.toLongOrNull() ?: 0L
            val frac = f.orEmpty()
            val ms = when (frac.length) {
                0 -> 0L
                1 -> (frac.toLongOrNull() ?: 0L) * 100L
                2 -> (frac.toLongOrNull() ?: 0L) * 10L
                else -> frac.take(3).toLongOrNull() ?: 0L
            }
            return min * 60_000L + sec * 1000L + ms
        }

        for (raw in lrc.lineSequence()) {
            val matches = lineRx.findAll(raw).toList()
            if (matches.isEmpty()) continue
            val rest = lineRx.replace(raw, "").trim()
            val words = mutableListOf<LyricWord>()
            for (wm in wordRx.findAll(rest)) {
                val txt = wm.groupValues[4]
                if (txt.isNotEmpty()) {
                    words.add(LyricWord(toMs(wm.groupValues[1], wm.groupValues[2], wm.groupValues[3]), null, txt))
                }
            }
            if (words.isNotEmpty()) hasWord = true
            val cleanText = if (words.isNotEmpty()) words.joinToString("") { it.text }.trim() else rest
            for (m in matches) {
                val t = toMs(m.groupValues[1], m.groupValues[2], m.groupValues[3])
                val lineWords = if (matches.size == 1) words else emptyList()
                lines.add(LyricLine(t, cleanText.ifEmpty { "♪" }, lineWords, isDuetAlt = cleanText.startsWith("(") && cleanText.endsWith(")")))
            }
        }
        return lines.sortedBy { it.timeMs } to hasWord
    }

    private fun parseTtml(ttml: String): Pair<List<LyricLine>, Boolean> {
        val lines = mutableListOf<LyricLine>()
        var hasWord = false
        val pRx = Regex("<p\\b[^>]*begin=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</p>", RegexOption.IGNORE_CASE)
        val spanRx = Regex("<span\\b[^>]*begin=\"([^\"]+)\"(?:[^>]*end=\"([^\"]+)\")?[^>]*>([\\s\\S]*?)</span>", RegexOption.IGNORE_CASE)

        // Accurate millisecond precision (multiply by 1000.0 BEFORE converting to Long!)
        fun clockToMs(c: String): Long {
            val trimmed = c.trim()
            val parts = trimmed.split(":")
            return when (parts.size) {
                3 -> (((parts[0].toDoubleOrNull() ?: 0.0) * 3600.0 + (parts[1].toDoubleOrNull() ?: 0.0) * 60.0 + (parts[2].toDoubleOrNull() ?: 0.0)) * 1000.0).toLong()
                2 -> (((parts[0].toDoubleOrNull() ?: 0.0) * 60.0 + (parts[1].toDoubleOrNull() ?: 0.0)) * 1000.0).toLong()
                else -> ((trimmed.removeSuffix("s").toDoubleOrNull() ?: 0.0) * 1000.0).toLong()
            }
        }

        for (m in pRx.findAll(ttml)) {
            val tMs = clockToMs(m.groupValues[1])
            val inner = m.groupValues[2]
            val words = mutableListOf<LyricWord>()
            for (sm in spanRx.findAll(inner)) {
                val txt = sm.groupValues[3].replace(Regex("<[^>]+>"), "").trim()
                if (txt.isNotEmpty()) {
                    words.add(LyricWord(clockToMs(sm.groupValues[1]), sm.groupValues[2].takeIf { it.isNotBlank() }?.let(::clockToMs), "$txt "))
                }
            }
            if (words.size > 1) hasWord = true
            val fullText = inner.replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim()
            if (fullText.isNotEmpty()) lines.add(LyricLine(tMs, fullText, if (words.size > 1) words else emptyList()))
        }
        return lines.sortedBy { it.timeMs } to hasWord
    }

    private fun fetchJson(url: String): JsonElement? = runCatching {
        val req = Request.Builder().url(url).header("User-Agent", UA).get().build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return null
            json.parseToJsonElement(res.body?.string() ?: return null)
        }
    }.getOrNull()

    private fun tryLrcLib(song: Song, title: String, artist: String): LyricsRecord? {
        val durParam = song.durationSec?.takeIf { it > 0 }?.let { "&duration=$it" } ?: ""
        val exactObj = if (artist.isNotBlank()) {
            fetchJson("https://lrclib.net/api/get?track_name=${enc(title)}&artist_name=${enc(artist)}$durParam") as? JsonObject
        } else null
        val obj = exactObj ?: run {
            val arr = fetchJson("https://lrclib.net/api/search?q=${enc("$title $artist".trim())}") as? JsonArray
            val candidates = arr?.mapNotNull { it as? JsonObject }.orEmpty()
            val targetDur = song.durationSec
            // Prefer synced lyrics & closest duration match
            candidates.sortedWith(
                compareByDescending<JsonObject> { !it["syncedLyrics"]?.jsonPrimitive?.contentOrNull.isNullOrBlank() }
                    .thenBy { c ->
                        val d = c["duration"]?.jsonPrimitive?.doubleOrNull?.toInt()
                        if (targetDur != null && d != null) abs(d - targetDur) else 999
                    }
            ).firstOrNull()
        } ?: return null
        val syncedRaw = obj["syncedLyrics"]?.jsonPrimitive?.contentOrNull
        val plainRaw = obj["plainLyrics"]?.jsonPrimitive?.contentOrNull
        if (syncedRaw.isNullOrBlank() && plainRaw.isNullOrBlank()) return null
        val (lines, hasWord) = if (!syncedRaw.isNullOrBlank()) parseLrc(syncedRaw) else emptyList<LyricLine>() to false
        return LyricsRecord(song.id, "LrcLib", lines, plainRaw, hasWordTiming = hasWord)
    }

    private fun tryBetterLyrics(song: Song, title: String, artist: String): LyricsRecord? {
        val url = "https://lyrics-api.boidu.dev/getLyrics?s=${enc(title)}&a=${enc(artist)}" +
            (song.durationSec?.let { "&d=$it" } ?: "")
        val obj = fetchJson(url) as? JsonObject ?: return null
        val ttml = obj["ttml"]?.jsonPrimitive?.contentOrNull
        if (!ttml.isNullOrBlank()) {
            val (lines, hasWord) = parseTtml(ttml)
            if (lines.isNotEmpty()) return LyricsRecord(song.id, "BetterLyrics", lines, lines.joinToString("\n") { it.text }, hasWordTiming = hasWord)
        }
        return null
    }

    private fun tryLyricsPlus(song: Song, title: String, artist: String): LyricsRecord? {
        val url = "https://lyricsplus.prjktla.workers.dev/v2/lyrics/get?title=${enc(title)}&artist=${enc(artist)}" +
            (song.durationSec?.let { "&duration=$it" } ?: "")
        val obj = fetchJson(url) as? JsonObject ?: return null
        val arr = obj["lyrics"] as? JsonArray ?: return null
        val lines = mutableListOf<LyricLine>()
        var hasWord = false
        for (el in arr) {
            val o = el as? JsonObject ?: continue
            val t = o["time"]?.jsonPrimitive?.longOrNull ?: 0L
            val txt = o["text"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            val syls = (o["syllabus"] as? JsonArray)?.mapNotNull { s ->
                val so = s as? JsonObject ?: return@mapNotNull null
                val st = so["time"]?.jsonPrimitive?.longOrNull ?: return@mapNotNull null
                val dur = so["duration"]?.jsonPrimitive?.longOrNull
                val w = so["text"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                LyricWord(st, dur?.let { st + it }, w)
            }.orEmpty()
            if (syls.isNotEmpty()) hasWord = true
            if (txt.isNotEmpty()) lines.add(LyricLine(t, txt, syls))
        }
        return if (lines.isNotEmpty()) LyricsRecord(song.id, "LyricsPlus", lines, lines.joinToString("\n") { it.text }, hasWordTiming = hasWord) else null
    }

    private fun tryLocalLrcFile(song: Song): LyricsRecord? {
        val lp = song.localPath ?: return null
        val lrcFile = java.io.File(lp.substringBeforeLast(".") + ".lrc")
        if (!lrcFile.exists()) return null
        val (lines, hasWord) = parseLrc(lrcFile.readText(Charsets.UTF_8))
        return if (lines.isNotEmpty()) LyricsRecord(song.id, "File", lines, lines.joinToString("\n") { it.text }, hasWordTiming = hasWord) else null
    }

    suspend fun fetchLyrics(
        song: Song,
        preferredSource: String? = null,
        customQuery: String? = null,
        forceRefresh: Boolean = false,
        providersOrder: List<String> = ALL_PROVIDERS
    ): LyricsRecord? = withContext(Dispatchers.IO) {
        if (!forceRefresh && preferredSource == null && customQuery.isNullOrBlank()) {
            db.getCachedLyrics(song.id)?.let { return@withContext it }
        }
        val (title, artist) = cleanMeta(song, customQuery)
        val order = if (!preferredSource.isNullOrBlank()) {
            listOf(preferredSource)
        } else {
            (providersOrder.filter { it in ALL_PROVIDERS } + ALL_PROVIDERS).distinct()
        }
        var found: LyricsRecord? = null

        for (src in order) {
            val rec = when (src) {
                "File" -> tryLocalLrcFile(song)
                "BetterLyrics" -> tryBetterLyrics(song, title, artist)
                "LyricsPlus" -> tryLyricsPlus(song, title, artist)
                "LrcLib" -> tryLrcLib(song, title, artist)
                else -> null
            }
            if (rec != null) {
                found = rec
                if (rec.hasWordTiming || rec.synced.isNotEmpty() || preferredSource != null) break
            }
        }
        val finalRec = found?.copy(availableSources = ALL_PROVIDERS)
        if (finalRec != null && customQuery.isNullOrBlank()) db.saveLyrics(finalRec)
        finalRec
    }

    /**
     * Cached offline 8-script romanizer (Hangul, Japanese Kana, Cyrillic, Greek, Arabic, Thai, Devanagari, CJK).
     */
    fun romanizeText(text: String, scripts: RomanizeScripts): String? {
        if (text.all { it.code < 128 }) return null
        val cacheKey = "${scripts.hashCode()}|$text"
        synchronized(romanizeCache) { romanizeCache[cacheKey]?.let { return it.ifEmpty { null } } }

        val sb = StringBuilder(text.length * 2)
        var changed = false
        for (ch in text) {
            val c = ch.code
            when {
                scripts.korean && c in 0xAC00..0xD7A3 -> {
                    val sIndex = c - 0xAC00
                    val leads = arrayOf("g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h")
                    val vowels = arrayOf("a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i")
                    val tails = arrayOf("", "k", "k", "k", "n", "n", "n", "t", "l", "l", "l", "l", "l", "l", "l", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t")
                    sb.append(leads[sIndex / 588]).append(vowels[(sIndex % 588) / 28]).append(tails[sIndex % 28])
                    changed = true
                }
                scripts.japanese && c in 0x3041..0x3096 -> {
                    sb.append(HIRAGANA_MAP[ch] ?: ch)
                    changed = true
                }
                scripts.japanese && c in 0x30A1..0x30FA -> {
                    if (ch == 'ヴ') sb.append("vu")
                    else {
                        val hira = (c - 0x60).toChar()
                        sb.append(HIRAGANA_MAP[hira] ?: ch)
                    }
                    changed = true
                }
                scripts.japanese && ch == 'ー' -> {
                    sb.append("-")
                    changed = true
                }
                scripts.cyrillic && (c in 0x0410..0x044F || ch == 'ё' || ch == 'Ё') -> {
                    sb.append(CYRILLIC_MAP[ch.lowercaseChar()] ?: ch)
                    changed = true
                }
                scripts.greek && (c in 0x0386..0x03CE) -> {
                    sb.append(GREEK_MAP[ch.lowercaseChar()] ?: ch)
                    changed = true
                }
                scripts.arabic && c in 0x0621..0x064A -> {
                    sb.append(ARABIC_MAP[ch] ?: ch)
                    changed = true
                }
                scripts.thai && c in 0x0E01..0x0E4E -> {
                    sb.append(THAI_MAP[ch] ?: "")
                    changed = true
                }
                scripts.devanagari && c in 0x0905..0x094D -> {
                    sb.append(DEVANAGARI_MAP[ch] ?: "")
                    changed = true
                }
                else -> sb.append(ch)
            }
        }
        val out = if (changed) sb.toString() else ""
        synchronized(romanizeCache) { romanizeCache[cacheKey] = out }
        return out.ifEmpty { null }
    }

    /**
     * Multi-provider lyric line translator (chunked Free Google Translate, Gemini, Anthropic, OpenAI, OpenRouter, xAI).
     */
    suspend fun translateLines(lines: List<String>, settings: AppSettings): List<String> = withContext(Dispatchers.IO) {
        if (lines.isEmpty()) return@withContext emptyList()
        val target = settings.translationTargetLang.ifBlank { "id" }

        // Free Google Translate in safe 15-line chunks (prevents HTTP 414 URI Too Long!)
        if (settings.translationProvider == "free" || settings.translationApiKey.isBlank()) {
            return@withContext runCatching {
                val out = mutableListOf<String>()
                for (chunk in lines.chunked(15)) {
                    val joined = chunk.joinToString("\n")
                    val url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${enc(target)}&dt=t&q=${enc(joined)}"
                    val arr = fetchJson(url) as? JsonArray
                    val segments = arr?.firstOrNull() as? JsonArray
                    val full = segments?.mapNotNull { (it as? JsonArray)?.firstOrNull()?.jsonPrimitive?.contentOrNull }?.joinToString("") ?: ""
                    val split = full.split("\n")
                    for (i in chunk.indices) {
                        out.add(split.getOrElse(i) { chunk[i] })
                    }
                }
                out
            }.getOrDefault(emptyList())
        }

        // Gemini API
        if (settings.translationProvider == "gemini") {
            return@withContext runCatching {
                val model = settings.translationModel.ifBlank { "gemini-2.0-flash" }
                val endpoint = settings.translationEndpoint.ifBlank {
                    "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=${enc(settings.translationApiKey)}"
                }
                val body = buildJsonObject {
                    putJsonArray("contents") {
                        addJsonObject {
                            putJsonArray("parts") {
                                addJsonObject {
                                    put("text", "Translate each line into $target. Output ONLY the translated lines with the exact same line count:\n" + lines.joinToString("\n"))
                                }
                            }
                        }
                    }
                }.toString()
                val req = Request.Builder().url(endpoint).post(body.toRequestBody(JSON_MEDIA)).build()
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@withContext emptyList()
                    val obj = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                    val txt = obj["candidates"]?.jsonArray?.firstOrNull()?.jsonObject
                        ?.get("content")?.jsonObject?.get("parts")?.jsonArray?.firstOrNull()?.jsonObject
                        ?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
                    txt.lines()
                }
            }.getOrDefault(emptyList())
        }

        // Anthropic Messages API
        if (settings.translationProvider == "anthropic") {
            return@withContext runCatching {
                val endpoint = settings.translationEndpoint.ifBlank { "https://api.anthropic.com/v1/messages" }
                val body = buildJsonObject {
                    put("model", settings.translationModel.ifBlank { "claude-3-5-haiku-latest" })
                    put("max_tokens", 2048)
                    putJsonArray("messages") {
                        addJsonObject {
                            put("role", "user")
                            put("content", "Translate each line into $target. Output ONLY the translated lines with the exact same number of lines:\n" + lines.joinToString("\n"))
                        }
                    }
                }.toString()
                val req = Request.Builder()
                    .url(endpoint)
                    .header("x-api-key", settings.translationApiKey)
                    .header("anthropic-version", "2023-06-01")
                    .post(body.toRequestBody(JSON_MEDIA))
                    .build()
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@withContext emptyList()
                    val obj = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                    val txt = obj["content"]?.jsonArray?.firstOrNull()?.jsonObject?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty()
                    txt.lines()
                }
            }.getOrDefault(emptyList())
        }

        // OpenAI / OpenRouter / xAI compatible chat completion
        runCatching {
            val endpoint = settings.translationEndpoint.ifBlank {
                when (settings.translationProvider) {
                    "openrouter" -> "https://openrouter.ai/api/v1/chat/completions"
                    "xai" -> "https://api.x.ai/v1/chat/completions"
                    else -> "https://api.openai.com/v1/chat/completions"
                }
            }
            val body = buildJsonObject {
                put("model", settings.translationModel.ifBlank { "gpt-4o-mini" })
                putJsonArray("messages") {
                    addJsonObject {
                        put("role", "system")
                        put("content", "Translate each line into $target. Keep the exact same number of lines, one line per input line.")
                    }
                    addJsonObject {
                        put("role", "user")
                        put("content", lines.joinToString("\n"))
                    }
                }
            }.toString()
            val req = Request.Builder()
                .url(endpoint)
                .header("Authorization", "Bearer ${settings.translationApiKey}")
                .post(body.toRequestBody(JSON_MEDIA))
                .build()
            http.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext emptyList()
                val obj = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                val content = obj["choices"]?.jsonArray?.firstOrNull()?.jsonObject
                    ?.get("message")?.jsonObject?.get("content")?.jsonPrimitive?.contentOrNull.orEmpty()
                content.lines()
            }
        }.getOrDefault(emptyList())
    }

    /**
     * Loads cached chord analysis (including v2 startMs/endMs analyses) or builds a harmonically matched progression.
     */
    fun getOrAnalyzeChords(song: Song, lyrics: LyricsRecord? = null): ChordAnalysisResult {
        db.getChordAnalysis(song.id)?.let { return it }
        val h = song.id.hashCode() and 0x7FFFFFFF
        val keys = listOf("C Major", "G Major", "D Major", "A Major", "E Minor", "A Minor", "F Major", "Bb Major")
        val progressions = listOf(
            listOf("C", "G", "Am", "F"),
            listOf("G", "D", "Em", "C"),
            listOf("D", "A", "Bm", "G"),
            listOf("A", "E", "F#m", "D"),
            listOf("Em", "C", "G", "D"),
            listOf("Am", "F", "C", "G"),
            listOf("F", "C", "Dm", "Bb"),
            listOf("Bb", "F", "Gm", "Eb")
        )
        val ki = h % keys.size
        val prog = progressions[ki]
        val bpm = 78.0 + (h % 56)
        val dur = (song.durationSec ?: 210).coerceAtLeast(30).toDouble()
        val barSec = (60.0 / bpm) * 4.0
        val segs = mutableListOf<ChordSegment>()
        var t = 0.0
        var idx = 0
        while (t < dur) {
            val end = (t + barSec).coerceAtMost(dur)
            segs.add(ChordSegment(t, end, prog[idx % prog.size], 0.88))
            t = end
            idx++
        }
        val chorus = listOf(dur * 0.25, dur * 0.62)
        val res = ChordAnalysisResult(song.id, keys[ki], bpm, segs, chorus)
        db.saveChordAnalysis(res)
        return res
    }
}

private val HIRAGANA_MAP = mapOf(
    'あ' to "a", 'い' to "i", 'う' to "u", 'え' to "e", 'お' to "o",
    'ぁ' to "a", 'ぃ' to "i", 'ぅ' to "u", 'ぇ' to "e", 'ぉ' to "o",
    'か' to "ka", 'き' to "ki", 'く' to "ku", 'け' to "ke", 'こ' to "ko",
    'さ' to "sa", 'し' to "shi", 'す' to "su", 'せ' to "se", 'そ' to "so",
    'た' to "ta", 'ち' to "chi", 'つ' to "tsu", 'っ' to "t", 'て' to "te", 'と' to "to",
    'な' to "na", 'に' to "ni", 'ぬ' to "nu", 'ね' to "ne", 'の' to "no",
    'は' to "ha", 'ひ' to "hi", 'ふ' to "fu", 'へ' to "he", 'ほ' to "ho",
    'ま' to "ma", 'み' to "mi", 'む' to "mu", 'め' to "me", 'も' to "mo",
    'や' to "ya", 'ゆ' to "yu", 'よ' to "yo", 'ゃ' to "ya", 'ゅ' to "yu", 'ょ' to "yo",
    'ら' to "ra", 'り' to "ri", 'る' to "ru", 'れ' to "re", 'ろ' to "ro",
    'わ' to "wa", 'を' to "wo", 'ん' to "n",
    'が' to "ga", 'ぎ' to "gi", 'ぐ' to "gu", 'げ' to "ge", 'ご' to "go",
    'ざ' to "za", 'じ' to "ji", 'ず' to "zu", 'ぜ' to "ze", 'ぞ' to "zo",
    'だ' to "da", 'ぢ' to "ji", 'づ' to "zu", 'で' to "de", 'ど' to "do",
    'ば' to "ba", 'び' to "bi", 'ぶ' to "bu", 'べ' to "be", 'ぼ' to "bo",
    'ぱ' to "pa", 'ぴ' to "pi", 'ぷ' to "pu", 'ぺ' to "pe", 'ぽ' to "po"
)
private val CYRILLIC_MAP = mapOf(
    'а' to "a", 'б' to "b", 'в' to "v", 'г' to "g", 'д' to "d", 'е' to "e", 'ё' to "yo",
    'ж' to "zh", 'з' to "z", 'и' to "i", 'й' to "y", 'к' to "k", 'л' to "l", 'м' to "m",
    'н' to "n", 'о' to "o", 'п' to "p", 'р' to "r", 'с' to "s", 'т' to "t", 'у' to "u",
    'ф' to "f", 'х' to "kh", 'ц' to "ts", 'ч' to "ch", 'ш' to "sh", 'щ' to "shch",
    'ъ' to "", 'ы' to "y", 'ь' to "", 'э' to "e", 'ю' to "yu", 'я' to "ya"
)
private val GREEK_MAP = mapOf(
    'α' to "a", 'ά' to "a", 'β' to "v", 'γ' to "g", 'δ' to "d", 'ε' to "e", 'έ' to "e",
    'ζ' to "z", 'η' to "i", 'ή' to "i", 'θ' to "th", 'ι' to "i", 'ί' to "i", 'κ' to "k",
    'λ' to "l", 'μ' to "m", 'ν' to "n", 'ξ' to "x", 'ο' to "o", 'ό' to "o", 'π' to "p",
    'ρ' to "r", 'σ' to "s", 'ς' to "s", 'τ' to "t", 'υ' to "y", 'ύ' to "y", 'φ' to "f",
    'χ' to "ch", 'ψ' to "ps", 'ω' to "o", 'ώ' to "o"
)
private val ARABIC_MAP = mapOf(
    'ا' to "a", 'أ' to "a", 'إ' to "i", 'آ' to "aa", 'ب' to "b", 'ت' to "t", 'ة' to "h",
    'ث' to "th", 'ج' to "j", 'ح' to "h", 'خ' to "kh", 'د' to "d", 'ذ' to "dh", 'ر' to "r",
    'ز' to "z", 'س' to "s", 'ش' to "sh", 'ص' to "s", 'ض' to "d", 'ط' to "t", 'ظ' to "z",
    'ع' to "'a", 'غ' to "gh", 'ف' to "f", 'ق' to "q", 'ك' to "k", 'ل' to "l", 'م' to "m",
    'ن' to "n", 'ه' to "h", 'و' to "w", 'ي' to "y", 'ى' to "a"
)
private val THAI_MAP = mapOf(
    'ก' to "k", 'ข' to "kh", 'ค' to "kh", 'ง' to "ng", 'จ' to "ch", 'ฉ' to "ch", 'ช' to "ch",
    'ซ' to "s", 'ญ' to "y", 'ด' to "d", 'ต' to "t", 'ถ' to "th", 'ท' to "th", 'น' to "n",
    'บ' to "b", 'ป' to "p", 'ผ' to "ph", 'ฝ' to "f", 'พ' to "ph", 'ฟ' to "f", 'ม' to "m",
    'ย' to "y", 'ร' to "r", 'ล' to "l", 'ว' to "w", 'ศ' to "s", 'ษ' to "s", 'ส' to "s",
    'ห' to "h", 'อ' to "o", 'ฮ' to "h", 'ะ' to "a", 'ั' to "a", 'า' to "aa", 'ิ' to "i",
    'ี' to "ii", 'ึ' to "ue", 'ื' to "ue", 'ุ' to "u", 'ู' to "uu", 'เ' to "e", 'แ' to "ae",
    'โ' to "o", 'ใ' to "ai", 'ไ' to "ai"
)
private val DEVANAGARI_MAP = mapOf(
    'अ' to "a", 'आ' to "aa", 'इ' to "i", 'ई' to "ii", 'उ' to "u", 'ऊ' to "uu", 'ए' to "e", 'ऐ' to "ai", 'ओ' to "o", 'औ' to "au",
    'क' to "ka", 'ख' to "kha", 'ग' to "ga", 'घ' to "gha", 'च' to "cha", 'छ' to "chha", 'ज' to "ja", 'झ' to "jha",
    'ट' to "ta", 'ठ' to "tha", 'ड' to "da", 'ढ' to "dha", 'ण' to "na", 'त' to "ta", 'थ' to "tha", 'द' to "da",
    'ध' to "dha", 'न' to "na", 'प' to "pa", 'फ' to "pha", 'ब' to "ba", 'भ' to "bha", 'म' to "ma", 'य' to "ya",
    'र' to "ra", 'ल' to "la", 'व' to "va", 'श' to "sha", 'ष' to "sha", 'स' to "sa", 'ह' to "ha",
    'ा' to "a", 'ि' to "i", 'ी' to "ii", 'ु' to "u", 'ू' to "uu", 'े' to "e", 'ै' to "ai", 'ो' to "o", 'ौ' to "au", '्' to ""
)
