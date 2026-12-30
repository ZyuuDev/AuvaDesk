package com.auvadesk.ui.shaders

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.*
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asComposeCanvas
import androidx.compose.ui.graphics.drawscope.draw
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import org.jetbrains.skia.*
import kotlin.math.max
import kotlin.math.min

/**
 * Real GPU-accelerated Skia SKSL Liquid Glass engine (org.jetbrains.skia.RuntimeEffect).
 * Implements:
 *  - Live offscreen backdrop capture (sharp + downsampled Gaussian blurred soft scene)
 *  - Optical quarter-circle rim lens refraction (`bow`) + 9-tap chromatic dispersion (`split`)
 *  - Adaptive dark/light glass tone curve (`amber` anti-olive shift, `knee`, `limit`)
 *  - 3 simultaneous expanding click water ripples (`ring0`, `ring1`, `ring2`)
 *  - Subtle border wave (`tide`) + mouse cursor specular pool (`spot`, `glow`)
 */
class LiquidGlassBackdropState {
    var sharpShader: Shader? = null
    var softShader: Shader? = null
    var sceneWidth: Int = 1
    var sceneHeight: Int = 1
    private var sharpSurface: Surface? = null
    private var softSurface: Surface? = null
    private var lastCaptureMs: Long = 0L

    fun captureFromPicture(picture: Picture, width: Int, height: Int, blurPx: Float, qualityTier: String) {
        if (width < 4 || height < 4) return
        val now = System.currentTimeMillis()
        val minInterval = when (qualityTier) {
            "saver" -> 120L
            "balanced" -> 40L
            else -> 16L
        }
        if (sharpShader != null && width == sceneWidth && height == sceneHeight && (now - lastCaptureMs) < minInterval) {
            return
        }
        lastCaptureMs = now
        sceneWidth = width
        sceneHeight = height

        val scale = when (qualityTier) {
            "saver" -> 0.25f
            "balanced" -> 0.40f
            else -> 0.50f
        }
        val sw = max(4, (width * scale).toInt())
        val sh = max(4, (height * scale).toInt())

        if (sharpSurface == null || sharpSurface!!.width != sw || sharpSurface!!.height != sh) {
            sharpSurface?.close()
            softSurface?.close()
            sharpSurface = Surface.makeRasterN32Premul(sw, sh)
            softSurface = Surface.makeRasterN32Premul(sw, sh)
        }

        val sSurf = sharpSurface!!
        sSurf.canvas.clear(0xFF040D10.toInt())
        sSurf.canvas.save()
        sSurf.canvas.scale(scale, scale)
        sSurf.canvas.drawPicture(picture)
        sSurf.canvas.restore()
        val sharpImg = sSurf.makeImageSnapshot()

        val bSurf = softSurface!!
        bSurf.canvas.clear(0xFF040D10.toInt())
        val sigma = (blurPx * scale * 0.65f).coerceIn(2f, 22f)
        Paint().use { p ->
            p.imageFilter = ImageFilter.makeBlur(sigma, sigma, FilterTileMode.CLAMP)
            bSurf.canvas.drawImage(sharpImg, 0f, 0f, p)
        }
        val softImg = bSurf.makeImageSnapshot()

        val invScale = Matrix33.makeScale(1f / scale, 1f / scale)
        sharpShader = sharpImg.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR, invScale)
        softShader = softImg.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR, invScale)
        sharpImg.close()
        softImg.close()
    }
}

val LocalLiquidGlassBackdrop = compositionLocalOf<LiquidGlassBackdropState?> { null }

/**
 * Wraps the main background + page layer so every floating Liquid Glass overlay
 * (rail, search pill, player capsule, right drawer, widgets) optically refracts the live scene beneath it!
 */
