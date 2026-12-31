package com.auvadesk.ui.theme

import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.sp
import com.auvadesk.core.AppSettings
import com.auvadesk.state.AppController
import kotlin.math.max
import kotlin.math.min

/**
 * Dynamic CoverPalette + AuvaDesk Typography & Theme for Dark, OLED Black, and Light Liquid Glass modes.
 * Complete Material3 ColorScheme prevents default purple/lavender fallback on OutlinedTextField, Switch,
 * DropdownMenu, AlertDialog, Slider, and Checkbox across every theme.
 */
@Immutable
data class AuvaPalette(
    val isDark: Boolean,
    val bgBase: Color,
    val bgElevated: Color,
    val cardSurface: Color,
    val cardSurfaceHover: Color,
    val chipBg: Color,
    val subtleBg: Color,
    val glassTone: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val activePillBg: Color,
    val activePillInk: Color,
    val accent: Color,
    val onAccent: Color,
    val skyBlue: Color = Color(0xFF90C4FF),
    val divider: Color,
    val outline: Color
)

val LocalAuvaPalette = compositionLocalOf {
    AuvaPalette(
        isDark = true,
        bgBase = Color(0xFF040D10),
        bgElevated = Color(0xFF0B1C20),
        cardSurface = Color(0xD90A2225),
        cardSurfaceHover = Color(0xE6102E32),
        chipBg = Color(0x18FFFFFF),
        subtleBg = Color(0x10FFFFFF),
        glassTone = Color(0xFF28606E),
        textPrimary = Color(0xFFF6F8FA),
        textSecondary = Color(0xB8E6EEF2),
        textMuted = Color(0x78C8D8E0),
        activePillBg = Color(0xFFFFFFFF),
        activePillInk = Color(0xFF0A0D10),
        accent = Color(0xFF3E90A8),
        onAccent = Color(0xFF050A0C),
        divider = Color(0x16FFFFFF),
        outline = Color(0x2EFFFFFF)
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
    val onAccent = if (accent.luminance() > 0.45f) Color(0xFF0A0D10) else Color.White

    return if (isLight) {
        AuvaPalette(
            isDark = false,
            bgBase = Color(0xFFF1F4F7),
            bgElevated = Color(0xFFFFFFFF),
            cardSurface = Color(0xF0FFFFFF),
            cardSurfaceHover = Color(0xFFE6ECF2),
            chipBg = Color(0x140C1520),
            subtleBg = Color(0x0D0C1520),
            glassTone = dominant,
            textPrimary = Color(0xFF0C1116),
            textSecondary = Color(0xB818222C),
            textMuted = Color(0x82283542),
            activePillBg = Color(0xFF11161C),
            activePillInk = Color(0xFFFFFFFF),
            accent = accent,
            onAccent = onAccent,
            skyBlue = Color(0xFF1D6FD8),
            divider = Color(0x1A000000),
            outline = Color(0x2E0C1520)
        )
    } else {
        val base = if (isOled) Color(0xFF000000) else Color(
            red = (dominant.red * 0.14f + 0.015f).coerceIn(0.01f, 0.09f),
            green = (dominant.green * 0.16f + 0.025f).coerceIn(0.015f, 0.12f),
            blue = (dominant.blue * 0.18f + 0.03f).coerceIn(0.02f, 0.13f),
            alpha = 1f
        )
        val card = if (isOled) Color(0xE60B0C0E) else mutedSurface
        val elevatedOpaque = if (isOled) Color(0xFF111317) else Color(
            (card.red * 1.10f + 0.02f).coerceAtMost(0.24f),
            (card.green * 1.10f + 0.02f).coerceAtMost(0.27f),
            (card.blue * 1.10f + 0.02f).coerceAtMost(0.30f),
            1f
        )
        AuvaPalette(
            isDark = true,
            bgBase = base,
            bgElevated = elevatedOpaque,
            cardSurface = card,
            cardSurfaceHover = Color(
                (card.red + 0.04f).coerceAtMost(0.34f),
                (card.green + 0.04f).coerceAtMost(0.38f),
                (card.blue + 0.04f).coerceAtMost(0.40f),
                0.94f
            ),
            chipBg = Color(0x1AFFFFFF),
            subtleBg = Color(0x10FFFFFF),
            glassTone = dominant,
            textPrimary = Color(0xFFF7F9FB),
            textSecondary = Color(0xBCE4EDF2),
            textMuted = Color(0x85C0D2DC),
            activePillBg = Color(0xFFFFFFFF),
            activePillInk = Color(0xFF090C0F),
            accent = accent,
            onAccent = onAccent,
            skyBlue = Color(0xFF90C4FF),
            divider = Color(0x18FFFFFF),
            outline = Color(0x2EFFFFFF)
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
    val palette = remember(
        settings.themeMode, settings.accentPreset, settings.customAccentHex,
        settings.followCoverColor, dominant, accent, mutedSurface
    ) {
        buildAuvaPalette(settings, dominant, accent, mutedSurface)
    }
    val typography = remember(settings.boldText) {
        val wBoost = if (settings.boldText) FontWeight.SemiBold else FontWeight.Normal
        val fontFamily = FontFamily.SansSerif
        Typography(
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
    }
    val scheme = remember(palette) {
        if (palette.isDark) {
            darkColorScheme(
                primary = palette.accent,
                onPrimary = palette.onAccent,
                primaryContainer = palette.accent.copy(alpha = 0.24f),
                onPrimaryContainer = palette.textPrimary,
                secondary = palette.skyBlue,
                onSecondary = Color(0xFF061018),
                secondaryContainer = palette.chipBg,
                onSecondaryContainer = palette.textPrimary,
                background = palette.bgBase,
                onBackground = palette.textPrimary,
                surface = palette.bgElevated,
                onSurface = palette.textPrimary,
                surfaceVariant = palette.cardSurfaceHover,
                onSurfaceVariant = palette.textSecondary,
                surfaceContainerLowest = palette.bgBase,
                surfaceContainerLow = palette.bgElevated,
                surfaceContainer = palette.bgElevated,
                surfaceContainerHigh = palette.cardSurfaceHover,
                surfaceContainerHighest = palette.cardSurfaceHover,
                outline = palette.outline,
                outlineVariant = palette.divider,
                error = Color(0xFFEF4444),
                onError = Color.White
            )
        } else {
            lightColorScheme(
                primary = palette.accent,
                onPrimary = palette.onAccent,
                primaryContainer = palette.accent.copy(alpha = 0.16f),
                onPrimaryContainer = palette.textPrimary,
                secondary = palette.skyBlue,
                onSecondary = Color.White,
                secondaryContainer = palette.chipBg,
                onSecondaryContainer = palette.textPrimary,
                background = palette.bgBase,
                onBackground = palette.textPrimary,
                surface = palette.bgElevated,
                onSurface = palette.textPrimary,
                surfaceVariant = Color(0xFFE7EDF3),
                onSurfaceVariant = palette.textSecondary,
                surfaceContainerLowest = Color.White,
                surfaceContainerLow = Color(0xFFF8FAFC),
                surfaceContainer = Color(0xFFF2F5F9),
                surfaceContainerHigh = Color(0xFFEDF1F6),
                surfaceContainerHighest = Color(0xFFE5EBF2),
                outline = palette.outline,
                outlineVariant = palette.divider,
                error = Color(0xFFDC2626),
                onError = Color.White
            )
        }
    }

    val baseDensity = LocalDensity.current
    val scale = settings.displayScale.coerceIn(0.85f, 1.2f)
    val scaledDensity = remember(baseDensity, scale) {
        Density(baseDensity.density * scale, baseDensity.fontScale)
    }

    CompositionLocalProvider(
        LocalAuvaPalette provides palette,
        LocalDensity provides scaledDensity
    ) {
        MaterialTheme(colorScheme = scheme, typography = typography, content = content)
    }
}

/**
 * Shared Liquid Glass themed Material3 Switch colors (dark & light safe, zero default purple).
 */
@Composable
fun auvaSwitchColors(pal: AuvaPalette = LocalAuvaPalette.current): SwitchColors = SwitchDefaults.colors(
    checkedThumbColor = pal.onAccent,
    checkedTrackColor = pal.accent,
    checkedBorderColor = Color.Transparent,
    uncheckedThumbColor = pal.textSecondary,
    uncheckedTrackColor = pal.chipBg,
    uncheckedBorderColor = pal.outline
)

/**
 * Shared Liquid Glass themed Material3 OutlinedTextField colors.
 */
@Composable
fun auvaTextFieldColors(pal: AuvaPalette = LocalAuvaPalette.current): TextFieldColors = OutlinedTextFieldDefaults.colors(
    focusedTextColor = pal.textPrimary,
    unfocusedTextColor = pal.textPrimary,
    cursorColor = pal.accent,
    focusedBorderColor = pal.accent,
    unfocusedBorderColor = pal.outline,
    focusedContainerColor = pal.subtleBg,
    unfocusedContainerColor = pal.subtleBg,
    focusedLabelColor = pal.accent,
    unfocusedLabelColor = pal.textSecondary,
    focusedPlaceholderColor = pal.textMuted,
    unfocusedPlaceholderColor = pal.textMuted
)

/**
 * Marks any TextField / BasicTextField as active text input while focused so global
 * single-key shortcuts (Space, P, L, Q, C, etc.) never hijack user typing!
 */
fun Modifier.trackTextInputFocus(app: AppController): Modifier = composed {
    var wasFocused by remember { mutableStateOf(false) }
    DisposableEffect(app) {
        onDispose {
            if (wasFocused) {
                app.focusedTextInputs = (app.focusedTextInputs - 1).coerceAtLeast(0)
                wasFocused = false
            }
        }
    }
    this.onFocusChanged { state ->
        val now = state.isFocused
        if (now != wasFocused) {
            wasFocused = now
            app.focusedTextInputs = (app.focusedTextInputs + if (now) 1 else -1).coerceAtLeast(0)
        }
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
