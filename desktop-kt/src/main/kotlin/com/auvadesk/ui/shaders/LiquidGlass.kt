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
import androidx.compose.ui.graphics.graphicsLayer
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
 * Runtime Liquid Glass visual tuning config propagated from AppSettings.
 */
@Immutable
data class LiquidGlassConfig(
    val enabled: Boolean = true,
    val refraction: Boolean = true,
    val waterMode: String = "strong", // "off" | "soft" | "strong"
    val waterRipple: Boolean = true
)

val LocalLiquidGlassConfig = compositionLocalOf { LiquidGlassConfig() }

/**
 * GPU-native Skia SKSL Liquid Glass backdrop state with:
 *  - Hardware GPU offscreen render targets via owning Skia Surface (Surface.makeSurface -> GrDirectContext VRAM)
 *  - Pre-blended soft target ((1 - mist) * sharp + mist * blurred) enabling 1-tap interior sampling
 *  - Dirty tracking so idle frames, topbar flames, progress ticks, and hover/ripples trigger 0 backdrop recaptures
 *  - Strict deterministic .close() on every Shader, Image, Surface, ImageFilter, Picture, PictureRecorder & Builder
 */
class LiquidGlassBackdropState {
    companion object {
        private val canvasOwnerMethod = runCatching {
            org.jetbrains.skia.Canvas::class.java.getMethod("get_owner\$skiko")
        }.getOrNull()

        internal fun extractOwnerSurface(canvas: org.jetbrains.skia.Canvas): Surface? {
            return runCatching { canvasOwnerMethod?.invoke(canvas) as? Surface }.getOrNull()
        }

        const val DEFAULT_MIST = 0.78f
    }

    var sharpShader: Shader? = null
        private set
    var softShader: Shader? = null
        private set
    var sceneWidth: Int = 1
        private set
    var sceneHeight: Int = 1
        private set
    var isGpuBacked: Boolean = false
        private set

    private var sharpSurface: Surface? = null
    private var softSurface: Surface? = null
    private var lastCaptureMs: Long = 0L
    private var lastCapturedKey: Any? = null
    private var lastCapturedW: Int = 0
    private var lastCapturedH: Int = 0
    private var lastCapturedBlur: Float = -1f
    private var lastCapturedTier: String = ""
    private var dirtyUntilMs: Long = 0L
    private var forceDirty: Boolean = true

    /** Bumped after capture so glass overlays know a new backdrop texture is ready. */
    var captureRevision by mutableIntStateOf(0)
        private set

    fun markDirty() {
        forceDirty = true
    }

    /** Marks the backdrop actively changing (e.g. during scroll/click spring animation). */
    fun markInteractionWindow(durationMs: Long = 450L) {
        val until = System.currentTimeMillis() + durationMs
        if (until > dirtyUntilMs) dirtyUntilMs = until
    }

    fun shouldCapture(
        width: Int,
        height: Int,
        blurPx: Float,
        qualityTier: String,
        backdropKey: Any?
    ): Boolean {
        if (width < 4 || height < 4) return false
        if (sharpShader == null || softShader == null) return true
        if (forceDirty || width != lastCapturedW || height != lastCapturedH ||
            blurPx != lastCapturedBlur || qualityTier != lastCapturedTier || backdropKey != lastCapturedKey
        ) {
            return true
        }
        val now = System.currentTimeMillis()
        if (now <= dirtyUntilMs) {
            val minInterval = when (qualityTier) {
                "saver" -> 90L
                "balanced" -> 32L
                else -> 16L
            }
            return (now - lastCaptureMs) >= minInterval
        }
        return false
    }