@Composable
fun LiquidGlassBackdropHost(
    enabled: Boolean,
    blurPx: Float,
    qualityTier: String,
    modifier: Modifier = Modifier,
    backdropContent: @Composable BoxScope.() -> Unit,
    overlayContent: @Composable BoxScope.() -> Unit
) {
    val state = remember { LiquidGlassBackdropState() }
    CompositionLocalProvider(LocalLiquidGlassBackdrop provides if (enabled) state else null) {
        Box(modifier = modifier) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .drawWithContent {
                        if (enabled && size.width > 8f && size.height > 8f) {
                            val recorder = PictureRecorder()
                            val bounds = Rect.makeWH(size.width, size.height)
                            val recCanvas = recorder.beginRecording(bounds)
                            val composeRecCanvas = recCanvas.asComposeCanvas()
                            draw(this, layoutDirection, composeRecCanvas, size) {
                                this@drawWithContent.drawContent()
                            }
                            val picture = recorder.finishRecordingAsPicture()
                            drawIntoCanvas { screenCanvas ->
                                screenCanvas.nativeCanvas.drawPicture(picture)
                            }
                            state.captureFromPicture(picture, size.width.toInt(), size.height.toInt(), blurPx, qualityTier)
                            picture.close()
                        } else {
                            drawContent()
                        }
                    }
            ) {
                backdropContent()
            }
            overlayContent()
        }
    }
}

/**
 * Shared Skia SKSL Liquid Glass Shader (compiles once on GPU).
 * Works in TWO modes:
 *  1) Live scene refraction mode (when sharp/soft backdrop shaders are available)
 *  2) Self-contained procedural optical glass lens mode (when backdrop shader isn't bound yet, e.g. floating windows)
 */
