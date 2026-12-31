package com.auvadesk.ui.shaders

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import org.jetbrains.skia.FilterTileMode
import org.jetbrains.skia.Image as SkiaImage
import org.jetbrains.skia.Matrix33
import org.jetbrains.skia.Paint as SkiaPaint
import org.jetbrains.skia.Rect
import org.jetbrains.skia.RuntimeEffect
import org.jetbrains.skia.RuntimeShaderBuilder
import org.jetbrains.skia.SamplingMode
import org.jetbrains.skia.Shader as SkiaShader
import org.jetbrains.skia.Surface
import kotlin.math.*

/**
 * Photorealistic Skia SKSL GPU Shaders for AuvaDesk Studio:
 *  1. Cast-aluminum micro-grain chassis + circular platter well (`uWell`), cached into an offscreen Skia Image
 *  2. 96-dot strobe rim + twin-fan anisotropic lacquer vinyl platter + white cue tape + album label + spindle pin
 *  3. Articulated metallic 3D-shaded tonearm (counterweight, tapered tube, angled headshell with screws, pivot bearing)
 *  4. 22-flute turned-metal rotary knobs (`Filter`, `High`, `Mid`, `Low`, `Gain`), base disc cached into Skia Image
 */
object StudioSkslShaders {
    private const val COMMON_FN = """
        float hash(float2 p) {
            float3 q = fract(float3(p.xyx) * 0.1031);
            q += dot(q, q.yzx + 33.33);
            return fract((q.x + q.y) * q.z);
        }
        float box(float2 p, float2 b, float r) {
            float2 q = abs(p) - b + r;
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        float room(float3 n, float2 l) {
            float2 r = 2.0 * n.z * n.xy;
            float a = dot(r, l);
            float b = dot(r, float2(-l.y, l.x) * 0.55 - l * 0.6);
            return 0.30 + 0.80 * smoothstep(0.10, 0.62, a) * (1.0 - 0.55 * smoothstep(0.80, 1.05, a))
                 + 0.26 * smoothstep(0.45, 0.80, b) - 0.22 * smoothstep(0.05, 0.85, -a);
        }
    """

    private const val CHASSIS_SKSL = """
        uniform float2 uS;
        uniform float uR;
        uniform float uU;
        uniform float uDark;
        uniform float4 uWell;
        $COMMON_FN
        half4 main(float2 p) {
            float2 c = p - uS * 0.5;
            float d = box(c, uS * 0.5, uR);
            float a = clamp(0.5 - d, 0.0, 1.0);
            if (a <= 0.0) return half4(0);
            float e = 0.5;
            float2 g = float2(box(c + float2(e, 0), uS * 0.5, uR) - box(c - float2(e, 0), uS * 0.5, uR),
                              box(c + float2(0, e), uS * 0.5, uR) - box(c - float2(0, e), uS * 0.5, uR));
            float y = p.y / max(uS.y, 1.0);
            float grain = hash(floor(p)) - 0.5;
            float soft = hash(floor(p * 0.5)) - 0.5;
            float3 col = mix(mix(float3(0.850, 0.856, 0.866), float3(0.770, 0.776, 0.788), y),
                             mix(float3(0.142, 0.145, 0.152), float3(0.098, 0.100, 0.106), y), uDark);
            col += (grain * 0.6 + soft * 0.4) * mix(0.030, 0.017, uDark);
            float rim = smoothstep(-2.6 * uU, -0.4 * uU, d);
            float lit = dot(normalize(g + 1e-4), float2(-0.42, -0.91));
            col += rim * (lit > 0.0 ? lit * mix(0.16, 0.20, uDark) : lit * mix(0.26, 0.07, uDark));
            if (uWell.z > 0.0) {
                float2 q = p - uWell.xy;
                float r = length(q);
                float w = r - uWell.z;
                float2 n = q / max(r, 1.0);
                float side = dot(n, float2(-0.42, -0.91));
                float lip = exp(-abs(w) / (1.3 * uU));
                col += lip * (-side) * mix(0.20, 0.16, uDark);
                float in1 = smoothstep(0.8, -0.8, w);
                col = mix(col, mix(float3(0.30, 0.31, 0.32), float3(0.028), uDark) * (0.8 + 0.4 * smoothstep(0.0, -1.0, side)), in1);
                col *= 1.0 - (1.0 - in1) * 0.10 * exp(-max(w, 0.0) / (10.0 * uU));
            }
            return half4(half3(clamp(col, 0.0, 1.0)) * half(a), half(a));
        }
    """

