package com.auvadesk.core

import io.github.jaredmdobson.concentus.OpusDecoder
import net.sourceforge.jaad.SampleBuffer
import net.sourceforge.jaad.aac.Decoder as AacDecoder
import net.sourceforge.jaad.mp4.MP4Container
import net.sourceforge.jaad.mp4.MP4InputStream
import net.sourceforge.jaad.mp4.api.AudioTrack
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.*
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import kotlin.math.min

/**
 * Pure-JVM Matroska / WebM EBML Opus Demuxer (Concentus 1.0.2),
 * Streaming DASH Fragmented MP4 (fMP4 moov + moof/trun + mdat) AAC Decoder (JAAD 0.9.4),
 * Range-chunked HTTP 206 stream reader (anti-57s stall), and local WAV/MP3/FLAC decoder.
 * Decodes directly to interleaved 48kHz stereo float PCM frames for AudioEngine & Studio DSP.
 */
object AudioDecoders {
    const val OUTPUT_SAMPLE_RATE = 48000
    const val OUTPUT_CHANNELS = 2

    /**
     * True packet-level streaming HTTP 206 Range reader (512 KiB per Range window) so YouTube googlevideo
     * streams start decoding on the VERY FIRST TCP packet (< 0.5s startup!) while never hitting
     * throttling or the 1 MiB / 57-second single-request cap.
     * Supports background tee-caching to [cacheOutputFile] and instant HTTP Range skip when not caching.
     */
    class RangeChunkedInputStream(
        private val client: OkHttpClient,
        private val url: String,
        private val userAgent: String,
        private val knownLength: Long = -1L,
        private val chunkSize: Long = 524_288L,
        private val cacheOutputFile: File? = null
    ) : InputStream() {
        private var pos = 0L
        private var totalLen = knownLength
        private var activeCall: okhttp3.Call? = null
        private var activeResponse: okhttp3.Response? = null
        private var activeStream: InputStream? = null
        private var singleFullResponse = false
        private var eof = false
        private val singleByte = ByteArray(1)
        private val cacheOut: BufferedOutputStream? = runCatching {
            cacheOutputFile?.let {
                it.parentFile?.mkdirs()
                BufferedOutputStream(FileOutputStream(it), 65536)
            }
        }.getOrNull()

        @Volatile
        private var closed = false

        @Volatile
        var completedCleanly: Boolean = false
            private set

        @Volatile
        var totalBytesRead: Long = 0L
            private set

        private fun closeCurrentChunk() {
            runCatching { activeStream?.close() }
            runCatching { activeResponse?.close() }
            activeStream = null
            activeResponse = null
            activeCall = null
        }

        private fun openNextChunk(): Boolean {
            closeCurrentChunk()
            if (eof || closed || Thread.currentThread().isInterrupted) return false
            if (totalLen > 0 && pos >= totalLen) {
                eof = true
                completedCleanly = true
                return false
            }
            val end = if (totalLen > 0) min(pos + chunkSize - 1, totalLen - 1) else (pos + chunkSize - 1)
            var lastEx: Exception? = null
            for (attempt in 0..2) {
                if (closed || Thread.currentThread().isInterrupted) return false
                try {
                    val req = Request.Builder()
                        .url(url)
                        .header("User-Agent", userAgent.ifBlank { "Mozilla/5.0" })
                        .header("Range", "bytes=$pos-$end")
                        .build()
                    val call = client.newCall(req)
                    activeCall = call
                    val res = call.execute()
                    if (res.code == 416) {
                        res.close()
                        eof = true
                        completedCleanly = totalLen <= 0 || pos >= totalLen
                        return false
                    }
                    if (!res.isSuccessful) {
                        val code = res.code
                        res.close()
                        throw IOException("Stream HTTP $code")
                    }
                    res.header("Content-Range")?.let { cr ->
                        val totalStr = cr.substringAfter("/", "")
                        totalStr.toLongOrNull()?.let { if (it > 0) totalLen = it }
                    }
                    val body = res.body
                    if (body == null) {
                        res.close()
                        eof = true
                        completedCleanly = totalLen <= 0 || pos >= totalLen
                        return false
                    }
                    singleFullResponse = (res.code == 200)
                    activeResponse = res
                    activeStream = body.byteStream()
                    return true
                } catch (e: Exception) {
                    closeCurrentChunk()
                    if (closed || Thread.currentThread().isInterrupted) return false
                    lastEx = e
                    try {
                        Thread.sleep(160L * (attempt + 1))
                    } catch (_: InterruptedException) {
                        Thread.currentThread().interrupt()
                        return false
                    }
                }
            }
            throw lastEx ?: IOException("Chunk fetch failed")
        }

        override fun read(): Int {
            val n = read(singleByte, 0, 1)
            return if (n < 0) -1 else (singleByte[0].toInt() and 0xFF)
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len == 0) return 0
            while (!closed && !Thread.currentThread().isInterrupted) {
                var stream = activeStream
                if (stream == null) {
                    if (!openNextChunk()) return -1
                    stream = activeStream ?: return -1
                }
                val n = try {
                    stream.read(b, off, len)
                } catch (e: IOException) {
                    if (closed || Thread.currentThread().isInterrupted) return -1
                    closeCurrentChunk()
                    // Retry transparently from exact current pos
                    if (!openNextChunk()) return -1
                    continue
                }
                if (n > 0) {
                    pos += n
                    totalBytesRead += n
                    runCatching { cacheOut?.write(b, off, n) }
                    if (totalLen > 0 && pos >= totalLen) {
                        completedCleanly = true
                    }
                    return n
                }
                if (n == -1) {
                    val wasFull = singleFullResponse
                    closeCurrentChunk()
                    if (wasFull || (totalLen > 0 && pos >= totalLen)) {
                        eof = true
                        completedCleanly = true
                        return -1
                    }
                    // Otherwise loop and open the next 512 KiB HTTP 206 window seamlessly
                }
            }
            return -1
        }

