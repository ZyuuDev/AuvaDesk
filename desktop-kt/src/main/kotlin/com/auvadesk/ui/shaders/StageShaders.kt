package com.auvadesk.ui.shaders

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import org.jetbrains.skia.*
import kotlin.math.sin

/**
 * Mode Panggung (Stage Mode) GPU SKSL Shaders:
 *  - Audio-reactive edge fire (`burn`), folded cloth aurora (`veil`)
 *  - Volumetric stage concert light beams (`beams`) driven by bass/mid/treble
 *
 * Driven purely in the draw phase via SharedAnimationClock + lambda audio meter providers
 * with deterministic .use{} disposal (0 recompositions/sec, 0 native Skia leaks).
 */
object StageSkslShaders {
    private const val NOISE_FN = """
        float hash3(float3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
        }
        float noise(float3 p) {
            float3 i = floor(p);
            float3 f = p - i;
            f = f * f * (3.0 - 2.0 * f);
            float n000 = hash3(i);
            float n100 = hash3(i + float3(1,0,0));
            float n010 = hash3(i + float3(0,1,0));
            float n110 = hash3(i + float3(1,1,0));
            float n001 = hash3(i + float3(0,0,1));
            float n101 = hash3(i + float3(1,0,1));
            float n011 = hash3(i + float3(0,1,1));
            float n111 = hash3(i + float3(1,1,1));
            return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
                       mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
        }
    """

    private const val EDGE_BURN_SKSL = """
        uniform float2 dim;
        uniform float px;
        uniform float t;
        uniform float power;
        uniform float4 beat;
        uniform float3 hot;
        uniform float3 full;
        uniform float3 deep;
        $NOISE_FN
        float3 burn(float s, float d, float loud, float seed) {
            if (d > px * 220.0) return float3(0.0);
            float in1 = d / (px * 100.0);
            float flow = t * (0.70 + 0.35 * loud);
            float air = (noise(float3(s * 0.8, in1 * 1.6 - flow * 1.3, seed + 3.0)) - 0.5) * (0.10 + in1 * 1.15);
            float a = noise(float3(s * 0.85 + air, t * 0.33, seed));
            float e = noise(float3(s * 3.1 + air * 2.6, t * 0.85, seed + 9.0));
            float g = noise(float3(s * 9.5 + air * 6.0, t * 1.6, seed + 21.0));
            float up = smoothstep(0.18, 0.92, a * 0.46 + e * 0.36 + g * 0.18);
            float tall = px * (10.0 + 170.0 * up * up * (0.24 + 0.92 * loud)) * (0.48 + 0.72 * power);
            float x = clamp(1.0 - d / max(tall, 1.0), 0.0, 1.0);
            float grain = noise(float3(s * 5.2 + air * 4.0, in1 * 1.9 - flow * 2.4, seed + 33.0));
            float heat = pow(x, 1.7) * (0.52 + 0.62 * grain) * (0.56 + 0.52 * loud);
            float line = exp(-d / (px * (0.9 + 1.5 * loud * e))) * (0.50 + 0.65 * e);
            float halo = exp(-d / (px * (13.0 + 18.0 * loud))) * (0.24 + 0.24 * loud);
            return clamp(deep * (smoothstep(0.0, 0.50, heat) * 0.60 + halo * 0.60)
                       + full * (smoothstep(0.14, 0.86, heat) * 0.86 + halo * 0.55)
                       + hot * (smoothstep(0.55, 1.10, heat) * 0.62 + line * 0.90), 0.0, 1.0);
        }
        half4 main(float2 p) {
            float2 b = dim * 0.5;
            float2 o = p - b;
            float unit = px * 100.0;
            float dy = b.y - abs(o.y);
            float dx = b.x - abs(o.x);
            bool low = o.y > 0.0;
            float3 one = burn(p.x / unit, dy, low ? beat.x : beat.z * 0.78, low ? 0.0 : 20.0);
            float3 two = burn(p.y / unit, dx, beat.y * 0.85, o.x > 0.0 ? 40.0 : 70.0);
            float3 col = clamp((one + two - one * two) * power * 1.15, 0.0, 1.0);
            return half4(half3(col), max(col.r, max(col.g, col.b)));
        }
    """

    private const val EDGE_VEIL_SKSL = """
        uniform float2 dim;
        uniform float px;
        uniform float t;
        uniform float power;
        uniform float4 beat;
        uniform float3 hot;
        uniform float3 full;
        uniform float3 deep;
        $NOISE_FN
        float3 veil(float s, float d, float loud, float seed) {
            if (d > px * 380.0) return float3(0.0);
            float in1 = d / (px * 100.0);
            float f = noise(float3(s * 0.34, t * 0.11, seed)) * 2.6;
            float a = noise(float3(s * 0.62 + f, in1 * 0.35, t * 0.19 + seed));
            float e = noise(float3(s * 1.5 + f * 1.5 + in1 * 0.35, in1 * 0.30, t * 0.31 + seed + 5.0));
            float tall = px * (26.0 + 180.0 * smoothstep(0.25, 0.85, a) * (0.35 + 0.95 * loud)) * (0.6 + 0.6 * power);
            float x = d / max(tall, 1.0);
            float body = exp(-x * x * 1.15) * (0.30 + 0.70 * smoothstep(0.26, 0.80, e * 0.55 + a * 0.45));
            float thin = exp(-d / (px * 3.0)) * 0.35;
            return clamp(mix(deep, full, smoothstep(0.15, 0.85, body)) * body * (0.45 + 0.45 * loud) + hot * thin * 0.7, 0.0, 1.0);
        }
        half4 main(float2 p) {
            float2 b = dim * 0.5;
            float2 o = p - b;
            float unit = px * 100.0;
            float dy = b.y - abs(o.y);
            float dx = b.x - abs(o.x);
            float3 one = veil(p.x / unit, dy, o.y > 0.0 ? beat.x : beat.z, o.y > 0.0 ? 1.0 : 12.0);
            float3 two = veil(p.y / unit, dx, beat.y, o.x > 0.0 ? 31.0 : 52.0);
            float3 col = clamp((one + two - one * two) * power * 1.15, 0.0, 1.0);
            return half4(half3(col), max(col.r, max(col.g, col.b)));
        }
    """

