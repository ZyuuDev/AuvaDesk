package com.auvadesk.ui.shaders

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import kotlin.math.*

/**
 * 10-tier animated 60fps 3-pronged Bezier Streak Flame (Redup -> Galaksi).
 * Driven purely in the draw phase by the shared VSync clock with zero recompositions/sec
 * and reused Path instances (zero per-frame SkPath allocations).
 */
@Immutable
data class StreakTierInfo(
    val index: Int,
    val name: String,
    val minDays: Int,
    val outerColor: Color,
    val midColor: Color,
    val coreColor: Color,
    val glowColor: Color,
    val sparkColor: Color,
    val swaySpeed: Float,
    val hasOrbitStars: Boolean = false
)

object StreakTiers {
    val ALL: List<StreakTierInfo> = listOf(
        StreakTierInfo(0, "Redup", 0, Color(0xFF8C4A2F), Color(0xFFB56A3B), Color(0xFFE3A86E), Color(0x558C4A2F), Color(0xFFD68D56), 0.7f),
        StreakTierInfo(1, "Lilin", 1, Color(0xFFE0521F), Color(0xFFFF9A2E), Color(0xFFFFEE9C), Color(0x88FF7B1F), Color(0xFFFFC95C), 1.0f),
        StreakTierInfo(2, "Pelita", 7, Color(0xFFD93B18), Color(0xFFFF7A1E), Color(0xFFFFE57F), Color(0x99FF6019), Color(0xFFFFBA49), 1.15f),
        StreakTierInfo(3, "Obor", 14, Color(0xFFD92414), Color(0xFFFF6E1A), Color(0xFFFFEC85), Color(0xAAFF4E14), Color(0xFFFFD056), 1.3f),
        StreakTierInfo(4, "Api unggun", 30, Color(0xFFC91818), Color(0xFFFF4D1A), Color(0xFFFFDD66), Color(0xBBFF3314), Color(0xFFFFAA3B), 1.45f),
        StreakTierInfo(5, "Suar", 61, Color(0xFFC4145E), Color(0xFFFF3878), Color(0xFFFFD1E4), Color(0xBBFF286C), Color(0xFFFF88B5), 1.55f),
        StreakTierInfo(6, "Api las", 91, Color(0xFF1D4ED8), Color(0xFF38BDF8), Color(0xFFE0F7FF), Color(0xBB38BDF8), Color(0xFFBAE6FD), 1.75f),
        StreakTierInfo(7, "Komet", 183, Color(0xFF6D28D9), Color(0xFFC084FC), Color(0xFFF5E8FF), Color(0xBBA855F7), Color(0xFF7DD3FC), 1.85f, hasOrbitStars = true),
        StreakTierInfo(8, "Matahari", 365, Color(0xFFEA580C), Color(0xFFFACC15), Color(0xFFFFFFFF), Color(0xCCFDE047), Color(0xFFFEF08A), 2.0f, hasOrbitStars = true),
        StreakTierInfo(9, "Galaksi", 730, Color(0xFF4338CA), Color(0xFFEC4899), Color(0xFFF8FAFC), Color(0xCCA855F7), Color(0xFF38BDF8), 2.1f, hasOrbitStars = true)
    )

    fun forDays(days: Int): StreakTierInfo = ALL.lastOrNull { days >= it.minDays } ?: ALL.first()

    fun nextTier(days: Int): StreakTierInfo? = ALL.firstOrNull { it.minDays > days }
}

private class StreakFlameDrawCache(tier: StreakTierInfo, dimmed: Boolean) {
    val outerPath = Path()
    val midPath = Path()
    val corePath = Path()
    private val dimAlpha = if (dimmed) 0.52f else 1f
    val glowColors = listOf(
        tier.glowColor.copy(alpha = 0.58f * dimAlpha),
        tier.outerColor.copy(alpha = 0.16f * dimAlpha),
        Color.Transparent
    )
    val outerColors = listOf(
        tier.midColor.copy(alpha = 0.98f * dimAlpha),
        tier.outerColor.copy(alpha = 0.98f * dimAlpha),
        tier.outerColor.copy(alpha = 0.92f * dimAlpha)
    )
    val midColors = listOf(
        tier.coreColor.copy(alpha = 0.92f * dimAlpha),
        tier.midColor.copy(alpha = 0.96f * dimAlpha)
    )
    val coreColors = listOf(
        Color.White.copy(alpha = 0.95f * dimAlpha),
        tier.coreColor.copy(alpha = 0.95f * dimAlpha)
    )
}

@Composable
fun AnimatedStreakFlame(
    days: Int,
    modifier: Modifier = Modifier,
    tierOverride: StreakTierInfo? = null,
    animate: Boolean = true
) {
    val tier = tierOverride ?: StreakTiers.forDays(days)
    val dimmed = days <= 0 && tierOverride == null
    val timeProvider = rememberVSyncTimeProvider(enabled = animate)
    val cache = remember(tier.index, dimmed) { StreakFlameDrawCache(tier, dimmed) }

    Canvas(modifier = modifier) {
        val phase = timeProvider() * 3.1f * tier.swaySpeed
        drawStreakFlame(tier, phase, dimmed, cache)
    }
}