    private const val PLATTER_SKSL = """
        uniform float2 uC;
        uniform float uR;
        uniform float uA;
        uniform float uHas;
        uniform float3 uTint;
        uniform float uLamp;
        uniform shader uCover;
        $COMMON_FN
        float wave(float2 p) {
            float2 i = floor(p); float2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + float2(1, 0)), f.x),
                       mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
        }
        half4 main(float2 p) {
            float2 d = p - uC;
            float len = length(d);
            float r = len / max(uR, 1.0);
            if (len > uR + 1.0) return half4(0);
            float2 n = d / max(len, 0.001);
            float px = 1.0 / max(uR, 1.0);
            float ca = cos(uA); float sa = sin(uA);
            float2 q = float2(d.x * ca + d.y * sa, d.y * ca - d.x * sa) / max(uR, 1.0);
            float2 l1 = float2(-0.50, -0.866);
            float2 l2 = float2(0.93, -0.37);
            float b = dot(n, l1);
            float k1 = abs(b);
            float k2 = abs(dot(n, l2));
            float3 col;
            if (r > 0.930) {
                float t = (r - 0.930) / 0.070;
                float v = 0.30 + 0.34 * smoothstep(-0.2, 1.0, b) + 0.16 * pow(k2, 8.0) - 0.16 * smoothstep(0.2, 1.0, -b);
                v *= mix(1.0, 0.72, smoothstep(0.72, 1.0, t));
                v *= smoothstep(0.0, 0.10, t);
                float th = atan(q.y, q.x) / 6.2831853;
                float2 g = float2(fract(th * 96.0) - 0.5, (t - 0.50));
                float2 m = float2(g.x * 6.2831853 / 96.0, g.y * 0.070);
                float dot1 = length(m) - 0.0135;
                float on = smoothstep(px, -px, dot1);
                float lift = clamp(dot(normalize(float2(m.x, m.y) + 1e-5), float2(dot(l1, float2(-n.y, n.x)), dot(l1, n))), -1.0, 1.0);
                v = mix(v, v * 0.55 + 0.42 + 0.30 * lift * smoothstep(0.004, 0.0135, length(m)), on);
                col = float3(v) * float3(0.985, 0.995, 1.015);
            } else {
                float t = (0.905 - r) / (0.905 - 0.485);
                float loud = 0.55 + 0.45 * sin(t * 28.0) * cos(t * 11.0);
                float seam = smoothstep(0.98, 1.0, abs(sin(t * 12.0)));
                float groove = smoothstep(0.0, 0.006, t) * smoothstep(1.0, 0.994, t);
                float ring = hash(float2(floor(len * 0.92), 1.0));
                float ring2 = hash(float2(floor(len * 0.31), 5.0));
                float wob = wave(q * 3.4) * 0.5 + wave(q * 9.0 + 4.0) * 0.5;
                float rough = mix(0.35, 1.0, loud) * (0.62 + 0.38 * ring + 0.30 * (ring2 - 0.5));
                float fan = pow(k1, mix(52.0, 26.0, loud)) * 0.62 + pow(k1, 7.0) * 0.105;
                float fan2 = pow(k2, 60.0) * 0.26 + pow(k2, 10.0) * 0.045;
                float lightg = (fan * (0.80 + 0.40 * wob) + fan2) * rough;
                float plain = pow(k1, 9.0) * 0.12 + 0.05 * pow(k2, 14.0);
                float v = 0.028 + 0.010 * (ring - 0.5) * groove;
                v += mix(plain, lightg, groove * (1.0 - 0.85 * seam));
                v *= 1.0 - 0.45 * seam * groove;
                float edge = smoothstep(0.918, 0.930, r);
                v += edge * (0.10 + 0.26 * max(b, 0.0));
                v *= smoothstep(0.9305, 0.9265, r) * 0.7 + 0.3;
                col = float3(v) * float3(0.985, 0.995, 1.03);
                float tape = max(abs(q.x) - 0.0065, max(-q.y - 0.900, 0.800 + q.y));
                col = mix(col, float3(0.93) * (0.82 + 0.25 * pow(k1, 3.0)), smoothstep(px, -px, tape));
                float lr = 0.440;
                if (r < lr + 0.012) {
                    float2 uv = (q / lr * 0.5 + 0.5) * 256.0;
                    float3 pic = uHas > 0.5 ? float3(uCover.eval(uv).rgb) : float3(0.16, 0.165, 0.175);
                    pic *= 0.93 + 0.13 * pow(k1, 3.0);
                    float press = exp(-pow((r - 0.170) * 95.0, 2.0));
                    pic *= 1.0 - 0.20 * press * (b > 0.0 ? 1.0 : 0.3);
                    pic += press * max(-b, 0.0) * 0.07;
                    pic *= 1.0 - 0.35 * smoothstep(lr - 0.010, lr, r);
                    col = mix(col, pic, smoothstep(px, -px, r - lr));
                    float hole = smoothstep(px, -px, r - 0.034);
                    col = mix(col, float3(0.02), hole * 0.85);
                    float pin = smoothstep(px, -px, r - 0.0225);
                    col = mix(col, float3(0.10 + 0.88 * room(normalize(float3(n * min(r / 0.0225, 1.0), 0.9)), l1)), pin);
                }
            }
            float a = clamp((uR - len) + 0.5, 0.0, 1.0);
            return half4(half3(clamp(col * uLamp, 0.0, 1.0)) * half(a), half(a));
        }
    """

