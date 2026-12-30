package com.auvadesk.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.auvadesk.core.AppSettings
import kotlin.math.max
import kotlin.math.min

/**
 * Dynamic CoverPalette + AuvaDesk Typography & Theme matching reference screenshots 1:1.
 * Notice in ref_10_kamu_real.png, ref_11_pengaturan_real.png, ref_12_eq_real.png:
 *  - Cards have ZERO harsh gray borders, deep cover-tinted translucent fills!
 *  - Crisp pure-white active pills (#FFFFFF with #0B0D0F dark ink).
 *  - Clean bold display headings (Selamat sore, Kamu, Pustaka, Suara, Pengaturan).
 */
@Immutable
data class AuvaPalette(
    val isDark: Boolean,
    val bgBase: Color,
    val bgElevated: Color,
    val cardSurface: Color,
    val cardSurfaceHover: Color,
    val glassTone: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val activePillBg: Color,
    val activePillInk: Color,
    val accent: Color,
    val skyBlue: Color = Color(0xFF90C4FF),
    val divider: Color
)

val LocalAuvaPalette = compositionLocalOf {
    AuvaPalette(
        isDark = true,
        bgBase = Color(0xFF040D10),
        bgElevated = Color(0xFF081B1E),
        cardSurface = Color(0xD90A2225),
        cardSurfaceHover = Color(0xE6102E32),
        glassTone = Color(0xFF28606E),
        textPrimary = Color(0xFFF6F8FA),
        textSecondary = Color(0xB8E6EEF2),
        textMuted = Color(0x78C8D8E0),
        activePillBg = Color(0xFFFFFFFF),
        activePillInk = Color(0xFF0A0D10),
        accent = Color(0xFF3E90A8),
        divider = Color(0x14FFFFFF)
    )
}

fun buildAuvaPalette(
    settings: AppSettings,
    dominant: Color,
    accent: Color,
    mutedSurface: Color
): AuvaPalette {
    val isLight = settings.themeMode == "light"
    val isOled = settings.themeMode == "black"
    return if (isLight) {
        AuvaPalette(
            isDark = false,
            bgBase = Color(0xFFF1F4F7),
            bgElevated = Color(0xFFFFFFFF),
            cardSurface = Color(0xEBFFFFFF),
            cardSurfaceHover = Color(0xFFF6F8FA),
            glassTone = dominant,
            textPrimary = Color(0xFF0C1116),
            textSecondary = Color(0xB018222C),
            textMuted = Color(0x7A283542),
            activePillBg = Color(0xFF11161C),
            activePillInk = Color(0xFFFFFFFF),
            accent = accent,
            divider = Color(0x18000000)
        )
    } else {
        val base = if (isOled) Color(0xFF000000) else Color(
            red = (dominant.red * 0.14f + 0.015f).coerceIn(0.01f, 0.09f),
            green = (dominant.green * 0.16f + 0.025f).coerceIn(0.015f, 0.12f),
            blue = (dominant.blue * 0.18f + 0.03f).coerceIn(0.02f, 0.13f),
            alpha = 1f
        )
        val card = if (isOled) Color(0xE60B0C0E) else mutedSurface
        AuvaPalette(
            isDark = true,
            bgBase = base,
            bgElevated = if (isOled) Color(0xFF101215) else Color(
                (card.red * 1.15f).coerceAtMost(0.28f),
                (card.green * 1.15f).coerceAtMost(0.32f),
                (card.blue * 1.15f).coerceAtMost(0.34f),
                0.92f
            ),
            cardSurface = card,
            cardSurfaceHover = Color(
                (card.red + 0.04f).coerceAtMost(0.34f),
                (card.green + 0.04f).coerceAtMost(0.38f),
                (card.blue + 0.04f).coerceAtMost(0.40f),
                0.94f
            ),
            glassTone = dominant,
            textPrimary = Color(0xFFF7F9FB),
            textSecondary = Color(0xBCE4EDF2),
            textMuted = Color(0x80C0D2DC),
            activePillBg = Color(0xFFFFFFFF),
            activePillInk = Color(0xFF090C0F),
            accent = accent,
            divider = Color(0x16FFFFFF)
        )
    }
}