private fun DrawScope.drawStreakFlame(
    tier: StreakTierInfo,
    t: Float,
    dimmed: Boolean,
    cache: StreakFlameDrawCache
) {
    val w = size.width
    val h = size.height
    if (w < 2f || h < 2f) return
    val cx = w * 0.50f
    val baseY = h * 0.88f
    val scale = min(w, h)

    // 1. Soft radial aura glow behind flame
    drawCircle(
        brush = Brush.radialGradient(
            colors = cache.glowColors,
            center = Offset(cx, h * 0.56f),
            radius = scale * 0.56f
        ),
        radius = scale * 0.56f,
        center = Offset(cx, h * 0.56f)
    )

    val swayMain = sin(t) * scale * 0.042f + sin(t * 1.9f) * scale * 0.016f
    val swayLeft = sin(t * 1.25f + 1.1f) * scale * 0.032f
    val swayRight = cos(t * 1.18f + 0.4f) * scale * 0.034f
    val breath = 1f + sin(t * 1.7f) * 0.035f

    // 2. Outer 3-pronged crisp silhouette (reused Path)
    val outerPath = cache.outerPath
    outerPath.rewind()
    outerPath.moveTo(cx, baseY)
    outerPath.cubicTo(
        cx - scale * 0.34f, baseY - scale * 0.04f,
        cx - scale * 0.38f, h * 0.52f,
        cx - scale * 0.25f + swayLeft, h * 0.34f
    )
    outerPath.cubicTo(
        cx - scale * 0.22f, h * 0.44f,
        cx - scale * 0.16f, h * 0.46f,
        cx - scale * 0.14f, h * 0.42f
    )
    outerPath.cubicTo(
        cx - scale * 0.13f, h * 0.24f,
        cx - scale * 0.05f + swayMain * 0.5f, h * 0.12f,
        cx + swayMain, h * (0.08f + (1f - breath) * 0.2f)
    )
    outerPath.cubicTo(
        cx + scale * 0.09f + swayMain * 0.4f, h * 0.18f,
        cx + scale * 0.16f, h * 0.30f,
        cx + scale * 0.17f, h * 0.41f
    )
    outerPath.cubicTo(
        cx + scale * 0.21f, h * 0.35f,
        cx + scale * 0.27f + swayRight, h * 0.26f,
        cx + scale * 0.29f + swayRight, h * 0.27f
    )
    outerPath.cubicTo(
        cx + scale * 0.38f, h * 0.48f,
        cx + scale * 0.35f, baseY - scale * 0.04f,
        cx, baseY
    )
    outerPath.close()

    drawPath(
        path = outerPath,
        brush = Brush.verticalGradient(
            colors = cache.outerColors,
            startY = h * 0.08f,
            endY = baseY
        )
    )

    // 3. Mid warm tongue layer (reused Path)
    val midPath = cache.midPath
    midPath.rewind()
    midPath.moveTo(cx, baseY - scale * 0.03f)
    midPath.cubicTo(
        cx - scale * 0.24f, baseY - scale * 0.05f,
        cx - scale * 0.25f, h * 0.55f,
        cx - scale * 0.14f + swayLeft * 0.6f, h * 0.42f
    )
    midPath.cubicTo(
        cx - scale * 0.08f, h * 0.34f,
        cx - scale * 0.04f, h * 0.26f,
        cx + swayMain * 0.72f, h * 0.23f
    )
    midPath.cubicTo(
        cx + scale * 0.08f, h * 0.32f,
        cx + scale * 0.14f + swayRight * 0.5f, h * 0.42f,
        cx + scale * 0.21f + swayRight * 0.4f, h * 0.48f
    )
    midPath.cubicTo(
        cx + scale * 0.26f, h * 0.66f,
        cx + scale * 0.22f, baseY - scale * 0.05f,
        cx, baseY - scale * 0.03f
    )
    midPath.close()
    drawPath(
        path = midPath,
        brush = Brush.verticalGradient(
            colors = cache.midColors,
            startY = h * 0.23f,
            endY = baseY
        )
    )

    // 4. Inner hot bright teardrop core (reused Path)
    val corePath = cache.corePath
    corePath.rewind()
    corePath.moveTo(cx, baseY - scale * 0.06f)
    corePath.cubicTo(
        cx - scale * 0.14f, baseY - scale * 0.08f,
        cx - scale * 0.14f, h * 0.60f,
        cx + swayMain * 0.35f, h * 0.44f
    )
    corePath.cubicTo(
        cx + scale * 0.14f, h * 0.60f,
        cx + scale * 0.14f, baseY - scale * 0.08f,
        cx, baseY - scale * 0.06f
    )
    corePath.close()
    drawPath(
        path = corePath,
        brush = Brush.verticalGradient(
            colors = cache.coreColors,
            startY = h * 0.44f,
            endY = baseY - scale * 0.06f
        )
    )

    // 5. Rising embers / cosmic orbit sparks for high tiers
    if (!dimmed && tier.index >= 1) {
        val sparkCount = if (tier.hasOrbitStars) 6 else 3
        for (i in 0 until sparkCount) {
            val u = ((t * 0.24f + i * (1f / sparkCount)) % 1f)
            val alpha = sin(u * PI).toFloat().coerceIn(0f, 1f) * 0.85f
            val sx = cx + sin(u * 6.2f + i * 2.1f) * scale * (0.16f + 0.12f * u)
            val sy = h * (0.52f - u * 0.46f)
            val r = scale * (0.022f * (1f - u * 0.5f))
            drawCircle(tier.sparkColor.copy(alpha = alpha), r, Offset(sx, sy))
        }
    }
}