    private const val TONEARM_SKSL = """
        uniform float2 uO;
        uniform float uK;
        uniform float2 uL;
        uniform float3 uTint;
        $COMMON_FN
        float4 over(float4 a, float4 b) { return float4(b.rgb * b.a + a.rgb * (1.0 - b.a), b.a + a.a * (1.0 - b.a)); }
        half4 main(float2 p) {
            float2 q = (p - uO) / max(uK, 1.0);
            float px = 1.0 / max(uK, 1.0);
            float4 o = float4(0.0);
            {
                float2 c = q - float2(-0.165, 0.0);
                float d = box(c, float2(0.075, 0.058), 0.010);
                float h = clamp(c.y / 0.058, -1.0, 1.0);
                float3 n = normalize(float3(0.0, h * 1.05, sqrt(max(1.0 - h * h, 0.02))));
                float v = 0.10 + 0.62 * room(n, uL) * 0.62;
                float cut = smoothstep(0.004, 0.0025, abs(c.x - 0.034)) + smoothstep(0.004, 0.0025, abs(c.x + 0.050));
                v *= 1.0 - 0.75 * cut;
                o = over(o, float4(float3(v), smoothstep(px, -px, d)));
            }
            {
                float w = mix(0.0225, 0.0165, clamp(q.x / 1.2, 0.0, 1.0));
                float d = max(abs(q.y) - w, max(-0.10 - q.x, q.x - 1.20));
                float h = clamp(q.y / w, -1.0, 1.0);
                float3 n = normalize(float3(0.0, h, sqrt(max(1.0 - h * h, 0.01))));
                float v = 0.16 + 0.95 * room(n, uL);
                v *= 0.86 + 0.14 * smoothstep(0.0, 0.3, q.x);
                o = over(o, float4(float3(v) * float3(0.97, 0.985, 1.0), smoothstep(px, -px, d)));
            }
            {
                float2 c = q - float2(1.185, 0.0);
                float s = sin(0.38); float k = cos(0.38);
                c = float2(c.x * k + c.y * s, -c.x * s + c.y * k);
                float lift = max(abs(c.y - 0.070) - 0.0075, max(0.100 - c.x, c.x - 0.150));
                float lift2 = box(c - float2(0.112, 0.052), float2(0.010, 0.024), 0.006);
                o = over(o, float4(float3(0.62), smoothstep(px, -px, min(lift, lift2))));
                float colBox = box(c - float2(0.012, 0.0), float2(0.030, 0.026), 0.006);
                float hc = clamp(c.y / 0.026, -1.0, 1.0);
                float3 nc = normalize(float3(0.0, hc, sqrt(max(1.0 - hc * hc, 0.02))));
                o = over(o, float4(float3(0.12 + 0.75 * room(nc, uL)), smoothstep(px, -px, colBox)));
                float hw = mix(0.026, 0.040, smoothstep(0.03, 0.09, c.x));
                float d = box(c - float2(0.125, 0.0), float2(0.092, hw), 0.012);
                float side = smoothstep(-0.010, 0.0, d);
                float lit = dot(normalize(float2((c.x - 0.125) * 0.35, c.y) + 1e-4), float2(uL.x * k + uL.y * s, -uL.x * s + uL.y * k));
                float v = 0.085 + side * (lit > 0.0 ? 0.34 * lit : 0.03 * lit);
                float slot = min(box(c - float2(0.115, 0.017), float2(0.040, 0.0045), 0.0045),
                                 box(c - float2(0.115, -0.017), float2(0.040, 0.0045), 0.0045));
                v = mix(v, 0.02, smoothstep(px, -px, slot));
                float screw = min(length(c - float2(0.130, 0.017)), length(c - float2(0.130, -0.017))) - 0.0085;
                float3 h3 = mix(float3(v), float3(0.66), smoothstep(px, -px, screw));
                h3 = mix(h3, uTint, smoothstep(px, -px, box(c - float2(0.196, 0.0), float2(0.0075, hw - 0.006), 0.002)));
                o = over(o, float4(h3, smoothstep(px, -px, d)));
            }
            {
                float r = length(q);
                float d = r - 0.082;
                float2 n = q / max(r, 1e-4);
                float b = dot(n, uL);
                float v = 0.17 + 0.20 * pow(abs(b), 6.0);
                float e = smoothstep(0.066, 0.080, r);
                v += e * (b > 0.0 ? 0.5 * b : 0.10 * b);
                float in1 = smoothstep(px, -px, r - 0.034);
                float v2 = 0.50 + 0.42 * pow(abs(b), 5.0) - 0.30 * smoothstep(0.026, 0.034, r) * (b > 0.0 ? 0.0 : 1.0);
                v = mix(v, v2, in1);
                o = over(o, float4(float3(v), smoothstep(px, -px, d)));
            }
            return half4(half3(o.rgb), half(o.a));
        }
    """

