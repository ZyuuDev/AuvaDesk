package com.auvadesk.ui.shaders

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import kotlin.math.*

/**
 * 60fps Skia Canvas animated waveform icons for all 10 Sound Styles in Suara:
 *  1. Asli           (flat straight horizontal line with gently breathing center dot)
 *  2. Bass tebal     (deep smooth low-frequency sine wave)
 *  3. Jernih         (Gaussian vocal peak with floating resonance dot)
 *  4. Lirih          (soft low-amplitude wave + crescent moon)
 *  5. Konser         (4 concentric acoustic amphitheater arcs)
 *  6. 8D             (3D tilted elliptical orbit with circling sound dot & center head dot)
 *  7. Lo-fi          (staircase quantized bitcrushed waveform)
 *  8. Slowed+reverb  (3 phase-trailed echoing sine ribbons)
 *  9. Sped up        (tight brisk mid-high sine wave)
 * 10. Nightcore      (rapid high-energy modulated sine wave)
 *
 * Driven purely in the draw phase via the shared VSync clock (0 recompositions/sec, reused Path/Stroke).
 */
@Composable
fun SoundStyleWaveform(
    styleId: String,
    active: Boolean,
    color: Color,
    modifier: Modifier = Modifier
) {
    val timeProvider = rememberVSyncTimeProvider(enabled = true)
    val reusablePath = remember { Path() }
    val strokeW = if (active) 2.6f else 2.2f
    val mainStroke = remember(strokeW) { Stroke(width = strokeW, cap = StrokeCap.Round) }
    val boldStroke = remember(strokeW) { Stroke(width = strokeW + 0.5f, cap = StrokeCap.Round) }
    val thinRoundStroke = remember { Stroke(width = 1.8f, cap = StrokeCap.Round) }
    val lofiStroke = remember { Stroke(width = 1.9f) }
    val lirihStroke = remember { Stroke(width = 1.9f, cap = StrokeCap.Round) }
    val orbitStroke = remember { Stroke(width = 1.6f) }
    val echoStroke = remember { Stroke(width = 1.5f, cap = StrokeCap.Round) }
    val nightcoreStroke = remember { Stroke(width = 2.0f, cap = StrokeCap.Round) }

    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        if (w < 2f || h < 2f) return@Canvas
        val phase = timeProvider() * 2.75f
        val midY = h * 0.54f
        val padX = w * 0.05f
        val span = w - padX * 2f

        when (styleId) {
            "asli" -> {
                drawLine(color, Offset(padX, midY), Offset(w - padX, midY), strokeWidth = strokeW, cap = StrokeCap.Round)
                val dotX = w * 0.5f + sin(phase * 0.5f) * 2.5f
                drawCircle(color, radius = 4.2f, center = Offset(dotX, midY))
            }

            "bass_tebal" -> {
                reusablePath.rewind()
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val y = midY - sin(u * PI * 3.1 + phase * 1.1).toFloat() * (h * 0.30f)
                    if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                }
                drawPath(reusablePath, color, style = boldStroke)
            }

            "jernih" -> {
                reusablePath.rewind()
                val peakShift = sin(phase * 0.9f) * 0.04f
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val d = (u - (0.5f + peakShift)) / 0.095f
                    val y = (midY + h * 0.14f) - exp(-d * d) * (h * 0.52f)
                    if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                }
                drawPath(reusablePath, color, style = mainStroke)
                drawCircle(color, 3.6f, Offset(padX + (0.5f + peakShift) * span, (midY + h * 0.14f) - h * 0.56f))
            }

            "lirih" -> {
                reusablePath.rewind()
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val y = midY + h * 0.08f + sin(u * PI * 4.5 + phase * 0.7).toFloat() * (h * 0.09f)
                    if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                }
                drawPath(reusablePath, color.copy(alpha = 0.85f), style = lirihStroke)
                val mx = w - padX - 10f
                val my = h * 0.24f
                drawArc(
                    color = color.copy(alpha = 0.9f),
                    startAngle = 35f,
                    sweepAngle = 240f,
                    useCenter = false,
                    topLeft = Offset(mx - 8f, my - 8f),
                    size = Size(16f, 16f),
                    style = thinRoundStroke
                )
            }

            "konser" -> {
                val baseY = h * 0.78f
                val cx = w * 0.5f
                drawLine(color.copy(alpha = 0.4f), Offset(padX, baseY), Offset(w - padX, baseY), strokeWidth = 1.4f)
                for (ring in 1..4) {
                    val pulse = 1f + sin(phase * 1.1f - ring * 0.6f) * 0.05f
                    val rx = (ring * w * 0.095f) * pulse
                    val ry = (ring * h * 0.14f) * pulse
                    drawArc(
                        color = color.copy(alpha = (1.05f - ring * 0.19f).coerceIn(0.2f, 1f)),
                        startAngle = 180f,
                        sweepAngle = 180f,
                        useCenter = false,
                        topLeft = Offset(cx - rx, baseY - ry),
                        size = Size(rx * 2f, ry * 2f),
                        style = thinRoundStroke
                    )
                }
            }

            "keliling" -> {
                val cx = w * 0.5f
                val cy = h * 0.52f
                val rx = w * 0.28f
                val ry = h * 0.25f
                drawOval(
                    color = color.copy(alpha = 0.35f),
                    topLeft = Offset(cx - rx, cy - ry),
                    size = Size(rx * 2f, ry * 2f),
                    style = orbitStroke
                )
                drawCircle(color.copy(alpha = 0.45f), 5.5f, Offset(cx, cy))
                val angle = phase * 1.15f
                val ox = cx + cos(angle) * rx
                val oy = cy + sin(angle) * ry
                drawCircle(color, 4.5f, Offset(ox, oy))
            }

            "lofi" -> {
                reusablePath.rewind()
                val steps = 22
                val stepW = span / steps
                for (i in 0 until steps) {
                    val u = i.toFloat() / steps
                    val raw = sin(u * PI * 3.6 + phase * 0.9).toFloat()
                    val quant = (round(raw * 3f) / 3f) * (h * 0.28f)
                    val x0 = padX + i * stepW
                    val x1 = x0 + stepW
                    val y = midY - quant
                    if (i == 0) reusablePath.moveTo(x0, y) else reusablePath.lineTo(x0, y)
                    reusablePath.lineTo(x1, y)
                }
                drawPath(reusablePath, color.copy(alpha = 0.92f), style = lofiStroke)
            }

            "slowed_reverb" -> {
                for (echo in 2 downTo 0) {
                    reusablePath.rewind()
                    val delayOff = echo * 0.55f
                    for (i in 0..80) {
                        val u = i / 80f
                        val x = padX + u * span
                        val y = midY - sin(u * PI * 3.4 + phase * 0.55f - delayOff).toFloat() * (h * 0.25f)
                        if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                    }
                    drawPath(
                        reusablePath,
                        color.copy(alpha = 1f - echo * 0.30f),
                        style = if (echo == 0) mainStroke else echoStroke
                    )
                }
            }

            "sped_up" -> {
                reusablePath.rewind()
                for (i in 0..100) {
                    val u = i / 100f
                    val x = padX + u * span
                    val y = midY - sin(u * PI * 8.5 + phase * 2.2f).toFloat() * (h * 0.24f)
                    if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                }
                drawPath(reusablePath, color, style = mainStroke)
            }

            "nightcore" -> {
                reusablePath.rewind()
                for (i in 0..120) {
                    val u = i / 120f
                    val x = padX + u * span
                    val env = 0.55f + 0.45f * sin(u * PI * 2.0 + phase * 0.6f).toFloat()
                    val y = midY - sin(u * PI * 14.0 + phase * 3.2f).toFloat() * (h * 0.27f) * env
                    if (i == 0) reusablePath.moveTo(x, y) else reusablePath.lineTo(x, y)
                }
                drawPath(reusablePath, color, style = nightcoreStroke)
            }
        }
    }
}
