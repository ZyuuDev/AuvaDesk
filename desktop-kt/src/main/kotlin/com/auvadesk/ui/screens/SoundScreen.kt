package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.EqConfig
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.SlimProgressBar
import com.auvadesk.ui.shaders.SoundStyleWaveform
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaSwitchColors
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Suara Screen:
 *  - Header: Back pill + "Suara" + Hold-to-Compare "Dengar asli" + "Atur ulang semua"
 *  - 2x5 Animated Waveform Cards (shared VSync draw-phase animation, 0 recompositions/sec)
 *  - Efek + Kecepatan dan nada cards with live-drag sliders & working pitch/speed DSP
 *  - Speaker profiles, Stem isolation, Toggleable LUFS targets, Vertical 10-band EQ faders + AutoEq, Live Audio Output Device picker
 */
@Composable
fun SoundScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val eq = app.settings.eq
    var holdingOriginal by remember { mutableStateOf(false) }
    var outputDevices by remember { mutableStateOf(app.audio.listOutputDevices()) }

    DisposableEffect(Unit) {
        onDispose { app.audio.bypassOriginalAB = false }
    }

    data class SoundStyleMeta(val id: String, val name: String, val desc: String)
    val styles = listOf(
        SoundStyleMeta("asli", "Asli", "Tanpa efek"),
        SoundStyleMeta("bass_tebal", "Bass tebal", "Bass lebih kuat, vokal tetap jelas"),
        SoundStyleMeta("jernih", "Jernih", "Vokal lebih jelas"),
        SoundStyleMeta("lirih", "Lirih", "Detail tetap jelas di volume rendah"),
        SoundStyleMeta("konser", "Konser", "Reverb aula besar"),
        SoundStyleMeta("keliling", "8D", "Suara berputar, pakai headphone"),
        SoundStyleMeta("lofi", "Lo-fi", "Efek kaset lama"),
        SoundStyleMeta("slowed_reverb", "Slowed + reverb", "Tempo lebih lambat dengan reverb"),
        SoundStyleMeta("sped_up", "Sped up", "Tempo dan nada lebih tinggi"),
        SoundStyleMeta("nightcore", "Nightcore", "Tempo dan nada paling tinggi")
    )

    fun updateEq(transform: (EqConfig) -> EqConfig) {
        app.updateSettings { it.copy(eq = transform(it.eq)) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        // Header Row
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(
                Modifier.size(36.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary) }
            Text("Suara", color = pal.textPrimary, fontSize = 42.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.0).sp)
            Spacer(Modifier.weight(1f))

            // Hold-to-Compare A/B Bypass ("Dengar asli") with try/finally guarantee
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(18.dp))
                    .background(if (holdingOriginal) pal.activePillBg else pal.cardSurface)
                    .pointerInput(Unit) {
                        detectTapGestures(onPress = {
                            holdingOriginal = true
                            app.audio.bypassOriginalAB = true
                            try {
                                tryAwaitRelease()
                            } finally {
                                holdingOriginal = false
                                app.audio.bypassOriginalAB = false
                            }
                        })
                    }
                    .padding(horizontal = 16.dp, vertical = 9.dp)
            ) {
                Text(
                    if (holdingOriginal) "Sedang mendengar asli..." else "Tahan: Dengar asli",
                    color = if (holdingOriginal) pal.activePillInk else pal.textPrimary,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }

            OutlinedButton(onClick = { updateEq { EqConfig() }; app.showToast("Semua efek suara diatur ulang") }) {
                Text("Atur ulang semua", fontSize = 12.sp)
            }
        }

        // ---- 2x5 GAYA SUARA GRID ----
        Text("Gaya suara", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        styles.chunked(5).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { st ->
                    val active = eq.soundStyle == st.id
                    val bg = if (active) pal.activePillBg else pal.cardSurface
                    val titleCol = if (active) pal.activePillInk else pal.textPrimary
                    val descCol = if (active) pal.activePillInk.copy(alpha = 0.68f) else pal.textSecondary
                    val waveCol = if (active) pal.activePillInk else pal.textPrimary

                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .height(128.dp)
                            .clip(RoundedCornerShape(18.dp))
                            .background(bg)
                            .clickable {
                                updateEq { cur ->
                                    when (st.id) {
                                        "slowed_reverb" -> cur.copy(soundStyle = st.id, playbackRate = 0.85f, roomWet = 0.32f, preservesPitch = false)
                                        "sped_up" -> cur.copy(soundStyle = st.id, playbackRate = 1.18f, roomWet = 0f, preservesPitch = false)
                                        "nightcore" -> cur.copy(soundStyle = st.id, playbackRate = 1.28f, roomWet = 0f, preservesPitch = false)
                                        "konser" -> cur.copy(soundStyle = st.id, playbackRate = 1.0f, roomWet = 0.38f)
                                        "asli" -> cur.copy(soundStyle = st.id, playbackRate = 1.0f, roomWet = 0f, pitchSemitones = 0, preservesPitch = true)
                                        else -> cur.copy(soundStyle = st.id, playbackRate = 1.0f, roomWet = 0f)
                                    }
                                }
                            }
                            .padding(14.dp),
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        SoundStyleWaveform(styleId = st.id, active = active, color = waveCol, modifier = Modifier.fillMaxWidth().height(54.dp))
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                            Column(Modifier.weight(1f)) {
                                Text(st.name, color = titleCol, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                Text(st.desc, color = descCol, fontSize = 11.sp, maxLines = 1)
                            }
                            if (active) {
                                Icon(Icons.Rounded.Check, null, tint = pal.activePillInk, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }

        // ---- TWO CARDS: Efek + Kecepatan dan nada ----
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(
                modifier = Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text("Efek", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                SoundSliderRow(
                    label = "Reverb",
                    valueText = if (eq.roomWet <= 0.01f) "Mati" else "${(eq.roomWet * 100).roundToInt()}%",
                    fraction = (eq.roomWet / 0.65f).coerceIn(0f, 1f),
                    onChange = { f -> updateEq { it.copy(roomWet = f * 0.65f) } }
                )
                SoundSliderRow(
                    label = "Bass hangat",
                    valueText = if (eq.bassWarmthDb.roundToInt() == 0) "Normal" else "${if (eq.bassWarmthDb > 0) "+" else ""}${eq.bassWarmthDb.roundToInt()} dB",
                    fraction = ((eq.bassWarmthDb + 6f) / 16f).coerceIn(0f, 1f),
                    onChange = { f -> updateEq { it.copy(bassWarmthDb = -6f + f * 16f) } }
                )
                Text("Mengubah karakter ruang dan kehangatan bass secara real-time.", color = pal.textMuted, fontSize = 11.5.sp)
            }

            Column(
                modifier = Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Kecepatan dan nada", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Kunci nada", color = pal.textSecondary, fontSize = 11.5.sp)
                        Switch(
                            checked = eq.preservesPitch,
                            onCheckedChange = { lock -> updateEq { it.copy(preservesPitch = lock, pitchSemitones = if (lock) 0 else it.pitchSemitones) } },
                            colors = auvaSwitchColors(pal)
                        )
                    }
                }
                SoundSliderRow(
                    label = "Kecepatan",
                    valueText = String.format("%.2fx", eq.playbackRate),
                    fraction = ((eq.playbackRate - 0.5f) / 1.5f).coerceIn(0f, 1f),
                    onChange = { f -> updateEq { it.copy(playbackRate = 0.5f + f * 1.5f) } }
                )
                SoundSliderRow(
                    label = "Nada",
                    valueText = if (eq.pitchSemitones == 0) "Asli" else "${if (eq.pitchSemitones > 0) "+" else ""}${eq.pitchSemitones} semiton",
                    fraction = ((eq.pitchSemitones + 6) / 12f).coerceIn(0f, 1f),
                    onChange = { f ->
                        val semi = (-6 + (f * 12f).roundToInt()).coerceIn(-6, 6)
                        updateEq { it.copy(pitchSemitones = semi, preservesPitch = if (semi != 0) false else it.preservesPitch) }
                    }
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Preset cepat", color = pal.textSecondary, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("Lebih rendah" to 0.85f, "Asli" to 1.0f, "Lebih tinggi" to 1.2f).forEach { (lbl, rate) ->
                            val sel = abs(eq.playbackRate - rate) < 0.03f
                            Box(
                                Modifier.clip(RoundedCornerShape(14.dp))
                                    .background(if (sel) pal.activePillBg else pal.chipBg)
                                    .clickable { updateEq { it.copy(playbackRate = rate, preservesPitch = rate == 1.0f) } }
                                    .padding(horizontal = 12.dp, vertical = 6.dp)
                            ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }
                }
            }
        }

        // ---- PROFIL SPEAKER, STEM ISOLATION & TARGET LUFS ----
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Profil Perangkat & Lingkungan", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                val profiles = listOf(
                    "none" to "Standar", "laptop_speaker" to "Speaker laptop", "earphone" to "Earphone bawaan",
                    "street" to "Di jalan", "talk" to "Obrolan (Podcast)", "long_hours" to "Dengar lama", "old_recordings" to "Rekaman lama"
                )
                profiles.chunked(3).forEach { r ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        r.forEach { (id, lbl) ->
                            val sel = eq.speakerProfile == id
                            Box(
                                Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                                    .background(if (sel) pal.activePillBg else pal.chipBg)
                                    .clickable { updateEq { it.copy(speakerProfile = id) } }
                                    .padding(vertical = 8.dp, horizontal = 8.dp),
                                contentAlignment = Alignment.Center
                            ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                        }
                        repeat(3 - r.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }

            Column(Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Pemisah Stem & Target LUFS", color = pal.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text(
                        if (eq.loudnessNormalize) "LUFS: ${eq.loudnessTargetLufs}" else "LUFS: Mati",
                        color = if (eq.loudnessNormalize) pal.accent else pal.textMuted,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("full" to "Utuh", "vocal" to "Vokal saja", "music" to "Musik saja", "no_bass" to "Tanpa bass").forEach { (id, lbl) ->
                        val sel = eq.stemMode == id
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                                .background(if (sel) pal.activePillBg else pal.chipBg)
                                .clickable { updateEq { it.copy(stemMode = id) } }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center
                        ) { Text(lbl, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(-14 to "Penuh (-14)", -16 to "Standar (-16)", -20 to "Tenang (-20)", -23 to "Malam (-23)").forEach { (lufs, lbl) ->
                        val sel = eq.loudnessNormalize && eq.loudnessTargetLufs == lufs
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                                .background(if (sel) pal.accent else pal.chipBg)
                                .clickable {
                                    updateEq { cur ->
                                        if (cur.loudnessNormalize && cur.loudnessTargetLufs == lufs) cur.copy(loudnessNormalize = false)
                                        else cur.copy(loudnessTargetLufs = lufs, loudnessNormalize = true)
                                    }
                                }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center
                        ) { Text(lbl, color = if (sel) pal.onAccent else pal.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
            }
        }

        // ---- 10-BAND PARAMETRIC EQUALIZER (Vertical Faders!) + AUTOEQ + PERANGKAT OUTPUT ----
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Column {
                    Text("Equalizer 10-Band & AutoEq", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("Preset aktif: ${eq.presetName} (seret naik/turun, klik ganda untuk 0 dB)", color = pal.textSecondary, fontSize = 12.sp)
                }
                Switch(
                    checked = eq.enabled,
                    onCheckedChange = { v -> updateEq { it.copy(enabled = v) } },
                    colors = auvaSwitchColors(pal)
                )
            }
            val presets = listOf(
                Triple("flat", "Flat (Original)", listOf(0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f)),
                Triple("autoeq-xm4", "Sony WH-1000XM4", listOf(-2.4f, -3.6f, -4.2f, -2.5f, 0.8f, 1.6f, 2.8f, 4.4f, 2.0f, 1.8f)),
                Triple("autoeq-hd600", "Sennheiser HD 600", listOf(5.4f, 3.2f, 0.8f, -1.0f, -0.4f, -0.3f, -1.2f, -1.8f, 0.5f, 1.6f)),
                Triple("autoeq-airpods", "AirPods Pro 2", listOf(1.2f, 0.4f, -0.8f, -0.6f, 0.2f, 0.8f, 1.6f, 1.8f, -0.4f, 1.2f)),
                Triple("autoeq-chu2", "Moondrop Chu II", listOf(1.4f, 0.6f, -0.4f, -0.5f, 0.4f, 0.9f, 0.4f, -1.2f, -0.8f, 1.5f))
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                presets.forEach { (id, name, vals) ->
                    val sel = eq.presetId == id
                    Box(
                        Modifier.clip(RoundedCornerShape(12.dp))
                            .background(if (sel) pal.activePillBg else pal.chipBg)
                            .clickable { updateEq { it.copy(enabled = id != "flat", presetId = id, presetName = name, bands = vals) } }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text(name, color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold) }
                }
            }

            // 10 Smooth Vertical EQ Faders
            val labels = listOf("32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k")
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                labels.forEachIndexed { idx, hz ->
                    val dbVal = eq.bands.getOrElse(idx) { 0f }
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            "${if (dbVal > 0.4f) "+" else ""}${dbVal.roundToInt()}",
                            color = if (eq.enabled && abs(dbVal) > 0.4f) pal.accent else pal.textSecondary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                        VerticalEqFader(
                            db = dbVal,
                            enabled = eq.enabled,
                            accent = pal.accent,
                            trackBg = pal.chipBg,
                            thumbColor = pal.textPrimary,
                            onChange = { nextDb ->
                                val nextBands = eq.bands.toMutableList().also { if (idx < it.size) it[idx] = nextDb }
                                updateEq { it.copy(enabled = true, presetId = "custom", presetName = "Kustom", bands = nextBands) }
                            },
                            modifier = Modifier.width(34.dp).height(110.dp)
                        )
                        Text(hz, color = pal.textMuted, fontSize = 10.5.sp)
                    }
                }
            }

            HorizontalDivider(color = pal.divider)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Perangkat Output Audio", color = pal.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                TextButton(onClick = {
                    outputDevices = app.audio.listOutputDevices()
                    app.showToast("Daftar perangkat audio diperbarui (${outputDevices.size})")
                }) {
                    Icon(Icons.Rounded.Refresh, null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Segarkan", fontSize = 12.sp)
                }
            }
            outputDevices.chunked(3).forEach { devRow ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    devRow.forEach { dev ->
                        val sel = app.settings.audioOutputDeviceId == dev.id
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                                .background(if (sel) pal.activePillBg else pal.chipBg)
                                .clickable {
                                    app.updateSettings { it.copy(audioOutputDeviceId = dev.id) }
                                    app.showToast("Output audio: ${dev.name}")
                                }
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                        ) { Text(dev.name.take(30), color = if (sel) pal.activePillInk else pal.textPrimary, fontSize = 12.sp, maxLines = 1) }
                    }
                    repeat(3 - devRow.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun VerticalEqFader(
    db: Float,
    enabled: Boolean,
    accent: Color,
    trackBg: Color,
    thumbColor: Color,
    onChange: (Float) -> Unit,
    modifier: Modifier = Modifier
) {
    val latestOnChange by rememberUpdatedState(onChange)
    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                detectTapGestures(
                    onDoubleTap = { latestOnChange(0f) },
                    onTap = { off ->
                        if (size.height > 0) {
                            val norm = 1f - (off.y / size.height).coerceIn(0f, 1f)
                            latestOnChange((-12f + norm * 24f).coerceIn(-12f, 12f))
                        }
                    }
                )
            }
            .pointerInput(Unit) {
                detectVerticalDragGestures { change, _ ->
                    change.consume()
                    if (size.height > 0) {
                        val norm = 1f - (change.position.y / size.height).coerceIn(0f, 1f)
                        latestOnChange((-12f + norm * 24f).coerceIn(-12f, 12f))
                    }
                }
            }
    ) {
        val cx = size.width * 0.5f
        val barW = 6.dp.toPx()
        val pad = 8.dp.toPx()
        val usableH = (size.height - pad * 2f).coerceAtLeast(10f)
        val norm = ((db + 12f) / 24f).coerceIn(0f, 1f)
        val knobY = pad + (1f - norm) * usableH
        val zeroY = pad + usableH * 0.5f

        drawRoundRect(
            color = trackBg,
            topLeft = Offset(cx - barW * 0.5f, pad),
            size = Size(barW, usableH),
            cornerRadius = CornerRadius(barW, barW)
        )
        // Center 0 dB tick
        drawLine(thumbColor.copy(alpha = 0.25f), Offset(cx - 8.dp.toPx(), zeroY), Offset(cx + 8.dp.toPx(), zeroY), 1.2f)
        // Active fill from 0 dB to current dB
        val fillTop = minOf(zeroY, knobY)
        val fillH = abs(knobY - zeroY).coerceAtLeast(2f)
        drawRoundRect(
            color = if (enabled) accent else thumbColor.copy(alpha = 0.35f),
            topLeft = Offset(cx - barW * 0.5f, fillTop),
            size = Size(barW, fillH),
            cornerRadius = CornerRadius(barW, barW)
        )
        // Thumb pill
        drawCircle(
            color = if (enabled) thumbColor else thumbColor.copy(alpha = 0.55f),
            radius = 7.dp.toPx(),
            center = Offset(cx, knobY)
        )
    }
}

@Composable
private fun SoundSliderRow(label: String, valueText: String, fraction: Float, onChange: (Float) -> Unit) {
    val pal = LocalAuvaPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = pal.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
            Text(valueText, color = pal.textSecondary, fontSize = 12.5.sp)
        }
        SlimProgressBar(
            fraction = fraction,
            onSeek = onChange,
            liveSeekOnDrag = true,
            modifier = Modifier.fillMaxWidth().height(16.dp),
            trackHeightDp = 5f
        )
    }
}