    private const val KNOB_SKSL = """
        uniform float uS;
        uniform float uU;
        uniform float uR;
        $COMMON_FN
        half4 main(float2 p) {
            float2 c = p - uS * 0.5;
            float len = length(c);
            float r = len / max(uR, 1.0);
            float2 n = c / max(len, 0.001);
            float th = atan(c.y, c.x);
            float2 sc = c - float2(0.10, 0.22) * uR;
            float shade = 0.62 * exp(-pow(max(length(sc) / max(uR, 1.0) - 0.86, 0.0) * 5.2, 1.4));
            float flute = 1.0 - 0.030 * pow(0.5 + 0.5 * cos(th * 22.0), 3.0);
            float d = (r - flute) * uR;
            float a = clamp(0.5 - d, 0.0, 1.0);
            float2 l = float2(-0.50, -0.866);
            float3 col = float3(0.0);
            float cap = 0.735;
            if (r > cap) {
                float t = clamp((r - cap) / max(flute - cap, 0.001), 0.0, 1.0);
                float fl = sin(th * 22.0) * 0.55 * smoothstep(0.25, 0.9, t);
                float2 m = normalize(n + float2(-n.y, n.x) * fl);
                float s = mix(0.35, 1.25, t * t);
                float3 nn = normalize(float3(m * s, 1.0));
                float df = max(dot(nn, normalize(float3(l, 0.75))), 0.0);
                col = float3(0.030, 0.031, 0.034) + float3(0.20, 0.205, 0.215) * pow(df, 2.2) * (1.0 - 0.45 * t);
                col *= 0.55 + 0.45 * smoothstep(0.0, 0.10, r - cap);
            } else {
                float tl = abs(dot(n, l));
                float tr = abs(dot(n, float2(0.94, -0.34)));
                float ring = hash(float2(floor(len * 1.35), 7.0));
                float v = 0.150 + 0.215 * pow(tl, 7.0) * (0.82 + 0.36 * ring) + 0.065 * pow(tr, 14.0) + 0.018 * (ring - 0.5);
                v *= smoothstep(-0.05, 0.10, r) * 0.25 + 0.75;
                float edge = smoothstep(cap - 0.075, cap - 0.015, r);
                float b = dot(n, l);
                v += edge * (b > 0.0 ? 0.42 * b * b : 0.12 * b);
                col = float3(v) * float3(0.985, 0.995, 1.02);
            }
            float3 o = col * a;
            float oa = a + (1.0 - a) * shade;
            return half4(half3(o), half(oa));
        }
    """