    private const val STAGE_BEAMS_SKSL = """
        uniform float2 left;
        uniform float2 right;
        uniform float2 to;
        uniform float3 warm;
        uniform float3 tint;
        uniform float power;
        uniform float t;
        uniform float u;
        $NOISE_FN
        float beam(float2 p, float2 s) {
            float2 d = to - s;
            float len = max(length(d), 1.0);
            d /= len;
            float2 r = p - s;
            float along = dot(r, d) / len;
            float side = dot(r, float2(-d.y, d.x));
            if (along <= 0.0) return 0.0;
            float wide = mix(20.0, 155.0, min(along, 1.3)) * u;
            float x = side / max(wide, 1.0);
            float heart = exp(-x * x * 1.7);
            float air = 0.66 + 0.72 * noise(float3(along * 4.0 - t * 0.22, x * 1.5 + 60.0, t * 0.17));
            return heart * air * pow(20.0 * u / max(wide, 1.0), 0.62) * smoothstep(0.02, 0.22, along) * (1.0 - smoothstep(0.72, 1.16, along));
        }
        half4 main(float2 p) {
            float2 q = (p - to) / float2(230.0 * u, 78.0 * u);
            float pool = exp(-dot(q, q) * 1.2);
            float3 c = warm * beam(p, left) * 1.15 + tint * beam(p, right) * 1.55 + mix(warm, tint, 0.45) * pool * 0.26;
            c = clamp(c * power, 0.0, 1.0);
            return half4(half3(c), max(c.r, max(c.g, c.b)));
        }
    """

    val edgeBurnEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(EDGE_BURN_SKSL) }.getOrNull() }
    val edgeVeilEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(EDGE_VEIL_SKSL) }.getOrNull() }
    val stageBeamsEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(STAGE_BEAMS_SKSL) }.getOrNull() }
}

@Composable
fun StageEdgeGlowOverlay(
    style: String, // "burn" | "veil" | "off"
    strength: Float,
    accentColor: Color,
    bassProvider: () -> Float,
    midProvider: () -> Float,
    trebleProvider: () -> Float,
    modifier: Modifier = Modifier
) {
    if (style == "off" || strength <= 0.02f) return
    val timeProvider = rememberVSyncTimeProvider(enabled = true)
    Canvas(modifier = modifier) {
        val eff = if (style == "veil") StageSkslShaders.edgeVeilEffect else StageSkslShaders.edgeBurnEffect
        eff ?: return@Canvas
        val t = timeProvider()
        val bass = bassProvider()
        val mid = midProvider()
        val treble = trebleProvider()
        drawIntoCanvas { canvas ->
            RuntimeShaderBuilder(eff).use { b ->
                b.uniform("dim", size.width, size.height)
                b.uniform("px", density)
                b.uniform("t", t)
                b.uniform("power", strength.coerceIn(0.1f, 1.2f))
                b.uniform("beat", bass.coerceIn(0.1f, 1f), mid.coerceIn(0.1f, 1f), treble.coerceIn(0.1f, 1f), 0f)
                b.uniform("hot", 1.0f, 0.96f, 0.88f)
                b.uniform("full", accentColor.red, accentColor.green, accentColor.blue)
                b.uniform("deep", accentColor.red * 0.4f, accentColor.green * 0.35f, accentColor.blue * 0.55f)
                b.makeShader().use { sh ->
                    Paint().use { p ->
                        p.shader = sh
                        p.blendMode = BlendMode.SCREEN
                        canvas.nativeCanvas.drawRect(Rect.makeWH(size.width, size.height), p)
                    }
                }
            }
        }
    }
}

@Composable
fun StageConcertBeamsOverlay(
    accentColor: Color,
    powerProvider: () -> Float,
    modifier: Modifier = Modifier
) {
    val timeProvider = rememberVSyncTimeProvider(enabled = true)
    Canvas(modifier = modifier) {
        val eff = StageSkslShaders.stageBeamsEffect ?: return@Canvas
        val t = timeProvider()
        val power = powerProvider()
        drawIntoCanvas { canvas ->
            RuntimeShaderBuilder(eff).use { b ->
                b.uniform("left", size.width * 0.14f, -20f)
                b.uniform("right", size.width * 0.86f, -20f)
                b.uniform("to", size.width * (0.50f + 0.08f * sin(t * 0.45f)), size.height * 0.66f)
                b.uniform("warm", 1.0f, 0.84f, 0.62f)
                b.uniform("tint", accentColor.red, accentColor.green, accentColor.blue)
                b.uniform("power", power.coerceIn(0.2f, 1.3f))
                b.uniform("t", t)
                b.uniform("u", density)
                b.makeShader().use { sh ->
                    Paint().use { p ->
                        p.shader = sh
                        p.blendMode = BlendMode.SCREEN
                        canvas.nativeCanvas.drawRect(Rect.makeWH(size.width, size.height), p)
                    }
                }
            }
        }
    }
}