@Composable
fun AuvaDeskTheme(
    settings: AppSettings,
    dominant: Color,
    accent: Color,
    mutedSurface: Color,
    content: @Composable () -> Unit
) {
    val palette = remember(settings.themeMode, settings.accentPreset, settings.customAccentHex, settings.followCoverColor, dominant, accent, mutedSurface) {
        buildAuvaPalette(settings, dominant, accent, mutedSurface)
    }
    val wBoost = if (settings.boldText) FontWeight.SemiBold else FontWeight.Normal
    val fontFamily = FontFamily.SansSerif
    val typography = Typography(
        displayLarge = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.ExtraBold, fontSize = 62.sp, lineHeight = 64.sp, letterSpacing = (-1.5).sp),
        displayMedium = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.Bold, fontSize = 42.sp, lineHeight = 46.sp, letterSpacing = (-1.0).sp),
        headlineLarge = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.Bold, fontSize = 32.sp, lineHeight = 36.sp, letterSpacing = (-0.6).sp),
        headlineMedium = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.Bold, fontSize = 22.sp, lineHeight = 28.sp),
        titleLarge = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
        titleMedium = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp),
        bodyLarge = TextStyle(fontFamily = fontFamily, fontWeight = wBoost, fontSize = 14.sp, lineHeight = 20.sp),
        bodyMedium = TextStyle(fontFamily = fontFamily, fontWeight = wBoost, fontSize = 13.sp, lineHeight = 18.sp),
        labelMedium = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 16.sp),
        labelSmall = TextStyle(fontFamily = fontFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 14.sp)
    )
    val scheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.accent,
            background = palette.bgBase,
            surface = palette.cardSurface,
            onPrimary = Color.Black,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary
        )
    } else {
        lightColorScheme(
            primary = palette.accent,
            background = palette.bgBase,
            surface = palette.cardSurface,
            onPrimary = Color.White,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary
        )
    }

    CompositionLocalProvider(LocalAuvaPalette provides palette) {
        MaterialTheme(colorScheme = scheme, typography = typography, content = content)
    }
}

/**
 * Extracts dominant & vibrant accent colors from a loaded album cover ImageBitmap.
 */
fun extractCoverColors(bitmap: ImageBitmap): Pair<Color, Color> {
    return runCatching {
        val pm = bitmap.toPixelMap()
        val stepX = max(1, pm.width / 20)
        val stepY = max(1, pm.height / 20)
        var rSum = 0f; var gSum = 0f; var bSum = 0f; var count = 0
        var bestAccent = Color(0xFF3E90A8)
        var bestSatScore = 0f

        var y = 0
        while (y < pm.height) {
            var x = 0
            while (x < pm.width) {
                val c = pm[x, y]
                val mx = max(c.red, max(c.green, c.blue))
                val mn = min(c.red, min(c.green, c.blue))
                val sat = if (mx > 0.01f) (mx - mn) / mx else 0f
                rSum += c.red; gSum += c.green; bSum += c.blue; count++
                val score = sat * (0.4f + mx * 0.6f) * (1f - kotlin.math.abs(mx - 0.68f))
                if (score > bestSatScore && mx > 0.28f) {
                    bestSatScore = score
                    bestAccent = Color(c.red, c.green, c.blue, 1f)
                }
                x += stepX
            }
            y += stepY
        }
        val dom = if (count > 0) Color(rSum / count, gSum / count, bSum / count, 1f) else Color(0xFF0A2426)
        dom to bestAccent
    }.getOrElse { Color(0xFF0A2426) to Color(0xFF3E90A8) }
}