    val chassisEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(CHASSIS_SKSL) }.getOrNull() }
    val platterEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(PLATTER_SKSL) }.getOrNull() }
    val tonearmEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(TONEARM_SKSL) }.getOrNull() }
    val knobEffect: RuntimeEffect? by lazy { runCatching { RuntimeEffect.makeForShader(KNOB_SKSL) }.getOrNull() }

    private val emptyCoverShader: SkiaShader by lazy {
        Surface.makeRasterN32Premul(4, 4).use { surf ->
            surf.canvas.clear(0xFF282B30.toInt())
            surf.makeImageSnapshot().use { img ->
                img.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR)
            }
        }
    }

    data class ManagedCoverShader(val shader: SkiaShader, val hasCover: Float, val owned: Boolean) {
        fun close() {
            if (owned) runCatching { shader.close() }
        }
    }

    fun coverShaderFor(bitmap: ImageBitmap?): ManagedCoverShader {
        if (bitmap == null) return ManagedCoverShader(emptyCoverShader, 0f, owned = false)
        return runCatching {
            val skBitmap = bitmap.asSkiaBitmap()
            SkiaImage.makeFromBitmap(skBitmap).use { img ->
                val mat = Matrix33.makeScale(256f / max(img.width, 1), 256f / max(img.height, 1))
                val sh = img.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR, mat)
                ManagedCoverShader(sh, 1f, owned = true)
            }
        }.getOrElse { ManagedCoverShader(emptyCoverShader, 0f, owned = false) }
    }
}

private class CachedSkiaSurfaceImage {
    var key: String = ""
    var image: SkiaImage? = null

    fun getOrRender(newKey: String, width: Int, height: Int, render: (org.jetbrains.skia.Canvas) -> Unit): SkiaImage? {
        if (width < 2 || height < 2) return null
        if (image != null && key == newKey) return image
        image?.close()
        image = null
        key = newKey
        return runCatching {
            Surface.makeRasterN32Premul(width, height).use { surf ->
                render(surf.canvas)
                surf.makeImageSnapshot().also { image = it }
            }
        }.getOrNull()
    }

    fun close() {
        image?.close()
        image = null
        key = ""
    }
}

/**
 * Renders the cast-aluminum brushed chassis surface (cached into a Skia Image so static chassis costs ~0 GPU/frame).
 */
@Composable
fun StudioMetalChassis(
    modifier: Modifier = Modifier,
    cornerRadiusPx: Float = 18f,
    isDark: Boolean = true,
    wellCenterRatio: Offset? = null,
    wellRadiusRatio: Float = 0f
) {
    val cache = remember { CachedSkiaSurfaceImage() }
    DisposableEffect(cache) { onDispose { cache.close() } }

    Canvas(modifier = modifier) {
        val eff = StudioSkslShaders.chassisEffect ?: return@Canvas
        val iw = size.width.toInt().coerceAtLeast(2)
        val ih = size.height.toInt().coerceAtLeast(2)
        val cacheKey = "${iw}_${ih}_${cornerRadiusPx}_${isDark}_${wellCenterRatio}_${wellRadiusRatio}_${density}"
        val img = cache.getOrRender(cacheKey, iw, ih) { skCanvas ->
            RuntimeShaderBuilder(eff).use { b ->
                b.uniform("uS", size.width, size.height)
                b.uniform("uR", cornerRadiusPx)
                b.uniform("uU", density)
                b.uniform("uDark", if (isDark) 1f else 0f)
                if (wellCenterRatio != null && wellRadiusRatio > 0f) {
                    b.uniform("uWell", size.width * wellCenterRatio.x, size.height * wellCenterRatio.y, min(size.width, size.height) * wellRadiusRatio, 0f)
                } else {
                    b.uniform("uWell", 0f, 0f, 0f, 0f)
                }
                b.makeShader().use { sh ->
                    SkiaPaint().use { p ->
                        p.shader = sh
                        skCanvas.drawRect(Rect.makeWH(size.width, size.height), p)
                    }
                }
            }
        }
        if (img != null) {
            drawIntoCanvas { canvas -> canvas.nativeCanvas.drawImage(img, 0f, 0f) }
        }
    }
}