    fun captureFromPicture(
        screenCanvas: org.jetbrains.skia.Canvas,
        picture: Picture,
        width: Int,
        height: Int,
        blurPx: Float,
        qualityTier: String,
        backdropKey: Any?
    ) {
        if (width < 4 || height < 4) return
        val now = System.currentTimeMillis()
        lastCaptureMs = now
        lastCapturedW = width
        lastCapturedH = height
        lastCapturedBlur = blurPx
        lastCapturedTier = qualityTier
        lastCapturedKey = backdropKey
        forceDirty = false
        sceneWidth = width
        sceneHeight = height

        val scale = when (qualityTier) {
            "saver" -> 0.25f
            "balanced" -> 0.38f
            else -> 0.48f
        }
        val sw = max(4, (width * scale).toInt())
        val sh = max(4, (height * scale).toInt())

        if (sharpSurface == null || softSurface == null ||
            sharpSurface!!.width != sw || sharpSurface!!.height != sh
        ) {
            val ownerSurf = extractOwnerSurface(screenCanvas)
            sharpSurface?.close()
            softSurface?.close()
            sharpSurface = null
            softSurface = null

            val gpuSharp = ownerSurf?.let { s -> runCatching { s.makeSurface(sw, sh) }.getOrNull() }
            val gpuSoft = if (gpuSharp != null) {
                ownerSurf.let { s -> runCatching { s.makeSurface(sw, sh) }.getOrNull() }
            } else null

            if (gpuSharp != null && gpuSoft != null) {
                sharpSurface = gpuSharp
                softSurface = gpuSoft
                isGpuBacked = true
            } else {
                gpuSharp?.close()
                gpuSoft?.close()
                sharpSurface = Surface.makeRasterN32Premul(sw, sh)
                softSurface = Surface.makeRasterN32Premul(sw, sh)
                isGpuBacked = false
            }
        }

        val sSurf = sharpSurface!!
        sSurf.canvas.clear(0xFF040D10.toInt())
        sSurf.canvas.save()
        sSurf.canvas.scale(scale, scale)
        sSurf.canvas.drawPicture(picture)
        sSurf.canvas.restore()

        val bSurf = softSurface!!
        bSurf.canvas.clear(0xFF040D10.toInt())
        val sigma = (blurPx * scale * 0.65f).coerceIn(2f, 20f)
        val invScale = Matrix33.makeScale(1f / scale, 1f / scale)

        sSurf.makeImageSnapshot().use { sharpImg ->
            // Pre-blend (1 - mist) * sharp + mist * blurred on GPU so interior glass sampling is 1-tap exact!
            bSurf.canvas.drawImage(sharpImg, 0f, 0f)
            ImageFilter.makeBlur(sigma, sigma, FilterTileMode.CLAMP).use { blurFilter ->
                Paint().use { p ->
                    p.alpha = (DEFAULT_MIST * 255f).toInt().coerceIn(0, 255)
                    p.imageFilter = blurFilter
                    bSurf.canvas.drawImage(sharpImg, 0f, 0f, p)
                }
            }
            val nextSharp = sharpImg.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR, invScale)
            val nextSoft = bSurf.makeImageSnapshot().use { softImg ->
                softImg.makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR, invScale)
            }
            sharpShader?.close()
            softShader?.close()
            sharpShader = nextSharp
            softShader = nextSoft
            captureRevision++
        }
    }

    fun close() {
        sharpShader?.close()
        softShader?.close()
        sharpSurface?.close()
        softSurface?.close()
        sharpShader = null
        softShader = null
        sharpSurface = null
        softSurface = null
    }
}

val LocalLiquidGlassBackdrop = compositionLocalOf<LiquidGlassBackdropState?> { null }
val LocalInsideBackdropLayer = compositionLocalOf { false }