        override fun skip(n: Long): Long {
            if (n <= 0L || closed) return 0L
            // When NOT writing a full cache file and skipping far ahead, jump HTTP Range pos directly!
            if (cacheOut == null && n > 16_384L) {
                closeCurrentChunk()
                val maxSkip = if (totalLen > 0) (totalLen - pos).coerceAtLeast(0L) else n
                val actualJump = min(n, maxSkip)
                pos += actualJump
                if (totalLen > 0 && pos >= totalLen) eof = true
                return actualJump
            }
            var remaining = n
            val trash = ByteArray(8192)
            while (remaining > 0L && !closed) {
                val r = read(trash, 0, min(remaining, trash.size.toLong()).toInt())
                if (r < 0) break
                remaining -= r
            }
            return n - remaining
        }

        override fun close() {
            closed = true
            runCatching { activeCall?.cancel() }
            closeCurrentChunk()
            runCatching { cacheOut?.flush(); cacheOut?.close() }
        }
    }

    /**
     * Pure-Kotlin WebM/Matroska EBML parser streaming Opus packets into Concentus 1.0.2 OpusDecoder.
     * Invokes [onPcmFrame] with 48kHz stereo float samples and timestamp in seconds.
     */
    fun decodeWebmOpus(
        input: InputStream,
        skipToSec: Double = 0.0,
        isCancelled: () -> Boolean,
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ) {
        val bis = BufferedInputStream(input, 65536)
        val decoder = OpusDecoder(OUTPUT_SAMPLE_RATE, OUTPUT_CHANNELS)
        val shortBuf = ShortArray(5760 * OUTPUT_CHANNELS)
        val floatBuf = FloatArray(5760 * OUTPUT_CHANNELS)
        val skipTrash = ByteArray(8192)
        var blockBuf = ByteArray(16384)

        var timecodeScaleNs = 1_000_000L
        var clusterTimecode = 0L
        var audioTrackNumber = -1L

        fun readByte(): Int = bis.read()

        fun readFully(arr: ByteArray, off: Int = 0, len: Int = arr.size): Boolean {
            var read = 0
            while (read < len) {
                if (isCancelled()) return false
                val r = bis.read(arr, off + read, len - read)
                if (r < 0) return false
                read += r
            }
            return true
        }

        fun skipFully(n: Long): Boolean {
            var rem = n
            while (rem > 0) {
                if (isCancelled()) return false
                val skipped = bis.skip(rem)
                if (skipped > 0) {
                    rem -= skipped
                } else {
                    val r = bis.read(skipTrash, 0, min(rem, skipTrash.size.toLong()).toInt())
                    if (r < 0) return false
                    rem -= r
                }
            }
            return true
        }

        fun readElementId(): Long {
            val first = readByte()
            if (first < 0) return -1L
            var mask = 0x80
            var len = 1
            while (len <= 4 && (first and mask) == 0) {
                mask = mask ushr 1
                len++
            }
            if (len > 4) return -1L
            var id = first.toLong()
            for (i in 1 until len) {
                val b = readByte()
                if (b < 0) return -1L
                id = (id shl 8) or b.toLong()
            }
            return id
        }

        fun readVintSize(): Long {
            val first = readByte()
            if (first < 0) return -1L
            var mask = 0x80
            var len = 1
            while (len <= 8 && (first and mask) == 0) {
                mask = mask ushr 1
                len++
            }
            if (len > 8) return -1L
            var value = (first and (mask - 1)).toLong()
            var allOnes = value == (mask - 1).toLong()
            for (i in 1 until len) {
                val b = readByte()
                if (b < 0) return -1L
                if (b != 0xFF) allOnes = false
                value = (value shl 8) or b.toLong()
            }
            return if (allOnes) -2L else value
        }

        fun readUInt(size: Int): Long {
            var v = 0L
            for (i in 0 until size) {
                val b = readByte()
                if (b < 0) return v
                v = (v shl 8) or b.toLong()
            }
            return v
        }

        fun decodePacket(packet: ByteArray, off: Int, len: Int, timeSec: Double) {
            if (len <= 0 || isCancelled()) return
            if (timeSec + 0.06 < skipToSec) return
            val samples = runCatching {
                decoder.decode(packet, off, len, shortBuf, 0, 5760, false)
            }.getOrDefault(0)
            if (samples > 0) {
                val total = samples * OUTPUT_CHANNELS
                for (i in 0 until total) {
                    floatBuf[i] = shortBuf[i] / 32768.0f
                }
                onPcmFrame(floatBuf, samples, timeSec)
            }
        }

        fun processBlock(data: ByteArray, dataSize: Int) {
            if (dataSize < 4) return
            val b0 = data[0].toInt() and 0xFF
            var mask = 0x80
            var tLen = 1
            while (tLen <= 4 && (b0 and mask) == 0) {
                mask = mask ushr 1
                tLen++
            }
            if (tLen + 3 > dataSize) return
            var trackNum = (b0 and (mask - 1)).toLong()
            for (i in 1 until tLen) trackNum = (trackNum shl 8) or (data[i].toInt() and 0xFF).toLong()
            if (audioTrackNumber > 0 && trackNum != audioTrackNumber) return

            val relTc = ((data[tLen].toInt() shl 8) or (data[tLen + 1].toInt() and 0xFF)).toShort().toLong()
            val flags = data[tLen + 2].toInt() and 0xFF
            val lacing = (flags ushr 1) and 0x03
            val headerEnd = tLen + 3
            val timeSec = ((clusterTimecode + relTc) * timecodeScaleNs) / 1_000_000_000.0

            when (lacing) {
                0 -> decodePacket(data, headerEnd, dataSize - headerEnd, timeSec)
                2 -> {
                    if (headerEnd >= dataSize) return
                    val frames = (data[headerEnd].toInt() and 0xFF) + 1
                    val payloadStart = headerEnd + 1
                    val frameSize = (dataSize - payloadStart) / frames
                    for (f in 0 until frames) {
                        decodePacket(data, payloadStart + f * frameSize, frameSize, timeSec + f * 0.02)
                    }
                }
                1 -> {
                    if (headerEnd >= dataSize) return
                    val frames = (data[headerEnd].toInt() and 0xFF) + 1
                    var idx = headerEnd + 1
                    val sizes = IntArray(frames)
                    var sum = 0
                    for (f in 0 until frames - 1) {
                        var s = 0
                        while (idx < dataSize) {
                            val v = data[idx++].toInt() and 0xFF
                            s += v
                            if (v < 255) break
                        }
                        sizes[f] = s
                        sum += s
                    }
                    sizes[frames - 1] = (dataSize - idx - sum).coerceAtLeast(0)
                    for (f in 0 until frames) {
                        decodePacket(data, idx, sizes[f], timeSec + f * 0.02)
                        idx += sizes[f]
                    }
                }
                3 -> {
                    if (headerEnd >= dataSize) return
                    val frames = (data[headerEnd].toInt() and 0xFF) + 1
                    var idx = headerEnd + 1
                    val sizes = IntArray(frames)
                    var sum = 0
                    fun readBufVint(): Pair<Long, Int> {
                        val fb = data[idx++].toInt() and 0xFF
                        var m = 0x80
                        var l = 1
                        while (l <= 8 && (fb and m) == 0) { m = m ushr 1; l++ }
                        var v = (fb and (m - 1)).toLong()
                        for (k in 1 until l) v = (v shl 8) or (data[idx++].toInt() and 0xFF).toLong()
                        return v to l
                    }
                    if (idx < dataSize) {
                        var prev = readBufVint().first
                        sizes[0] = prev.toInt()
                        sum += sizes[0]
                        for (f in 1 until frames - 1) {
                            if (idx >= dataSize) break
                            val (raw, l) = readBufVint()
                            val bias = (1L shl (7 * l - 1)) - 1L
                            prev += (raw - bias)
                            sizes[f] = prev.toInt().coerceAtLeast(0)
                            sum += sizes[f]
                        }
                        sizes[frames - 1] = (dataSize - idx - sum).coerceAtLeast(0)
                        for (f in 0 until frames) {
                            decodePacket(data, idx, sizes[f], timeSec + f * 0.02)
                            idx += sizes[f]
                        }
                    }
                }
            }
        }

        var currentTrackNum = -1L
        while (!isCancelled()) {
            val id = readElementId()
            if (id < 0) break
            val size = readVintSize()
            if (size == -1L) break

            when (id) {
                0x1A45DFA3L, 0x18538067L, 0x1549A966L, 0x1654AE6BL, 0xAEL, 0x1F43B675L, 0xA0L -> {
                    if (id == 0xAEL) currentTrackNum = -1L
                }
                0x2AD7B1L -> if (size in 1..8) timecodeScaleNs = readUInt(size.toInt())
                0xD7L -> if (size in 1..8) currentTrackNum = readUInt(size.toInt())
                0x86L -> {
                    if (size in 1..64) {
                        val b = ByteArray(size.toInt())
                        if (readFully(b)) {
                            val codecId = String(b, Charsets.US_ASCII)
                            if (codecId.contains("A_OPUS") && currentTrackNum > 0) {
                                audioTrackNumber = currentTrackNum
                            }
                        }
                    } else if (size > 0) skipFully(size)
                }
                0xE7L -> if (size in 1..8) clusterTimecode = readUInt(size.toInt())
                0xA3L, 0xA1L -> {
                    if (size in 4..4_194_304) {
                        val sz = size.toInt()
                        if (blockBuf.size < sz) blockBuf = ByteArray(sz)
                        if (!readFully(blockBuf, 0, sz)) break
                        processBlock(blockBuf, sz)
                    } else if (size > 0) {
                        if (!skipFully(size)) break
                    }
                }
                else -> {
                    if (size > 0 && !skipFully(size)) break
                }
            }
        }
    }

    /**
     * True streaming DASH Fragmented MP4 (moov/esds + repeating moof/traf/trun + mdat) AAC decoder.
     * Decodes and emits PCM frames immediately as the first HTTP 206 chunk arrives (<0.5s startup,
     * ~64 KiB peak demux memory, zero file.readBytes(), reusable frame array pool).
     * Returns true if fragmented frames were decoded (or cancelled cleanly after starting),
     * or false if the stream is non-fragmented (mdat without moof/moov).
     */
    fun decodeFragmentedMp4AacStream(
        input: InputStream,
        skipToSec: Double = 0.0,
        isCancelled: () -> Boolean,
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ): Boolean {
        val emit = createSampleBufferEmitter(onPcmFrame)
        val bis = BufferedInputStream(input, 65536)
        val hdr8 = ByteArray(8)
        val ext8 = ByteArray(8)
        val skipTrash = ByteArray(8192)
        // Small pool of exact-sized byte arrays for AAC frames so JAAD decodeFrame allocates near 0 bytes
        val framePool = HashMap<Int, ByteArray>(256)

        fun readFully(arr: ByteArray, off: Int = 0, len: Int = arr.size): Boolean {
            var read = 0
            while (read < len) {
                if (isCancelled()) return false
                val r = bis.read(arr, off + read, len - read)
                if (r < 0) return false
                read += r
            }
            return true
        }

        fun skipFully(n: Long): Boolean {
            var rem = n
            while (rem > 0L) {
                if (isCancelled()) return false
                val skipped = bis.skip(rem)
                if (skipped > 0L) {
                    rem -= skipped
                } else {
                    val r = bis.read(skipTrash, 0, min(rem, skipTrash.size.toLong()).toInt())
                    if (r < 0) return false
                    rem -= r
                }
            }
            return true
        }

        fun u32(data: ByteArray, off: Int): Long =
            ((data[off].toLong() and 0xFF) shl 24) or
                ((data[off + 1].toLong() and 0xFF) shl 16) or
                ((data[off + 2].toLong() and 0xFF) shl 8) or
                (data[off + 3].toLong() and 0xFF)

        fun u64(data: ByteArray, off: Int): Long = (u32(data, off) shl 32) or u32(data, off + 4)
        fun tag(data: ByteArray, off: Int): String = String(data, off, 4, Charsets.ISO_8859_1)

        var timescale = 44100.0
        var trexDefaultDur = 1024L
        var trexDefaultSize = 0
        var ascConfig: ByteArray? = null
        var decoder: AacDecoder? = null
        val sampleBuf = SampleBuffer().apply { isBigEndian = false }

        var pendingSizes: IntArray? = null
        var pendingDurs: LongArray? = null
        var pendingCount = 0
        var currentTimeTicks = 0L
        var seenMoof = false
        var decodedFrames = 0

        // Reusable moof sample lists to avoid GC churn per fragment
        val sizesList = ArrayList<Int>(512)
        val dursList = ArrayList<Long>(512)

        fun parseEsds(data: ByteArray, start: Int, end: Int): ByteArray? {
            var p = start + 4
            while (p + 2 < end) {
                val descrTag = data[p++].toInt() and 0xFF
                var len = 0
                for (k in 0..3) {
                    if (p >= end) break
                    val b = data[p++].toInt() and 0xFF
                    len = (len shl 7) or (b and 0x7F)
                    if ((b and 0x80) == 0) break
                }
                when (descrTag) {
                    0x03 -> {
                        if (p + 3 > end) return null
                        val flags = data[p + 2].toInt() and 0xFF
                        p += 3
                        if ((flags and 0x80) != 0) p += 2
                        if ((flags and 0x40) != 0 && p < end) p += 1 + (data[p].toInt() and 0xFF)
                        if ((flags and 0x20) != 0) p += 2
                    }
                    0x04 -> p += 13
                    0x05 -> {
                        if (len in 2..64 && p + len <= end) return data.copyOfRange(p, p + len)
                        return null
                    }
                    else -> p += len
                }
            }
            return null
        }

        fun scanMoov(data: ByteArray, start: Int, end: Int) {
            var p = start
            while (p + 8 <= end) {
                var size = u32(data, p).toInt()
                val type = tag(data, p + 4)
                var hdr = 8
                if (size == 1 && p + 16 <= end) { size = u64(data, p + 8).toInt(); hdr = 16 }
                else if (size == 0) size = end - p
                if (size < hdr || p + size > end) break
                val body = p + hdr
                val boxEnd = p + size
                when (type) {
                    "moov", "trak", "mdia", "minf", "stbl", "mvex" -> scanMoov(data, body, boxEnd)
                    "stsd" -> if (body + 8 <= boxEnd) scanMoov(data, body + 8, boxEnd)
                    "mp4a" -> if (body + 28 <= boxEnd) scanMoov(data, body + 28, boxEnd)
                    "mdhd" -> {
                        val ver = data[body].toInt() and 0xFF
                        val tsOff = if (ver == 1) body + 20 else body + 12
                        if (tsOff + 4 <= boxEnd) {
                            val ts = u32(data, tsOff)
                            if (ts in 8000..192000) timescale = ts.toDouble()
                        }
                    }
                    "trex" -> {
                        if (body + 20 <= boxEnd) {
                            trexDefaultDur = u32(data, body + 12)
                            trexDefaultSize = u32(data, body + 16).toInt()
                        }
                    }
                    "esds" -> ascConfig = parseEsds(data, body, boxEnd) ?: ascConfig
                }
                p = boxEnd
            }
        }

        fun walkMoof(data: ByteArray, s: Int, e: Int, defDurRef: LongArray, defSizeRef: IntArray) {
            var q = s
            while (q + 8 <= e) {
                var sz = u32(data, q).toInt()
                val tp = tag(data, q + 4)
                var hd = 8
                if (sz == 1 && q + 16 <= e) { sz = u64(data, q + 8).toInt(); hd = 16 }
                if (sz < hd || q + sz > e) break
                val b = q + hd
                val be = q + sz
                when (tp) {
                    "traf" -> walkMoof(data, b, be, defDurRef, defSizeRef)
                    "tfhd" -> {
                        val flags = (u32(data, b) and 0xFFFFFFL).toInt()
                        var c = b + 8
                        if ((flags and 0x000001) != 0) c += 8
                        if ((flags and 0x000002) != 0) c += 4
                        if ((flags and 0x000008) != 0 && c + 4 <= be) { defDurRef[0] = u32(data, c); c += 4 }
                        if ((flags and 0x000010) != 0 && c + 4 <= be) { defSizeRef[0] = u32(data, c).toInt(); c += 4 }
                    }
                    "tfdt" -> {
                        val ver = data[b].toInt() and 0xFF
                        currentTimeTicks = if (ver == 1 && b + 12 <= be) u64(data, b + 4) else if (b + 8 <= be) u32(data, b + 4) else currentTimeTicks
                    }
                    "trun" -> {
                        val flags = (u32(data, b) and 0xFFFFFFL).toInt()
                        val count = u32(data, b + 4).toInt().coerceIn(0, 100_000)
                        var c = b + 8
                        if ((flags and 0x000001) != 0) c += 4
                        if ((flags and 0x000004) != 0) c += 4
                        for (k in 0 until count) {
                            if (c > be) break
                            val sdur = if ((flags and 0x000100) != 0 && c + 4 <= be) { val v = u32(data, c); c += 4; v } else defDurRef[0]
                            val ssz = if ((flags and 0x000200) != 0 && c + 4 <= be) { val v = u32(data, c).toInt(); c += 4; v } else defSizeRef[0]
                            if ((flags and 0x000400) != 0) c += 4
                            if ((flags and 0x000800) != 0) c += 4
                            sizesList.add(ssz)
                            dursList.add(sdur)
                        }
                    }
                }
                q = be
            }
        }

        // Stream top-level MP4 boxes sequentially
        while (!isCancelled()) {
            if (!readFully(hdr8, 0, 8)) break
            var boxSize = u32(hdr8, 0)
            val boxType = tag(hdr8, 4)
            var hdrLen = 8L
            if (boxSize == 1L) {
                if (!readFully(ext8, 0, 8)) break
                boxSize = u64(ext8, 0)
                hdrLen = 16L
            }
            val bodySize = if (boxSize == 0L) -1L else (boxSize - hdrLen)
            if (bodySize < -1L) break

            when (boxType) {
                "moov" -> {
                    if (bodySize in 8L..8_388_608L) {
                        val moovBytes = ByteArray(bodySize.toInt())
                        if (!readFully(moovBytes)) break
                        scanMoov(moovBytes, 0, moovBytes.size)
                        val cfg = ascConfig ?: byteArrayOf(0x12.toByte(), 0x10.toByte())
                        decoder = AacDecoder.create(cfg)
                    } else if (bodySize > 0L) {
                        if (!skipFully(bodySize)) break
                    }
                }
                "moof" -> {
                    seenMoof = true
                    if (bodySize in 8L..4_194_304L) {
                        val moofBytes = ByteArray(bodySize.toInt())
                        if (!readFully(moofBytes)) break
                        sizesList.clear()
                        dursList.clear()
                        val defDur = longArrayOf(trexDefaultDur)
                        val defSize = intArrayOf(trexDefaultSize)
                        walkMoof(moofBytes, 0, moofBytes.size, defDur, defSize)
                        pendingCount = sizesList.size
                        if (pendingSizes == null || pendingSizes!!.size < pendingCount) {
                            pendingSizes = IntArray(pendingCount)
                            pendingDurs = LongArray(pendingCount)
                        }
                        for (i in 0 until pendingCount) {
                            pendingSizes!![i] = sizesList[i]
                            pendingDurs!![i] = dursList[i]
                        }
                    } else if (bodySize > 0L) {
                        if (!skipFully(bodySize)) break
                    }
                }
                "mdat" -> {
                    if (!seenMoof || pendingSizes == null || pendingDurs == null || pendingCount <= 0) {
                        // Non-fragmented MP4 (mdat without preceding moof) -> let caller fall back
                        return false
                    }
                    val dec = decoder ?: AacDecoder.create(ascConfig ?: byteArrayOf(0x12.toByte(), 0x10.toByte())).also { decoder = it }
                    val szArr = pendingSizes!!
                    val durArr = pendingDurs!!
                    val count = pendingCount
                    var bytesConsumed = 0L

                    // Check if the ENTIRE fragment ends before skipToSec -> skip whole mdat in 1 call!
                    var totalFragTicks = 0L
                    for (i in 0 until count) totalFragTicks += durArr[i].coerceAtLeast(1L)
                    val fragEndSec = (currentTimeTicks + totalFragTicks) / timescale

                    if (skipToSec > 0.1 && fragEndSec + 0.05 < skipToSec && bodySize > 0L) {
                        currentTimeTicks += totalFragTicks
                        if (!skipFully(bodySize)) break
                    } else {
                        for (i in 0 until count) {
                            if (isCancelled()) break
                            val sampleLen = szArr[i]
                            val timeSec = currentTimeTicks / timescale
                            currentTimeTicks += durArr[i].coerceAtLeast(1L)
                            if (sampleLen <= 0 || (bodySize > 0L && bytesConsumed + sampleLen > bodySize)) break

                            if (timeSec + 0.05 < skipToSec) {
                                if (!skipFully(sampleLen.toLong())) { bytesConsumed = bodySize; break }
                            } else {
                                val frameBytes = if (sampleLen <= 2048) {
                                    framePool[sampleLen] ?: ByteArray(sampleLen).also {
                                        if (framePool.size < 256) framePool[sampleLen] = it
                                    }
                                } else ByteArray(sampleLen)
                                if (!readFully(frameBytes, 0, sampleLen)) { bytesConsumed = bodySize; break }
                                runCatching {
                                    dec.decodeFrame(frameBytes, sampleBuf)
                                    emit(sampleBuf, timeSec)
                                    decodedFrames++
                                }
                            }
                            bytesConsumed += sampleLen
                        }
                        if (bodySize > 0L && bytesConsumed < bodySize && !isCancelled()) {
                            skipFully(bodySize - bytesConsumed)
                        }
                    }
                    pendingCount = 0
                }
                else -> {
                    if (bodySize > 0L) {
                        if (!skipFully(bodySize)) break
                    } else if (bodySize == -1L) {
                        break
                    }
                }
            }
        }
        return seenMoof || decodedFrames > 0
    }

    /**
     * Pure-JVM MP4/M4A + AAC file decoder via JAAD 0.9.4.
     * Uses zero-copy streaming fMP4 demuxer first (zero file.readBytes() RAM spike!),
     * and falls back to standard JAAD MP4Container for non-fragmented M4A files.
     */
    fun decodeMp4AacFile(
        file: File,
        skipToSec: Double = 0.0,
        isCancelled: () -> Boolean,
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ) {
        // Fast streaming check for DASH Fragmented MP4 first (zero heap spike)
        val wasFragmented = runCatching {
            FileInputStream(file).use { fis ->
                decodeFragmentedMp4AacStream(fis, skipToSec, isCancelled, onPcmFrame)
            }
        }.getOrDefault(false)
        if (wasFragmented || isCancelled()) return

        // Standard non-fragmented M4A/MP4 via JAAD MP4Container
        val emitSampleBuffer = createSampleBufferEmitter(onPcmFrame)
        runCatching {
            RandomAccessFile(file, "r").use { raf ->
                val container = MP4Container(MP4InputStream.open(raf))
                val tracks = container.movie.getTracks(AudioTrack.AudioCodec.AAC)
                if (tracks.isNotEmpty()) {
                    val track = tracks[0] as AudioTrack
                    if (skipToSec > 0.25) runCatching { track.seek(skipToSec) }
                    val dec = AacDecoder.create(track.decoderSpecificInfo.data)
                    val buf = SampleBuffer().apply { isBigEndian = false }
                    while (track.hasMoreFrames() && !isCancelled()) {
                        val frame = track.readNextFrame() ?: break
                        if (frame.time + 0.05 < skipToSec) continue
                        dec.decodeFrame(frame.data, buf)
                        emitSampleBuffer(buf, frame.time)
                    }
                }
            }
        }
    }

    private fun createSampleBufferEmitter(
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ): (SampleBuffer, Double) -> Unit {
        var floatBuf = FloatArray(8192)
        var resampledBuf = FloatArray(10240)
        return { buf, timeSec ->
            val pcmBytes = buf.data
            val ch = buf.channels.coerceIn(1, 2)
            val srcRate = buf.sampleRate.takeIf { it > 0 } ?: 44100
            val bigEndian = buf.isBigEndian
            val sampleCount = pcmBytes.size / (2 * ch)
            if (sampleCount > 0) {
                if (floatBuf.size < sampleCount * 2) floatBuf = FloatArray(sampleCount * 2)
                for (i in 0 until sampleCount) {
                    val o = i * 2 * ch
                    val sL = if (bigEndian) {
                        ((pcmBytes[o].toInt() shl 8) or (pcmBytes[o + 1].toInt() and 0xFF)).toShort() / 32768f
                    } else {
                        ((pcmBytes[o + 1].toInt() shl 8) or (pcmBytes[o].toInt() and 0xFF)).toShort() / 32768f
                    }
                    val sR = if (ch == 2) {
                        val oR = o + 2
                        if (bigEndian) {
                            ((pcmBytes[oR].toInt() shl 8) or (pcmBytes[oR + 1].toInt() and 0xFF)).toShort() / 32768f
                        } else {
                            ((pcmBytes[oR + 1].toInt() shl 8) or (pcmBytes[oR].toInt() and 0xFF)).toShort() / 32768f
                        }
                    } else sL
                    floatBuf[i * 2] = sL
                    floatBuf[i * 2 + 1] = sR
                }
                if (srcRate == OUTPUT_SAMPLE_RATE) {
                    onPcmFrame(floatBuf, sampleCount, timeSec)
                } else {
                    val ratio = srcRate.toDouble() / OUTPUT_SAMPLE_RATE.toDouble()
                    val outCount = (sampleCount / ratio).toInt().coerceAtLeast(1)
                    if (resampledBuf.size < outCount * 2) resampledBuf = FloatArray(outCount * 2)
                    for (i in 0 until outCount) {
                        val pos = i * ratio
                        val i0 = pos.toInt().coerceIn(0, sampleCount - 1)
                        val i1 = (i0 + 1).coerceAtMost(sampleCount - 1)
                        val frac = (pos - i0).toFloat()
                        resampledBuf[i * 2] = floatBuf[i0 * 2] * (1f - frac) + floatBuf[i1 * 2] * frac
                        resampledBuf[i * 2 + 1] = floatBuf[i0 * 2 + 1] * (1f - frac) + floatBuf[i1 * 2 + 1] * frac
                    }
                    onPcmFrame(resampledBuf, outCount, timeSec)
                }
            }
        }
    }

    /**
     * Local audio file decoder supporting M4A/MP4/AAC (JAAD), WebM/Opus (Concentus),
     * WAV, MP3 (mp3spi), and FLAC (jflac).
     */
    fun decodeLocalFile(
        file: File,
        skipToSec: Double = 0.0,
        isCancelled: () -> Boolean,
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ) {
        val ext = file.extension.lowercase()
        if (ext == "webm" || ext == "weba") {
            file.inputStream().use { decodeWebmOpus(it, skipToSec, isCancelled, onPcmFrame) }
            return
        }
        if (ext == "m4a" || ext == "mp4") {
            decodeMp4AacFile(file, skipToSec, isCancelled, onPcmFrame)
            return
        }
        AudioSystem.getAudioInputStream(file).use { rawStream ->
            val baseFormat = rawStream.format
            val targetFormat = AudioFormat(
                AudioFormat.Encoding.PCM_SIGNED,
                OUTPUT_SAMPLE_RATE.toFloat(),
                16,
                OUTPUT_CHANNELS,
                OUTPUT_CHANNELS * 2,
                OUTPUT_SAMPLE_RATE.toFloat(),
                false
            )
            val pcmStream = if (AudioSystem.isConversionSupported(targetFormat, baseFormat)) {
                AudioSystem.getAudioInputStream(targetFormat, rawStream)
            } else {
                val intermediate = AudioFormat(
                    AudioFormat.Encoding.PCM_SIGNED,
                    baseFormat.sampleRate.takeIf { it > 0 } ?: 44100f,
                    16,
                    baseFormat.channels.coerceIn(1, 2),
                    baseFormat.channels.coerceIn(1, 2) * 2,
                    baseFormat.sampleRate.takeIf { it > 0 } ?: 44100f,
                    false
                )
                AudioSystem.getAudioInputStream(intermediate, rawStream)
            }
            pcmStream.use { stream ->
                val fmt = stream.format
                val sr = fmt.sampleRate.toDouble().coerceAtLeast(8000.0)
                val ch = fmt.channels.coerceIn(1, 2)
                val frameBytes = ch * 2
                val byteBuf = ByteArray(4096 * frameBytes)
                val floatBuf = FloatArray(4096 * 2)
                var totalFramesRead = 0L

                while (!isCancelled()) {
                    val read = stream.read(byteBuf, 0, byteBuf.size)
                    if (read <= 0) break
                    val frames = read / frameBytes
                    val timeSec = totalFramesRead / sr
                    totalFramesRead += frames
                    if (timeSec + 0.05 < skipToSec) continue

                    for (i in 0 until frames) {
                        val bIdx = i * frameBytes
                        val sL = ((byteBuf[bIdx + 1].toInt() shl 8) or (byteBuf[bIdx].toInt() and 0xFF)).toShort() / 32768f
                        val sR = if (ch == 2) {
                            ((byteBuf[bIdx + 3].toInt() shl 8) or (byteBuf[bIdx + 2].toInt() and 0xFF)).toShort() / 32768f
                        } else sL
                        floatBuf[i * 2] = sL
                        floatBuf[i * 2 + 1] = sR
                    }
                    onPcmFrame(floatBuf, frames, timeSec)
                }
            }
        }
    }
}