/**
 * Renders the interactive photorealistic 96-dot strobe SKSL Vinyl Platter + articulated SKSL Tonearm.
 * Reads [angleProvider] and [progressProvider] strictly inside Canvas draw phase (0 recompositions/sec at 60fps!).
 */
@Composable
fun StudioVinylDeck(
    angleProvider: () -> Float,
    progressProvider: () -> Float,
    isPlaying: Boolean,
    coverBitmap: ImageBitmap?,
    accentColor: Color,
    onScratchDelta: (Float) -> Unit,
    onScratchEnd: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val managedCover = remember(coverBitmap) { StudioSkslShaders.coverShaderFor(coverBitmap) }
    DisposableEffect(managedCover) { onDispose { managedCover.close() } }
    val latestOnScratch by rememberUpdatedState(onScratchDelta)
    val latestOnScratchEnd by rememberUpdatedState(onScratchEnd)

    Canvas(
        modifier = modifier.pointerInput(Unit) {
            var lastAngle = 0f
            detectDragGestures(
                onDragStart = { start ->
                    val cx = size.width * 0.45f
                    val cy = size.height * 0.50f
                    lastAngle = atan2(start.y - cy, start.x - cx)
                },
                onDragEnd = { latestOnScratchEnd() },
                onDragCancel = { latestOnScratchEnd() },
                onDrag = { change, _ ->
                    change.consume()
                    val cx = size.width * 0.45f
                    val cy = size.height * 0.50f
                    val curAngle = atan2(change.position.y - cy, change.position.x - cx)
                    var dAngle = curAngle - lastAngle
                    while (dAngle > PI.toFloat()) dAngle -= (2.0 * PI).toFloat()
                    while (dAngle < -PI.toFloat()) dAngle += (2.0 * PI).toFloat()
                    lastAngle = curAngle
                    latestOnScratch(dAngle)
                }
            )
        }
    ) {
        val w = size.width
        val h = size.height
        if (w < 4f || h < 4f) return@Canvas
        val radius = min(w * 0.41f, h * 0.45f)
        val cx = w * 0.45f
        val cy = h * 0.50f
        val angleRad = angleProvider()
        val progressRatio = progressProvider()

        drawIntoCanvas { canvas ->
            val nc = canvas.nativeCanvas
            // 1. Platter SKSL shader
            StudioSkslShaders.platterEffect?.let { eff ->
                RuntimeShaderBuilder(eff).use { b ->
                    b.uniform("uC", cx, cy)
                    b.uniform("uR", radius)
                    b.uniform("uA", angleRad)
                    b.uniform("uHas", managedCover.hasCover)
                    b.uniform("uTint", accentColor.red, accentColor.green, accentColor.blue)
                    b.uniform("uLamp", 1.0f)
                    b.child("uCover", managedCover.shader)
                    b.makeShader().use { sh ->
                        SkiaPaint().use { p ->
                            p.shader = sh
                            nc.drawRect(Rect.makeWH(w, h), p)
                        }
                    }
                }
            }

            // 2. Tonearm SKSL shader rotated from top-right pivot
            StudioSkslShaders.tonearmEffect?.let { eff ->
                val pivotX = cx + radius * 1.12f
                val pivotY = cy - radius * 0.68f
                val armLen = radius * 1.15f
                val armAngleDeg = if (isPlaying) (106f + progressRatio * 18f) else 94f

                nc.save()
                nc.translate(pivotX, pivotY)
                nc.rotate(armAngleDeg)
                val rad = Math.toRadians(armAngleDeg.toDouble())
                val lx = (-0.50 * cos(rad) - 0.866 * sin(rad)).toFloat()
                val ly = (0.50 * sin(rad) - 0.866 * cos(rad)).toFloat()

                RuntimeShaderBuilder(eff).use { b ->
                    b.uniform("uO", 0f, 0f)
                    b.uniform("uK", armLen)
                    b.uniform("uL", lx, ly)
                    b.uniform("uTint", accentColor.red, accentColor.green, accentColor.blue)
                    b.makeShader().use { sh ->
                        SkiaPaint().use { p ->
                            p.shader = sh
                            nc.drawRect(Rect.makeLTRB(-armLen * 0.4f, -armLen * 0.4f, armLen * 1.6f, armLen * 0.6f), p)
                        }
                    }
                }
                nc.restore()
            }
        }
    }
}