object LiquidGlassShader {
    private const val SKSL_REFRACT = """
        uniform shader sharp;
        uniform shader soft;
        uniform float mist;
        uniform float2 org;
        uniform float2 dim;
        uniform float rad;
        uniform float rim;
        uniform float bend;
        uniform float split;
        uniform float3 tone;
        uniform float take;
        uniform float knee;
        uniform float limit;
        uniform float dark;
        uniform float sat;
        uniform float shine;
        uniform float body;
        uniform float px;
        uniform float2 spot;
        uniform float glow;
        uniform float4 ring0;
        uniform float4 ring1;
        uniform float4 ring2;
        uniform float4 tide;

        float2 rung(float2 p, float4 r) {
            if (r.w <= 0.0) return float2(0.0);
            float2 v = p - r.xy;
            float l = max(length(v), 0.001);
            float w = 0.16 * r.z + 7.0;
            float k = (l - r.z) / w;
            return v / l * r.w * sin(k * 2.6) * exp(-k * k * 1.4);
        }
        float2 water(float2 p) { return rung(p, ring0) + rung(p, ring1) + rung(p, ring2); }

        float wavy(float2 p, float2 b) {
            if (tide.x <= 0.0) return 0.0;
            if (b.y > b.x) { p = p.yx; b = b.yx; }
            float along = p.x - clamp(p.x / (0.35 * max(b.x, 1.0)), -1.0, 1.0) * 0.55 * min(1.0, 0.4 * b.x * b.x / max(b.y * b.y, 1.0)) * p.y;
            float large = clamp(b.x / (220.0 * px), 0.0, 1.0);
            float k = tide.y / (58.0 + 74.0 * large) / max(px, 0.5);
            return tide.x * mix(0.85, 1.5, large) * (sin(along * k - tide.z) * 0.78 + sin(along * k * 1.6 + tide.z * 0.8) * 0.22)
                 * smoothstep(0.15, 0.9, abs(p.y) / max(b.y, 1.0) + 0.6 * smoothstep(0.6, 1.0, abs(p.x) / max(b.x, 1.0)));
        }

        float box(float2 p, float2 b, float r) {
            float2 q = abs(p) - b + float2(r);
            return min(max(q.x, q.y), 0.0) + length(max(q, float2(0.0))) - r;
        }
        float field(float2 p) { return box(p, dim * 0.5, rad) + wavy(p, dim * 0.5); }
        float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }

        float3 amber(float3 c, float q) {
            float hi = max(c.r, c.g);
            float z = hi - c.b;
            if (q <= 0.0 || c.b > min(c.r, c.g) || z <= 0.02) return c;
            float hue = c.r >= c.g ? (c.g - c.b) / z : 2.0 - (c.r - c.b) / z;
            float h = hue - q * 0.48 * smoothstep(0.0, 0.88, hue) * (1.0 - smoothstep(0.97, 1.67, hue));
            return h <= 1.0 ? float3(hi, c.b + z * h, c.b) : float3(c.b + z * (2.0 - h), hi, c.b);
        }

        half4 main(float2 localXy) {
            float2 xy = localXy + org;
            float2 b = dim * 0.5;
            float2 p = localXy - b;
            float d = field(p);
            float a = clamp(0.5 - d, 0.0, 1.0);
            if (a <= 0.0) return half4(0.0);
            float t = clamp(1.0 + d / max(rim, 1.0), 0.0, 1.0);
            float2 n = float2(field(p + float2(1.0, 0.0)) - field(p - float2(1.0, 0.0)),
                              field(p + float2(0.0, 1.0)) - field(p - float2(0.0, 1.0)));
            n /= max(length(n), 0.0001);
            float bow = 1.0 - sqrt(max(1.0 - t * t, 0.0));
            float2 wet = water(localXy);
            float2 o = -n * bow * bend + wet;
            float w0 = mist * (1.0 - 0.18 * smoothstep(0.70, 1.0, t));
            float part = split * mix(1.0, 0.75 * smoothstep(0.55, 1.0, t), mist);
            float3 c;
            if (bow > 0.004 || abs(wet.x) + abs(wet.y) > 0.05) {
                float3 sum = float3(0.0); float3 all = float3(0.0);
                for (int i = 0; i < 9; i++) {
                    float w = float(i) / 8.0;
                    float3 q = max(float3(0.0), 1.0 - abs(float3(w) - float3(0.10, 0.50, 0.90)) / float3(0.40));
                    float2 at = xy + o * (1.0 - part + 2.0 * part * w);
                    sum += mix(sharp.eval(at).rgb, soft.eval(at).rgb, w0) * q;
                    all += q;
                }
                c = sum / max(all, float3(0.001));
            } else {
                c = mix(sharp.eval(xy).rgb, soft.eval(xy).rgb, w0);
            }
            float y = luma(c);
            c = max(mix(float3(y), c, sat), float3(0.0));
            y = luma(c);
            if (dark > 0.5) {
                float room = mix(limit - knee, 0.86 - knee, 0.75 * smoothstep(0.45, 1.0, t));
                float to = y <= knee ? y : knee + room * (1.0 - exp(-(y - knee) / max(room, 0.01)));
                float hi = max(c.r, max(c.g, c.b));
                float lo = min(c.r, min(c.g, c.b));
                float plain = 1.0 - smoothstep(0.08, 0.46, (hi - lo) / max(hi, 0.02));
                c = amber(c, smoothstep(0.15, 0.60, 1.0 - to / max(y, 0.004)));
                c = c * to / max(luma(c), 0.004);
                c = mix(c, tone * to / max(luma(tone), 0.004), plain * take * (1.0 - 0.6 * smoothstep(0.40, 0.75, y)));
            } else {
                float u = 1.0 - y;
                float room = mix(limit - knee, 0.80 - knee, 0.60 * smoothstep(0.45, 1.0, t));
                float to = 1.0 - (u <= knee ? u : knee + room * (1.0 - exp(-(u - knee) / max(room, 0.01))));
                float3 breath = tone / max(max(tone.r, max(tone.g, tone.b)), 0.01);
                breath -= float3(luma(breath));
                c = float3(to) + (c - float3(y)) * mix(1.0, take / (y + 0.30), smoothstep(0.0, 0.5, u)) + breath * 0.16 * u * u * u;
            }
            c = clamp(c, 0.0, 1.0);
            float up = clamp(p.y / max(dim.y, 1.0) + 0.5, 0.0, 1.0);
            float fill = body * (0.55 + 0.75 * (1.0 - up) * (1.0 - up) + 0.30 * smoothstep(0.72, 1.0, up));
            c += (mix(float3(1.0), tone / max(max(tone.r, max(tone.g, tone.b)), 0.01), 0.45 * dark) - c) * fill;

            float2 light = normalize(float2(-0.50, -0.87));
            float f = dot(n, light);
            float line = smoothstep(-1.7 * px, -0.7 * px, d);
            float edge = line * (0.16 + 0.80 * pow(abs(f), 1.8) * (f > 0.0 ? 1.0 : 0.62));
            float sheen = t * t * t * (max(f, 0.0) * 0.26 + max(-f, 0.0) * 0.10);
            sheen += clamp(dot(wet, light) / (7.0 * px), -0.5, 1.0) * (dark > 0.5 ? 0.20 : 0.34);

            if (dark > 0.5) c *= 1.0 - t * t * (1.0 - line) * 0.20 * max(-f, 0.0);
            else {
                c = mix(c, c * c * 0.94, t * t * t * (0.34 + 0.30 * max(-f, 0.0)));
                c *= 1.0 - 0.26 * smoothstep(-0.9 * px, -0.1 * px, d);
            }
            float2 q = (localXy - spot) / (64.0 * px);
            float near = glow * exp(-dot(q, q));
            c += (float3(1.0) - c) * near * (dark > 0.5 ? 0.13 : 0.42);
            float3 lit = mix(float3(1.0), clamp(c * 1.9 + 0.12, 0.0, 1.0), 0.30 * dark);
            c = mix(c, lit, clamp((edge * (1.0 + 1.3 * near) + near * line * 0.35 + sheen) * shine, 0.0, 1.0));
            return half4(half3(clamp(c, 0.0, 1.0)) * a, a);
        }
    """

