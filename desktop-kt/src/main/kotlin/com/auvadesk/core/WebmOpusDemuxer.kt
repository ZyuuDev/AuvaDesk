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
 * Pure-JVM Matroska / WebM EBML Opus Demuxer + Concentus 1.0.2 Opus Decoder,
 * plus Range-chunked HTTP stream reader (anti-57s stall!) and local WAV/MP3/FLAC decoder.
 * Decodes directly to interleaved 48kHz stereo float PCM frames for the DSP & DJ engine!
 */
object AudioDecoders {
    const val OUTPUT_SAMPLE_RATE = 48000
    const val OUTPUT_CHANNELS = 2

    /**
     * Chunked HTTP byte reader using 512 KiB HTTP 206 Range requests so YouTube googlevideo
     * streams never hit throttling or the 1 MiB / 57-second single-request cap.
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
        private var buf = ByteArray(0)
        private var bufPos = 0
        private var bufLen = 0
        private var eof = false
        private val cacheOut: FileOutputStream? = runCatching {
            cacheOutputFile?.let {
                it.parentFile?.mkdirs()
                FileOutputStream(it)
            }
        }.getOrNull()

        @Volatile
        private var closed = false

        private fun fetchNextChunk(): Boolean {
            if (eof || closed) return false
            if (totalLen > 0 && pos >= totalLen) {
                eof = true
                return false
            }
            val end = if (totalLen > 0) min(pos + chunkSize - 1, totalLen - 1) else (pos + chunkSize - 1)
            var lastEx: Exception? = null
            for (attempt in 0..2) {
                try {
                    val req = Request.Builder()
                        .url(url)
                        .header("User-Agent", userAgent.ifBlank { "Mozilla/5.0" })
                        .header("Range", "bytes=$pos-$end")
                        .build()
                    client.newCall(req).execute().use { res ->
                        if (res.code == 416) {
                            eof = true
                            return false
                        }
                        if (!res.isSuccessful) throw IOException("Stream HTTP ${res.code}")
                        res.header("Content-Range")?.let { cr ->
                            val totalStr = cr.substringAfter("/", "")
                            totalStr.toLongOrNull()?.let { if (it > 0) totalLen = it }
                        }
                        val bytes = res.body?.bytes() ?: ByteArray(0)
                        if (bytes.isEmpty()) {
                            eof = true
                            return false
                        }
                        buf = bytes
                        bufPos = 0
                        bufLen = bytes.size
                        pos += bytes.size
                        runCatching { cacheOut?.write(bytes) }
                        if (res.code == 200) {
                            totalLen = pos
                            eof = true
                        }
                        return true
                    }
                } catch (e: Exception) {
                    lastEx = e
                    Thread.sleep(200L * (attempt + 1))
                }
            }
            throw lastEx ?: IOException("Chunk fetch failed")
        }

        override fun read(): Int {
            if (bufPos >= bufLen && !fetchNextChunk()) return -1
            return buf[bufPos++].toInt() and 0xFF
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len == 0) return 0
            if (bufPos >= bufLen && !fetchNextChunk()) return -1
            val n = min(len, bufLen - bufPos)
            System.arraycopy(buf, bufPos, b, off, n)
            bufPos += n
            return n
        }

        override fun close() {
            closed = true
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

        var timecodeScaleNs = 1_000_000L // default 1ms
        var clusterTimecode = 0L
        var audioTrackNumber = -1L

        fun readByte(): Int = bis.read()

        fun readFully(arr: ByteArray, off: Int = 0, len: Int = arr.size): Boolean {
            var read = 0
            while (read < len) {
                val r = bis.read(arr, off + read, len - read)
                if (r < 0) return false
                read += r
            }
            return true
        }

        fun skipFully(n: Long): Boolean {
            var rem = n
            val trash = ByteArray(8192)
            while (rem > 0) {
                val r = bis.read(trash, 0, min(rem, trash.size.toLong()).toInt())
                if (r < 0) return false
                rem -= r
            }
            return true
        }

        // Read EBML Element ID (keeps leading marker bit)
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

        // Read EBML VINT size (strips leading marker bit). Returns -2 for unknown size.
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

        fun processBlock(data: ByteArray) {
            if (data.size < 4) return
            // Track number VINT
            val b0 = data[0].toInt() and 0xFF
            var mask = 0x80
            var tLen = 1
            while (tLen <= 4 && (b0 and mask) == 0) {
                mask = mask ushr 1
                tLen++
            }
            if (tLen + 3 > data.size) return
            var trackNum = (b0 and (mask - 1)).toLong()
            for (i in 1 until tLen) trackNum = (trackNum shl 8) or (data[i].toInt() and 0xFF).toLong()
            if (audioTrackNumber > 0 && trackNum != audioTrackNumber) return

            val relTc = ((data[tLen].toInt() shl 8) or (data[tLen + 1].toInt() and 0xFF)).toShort().toLong()
            val flags = data[tLen + 2].toInt() and 0xFF
            val lacing = (flags ushr 1) and 0x03
            val headerEnd = tLen + 3
            val timeSec = ((clusterTimecode + relTc) * timecodeScaleNs) / 1_000_000_000.0

            when (lacing) {
                0 -> { // No lacing
                    decodePacket(data, headerEnd, data.size - headerEnd, timeSec)
                }
                2 -> { // Fixed-size lacing
                    if (headerEnd >= data.size) return
                    val frames = (data[headerEnd].toInt() and 0xFF) + 1
                    val payloadStart = headerEnd + 1
                    val frameSize = (data.size - payloadStart) / frames
                    for (f in 0 until frames) {
                        decodePacket(data, payloadStart + f * frameSize, frameSize, timeSec + f * 0.02)
                    }
                }
                1 -> { // Xiph lacing
                    if (headerEnd >= data.size) return
                    val frames = (data[headerEnd].toInt() and 0xFF) + 1
                    var idx = headerEnd + 1
                    val sizes = IntArray(frames)
                    var sum = 0
                    for (f in 0 until frames - 1) {
                        var s = 0
                        while (idx < data.size) {
                            val v = data[idx++].toInt() and 0xFF
                            s += v
                            if (v < 255) break
                        }
                        sizes[f] = s
                        sum += s
                    }
                    sizes[frames - 1] = (data.size - idx - sum).coerceAtLeast(0)
                    for (f in 0 until frames) {
                        decodePacket(data, idx, sizes[f], timeSec + f * 0.02)
                        idx += sizes[f]
                    }
                }
                3 -> { // EBML lacing
                    if (headerEnd >= data.size) return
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
                    if (idx < data.size) {
                        var prev = readBufVint().first
                        sizes[0] = prev.toInt()
                        sum += sizes[0]
                        for (f in 1 until frames - 1) {
                            if (idx >= data.size) break
                            val (raw, l) = readBufVint()
                            val bias = (1L shl (7 * l - 1)) - 1L
                            prev += (raw - bias)
                            sizes[f] = prev.toInt().coerceAtLeast(0)
                            sum += sizes[f]
                        }
                        sizes[frames - 1] = (data.size - idx - sum).coerceAtLeast(0)
                        for (f in 0 until frames) {
                            decodePacket(data, idx, sizes[f], timeSec + f * 0.02)
                            idx += sizes[f]
                        }
                    }
                }
            }
        }

        // Streaming EBML container walk
        var currentTrackNum = -1L
        while (!isCancelled()) {
            val id = readElementId()
            if (id < 0) break
            val size = readVintSize()
            if (size == -1L) break

            when (id) {
                // Master containers we descend into without skipping
                0x1A45DFA3L, // EBML Header
                0x18538067L, // Segment
                0x1549A966L, // Info
                0x1654AE6BL, // Tracks
                0xAEL,       // TrackEntry
                0x1F43B675L, // Cluster
                0xA0L        // BlockGroup
                -> {
                    if (id == 0xAEL) currentTrackNum = -1L
                    // Continue reading child elements
                }
                0x2AD7B1L -> { // TimecodeScale
                    if (size in 1..8) timecodeScaleNs = readUInt(size.toInt())
                }
                0xD7L -> { // TrackNumber
                    if (size in 1..8) currentTrackNum = readUInt(size.toInt())
                }
                0x86L -> { // CodecID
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
                0xE7L -> { // Cluster Timecode
                    if (size in 1..8) clusterTimecode = readUInt(size.toInt())
                }
                0xA3L, 0xA1L -> { // SimpleBlock or Block
                    if (size in 4..4_194_304) {
                        val block = ByteArray(size.toInt())
                        if (!readFully(block)) break
                        processBlock(block)
                    } else if (size > 0) {
                        if (!skipFully(size)) break
                    }
                }
                else -> {
                    if (size > 0) {
                        if (!skipFully(size)) break
                    }
                }
            }
        }
    }

    /**
     * Pure-JVM MP4/M4A + AAC decoder via JAAD 0.9.4.
     * Supports BOTH:
     *  1) Standard non-fragmented M4A/MP4 files (via JAAD MP4Container)
     *  2) YouTube DASH Fragmented MP4 (moov/esds + moof/traf/trun + mdat) used by IOS_PRODUCER itag 140/139!
     */
    fun decodeMp4AacFile(
        file: File,
        skipToSec: Double = 0.0,
        isCancelled: () -> Boolean,
        onPcmFrame: (pcmInterleaved: FloatArray, frameCount: Int, timeSec: Double) -> Unit
    ) {
        val emitSampleBuffer = createSampleBufferEmitter(onPcmFrame)

        // Try standard JAAD MP4Container first; if 0 frames (DASH fragmented MP4), use our DASH moof/trun demuxer!
        var decodedFrames = 0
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
                        decodedFrames++
                    }
                }
            }
        }
        if (decodedFrames > 0 || isCancelled()) return

        // DASH Fragmented MP4 (moov + esds + moof/traf/trun + mdat)
        decodeFragmentedMp4Aac(file, skipToSec, isCancelled, emitSampleBuffer)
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

    private fun decodeFragmentedMp4Aac(
        file: File,
        skipToSec: Double,
        isCancelled: () -> Boolean,
        emit: (SampleBuffer, Double) -> Unit
    ) {
        val data = file.readBytes()
        fun u32(off: Int): Long =
            ((data[off].toLong() and 0xFF) shl 24) or
                ((data[off + 1].toLong() and 0xFF) shl 16) or
                ((data[off + 2].toLong() and 0xFF) shl 8) or
                (data[off + 3].toLong() and 0xFF)
        fun u64(off: Int): Long = (u32(off) shl 32) or u32(off + 4)
        fun tag(off: Int): String = String(data, off, 4, Charsets.ISO_8859_1)

        var timescale = 44100.0
        var trexDefaultDur = 1024L
        var trexDefaultSize = 0
        var ascConfig: ByteArray? = null

        fun parseEsds(start: Int, end: Int): ByteArray? {
            var p = start + 4 // skip version + flags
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
                    0x03 -> { // ES_Descriptor
                        if (p + 3 > end) return null
                        val flags = data[p + 2].toInt() and 0xFF
                        p += 3
                        if ((flags and 0x80) != 0) p += 2
                        if ((flags and 0x40) != 0 && p < end) p += 1 + (data[p].toInt() and 0xFF)
                        if ((flags and 0x20) != 0) p += 2
                    }
                    0x04 -> { // DecoderConfigDescriptor
                        p += 13
                    }
                    0x05 -> { // DecoderSpecificInfo (AudioSpecificConfig!)
                        if (len in 2..64 && p + len <= end) {
                            return data.copyOfRange(p, p + len)
                        }
                        return null
                    }
                    else -> p += len
                }
            }
            return null
        }

        fun scanMoov(start: Int, end: Int) {
            var p = start
            while (p + 8 <= end) {
                var size = u32(p).toInt()
                val type = tag(p + 4)
                var hdr = 8
                if (size == 1 && p + 16 <= end) { size = u64(p + 8).toInt(); hdr = 16 }
                else if (size == 0) size = end - p
                if (size < hdr || p + size > end) break
                val body = p + hdr
                val boxEnd = p + size
                when (type) {
                    "moov", "trak", "mdia", "minf", "stbl", "mvex" -> scanMoov(body, boxEnd)
                    "stsd" -> if (body + 8 <= boxEnd) scanMoov(body + 8, boxEnd)
                    "mp4a" -> if (body + 28 <= boxEnd) scanMoov(body + 28, boxEnd)
                    "mdhd" -> {
                        val ver = data[body].toInt() and 0xFF
                        val tsOff = if (ver == 1) body + 20 else body + 12
                        if (tsOff + 4 <= boxEnd) {
                            val ts = u32(tsOff)
                            if (ts in 8000..192000) timescale = ts.toDouble()
                        }
                    }
                    "trex" -> {
                        if (body + 20 <= boxEnd) {
                            trexDefaultDur = u32(body + 12)
                            trexDefaultSize = u32(body + 16).toInt()
                        }
                    }
                    "esds" -> {
                        ascConfig = parseEsds(body, boxEnd) ?: ascConfig
                    }
                }
                p = boxEnd
            }
        }

        // First scan top-level moov
        var pos = 0
        while (pos + 8 <= data.size) {
            var size = u32(pos).toInt()
            val type = tag(pos + 4)
            var hdr = 8
            if (size == 1 && pos + 16 <= data.size) { size = u64(pos + 8).toInt(); hdr = 16 }
            else if (size == 0) size = data.size - pos
            if (size < hdr || pos + size > data.size) break
            if (type == "moov") {
                scanMoov(pos + hdr, pos + size)
                break
            }
            pos += size
        }

        val config = ascConfig ?: byteArrayOf(0x12.toByte(), 0x10.toByte()) // fallback AAC-LC 44.1kHz stereo
        val decoder = AacDecoder.create(config)
        val sampleBuf = SampleBuffer().apply { isBigEndian = false }

        // Walk moof + mdat pairs sequentially
        var pendingSizes: IntArray? = null
        var pendingDurs: LongArray? = null
        var currentTimeTicks = 0L

        pos = 0
        while (pos + 8 <= data.size && !isCancelled()) {
            var size = u32(pos).toInt()
            val type = tag(pos + 4)
            var hdr = 8
            if (size == 1 && pos + 16 <= data.size) { size = u64(pos + 8).toInt(); hdr = 16 }
            else if (size == 0) size = data.size - pos
            if (size < hdr || pos + size > data.size) break
            val body = pos + hdr
            val boxEnd = pos + size

            if (type == "moof") {
                var defDur = trexDefaultDur
                var defSize = trexDefaultSize
                val sizesList = ArrayList<Int>()
                val dursList = ArrayList<Long>()

                fun walkMoof(s: Int, e: Int) {
                    var q = s
                    while (q + 8 <= e) {
                        var sz = u32(q).toInt()
                        val tp = tag(q + 4)
                        var hd = 8
                        if (sz == 1 && q + 16 <= e) { sz = u64(q + 8).toInt(); hd = 16 }
                        if (sz < hd || q + sz > e) break
                        val b = q + hd
                        val be = q + sz
                        when (tp) {
                            "traf" -> walkMoof(b, be)
                            "tfhd" -> {
                                val flags = (u32(b) and 0xFFFFFFL).toInt()
                                var c = b + 8 // ver/flags + track_id
                                if ((flags and 0x000001) != 0) c += 8
                                if ((flags and 0x000002) != 0) c += 4
                                if ((flags and 0x000008) != 0 && c + 4 <= be) { defDur = u32(c); c += 4 }
                                if ((flags and 0x000010) != 0 && c + 4 <= be) { defSize = u32(c).toInt(); c += 4 }
                            }
                            "tfdt" -> {
                                val ver = data[b].toInt() and 0xFF
                                currentTimeTicks = if (ver == 1 && b + 12 <= be) u64(b + 4) else if (b + 8 <= be) u32(b + 4) else currentTimeTicks
                            }
                            "trun" -> {
                                val flags = (u32(b) and 0xFFFFFFL).toInt()
                                val count = u32(b + 4).toInt().coerceIn(0, 100_000)
                                var c = b + 8
                                if ((flags and 0x000001) != 0) c += 4 // data_offset
                                if ((flags and 0x000004) != 0) c += 4 // first_sample_flags
                                for (k in 0 until count) {
                                    if (c > be) break
                                    val sdur = if ((flags and 0x000100) != 0 && c + 4 <= be) { val v = u32(c); c += 4; v } else defDur
                                    val ssz = if ((flags and 0x000200) != 0 && c + 4 <= be) { val v = u32(c).toInt(); c += 4; v } else defSize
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
                walkMoof(body, boxEnd)
                pendingSizes = sizesList.toIntArray()
                pendingDurs = dursList.toLongArray()
            } else if (type == "mdat" && pendingSizes != null && pendingDurs != null) {
                var mOff = body
                val szArr = pendingSizes!!
                val durArr = pendingDurs!!
                for (i in szArr.indices) {
                    if (isCancelled()) break
                    val sampleLen = szArr[i]
                    val timeSec = currentTimeTicks / timescale
                    currentTimeTicks += durArr[i].coerceAtLeast(1L)
                    if (sampleLen <= 0 || mOff + sampleLen > boxEnd) break
                    if (timeSec + 0.05 >= skipToSec) {
                        val frameBytes = data.copyOfRange(mOff, mOff + sampleLen)
                        runCatching {
                            decoder.decodeFrame(frameBytes, sampleBuf)
                            emit(sampleBuf, timeSec)
                        }
                    }
                    mOff += sampleLen
                }
                pendingSizes = null
                pendingDurs = null
            }
            pos = boxEnd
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