/**
 * Interactive 22-flute brushed-metal SKSL rotary knob (`Filter`, `High`, `Mid`, `Low`, `Gain`).
 * Value in [-1f, +1f] with 0f at 12 o'clock, double-click to reset to 0f, cached SKSL metal disc.
 */
@Composable
fun StudioMetalKnob(
    value: Float, // -1f..1f
    accentColor: Color,
    onValueChange: (Float) -> Unit,
    modifier: Modifier = Modifier
) {
    val curVal by rememberUpdatedState(value)
    val latestOnChange by rememberUpdatedState(onValueChange)
    val discCache = remember { CachedSkiaSurfaceImage() }
    DisposableEffect(discCache) { onDispose { discCache.close() } }

    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                detectTapGestures(onDoubleTap = { latestOnChange(0f) })
            }
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    val next = (curVal - dragAmount.y * 0.008f + dragAmount.x * 0.004f).coerceIn(-1f, 1f)
                    latestOnChange(next)
                }
            }
    ) {
        val s = min(size.width, size.height)
        if (s < 4f) return@Canvas
        val r = s * 0.41f
        val cx = size.width * 0.5f
        val cy = size.height * 0.5f
        val isz = s.toInt().coerceAtLeast(4)

        val eff = StudioSkslShaders.knobEffect
        if (eff != null) {
            val img = discCache.getOrRender("${isz}_${density}", isz, isz) { skCanvas ->
                RuntimeShaderBuilder(eff).use { b ->
                    b.uniform("uS", s)
                    b.uniform("uU", density)
                    b.uniform("uR", r)
                    b.makeShader().use { sh ->
                        SkiaPaint().use { p ->
                            p.shader = sh
                            skCanvas.drawRect(Rect.makeWH(s, s), p)
                        }
                    }
                }
            }
            if (img != null) {
                drawIntoCanvas { canvas ->
                    canvas.nativeCanvas.drawImage(img, (size.width - s) * 0.5f, (size.height - s) * 0.5f)
                }
            }
        }

        // Pointer notch on brushed cap
        val angleRad = Math.toRadians((-90.0 + value * 135.0))
        val notchStart = Offset(cx + cos(angleRad).toFloat() * (r * 0.34f), cy + sin(angleRad).toFloat() * (r * 0.34f))
        val notchEnd = Offset(cx + cos(angleRad).toFloat() * (r * 0.68f), cy + sin(angleRad).toFloat() * (r * 0.68f))
        drawLine(Color.White.copy(alpha = 0.92f), notchStart, notchEnd, strokeWidth = (r * 0.085f).coerceAtLeast(2f), cap = StrokeCap.Round)

        // Glowing top detent LED dot (positioned safely within canvas bounds)
        val dotColor = if (abs(value) < 0.04f) Color(0xFF34D399) else accentColor
        val dotY = (cy - r - 3.5f).coerceAtLeast(3.5f)
        drawCircle(dotColor, radius = 2.6f, center = Offset(cx, dotY))
    }
}