    private const val SKSL_PANEL = """
        uniform float2 dim;
        uniform float rad;
        uniform float rim;
        uniform float3 tone;
        uniform float dark;
        uniform float alpha;
        uniform float shine;
        uniform float px;
        uniform float2 spot;
        uniform float glow;
        uniform float4 ring0;
        uniform float4 ring1;
        uniform float4 ring2;
        uniform float time;

        float2 rung(float2 p, float4 r) {
            if (r.w <= 0.0) return float2(0.0);
            float2 v = p - r.xy;
            float l = max(length(v), 0.001);
            float w = 0.16 * r.z + 7.0;
            float k = (l - r.z) / w;
            return v / l * r.w * sin(k * 2.6) * exp(-k * k * 1.4);
        }
        float box(float2 p, float2 b, float r) {
            float2 q = abs(p) - b + float2(r);
            return min(max(q.x, q.y), 0.0) + length(max(q, float2(0.0))) - r;
        }
        half4 main(float2 localXy) {
            float2 b = dim * 0.5;
            float2 p = localXy - b;
            float d = box(p, b, rad);
            float a = clamp(0.5 - d, 0.0, 1.0);
            if (a <= 0.0) return half4(0.0);
            float t = clamp(1.0 + d / max(rim, 1.0), 0.0, 1.0);
            float2 n = float2(box(p + float2(1.0, 0.0), b, rad) - box(p - float2(1.0, 0.0), b, rad),
                              box(p + float2(0.0, 1.0), b, rad) - box(p - float2(0.0, 1.0), b, rad));
            n /= max(length(n), 0.0001);
            float2 wet = rung(localXy, ring0) + rung(localXy, ring1) + rung(localXy, ring2);
            float up = clamp(p.y / max(dim.y, 1.0) + 0.5, 0.0, 1.0);
            float3 baseDark = mix(tone * 0.30 + float3(0.025), tone * 0.14 + float3(0.015), up);
            float3 baseLight = mix(float3(0.95) + tone * 0.05, float3(0.84) + tone * 0.08, up);
            float3 c = mix(baseLight, baseDark, dark);

            // Quarter-circle rim thickness & chromatic prism dispersion on lens edge
            float bow = 1.0 - sqrt(max(1.0 - t * t, 0.0));
            float3 prism = float3(
                smoothstep(0.45, 1.0, bow) * 0.14,
                smoothstep(0.55, 1.0, bow) * 0.12,
                smoothstep(0.35, 1.0, bow) * 0.20
            ) * (0.6 + 0.4 * sin(time * 0.6 + p.x * 0.01));
            c += prism * (dark > 0.5 ? 0.55 : 0.35);

            float2 light = normalize(float2(-0.48, -0.88));
            float f = dot(n, light);
            float line = smoothstep(-1.7 * px, -0.6 * px, d);
            float edge = line * (0.20 + 0.80 * pow(abs(f), 1.8) * (f > 0.0 ? 1.0 : 0.58));
            float sheen = t * t * t * (max(f, 0.0) * 0.28 + max(-f, 0.0) * 0.10);
            sheen += clamp(dot(wet, light) / (6.0 * px), -0.45, 1.0) * 0.30;

            float2 q = (localXy - spot) / (68.0 * px);
            float near = glow * exp(-dot(q, q));
            c += (float3(1.0) - c) * near * (dark > 0.5 ? 0.14 : 0.32);

            // Water ripple caustic highlight
            float rippleMag = clamp(length(wet) / (10.0 * px), 0.0, 1.0);
            c += mix(tone, float3(1.0), 0.65) * rippleMag * 0.28;

            float3 lit = mix(float3(1.0), clamp(tone * 1.4 + 0.35, 0.0, 1.0), 0.28 * dark);
            c = mix(c, lit, clamp((edge * (1.0 + 1.25 * near) + near * line * 0.36 + sheen) * shine, 0.0, 1.0));

            float outAlpha = clamp(alpha + edge * 0.38 + sheen * 0.25 + rippleMag * 0.18, 0.0, 0.98) * a;
            return half4(half3(clamp(c, 0.0, 1.0)) * outAlpha, outAlpha);
        }
    """