/**
 * Wraps the main background + page layer so every floating Liquid Glass overlay
 * (rail, search pill, player capsule, right drawer, widgets) optically refracts the live scene beneath it
 * using GPU-native offscreen render targets and dirty tracking.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun LiquidGlassBackdropHost(
    enabled: Boolean,
    blurPx: Float,
    qualityTier: String,
    backdropKey: Any? = null,
    config: LiquidGlassConfig = LiquidGlassConfig(enabled = enabled),
    modifier: Modifier = Modifier,
    backdropContent: @Composable BoxScope.() -> Unit,
    overlayContent: @Composable BoxScope.() -> Unit
) {
    val state = remember { LiquidGlassBackdropState() }
    DisposableEffect(state) {
        onDispose { state.close() }
    }
    LaunchedEffect(enabled, blurPx, qualityTier, backdropKey) {
        if (enabled) state.markDirty()
    }

    CompositionLocalProvider(
        LocalLiquidGlassBackdrop provides if (enabled) state else null,
        LocalLiquidGlassConfig provides config
    ) {
        Box(
            modifier = modifier
                .onPointerEvent(PointerEventType.Scroll) { state.markInteractionWindow(550L) }
                .onPointerEvent(PointerEventType.Press) { state.markInteractionWindow(650L) }
                .onPointerEvent(PointerEventType.Release) { state.markInteractionWindow(450L) }
        ) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .graphicsLayer()
                    .drawWithContent {
                        val w = size.width.toInt()
                        val h = size.height.toInt()
                        if (enabled && w > 8 && h > 8 && state.shouldCapture(w, h, blurPx, qualityTier, backdropKey)) {
                            PictureRecorder().use { recorder ->
                                val bounds = Rect.makeWH(size.width, size.height)
                                val recCanvas = recorder.beginRecording(bounds)
                                val composeRecCanvas = recCanvas.asComposeCanvas()
                                draw(this, layoutDirection, composeRecCanvas, size) {
                                    this@drawWithContent.drawContent()
                                }
                                recorder.finishRecordingAsPicture().use { picture ->
                                    drawIntoCanvas { screenCanvas ->
                                        val nc = screenCanvas.nativeCanvas
                                        nc.drawPicture(picture)
                                        state.captureFromPicture(nc, picture, w, h, blurPx, qualityTier, backdropKey)
                                    }
                                }
                            }
                        } else {
                            drawContent()
                        }
                    }
            ) {
                CompositionLocalProvider(LocalInsideBackdropLayer provides true) {
                    backdropContent()
                }
            }
            CompositionLocalProvider(LocalInsideBackdropLayer provides false) {
                overlayContent()
            }
        }
    }
}

/**
 * Shared Skia SKSL Liquid Glass Shader (compiled once on GPU).
 * Modes:
 *  1) Live scene refraction mode (`SKSL_REFRACT`): 1-tap GPU lookup in center interior,
 *     9-tap chromatic dispersion strictly on rim (bow > 0.01) or water ripples, mathematically identical to full mix.
 *  2) Procedural optical glass lens mode (`SKSL_PANEL`): used for floating windows, Stage Mode, and screen cards.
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
            float kEdge = 1.0 - 0.18 * smoothstep(0.70, 1.0, t);
            float part = split * mix(1.0, 0.75 * smoothstep(0.55, 1.0, t), mist);
            float3 c;
            if (bow > 0.01 || abs(wet.x) + abs(wet.y) > 0.05) {
                float3 sum = float3(0.0); float3 all = float3(0.0);
                if (kEdge >= 0.999) {
                    for (int i = 0; i < 9; i++) {
                        float w = float(i) / 8.0;
                        float3 q = max(float3(0.0), 1.0 - abs(float3(w) - float3(0.10, 0.50, 0.90)) / float3(0.40));
                        float2 at = xy + o * (1.0 - part + 2.0 * part * w);
                        sum += soft.eval(at).rgb * q;
                        all += q;
                    }
                } else {
                    for (int i = 0; i < 9; i++) {
                        float w = float(i) / 8.0;
                        float3 q = max(float3(0.0), 1.0 - abs(float3(w) - float3(0.10, 0.50, 0.90)) / float3(0.40));
                        float2 at = xy + o * (1.0 - part + 2.0 * part * w);
                        sum += mix(sharp.eval(at).rgb, soft.eval(at).rgb, kEdge) * q;
                        all += q;
                    }
                }
                c = sum / max(all, float3(0.001));
            } else {
                // Interior flat glass: single 1-tap lookup on pre-blended soft GPU texture
                c = soft.eval(xy).rgb;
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

private class RippleSlot(var x: Float = 0f, var y: Float = 0f, var startSec: Float = -10f)

private class LiquidGlassInteractionState {
    var rootPos by mutableStateOf(Offset.Zero)
    var pointerPos by mutableStateOf(Offset(-999f, -999f))
    var hovered by mutableStateOf(false)
    var activeRippleCount by mutableIntStateOf(0)
    var rippleFrameTick by mutableFloatStateOf(0f)
    val slots = Array(3) { RippleSlot() }
    private var nextSlot = 0

    // Reused native Paint + GPU static snapshot for 0-allocation idle frames (bit-exact visual parity!)
    val drawPaint = Paint().apply { isAntiAlias = true }
    var cachedStaticImg: Image? = null
    var cachedStaticKey: String = ""

    fun pushRipple(x: Float, y: Float, nowSec: Float) {
        val s = slots[nextSlot]
        s.x = x; s.y = y; s.startSec = nowSec
        nextSlot = (nextSlot + 1) % 3
        activeRippleCount = slots.count { nowSec - it.startSec < 0.78f }
        rippleFrameTick = nowSec
    }

    fun pruneAndCheck(nowSec: Float): Boolean {
        var alive = 0
        for (i in 0..2) {
            if (slots[i].startSec >= 0f && (nowSec - slots[i].startSec) < 0.78f) alive++
            else slots[i].startSec = -10f
        }
        activeRippleCount = alive
        rippleFrameTick = nowSec
        return alive > 0
    }

    fun close() {
        cachedStaticImg?.close()
        cachedStaticImg = null
        cachedStaticKey = ""
        drawPaint.close()
    }
}

/**
 * Composable Modifier rendering real GPU Skia SKSL Liquid Glass with:
 *  - optical lens edge + specular upper-left light + chromatic edge dispersion
 *  - live mouse pointer glow (`spot`)
 *  - VSync-driven expanding water ripples (`ring0..ring2`) on press (0 recompositions during ripple!)
 *  - zero native Skia memory leaks (every RuntimeShaderBuilder, Shader, Paint deterministically closed)
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.liquidGlass(
    cornerRadius: Dp = 24.dp,
    tone: Color = Color(0xFF28606E),
    isDark: Boolean = true,
    alpha: Float = 0.62f,
    shine: Float = 0.78f,
    rimDp: Dp = 18.dp,
    enableRipple: Boolean = true,
    forcePanelMode: Boolean = false
): Modifier = composed {
    val backdrop = LocalLiquidGlassBackdrop.current
    val insideBackdrop = LocalInsideBackdropLayer.current
    val config = LocalLiquidGlassConfig.current
    val interaction = remember { LiquidGlassInteractionState() }
    DisposableEffect(interaction) { onDispose { interaction.close() } }
    val allowRipple = enableRipple && config.waterRipple && config.waterMode != "off"
    val rippleStrength = when (config.waterMode) {
        "soft" -> 0.58f
        "off" -> 0f
        else -> 1.0f
    }

    // Drive ripples strictly with VSync withFrameNanos ONLY while a ripple is alive (0 cost when idle!)
    LaunchedEffect(interaction.activeRippleCount > 0) {
        if (interaction.activeRippleCount <= 0) return@LaunchedEffect
        while (true) {
            var stillAlive = false
            withFrameNanos { nanos ->
                val nowSec = (nanos / 1_000_000_000.0).toFloat()
                stillAlive = interaction.pruneAndCheck(nowSec)
            }
            if (!stillAlive) break
        }
    }

    this
        .onGloballyPositioned { coords ->
            val pos = coords.positionInRoot()
            if (interaction.rootPos != pos) interaction.rootPos = pos
        }
        .onPointerEvent(PointerEventType.Move) { ev ->
            val p = ev.changes.firstOrNull()?.position
            if (p != null) {
                interaction.pointerPos = p
                interaction.hovered = true
            }
        }
        .onPointerEvent(PointerEventType.Enter) { interaction.hovered = true }
        .onPointerEvent(PointerEventType.Exit) { interaction.hovered = false }
        .onPointerEvent(PointerEventType.Press) { ev ->
            if (allowRipple) {
                val p = ev.changes.firstOrNull()?.position ?: Offset.Zero
                val nowSec = (System.nanoTime() / 1_000_000_000.0).toFloat()
                interaction.pushRipple(p.x, p.y, nowSec)
            }
        }
        .drawBehind {
            val w = size.width
            val h = size.height
            if (w < 2f || h < 2f) return@drawBehind
            val rad = min(cornerRadius.toPx(), min(w, h) * 0.5f)
            val px = density
            val nowSec = if (interaction.activeRippleCount > 0) interaction.rippleFrameTick else (System.nanoTime() / 1_000_000_000.0).toFloat()
            val rootPos = interaction.rootPos
            val pointerPos = interaction.pointerPos
            val hovered = interaction.hovered
            // Read captureRevision in draw phase so glass updates cleanly whenever backdrop refreshes
            val rev = backdrop?.captureRevision ?: 0
            if (rev < 0) return@drawBehind

            val useLiveRefract = !forcePanelMode && !insideBackdrop && config.enabled && config.refraction &&
                backdrop?.sharpShader != null && backdrop.softShader != null && LiquidGlassShader.refractEffect != null

            val maxDim = max(w, h)
            val s0 = interaction.slots[0]; val s1 = interaction.slots[1]; val s2 = interaction.slots[2]
            fun ringR(s: RippleSlot): Float {
                val age = (nowSec - s.startSec) / 0.78f
                return if (s.startSec >= 0f && age in 0f..1f) age * maxDim * 0.85f else 0f
            }
            fun ringAmp(s: RippleSlot): Float {
                val age = (nowSec - s.startSec) / 0.78f
                return if (s.startSec >= 0f && age in 0f..1f) (1f - age) * (1f - age) * 14f * px * rippleStrength else 0f
            }

            drawIntoCanvas { canvas ->
                val skCanvas = canvas.nativeCanvas
                val isStatic = !hovered && interaction.activeRippleCount == 0
                if (useLiveRefract) {
                    val iw = w.toInt().coerceAtLeast(2)
                    val ih = h.toInt().coerceAtLeast(2)
                    if (isStatic) {
                        val key = "R|$rev|$iw|$ih|${rootPos.x.toInt()}|${rootPos.y.toInt()}|${rad.toInt()}|${tone.value}|$isDark|$shine"
                        if (interaction.cachedStaticKey == key && interaction.cachedStaticImg != null) {
                            skCanvas.drawImage(interaction.cachedStaticImg!!, 0f, 0f)
                            return@drawIntoCanvas
                        }
                        val owner = LiquidGlassBackdropState.extractOwnerSurface(skCanvas)
                        val offSurf = owner?.let { s -> runCatching { s.makeSurface(iw, ih) }.getOrNull() }
                            ?: Surface.makeRasterN32Premul(iw, ih)
                        offSurf.use { surf ->
                            surf.canvas.clear(0)
                            val sharp = backdrop!!.sharpShader!!
                            val soft = backdrop.softShader!!
                            RuntimeShaderBuilder(LiquidGlassShader.refractEffect!!).use { b ->
                                b.child("sharp", sharp)
                                b.child("soft", soft)
                                b.uniform("mist", LiquidGlassBackdropState.DEFAULT_MIST)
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
                                b.uniform("spot", -999f, -999f)
                                b.uniform("glow", 0f)
                                b.uniform("ring0", 0f, 0f, 0f, 0f)
                                b.uniform("ring1", 0f, 0f, 0f, 0f)
                                b.uniform("ring2", 0f, 0f, 0f, 0f)
                                b.uniform("tide", 0f, 0f, 0f, 0f)
                                b.makeShader().use { shader ->
                                    interaction.drawPaint.shader = shader
                                    surf.canvas.drawRect(Rect.makeWH(w, h), interaction.drawPaint)
                                    interaction.drawPaint.shader = null
                                }
                            }
                            val snap = surf.makeImageSnapshot()
                            interaction.cachedStaticImg?.close()
                            interaction.cachedStaticImg = snap
                            interaction.cachedStaticKey = key
                            skCanvas.drawImage(snap, 0f, 0f)
                        }
                        return@drawIntoCanvas
                    }

                    val sharp = backdrop!!.sharpShader!!
                    val soft = backdrop.softShader!!
                    RuntimeShaderBuilder(LiquidGlassShader.refractEffect!!).use { b ->
                        b.child("sharp", sharp)
                        b.child("soft", soft)
                        b.uniform("mist", LiquidGlassBackdropState.DEFAULT_MIST)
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
                        b.uniform("ring0", s0.x, s0.y, ringR(s0), ringAmp(s0))
                        b.uniform("ring1", s1.x, s1.y, ringR(s1), ringAmp(s1))
                        b.uniform("ring2", s2.x, s2.y, ringR(s2), ringAmp(s2))
                        b.uniform("tide", 0f, 0f, 0f, 0f)
                        b.makeShader().use { shader ->
                            interaction.drawPaint.shader = shader
                            skCanvas.drawRect(Rect.makeWH(w, h), interaction.drawPaint)
                            interaction.drawPaint.shader = null
                        }
                    }
                } else if (LiquidGlassShader.panelEffect != null) {
                    val iw = w.toInt().coerceAtLeast(2)
                    val ih = h.toInt().coerceAtLeast(2)
                    if (isStatic) {
                        val key = "P|$iw|$ih|${rad.toInt()}|${tone.value}|$isDark|$alpha|$shine"
                        if (interaction.cachedStaticKey == key && interaction.cachedStaticImg != null) {
                            skCanvas.drawImage(interaction.cachedStaticImg!!, 0f, 0f)
                            return@drawIntoCanvas
                        }
                        val owner = LiquidGlassBackdropState.extractOwnerSurface(skCanvas)
                        val offSurf = owner?.let { s -> runCatching { s.makeSurface(iw, ih) }.getOrNull() }
                            ?: Surface.makeRasterN32Premul(iw, ih)
                        offSurf.use { surf ->
                            surf.canvas.clear(0)
                            RuntimeShaderBuilder(LiquidGlassShader.panelEffect!!).use { b ->
                                b.uniform("dim", w, h)
                                b.uniform("rad", rad)
                                b.uniform("rim", rimDp.toPx())
                                b.uniform("tone", tone.red, tone.green, tone.blue)
                                b.uniform("dark", if (isDark) 1f else 0f)
                                b.uniform("alpha", alpha)
                                b.uniform("shine", shine)
                                b.uniform("px", px)
                                b.uniform("spot", -999f, -999f)
                                b.uniform("glow", 0f)
                                b.uniform("ring0", 0f, 0f, 0f, 0f)
                                b.uniform("ring1", 0f, 0f, 0f, 0f)
                                b.uniform("ring2", 0f, 0f, 0f, 0f)
                                b.uniform("time", 0f)
                                b.makeShader().use { shader ->
                                    interaction.drawPaint.shader = shader
                                    surf.canvas.drawRect(Rect.makeWH(w, h), interaction.drawPaint)
                                    interaction.drawPaint.shader = null
                                }
                            }
                            val snap = surf.makeImageSnapshot()
                            interaction.cachedStaticImg?.close()
                            interaction.cachedStaticImg = snap
                            interaction.cachedStaticKey = key
                            skCanvas.drawImage(snap, 0f, 0f)
                        }
                        return@drawIntoCanvas
                    }
                    RuntimeShaderBuilder(LiquidGlassShader.panelEffect!!).use { b ->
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
                        b.uniform("ring0", s0.x, s0.y, ringR(s0), ringAmp(s0))
                        b.uniform("ring1", s1.x, s1.y, ringR(s1), ringAmp(s1))
                        b.uniform("ring2", s2.x, s2.y, ringR(s2), ringAmp(s2))
                        b.uniform("time", nowSec % 60f)
                        b.makeShader().use { shader ->
                            interaction.drawPaint.shader = shader
                            skCanvas.drawRect(Rect.makeWH(w, h), interaction.drawPaint)
                            interaction.drawPaint.shader = null
                        }
                    }
                }
            }
        }
}
