package com.auvadesk.core

import kotlinx.coroutines.*
import java.io.File
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import javax.sound.sampled.*
import kotlin.math.*

/**
 * Real-time 48kHz stereo float PCM audio playback + zero-allocation DSP engine.
 * Features:
 *  - Instant streaming DASH Fragmented MP4 (IOS_PRODUCER M4A/AAC) & WebM/Opus (Concentus) via HTTP 206 chunks
 *  - 10-band biquad EQ + Preamp + 7 Speaker Profiles + 10 Sound Styles + Hold-to-Compare A/B bypass
 *  - Real-time Studio Filter (resonant LPF/HPF) + 12 live DJ FX pads + Beat Loop + Fade multiplier
 *  - Live hot-swap Audio Output Device picker without restarting track
 *  - On-demand 32-band spectrum & bass/mid/treble meters (0 CPU when Stage & Dynamic Island are closed!)
 */
class AudioEngine(
    private val ytm: YouTubeMusicClient,
    private val db: AuvaDatabase
) {
    companion object {
        val EQ_FREQS = doubleArrayOf(32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0)
        const val SR = AudioDecoders.OUTPUT_SAMPLE_RATE

        internal fun limitPlaybackPeak(sample: Double, bypass: Boolean): Double {
            val knee = 0.9
            if (bypass || abs(sample) <= knee) return sample
            val headroom = 1.0 - knee
            val limited = knee + headroom * tanh((abs(sample) - knee) / headroom)
            return Math.copySign(limited, sample)
        }
    }

    data class OutputDeviceInfo(val id: String, val name: String)

    // ---- Reactive playback state callbacks ----
    var onPosition: ((currentSec: Double, durationSec: Double) -> Unit)? = null
    var onStateChanged: ((playing: Boolean, loading: Boolean, error: String?) -> Unit)? = null
    var onTrackEnded: (() -> Unit)? = null
    var onFirstAudioReady: ((latencyMs: Long) -> Unit)? = null

    @Volatile var isPlaying: Boolean = false; private set
    @Volatile var isLoading: Boolean = false; private set
    @Volatile var currentTimeSec: Double = 0.0; private set
    @Volatile var durationSec: Double = 0.0; private set
    @Volatile var volume: Float = 0.85f
    @Volatile var muted: Boolean = false
    @Volatile var bypassOriginalAB: Boolean = false
    @Volatile var fadeMultiplier: Float = 1.0f

    // Real-time Studio DSP overlay (non-destructive; never overwrites user eqConfig)
    @Volatile var studioFilterNorm: Float = 0f
        set(value) {
            field = value.coerceIn(-1f, 1f)
            recomputeStudioFilter()
        }
    @Volatile var studioActiveFx: String? = null
    @Volatile var studioTempoPct: Float = 0f
    @Volatile var studioLoopStartSec: Double = -1.0
    @Volatile var studioLoopEndSec: Double = -1.0

    @Volatile var eqConfig: EqConfig = EqConfig()
        set(value) {
            field = value
            recomputeFilters()
        }

    @Volatile var selectedDeviceId: String = "default"
        set(value) {
            if (field != value) {
                field = value
                deviceChangeRequested.set(true)
            }
        }

    @Volatile var qualityTier: String = "clear"
    @Volatile var cacheMaxMb: Int = 512

    // Live audio meters read directly in draw phase by 60fps Skia shaders (Stage, Dynamic Island)
    val liveSpectrum = FloatArray(32)
    @Volatile var liveBass: Float = 0f
    @Volatile var liveMid: Float = 0f
    @Volatile var liveTreble: Float = 0f

    // Spectrum computation runs ONLY when Stage Mode or Dynamic Island is active
    private val spectrumConsumers = AtomicInteger(0)
    fun registerSpectrumConsumer() { spectrumConsumers.incrementAndGet() }
    fun unregisterSpectrumConsumer() {
        val v = spectrumConsumers.decrementAndGet()
        if (v <= 0) {
            spectrumConsumers.set(0)
            liveBass = 0f; liveMid = 0f; liveTreble = 0f
            liveSpectrum.fill(0f)
        }
    }

    private val playGen = AtomicInteger(0)
    private val pausedFlag = AtomicBoolean(false)
    private val deviceChangeRequested = AtomicBoolean(false)
    @Volatile private var currentSong: Song? = null
    @Volatile private var activeLine: SourceDataLine? = null
    @Volatile private var playbackThread: Thread? = null

    // ---- DSP State ----
    private class Biquad {
        @Volatile var b0 = 1.0; @Volatile var b1 = 0.0; @Volatile var b2 = 0.0
        @Volatile var a1 = 0.0; @Volatile var a2 = 0.0
        var z1L = 0.0; var z2L = 0.0; var z1R = 0.0; var z2R = 0.0

        fun setPassThrough() { b0 = 1.0; b1 = 0.0; b2 = 0.0; a1 = 0.0; a2 = 0.0 }

        fun setPeaking(freq: Double, q: Double, gainDb: Double) {
            if (abs(gainDb) < 0.05) { setPassThrough(); return }
            val a = 10.0.pow(gainDb / 40.0)
            val w0 = 2.0 * PI * freq / SR
            val alpha = sin(w0) / (2.0 * q)
            val cosW = cos(w0)
            val a0 = 1.0 + alpha / a
            b0 = (1.0 + alpha * a) / a0
            b1 = (-2.0 * cosW) / a0
            b2 = (1.0 - alpha * a) / a0
            a1 = (-2.0 * cosW) / a0
            a2 = (1.0 - alpha / a) / a0
        }

        fun setLowPass(freq: Double, q: Double = 0.707) {
            val w0 = 2.0 * PI * freq.coerceIn(120.0, 20000.0) / SR
            val alpha = sin(w0) / (2.0 * q)
            val cosW = cos(w0)
            val a0 = 1.0 + alpha
            b0 = ((1.0 - cosW) / 2.0) / a0
            b1 = (1.0 - cosW) / a0
            b2 = ((1.0 - cosW) / 2.0) / a0
            a1 = (-2.0 * cosW) / a0
            a2 = (1.0 - alpha) / a0
        }

        fun setHighPass(freq: Double, q: Double = 0.707) {
            val w0 = 2.0 * PI * freq.coerceIn(20.0, 12000.0) / SR
            val alpha = sin(w0) / (2.0 * q)
            val cosW = cos(w0)
            val a0 = 1.0 + alpha
            b0 = ((1.0 + cosW) / 2.0) / a0
            b1 = (-(1.0 + cosW)) / a0
            b2 = ((1.0 + cosW) / 2.0) / a0
            a1 = (-2.0 * cosW) / a0
            a2 = (1.0 - alpha) / a0
        }

        fun reset() { z1L = 0.0; z2L = 0.0; z1R = 0.0; z2R = 0.0 }

        fun processL(x: Double): Double {
            val y = b0 * x + z1L
            z1L = b1 * x - a1 * y + z2L
            z2L = b2 * x - a2 * y
            return y
        }

        fun processR(x: Double): Double {
            val y = b0 * x + z1R
            z1R = b1 * x - a1 * y + z2R
            z2R = b2 * x - a2 * y
            return y
        }
    }

    private val eqBands = Array(10) { Biquad() }
    private val bassShelf = Biquad()
    private val studioFilter = Biquad()
    private val lofiLowPass = Biquad().apply { setLowPass(3400.0) }
    private val radioHighPass = Biquad().apply { setHighPass(480.0, 1.0) }
    private val radioLowPass = Biquad().apply { setLowPass(2600.0, 1.0) }
    private val stemNoBassHp = Biquad().apply { setHighPass(210.0) }
    private val vocalBandLp = Biquad().apply { setLowPass(4200.0) }
    private val vocalBandHp = Biquad().apply { setHighPass(220.0) }

    // Pre-allocated delay buffers for Reverb, Echo, Flanger/Phaser, Reverse/Stutter (zero hot-loop allocs)
    private val revBufL = FloatArray(7680)
    private val revBufR = FloatArray(8192)
    private var revIdxL = 0
    private var revIdxR = 0
    private val echoBufL = FloatArray(24000) // 500ms stereo echo / reverse / stutter buffer
    private val echoBufR = FloatArray(24000)
    private var echoIdx = 0
    private var spatialPhase = 0.0
    private var fxLfoPhase = 0.0
    private var fxSampleCounter = 0L
    private var bitcrushHold = 0
    private var holdL = 0f
    private var holdR = 0f

    init {
        recomputeFilters()
        recomputeStudioFilter()
    }

    fun listOutputDevices(): List<OutputDeviceInfo> {
        val list = mutableListOf(OutputDeviceInfo("default", "Perangkat bawaan Windows"))
        val targetFmt = AudioFormat(SR.toFloat(), 16, 2, true, false)
        val lineInfo = DataLine.Info(SourceDataLine::class.java, targetFmt)
        AudioSystem.getMixerInfo().forEach { info ->
            runCatching {
                val mixer = AudioSystem.getMixer(info)
                if (mixer.isLineSupported(lineInfo)) {
                    list.add(OutputDeviceInfo(info.name, info.name))
                }
            }
        }
        return list.distinctBy { it.id }
    }

    private fun openOutputLine(): SourceDataLine {
        val fmt = AudioFormat(SR.toFloat(), 16, 2, true, false)
        val info = DataLine.Info(SourceDataLine::class.java, fmt)
        val line = if (selectedDeviceId != "default") {
            val mixerInfo = AudioSystem.getMixerInfo().firstOrNull { it.name == selectedDeviceId }
            if (mixerInfo != null) {
                runCatching { AudioSystem.getMixer(mixerInfo).getLine(info) as SourceDataLine }.getOrNull()
            } else null
        } else null
        val chosen = line ?: (AudioSystem.getLine(info) as SourceDataLine)
        chosen.open(fmt, SR * 2 * 2 / 5) // ~200ms responsive buffer
        chosen.start()
        return chosen
    }

    private fun recomputeFilters() {
        val cfg = eqConfig
        val styleBands = styleEqOffsets(cfg.soundStyle)
        val spkBands = speakerProfileOffsets(cfg.speakerProfile)
        for (i in 0 until 10) {
            val userBand = if (cfg.enabled) cfg.bands.getOrElse(i) { 0f }.toDouble() else 0.0
            val totalGain = (userBand + styleBands[i] + spkBands[i]).coerceIn(-12.0, 12.0)
            eqBands[i].setPeaking(EQ_FREQS[i], 1.4, totalGain)
        }
        bassShelf.setPeaking(75.0, 0.8, cfg.bassWarmthDb.toDouble().coerceIn(-6.0, 10.0))
    }

    private fun recomputeStudioFilter() {
        val f = studioFilterNorm
        when {
            f < -0.04f -> {
                val t = (-f).toDouble().coerceIn(0.0, 1.0)
                val cutoff = 18000.0 * (220.0 / 18000.0).pow(t)
                studioFilter.setLowPass(cutoff, 1.3)
            }
            f > 0.04f -> {
                val t = f.toDouble().coerceIn(0.0, 1.0)
                val cutoff = 40.0 * (6000.0 / 40.0).pow(t)
                studioFilter.setHighPass(cutoff, 1.3)
            }
            else -> studioFilter.setPassThrough()
        }
    }

    private fun styleEqOffsets(style: String): DoubleArray = when (style) {
        "bass_tebal" -> doubleArrayOf(5.0, 4.5, 2.5, 0.5, 0.0, 0.5, 1.0, 1.0, 0.5, 0.0)
        "jernih" -> doubleArrayOf(-1.0, -0.5, 0.0, 1.0, 2.0, 3.2, 3.0, 2.2, 1.5, 1.0)
        "lirih" -> doubleArrayOf(3.2, 2.4, 1.0, 0.0, -0.5, 0.2, 0.8, 1.6, 2.4, 2.0)
        "konser" -> doubleArrayOf(2.5, 2.0, 1.0, 0.0, -0.5, 0.5, 1.5, 2.0, 2.5, 2.0)
        "lofi" -> doubleArrayOf(2.0, 1.5, 1.0, 0.5, 0.0, -1.5, -3.5, -5.5, -8.0, -10.0)
        else -> DoubleArray(10)
    }

    private fun speakerProfileOffsets(profile: String): DoubleArray = when (profile) {
        "laptop_speaker" -> doubleArrayOf(-4.0, -1.5, 1.5, 2.0, 1.0, 1.8, 2.4, 1.5, 0.5, 0.0)
        "earphone" -> doubleArrayOf(3.0, 2.5, 1.2, 0.0, -0.5, 0.5, 1.0, 1.2, 1.0, 0.5)
        "street" -> doubleArrayOf(2.5, 2.0, 1.0, 1.5, 2.2, 2.8, 2.0, 1.0, 0.0, 0.0)
        "talk" -> doubleArrayOf(-4.0, -3.0, -1.0, 1.5, 2.8, 3.5, 2.5, 0.5, -1.5, -2.0)
        "long_hours" -> doubleArrayOf(0.5, 0.5, 0.0, 0.0, 0.0, -0.5, -1.5, -2.5, -2.8, -2.0)
        "old_recordings" -> doubleArrayOf(2.0, 1.5, 1.0, 0.5, 0.0, 0.0, -1.0, -2.5, -4.0, -5.0)
        else -> DoubleArray(10)
    }

    fun hasLoadedTrack(songId: String): Boolean = currentSong?.id == songId && activeLine != null

    fun playSong(song: Song, startAtSec: Double = 0.0) {
        val gen = playGen.incrementAndGet()
        val startClickMs = System.currentTimeMillis()
        stopInternalOnly()
        currentSong = song
        currentTimeSec = startAtSec
        durationSec = (song.durationSec ?: 0).toDouble()
        fadeMultiplier = 1.0f
        isLoading = true
        isPlaying = false
        pausedFlag.set(false)
        onStateChanged?.invoke(false, true, null)
        onPosition?.invoke(currentTimeSec, durationSec)

        playbackThread = Thread({
            runPlaybackLoop(gen, song, startAtSec, startClickMs)
        }, "AuvaAudio-$gen").apply {
            isDaemon = true
            priority = Thread.MAX_PRIORITY - 1
            start()
        }
    }

    fun togglePlayPause() {
        if (currentSong == null) return
        val nextPaused = !pausedFlag.get()
        if (nextPaused) pause() else resume()
    }

    fun pause() {
        pausedFlag.set(true)
        isPlaying = false
        runCatching { activeLine?.stop() }
        onStateChanged?.invoke(false, isLoading, null)
    }

    fun resume() {
        if (currentSong == null) return
        pausedFlag.set(false)
        isPlaying = true
        runCatching { activeLine?.start() }
        onStateChanged?.invoke(true, isLoading, null)
    }

    fun seekTo(sec: Double) {
        val song = currentSong ?: return
        val maxDur = if (durationSec > 1.0) durationSec else max(sec, 1.0)
        val clamped = sec.coerceIn(0.0, maxDur)
        playSong(song, clamped)
    }

    fun stop() {
        playGen.incrementAndGet()
        stopInternalOnly()
        isPlaying = false
        isLoading = false
        currentTimeSec = 0.0
        onStateChanged?.invoke(false, false, null)
    }

    private fun stopInternalOnly() {
        val prevThread = playbackThread
        playbackThread = null
        runCatching { prevThread?.interrupt() }
        val line = activeLine
        activeLine = null
        runCatching {
            line?.stop()
            line?.flush()
            line?.close()
        }
    }

    private fun effectiveSpeed(cfg: EqConfig): Float {
        var rate = cfg.playbackRate.coerceIn(0.5f, 2.0f)
        if (abs(studioTempoPct) > 0.05f) {
            rate = (rate * (1f + studioTempoPct / 100f)).coerceIn(0.5f, 2.0f)
        }
        when (studioActiveFx) {
            "half_time" -> rate *= 0.55f
            "tape_stop" -> rate *= 0.52f
        }
        if (cfg.pitchSemitones != 0 && !cfg.preservesPitch) {
            rate *= 2.0.pow(cfg.pitchSemitones / 12.0).toFloat()
        }
        return rate.coerceIn(0.45f, 2.0f)
    }

    private fun runPlaybackLoop(gen: Int, song: Song, startAtSec: Double, startClickMs: Long) {
        val isCancelled = { playGen.get() != gen || Thread.currentThread().isInterrupted }
        var loopRequested = false
        var loopTargetSec = 0.0
        try {
            eqBands.forEach { it.reset() }
            bassShelf.reset()
            studioFilter.reset()
            revBufL.fill(0f); revBufR.fill(0f)
            echoBufL.fill(0f); echoBufR.fill(0f)
            revIdxL = 0; revIdxR = 0; echoIdx = 0; fxSampleCounter = 0L

            val quality = qualityTier
            val offlineFile = song.localPath?.takeIf(String::isNotBlank)?.let(::File)?.takeIf(File::isFile)
                ?: db.getDownloads().firstOrNull { it.songId == song.id && it.state == "done" }
                    ?.filePath?.let(::File)?.takeIf { it.isFile && it.length() > 16_384 }
            val cachedFiles = listOf("m4a", "webm").map { File(db.cacheDir, "${song.id}.$it") }
                .filter { it.isFile && it.length() > 32_768 }
            val cachedFile = if (quality == "hifi") cachedFiles.maxByOrNull(File::length) else cachedFiles.firstOrNull()

            var streamInfo = if (offlineFile == null && (cachedFile == null || quality == "hifi")) {
                runBlocking { ytm.resolveAudioStream(song.id, quality) }
            } else null
            val localFile = offlineFile ?: cachedFile?.takeUnless { cached ->
                val stream = streamInfo ?: return@takeUnless false
                val duration = stream.durationSec ?: song.durationSec ?: 0
                val streamBytes = stream.contentLength.takeIf { it > 0 }
                    ?: (stream.bitrateBps.toLong() * duration / 8)
                stream.url.isNotBlank() && streamBytes > cached.length()
            }
            if (localFile != null) streamInfo = null

            if (isCancelled()) return

            val selectedStream = streamInfo
            if (localFile == null && selectedStream?.url.isNullOrBlank()) {
                isLoading = false
                isPlaying = false
                onStateChanged?.invoke(false, false, selectedStream?.error ?: "Gagal memuat stream audio")
                return
            }

            selectedStream?.durationSec?.takeIf { it > 0 }?.let { durationSec = it.toDouble() }

            var line = openOutputLine()
            activeLine = line
            deviceChangeRequested.set(false)
            isLoading = false
            isPlaying = !pausedFlag.get()
            if (pausedFlag.get()) runCatching { line.stop() }
            onStateChanged?.invoke(isPlaying, false, null)

            var lastUiEmitMs = 0L
            var firstFrameNotified = false
            var pcmOutBytes = ByteArray(16384 * 4)

            val frameConsumer: (FloatArray, Int, Double) -> Unit = { pcm, frames, timeSec ->
                while (pausedFlag.get() && !isCancelled()) {
                    try {
                        Thread.sleep(20)
                    } catch (_: InterruptedException) {
                        Thread.currentThread().interrupt()
                        break
                    }
                }
                if (!isCancelled()) {
                    val bypass = bypassOriginalAB
                    // Check Studio Beat Loop boundary
                    val loopStart = studioLoopStartSec
                    val loopEnd = studioLoopEndSec
                    if (!bypass && loopStart >= 0.0 && loopEnd > loopStart + 0.4 && timeSec >= loopEnd) {
                        loopRequested = true
                        loopTargetSec = loopStart
                    } else {
                        // Hot-swap output device seamlessly between frames
                        if (deviceChangeRequested.compareAndSet(true, false)) {
                            runCatching {
                                val nextLine = openOutputLine()
                                val oldLine = line
                                line = nextLine
                                activeLine = nextLine
                                if (pausedFlag.get()) nextLine.stop()
                                oldLine.stop(); oldLine.flush(); oldLine.close()
                            }
                        }

                        if (!firstFrameNotified) {
                            firstFrameNotified = true
                            onFirstAudioReady?.invoke(System.currentTimeMillis() - startClickMs)
                        }

                        currentTimeSec = timeSec
                        if (timeSec > durationSec) durationSec = timeSec
                        val cfg = eqConfig
                        val speed = if (bypass) 1.0f else effectiveSpeed(cfg)
                        val outFrames = (frames / speed).toInt().coerceAtLeast(1)
                        val neededBytes = outFrames * 4
                        if (neededBytes > pcmOutBytes.size) {
                            pcmOutBytes = ByteArray(neededBytes + 4096)
                        }

                        val fx = studioActiveFx
                        val wetReverb = if (fx == "reverb") max(cfg.roomWet, 0.56f) else cfg.roomWet.coerceIn(0f, 0.65f)
                        val is8d = cfg.soundStyle == "keliling"
                        val isLofi = cfg.soundStyle == "lofi" || fx == "bitcrush"
                        val isRadio = fx == "radio"
                        val isEcho = fx == "echo" || fx == "echo_out"
                        val isFlanger = fx == "flanger"
                        val isPhaser = fx == "phaser"
                        val isStutter = fx == "stutter"
                        val isGate = fx == "gate"
                        val isReverse = fx == "reverse"
                        val useStudioFilter = abs(studioFilterNorm) > 0.04f

                        val masterVol = when {
                            muted -> 0.0
                            bypass -> volume.toDouble().coerceIn(0.0, 1.0)
                            else -> {
                                val preamp = 10.0.pow(cfg.preampDb / 20.0)
                                val loudness = if (cfg.loudnessNormalize) {
                                    val trackLufs = streamInfo?.loudnessDb ?: -14.0
                                    val diff = (cfg.loudnessTargetLufs - trackLufs).coerceIn(-9.0, 9.0)
                                    10.0.pow(diff / 20.0)
                                } else 1.0
                                volume.toDouble().coerceIn(0.0, 1.5) * fadeMultiplier.toDouble().coerceIn(0.0, 1.0) * preamp * loudness
                            }
                        }
                        val trackSpectrum = spectrumConsumers.get() > 0

                        var sumLow = 0.0
                        var sumMid = 0.0
                        var sumHigh = 0.0
                        var prevMono = 0.0
                        val eSize = echoBufL.size

                        for (i in 0 until outFrames) {
                            val srcPos = (i * speed).toDouble()
                            val idx0 = srcPos.toInt().coerceIn(0, frames - 1)
                            val idx1 = (idx0 + 1).coerceAtMost(frames - 1)
                            val frac = (srcPos - idx0).toFloat()
                            var l = (pcm[idx0 * 2] * (1f - frac) + pcm[idx1 * 2] * frac).toDouble()
                            var r = (pcm[idx0 * 2 + 1] * (1f - frac) + pcm[idx1 * 2 + 1] * frac).toDouble()

                            if (!bypass) {
                                when (cfg.stemMode) {
                                    "vocal" -> {
                                        val mid = (l + r) * 0.5
                                        val filt = vocalBandLp.processL(vocalBandHp.processL(mid))
                                        l = filt; r = filt
                                    }
                                    "music" -> {
                                        val side = (l - r) * 0.72
                                        val sub = (l + r) * 0.14
                                        l = sub + side; r = sub - side
                                    }
                                    "no_bass" -> {
                                        l = stemNoBassHp.processL(l)
                                        r = stemNoBassHp.processR(r)
                                    }
                                }

                                for (b in 0 until 10) {
                                    l = eqBands[b].processL(l)
                                    r = eqBands[b].processR(r)
                                }
                                if (abs(cfg.bassWarmthDb) > 0.05f) {
                                    l = bassShelf.processL(l)
                                    r = bassShelf.processR(r)
                                }
                                if (useStudioFilter) {
                                    l = studioFilter.processL(l)
                                    r = studioFilter.processR(r)
                                }
                                if (isRadio) {
                                    l = radioLowPass.processL(radioHighPass.processL(l))
                                    r = radioLowPass.processR(radioHighPass.processR(r))
                                }
                                if (isLofi) {
                                    l = lofiLowPass.processL(l)
                                    r = lofiLowPass.processR(r)
                                    bitcrushHold++
                                    if (bitcrushHold >= 3) {
                                        bitcrushHold = 0
                                        holdL = (round(l * 48.0) / 48.0).toFloat()
                                        holdR = (round(r * 48.0) / 48.0).toFloat()
                                    }
                                    l = holdL.toDouble()
                                    r = holdR.toDouble()
                                }
                                if (is8d) {
                                    spatialPhase += (2.0 * PI * 0.16) / SR
                                    val pan = (sin(spatialPhase) * 0.5 + 0.5)
                                    val gL = cos(pan * PI * 0.5)
                                    val gR = sin(pan * PI * 0.5)
                                    val m = (l + r) * 0.5
                                    l = m * gL * 1.35 + l * 0.25
                                    r = m * gR * 1.35 + r * 0.25
                                }

                                // Live DJ FX delay-line effects (Echo, Flanger, Phaser, Stutter, Reverse, Gate)
                                if (isEcho || isFlanger || isPhaser || isStutter || isReverse) {
                                    val dryL = l; val dryR = r
                                    when {
                                        isEcho -> {
                                            val tap = (echoIdx - 16000 + eSize) % eSize
                                            val eL = echoBufL[tap].toDouble()
                                            val eR = echoBufR[tap].toDouble()
                                            echoBufL[echoIdx] = (dryL + eL * 0.55).toFloat()
                                            echoBufR[echoIdx] = (dryR + eR * 0.55).toFloat()
                                            val wet = if (fx == "echo_out") 0.68 else 0.45
                                            l = dryL * (1.0 - wet * 0.4) + eL * wet
                                            r = dryR * (1.0 - wet * 0.4) + eR * wet
                                        }
                                        isFlanger || isPhaser -> {
                                            fxLfoPhase += (2.0 * PI * (if (isFlanger) 0.45 else 1.2)) / SR
                                            val delaySamples = (if (isFlanger) 180.0 + 140.0 * sin(fxLfoPhase) else 45.0 + 35.0 * sin(fxLfoPhase)).toInt()
                                            val tap = (echoIdx - delaySamples + eSize) % eSize
                                            echoBufL[echoIdx] = dryL.toFloat()
                                            echoBufR[echoIdx] = dryR.toFloat()
                                            val sign = if (isPhaser) -0.65 else 0.65
                                            l = dryL * 0.65 + echoBufL[tap].toDouble() * sign
                                            r = dryR * 0.65 + echoBufR[tap].toDouble() * sign
                                        }
                                        isStutter -> {
                                            val sliceLen = 6000 // 125ms rhythmic repeat
                                            val posInSlice = (fxSampleCounter % sliceLen).toInt()
                                            if (fxSampleCounter % (sliceLen * 2) < sliceLen) {
                                                echoBufL[posInSlice] = dryL.toFloat()
                                                echoBufR[posInSlice] = dryR.toFloat()
                                            } else {
                                                l = echoBufL[posInSlice].toDouble()
                                                r = echoBufR[posInSlice].toDouble()
                                            }
                                        }
                                        isReverse -> {
                                            val revLen = 12000 // 250ms reversed grain
                                            val pos = (fxSampleCounter % revLen).toInt()
                                            echoBufL[pos] = dryL.toFloat()
                                            echoBufR[pos] = dryR.toFloat()
                                            val rPos = (revLen - 1 - pos).coerceIn(0, revLen - 1)
                                            l = echoBufL[rPos].toDouble()
                                            r = echoBufR[rPos].toDouble()
                                        }
                                    }
                                    echoIdx = (echoIdx + 1) % eSize
                                }
                                if (isGate) {
                                    val gatePeriod = 6000L // 1/8 beat trance gate
                                    val env = if ((fxSampleCounter % gatePeriod) < (gatePeriod / 2)) 1.0 else 0.08
                                    l *= env; r *= env
                                }
                                fxSampleCounter++

                                if (wetReverb > 0.01f) {
                                    val dL = revBufL[revIdxL].toDouble()
                                    val dR = revBufR[revIdxR].toDouble()
                                    revBufL[revIdxL] = (l + dL * 0.52).toFloat()
                                    revBufR[revIdxR] = (r + dR * 0.52).toFloat()
                                    revIdxL = (revIdxL + 1) % revBufL.size
                                    revIdxR = (revIdxR + 1) % revBufR.size
                                    l = l * (1.0 - wetReverb * 0.4) + dL * wetReverb
                                    r = r * (1.0 - wetReverb * 0.4) + dR * wetReverb
                                }
                            }

                            l = limitPlaybackPeak(l * masterVol, bypass)
                            r = limitPlaybackPeak(r * masterVol, bypass)

                            if (trackSpectrum) {
                                val mono = (l + r) * 0.5
                                val diff = mono - prevMono
                                prevMono = mono
                                sumLow += abs(mono)
                                sumMid += abs(mono * 0.6 + diff * 0.4)
                                sumHigh += abs(diff)
                            }

                            val sL = (l * 32767.0).toInt().coerceIn(-32768, 32767)
                            val sR = (r * 32767.0).toInt().coerceIn(-32768, 32767)
                            val bo = i * 4
                            pcmOutBytes[bo] = (sL and 0xFF).toByte()
                            pcmOutBytes[bo + 1] = ((sL shr 8) and 0xFF).toByte()
                            pcmOutBytes[bo + 2] = (sR and 0xFF).toByte()
                            pcmOutBytes[bo + 3] = ((sR shr 8) and 0xFF).toByte()
                        }

                        line.write(pcmOutBytes, 0, neededBytes)

                        if (trackSpectrum) {
                            val inv = 1.0 / max(outFrames, 1)
                            liveBass = (liveBass * 0.65f + (sumLow * inv * 2.2).toFloat().coerceIn(0f, 1f) * 0.35f)
                            liveMid = (liveMid * 0.65f + (sumMid * inv * 2.4).toFloat().coerceIn(0f, 1f) * 0.35f)
                            liveTreble = (liveTreble * 0.65f + (sumHigh * inv * 3.8).toFloat().coerceIn(0f, 1f) * 0.35f)
                            for (k in liveSpectrum.indices) {
                                val t = k / 31f
                                val target = when {
                                    t < 0.33f -> liveBass * (0.75f + 0.35f * sin(timeSec * 8.0 + k).toFloat())
                                    t < 0.68f -> liveMid * (0.70f + 0.40f * cos(timeSec * 11.0 + k * 0.7).toFloat())
                                    else -> liveTreble * (0.65f + 0.45f * sin(timeSec * 15.0 + k * 1.3).toFloat())
                                }.coerceIn(0.04f, 1f)
                                liveSpectrum[k] = liveSpectrum[k] * 0.6f + target * 0.4f
                            }
                        }

                        val now = System.currentTimeMillis()
                        if (now - lastUiEmitMs >= 100L) {
                            lastUiEmitMs = now
                            onPosition?.invoke(currentTimeSec, durationSec)
                        }
                    }
                }
            }

            val stopCheck = { isCancelled() || loopRequested }

            if (localFile != null) {
                AudioDecoders.decodeLocalFile(localFile, startAtSec, stopCheck, frameConsumer)
            } else if (selectedStream != null) {
                var initialError: Exception? = null
                try {
                    decodeRemoteStream(song, selectedStream, startAtSec, stopCheck, frameConsumer)
                } catch (error: Exception) {
                    if (quality != "hifi" || firstFrameNotified || stopCheck()) throw error
                    initialError = error
                }
                if (quality == "hifi" && !firstFrameNotified && !stopCheck()) {
                    if (cachedFile?.isFile == true) {
                        streamInfo = null
                        AudioDecoders.decodeLocalFile(cachedFile, startAtSec, stopCheck, frameConsumer)
                    } else {
                        val fallback = runBlocking { ytm.resolveAudioStream(song.id, "clear") }
                        if (!stopCheck() && fallback.url.isNotBlank() && fallback.url != selectedStream.url) {
                            streamInfo = fallback
                            decodeRemoteStream(song, fallback, startAtSec, stopCheck, frameConsumer)
                        }
                    }
                    if (!firstFrameNotified && !stopCheck()) {
                        throw initialError ?: IOException("Stream audio tidak dapat diputar")
                    }
                }
            }

            if (loopRequested && !isCancelled()) {
                // Seamless Studio Beat Loop jump
                playSong(song, loopTargetSec)
                return
            }

            if (!isCancelled()) {
                runCatching { line.drain() }
                stopInternalOnly()
                isPlaying = false
                onStateChanged?.invoke(false, false, null)
                onTrackEnded?.invoke()
            }
        } catch (e: Exception) {
            if (!isCancelled()) {
                stopInternalOnly()
                isLoading = false
                isPlaying = false
                onStateChanged?.invoke(false, false, e.message ?: "Error pemutaran audio")
            }
        }
    }

    private fun decodeRemoteStream(
        song: Song,
        info: StreamInfo,
        startAtSec: Double,
        shouldStop: () -> Boolean,
        onFrame: (FloatArray, Int, Double) -> Unit
    ) {
        val opus = info.mimeType.contains("webm") || info.codec.contains("opus", true)
        val extension = if (opus) "webm" else "m4a"
        val minCacheBytes = if (opus) 64_000L else 32_768L
        val cached = File(db.cacheDir, "${song.id}.$extension")
        var staged = if (startAtSec <= 0.1) Files.createTempFile(db.cacheDir.toPath(), "stream-", ".$extension.part").toFile() else null
        var decodedAudio = false
        val consumeFrame: (FloatArray, Int, Double) -> Unit = { pcm, frames, time ->
            onFrame(pcm, frames, time)
            if (frames > 0) decodedAudio = true
        }

        try {
            var needsProgressiveDecode = false
            var complete = AudioDecoders.RangeChunkedInputStream(
                ytm.httpClient, info.url, info.userAgent, info.contentLength, cacheOutputFile = staged
            ).use { stream ->
                if (opus) AudioDecoders.decodeWebmOpus(stream, startAtSec, shouldStop, consumeFrame)
                else needsProgressiveDecode = !AudioDecoders.decodeFragmentedMp4AacStream(stream, startAtSec, shouldStop, consumeFrame)
                stream.completedCleanly
            }

            if (needsProgressiveDecode && !shouldStop()) {
                val progressive = staged ?: Files.createTempFile(db.cacheDir.toPath(), "stream-", ".m4a.part").toFile()
                staged = progressive
                complete = AudioDecoders.RangeChunkedInputStream(ytm.httpClient, info.url, info.userAgent, info.contentLength).use { stream ->
                    progressive.outputStream().use { out ->
                        val buffer = ByteArray(65_536)
                        while (!shouldStop()) {
                            val count = stream.read(buffer)
                            if (count <= 0) break
                            out.write(buffer, 0, count)
                        }
                    }
                    stream.completedCleanly
                }
                if (complete && !shouldStop() && progressive.length() > minCacheBytes) {
                    AudioDecoders.decodeMp4AacFile(progressive, startAtSec, shouldStop, consumeFrame)
                }
            }

            val ready = staged
            if (ready != null && complete && decodedAudio && !shouldStop() && ready.length() > minCacheBytes) {
                runCatching {
                    try {
                        Files.move(ready.toPath(), cached.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
                    } catch (_: AtomicMoveNotSupportedException) {
                        Files.move(ready.toPath(), cached.toPath(), StandardCopyOption.REPLACE_EXISTING)
                    }
                    val alternate = File(db.cacheDir, "${song.id}.${if (opus) "m4a" else "webm"}")
                    alternate.delete()
                    db.upsertCachedSong(song, cached.length() + alternate.length())
                    db.enforceCacheLimit(cacheMaxMb)
                }
            }
        } finally {
            staged?.delete()
        }
    }
}
