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
import kotlinx.coroutines.delay
import kotlin.math.*

/**
 * 60fps Skia Canvas animated waveform icons for all 10 Sound Styles in Suara (ref_12_eq_real.png):
 *  1. Asli           (flat straight horizontal line with gently breathing center dot)
 *  2. Bass tebal     (deep smooth low-frequency sine wave)
 *  3. Jernih         (Gaussian vocal peak with floating resonance dot)
 *  4. Lirih          (soft low-amplitude wave + crescent moon)
 *  5. Konser         (3 concentric acoustic amphitheater arcs)
 *  6. 8D             (3D tilted elliptical orbit with circling sound dot & center head dot)
 *  7. Lo-fi          (staircase quantized bitcrushed waveform)
 *  8. Slowed+reverb  (3 phase-trailed echoing sine ribbons)
 *  9. Sped up        (tight brisk mid-high sine wave)
 * 10. Nightcore      (rapid high-energy modulated sine wave)
 */
@Composable
fun SoundStyleWaveform(
    styleId: String,
    active: Boolean,
    color: Color,
    modifier: Modifier = Modifier
) {
    var phase by remember { mutableStateOf(0f) }

    LaunchedEffect(styleId) {
        while (true) {
            delay(16L)
            phase += 0.045f
        }
    }

    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val midY = h * 0.54f
        val padX = w * 0.05f
        val span = w - padX * 2f
        val strokeW = if (active) 2.6f else 2.2f

        when (styleId) {
            "asli" -> {
                drawLine(color, Offset(padX, midY), Offset(w - padX, midY), strokeWidth = strokeW, cap = StrokeCap.Round)
                val dotX = w * 0.5f + sin(phase * 0.5f) * 2.5f
                drawCircle(color, radius = 4.2f, center = Offset(dotX, midY))
            }

            "bass_tebal" -> {
                val p = Path()
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val y = midY - sin(u * PI * 3.1 + phase * 1.1).toFloat() * (h * 0.30f)
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                drawPath(p, color, style = Stroke(width = strokeW + 0.5f, cap = StrokeCap.Round))
            }

            "jernih" -> {
                val p = Path()
                val peakShift = sin(phase * 0.9f) * 0.04f
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val d = (u - (0.5f + peakShift)) / 0.095f
                    val y = (midY + h * 0.14f) - exp(-d * d) * (h * 0.52f)
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                drawPath(p, color, style = Stroke(width = strokeW, cap = StrokeCap.Round))
                drawCircle(color, 3.6f, Offset(padX + (0.5f + peakShift) * span, (midY + h * 0.14f) - h * 0.56f))
            }

            "lirih" -> {
                val p = Path()
                for (i in 0..80) {
                    val u = i / 80f
                    val x = padX + u * span
                    val y = midY + h * 0.08f + sin(u * PI * 4.5 + phase * 0.7).toFloat() * (h * 0.09f)
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                drawPath(p, color.copy(alpha = 0.85f), style = Stroke(width = 1.9f, cap = StrokeCap.Round))
                // Crescent moon top-right matching ref_12_eq_real.png
                val mx = w - padX - 10f
                val my = h * 0.24f
                drawArc(
                    color = color.copy(alpha = 0.9f),
                    startAngle = 35f,
                    sweepAngle = 240f,
                    useCenter = false,
                    topLeft = Offset(mx - 8f, my - 8f),
                    size = Size(16f, 16f),
                    style = Stroke(width = 1.8f, cap = StrokeCap.Round)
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
                        style = Stroke(width = 1.8f, cap = StrokeCap.Round)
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
                    style = Stroke(width = 1.6f)
                )
                drawCircle(color.copy(alpha = 0.45f), 5.5f, Offset(cx, cy))
                val angle = phase * 1.15f
                val ox = cx + cos(angle) * rx
                val oy = cy + sin(angle) * ry
                drawCircle(color, 4.5f, Offset(ox, oy))
            }

            "lofi" -> {
                val p = Path()
                val steps = 22
                val stepW = span / steps
                for (i in 0 until steps) {
                    val u = i.toFloat() / steps
                    val raw = sin(u * PI * 3.6 + phase * 0.9).toFloat()
                    val quant = (round(raw * 3f) / 3f) * (h * 0.28f)
                    val x0 = padX + i * stepW
                    val x1 = x0 + stepW
                    val y = midY - quant
                    if (i == 0) p.moveTo(x0, y) else p.lineTo(x0, y)
                    p.lineTo(x1, y)
                }
                drawPath(p, color.copy(alpha = 0.92f), style = Stroke(width = 1.9f))
            }

            "slowed_reverb" -> {
                for (echo in 2 downTo 0) {
                    val p = Path()
                    val delayOff = echo * 0.55f
                    for (i in 0..80) {
                        val u = i / 80f
                        val x = padX + u * span
                        val y = midY - sin(u * PI * 3.4 + phase * 0.55f - delayOff).toFloat() * (h * 0.25f)
                        if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                    }
                    drawPath(p, color.copy(alpha = 1f - echo * 0.30f), style = Stroke(width = if (echo == 0) strokeW else 1.5f, cap = StrokeCap.Round))
                }
            }

            "sped_up" -> {
                val p = Path()
                for (i in 0..100) {
                    val u = i / 100f
                    val x = padX + u * span
                    val y = midY - sin(u * PI * 8.5 + phase * 2.2f).toFloat() * (h * 0.24f)
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                drawPath(p, color, style = Stroke(width = strokeW, cap = StrokeCap.Round))
            }

            "nightcore" -> {
                val p = Path()
                for (i in 0..120) {
                    val u = i / 120f
                    val x = padX + u * span
                    val env = 0.55f + 0.45f * sin(u * PI * 2.0 + phase * 0.6f).toFloat()
                    val y = midY - sin(u * PI * 14.0 + phase * 3.2f).toFloat() * (h * 0.27f) * env
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                drawPath(p, color, style = Stroke(width = 2.0f, cap = StrokeCap.Round))
            }
        }
    }
}