    val refractEffect: RuntimeEffect? by lazy {
        runCatching { RuntimeEffect.makeForShader(SKSL_REFRACT) }.getOrNull()
    }

    val panelEffect: RuntimeEffect? by lazy {
        runCatching { RuntimeEffect.makeForShader(SKSL_PANEL) }.getOrNull()
    }
}

private data class RippleWave(val x: Float, val y: Float, val startMs: Long)

/**
 * Composable Modifier rendering real Skia SKSL Liquid Glass with:
 *  - optical lens edge + specular upper-left light + chromatic edge dispersion
 *  - live mouse pointer glow (`spot`)
 *  - expanding water ripples (`ring0..ring2`) on press!
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.liquidGlass(
    cornerRadius: Dp = 24.dp,
    tone: Color = Color(0xFF28606E),
    isDark: Boolean = true,
    alpha: Float = 0.62f,
    shine: Float = 0.78f,
    rimDp: Dp = 18.dp,
    enableRipple: Boolean = true
): Modifier = composed {
    val backdrop = LocalLiquidGlassBackdrop.current
    var rootPos by remember { mutableStateOf(Offset.Zero) }
    var pointerPos by remember { mutableStateOf(Offset(-999f, -999f)) }
    var hovered by remember { mutableStateOf(false) }
    val ripples = remember { mutableStateListOf<RippleWave>() }
    var frameTick by remember { mutableStateOf(0L) }

    LaunchedEffect(ripples.size) {
        while (ripples.isNotEmpty()) {
            val now = System.currentTimeMillis()
            ripples.removeAll { now - it.startMs > 780L }
            frameTick = now
            kotlinx.coroutines.delay(16L)
        }
    }

    this
        .onGloballyPositioned { coords -> rootPos = coords.positionInRoot() }
        .onPointerEvent(PointerEventType.Move) { ev ->
            pointerPos = ev.changes.firstOrNull()?.position ?: pointerPos
            hovered = true
        }
        .onPointerEvent(PointerEventType.Enter) { hovered = true }
        .onPointerEvent(PointerEventType.Exit) { hovered = false }
        .onPointerEvent(PointerEventType.Press) { ev ->
            if (enableRipple) {
                val p = ev.changes.firstOrNull()?.position ?: Offset.Zero
                ripples.add(RippleWave(p.x, p.y, System.currentTimeMillis()))
                if (ripples.size > 3) ripples.removeFirst()
                frameTick = System.currentTimeMillis()
            }
        }
        .drawBehind {
            val w = size.width
            val h = size.height
            if (w < 2f || h < 2f) return@drawBehind
            val rad = min(cornerRadius.toPx(), min(w, h) * 0.5f)
            val px = density
            val now = if (frameTick > 0L) frameTick else System.currentTimeMillis()

            fun packRing(idx: Int): FloatArray {
                val rw = ripples.getOrNull(idx) ?: return floatArrayOf(0f, 0f, 0f, 0f)
                val age = ((now - rw.startMs) / 780f).coerceIn(0f, 1f)
                val radius = age * max(w, h) * 0.85f
                val amp = (1f - age) * (1f - age) * 14f * px
                return floatArrayOf(rw.x, rw.y, radius, amp)
            }

            val r0 = packRing(0); val r1 = packRing(1); val r2 = packRing(2)
            val sharp = backdrop?.sharpShader
            val soft = backdrop?.softShader

            drawIntoCanvas { canvas ->
                val skCanvas = canvas.nativeCanvas
                val shader: Shader? = if (sharp != null && soft != null && LiquidGlassShader.refractEffect != null) {
                    val b = RuntimeShaderBuilder(LiquidGlassShader.refractEffect!!)
                    b.child("sharp", sharp)
                    b.child("soft", soft)
                    b.uniform("mist", 0.78f)
                    b.uniform("org", rootPos.x, rootPos.y)
                    b.uniform("dim", w, h)
                    b.uniform("rad", rad)
                    b.uniform("rim", rimDp.toPx())
                    b.uniform("bend", 22f * px)
                    b.uniform("split", 0.24f)
                    b.uniform("tone", tone.red, tone.green, tone.blue)
                    b.uniform("take", 0.45f)
                    b.uniform("knee", if (isDark) 0.20f else 0.28f)
                    b.uniform("limit", if (isDark) 0.42f else 0.62f)
                    b.uniform("dark", if (isDark) 1f else 0f)
                    b.uniform("sat", 1.25f)
                    b.uniform("shine", shine)
                    b.uniform("body", 0.08f)
                    b.uniform("px", px)
                    b.uniform("spot", pointerPos.x, pointerPos.y)
                    b.uniform("glow", if (hovered) 0.9f else 0f)
                    b.uniform("ring0", r0[0], r0[1], r0[2], r0[3])
                    b.uniform("ring1", r1[0], r1[1], r1[2], r1[3])
                    b.uniform("ring2", r2[0], r2[1], r2[2], r2[3])
                    b.uniform("tide", 0f, 0f, 0f, 0f)
                    b.makeShader()
                } else if (LiquidGlassShader.panelEffect != null) {
                    val b = RuntimeShaderBuilder(LiquidGlassShader.panelEffect!!)
                    b.uniform("dim", w, h)
                    b.uniform("rad", rad)
                    b.uniform("rim", rimDp.toPx())
                    b.uniform("tone", tone.red, tone.green, tone.blue)
                    b.uniform("dark", if (isDark) 1f else 0f)
                    b.uniform("alpha", alpha)
                    b.uniform("shine", shine)
                    b.uniform("px", px)
                    b.uniform("spot", pointerPos.x, pointerPos.y)
                    b.uniform("glow", if (hovered) 0.95f else 0f)
                    b.uniform("ring0", r0[0], r0[1], r0[2], r0[3])
                    b.uniform("ring1", r1[0], r1[1], r1[2], r1[3])
                    b.uniform("ring2", r2[0], r2[1], r2[2], r2[3])
                    b.uniform("time", (now % 60_000L) / 1000f)
                    b.makeShader()
                } else null

                if (shader != null) {
                    Paint().use { p ->
                        p.isAntiAlias = true
                        p.shader = shader
                        skCanvas.drawRect(Rect.makeWH(w, h), p)
                    }
                    shader.close()
                }
            }
        }
}
