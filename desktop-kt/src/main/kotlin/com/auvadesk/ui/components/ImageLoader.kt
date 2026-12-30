package com.auvadesk.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.ContentScale
import com.auvadesk.ui.theme.extractCoverColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.jetbrains.skia.Image as SkiaImage
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Fast async Skia ImageBitmap cache supporting HTTPS album covers & local cover files.
 */
object AuvaImageCache {
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private val memCache = ConcurrentHashMap<String, ImageBitmap>()
    private val colorCache = ConcurrentHashMap<String, Pair<Color, Color>>()

    fun peek(url: String?): ImageBitmap? = url?.let { memCache[it] }
    fun peekColors(url: String?): Pair<Color, Color>? = url?.let { colorCache[it] }

    suspend fun load(url: String?): ImageBitmap? {
        if (url.isNullOrBlank()) return null
        memCache[url]?.let { return it }
        return withContext(Dispatchers.IO) {
            runCatching {
                val bytes = if (url.startsWith("http://") || url.startsWith("https://")) {
                    val req = Request.Builder().url(url).header("User-Agent", "Mozilla/5.0").get().build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) return@withContext null
                        res.body?.bytes() ?: return@withContext null
                    }
                } else {
                    val f = File(url)
                    if (!f.exists()) return@withContext null
                    f.readBytes()
                }
                val bmp = SkiaImage.makeFromEncoded(bytes).toComposeImageBitmap()
                if (memCache.size > 260) {
                    val iter = memCache.keys.iterator()
                    repeat(60) { if (iter.hasNext()) { iter.next(); iter.remove() } }
                }
                memCache[url] = bmp
                colorCache[url] = extractCoverColors(bmp)
                bmp
            }.getOrNull()
        }
    }
}

@Composable
fun rememberRemoteImage(url: String?, onColorsExtracted: ((Color, Color) -> Unit)? = null): ImageBitmap? {
    var bmp by remember(url) { mutableStateOf(AuvaImageCache.peek(url)) }
    LaunchedEffect(url) {
        if (url.isNullOrBlank()) {
            bmp = null
            return@LaunchedEffect
        }
        val loaded = AuvaImageCache.load(url)
        bmp = loaded
        if (loaded != null && onColorsExtracted != null) {
            val cols = AuvaImageCache.peekColors(url) ?: extractCoverColors(loaded)
            onColorsExtracted(cols.first, cols.second)
        }
    }
    return bmp
}

@Composable
fun CoverArtImage(
    url: String?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    fallbackTint: Color = Color(0xFF193035),
    onColorsExtracted: ((Color, Color) -> Unit)? = null
) {
    val bmp = rememberRemoteImage(url, onColorsExtracted)
    if (bmp != null) {
        Image(
            bitmap = bmp,
            contentDescription = contentDescription,
            contentScale = contentScale,
            modifier = modifier
        )
    } else {
        Box(
            modifier = modifier.background(
                Brush.linearGradient(listOf(fallbackTint, fallbackTint.copy(alpha = 0.55f), Color(0xFF0A1418)))
            )
        ) {
            Canvas(Modifier.fillMaxSize()) {
                val r = size.minDimension * 0.20f
                drawCircle(Color.White.copy(alpha = 0.14f), r, Offset(size.width * 0.5f, size.height * 0.5f))
                drawCircle(Color.White.copy(alpha = 0.24f), r * 0.45f, Offset(size.width * 0.5f, size.height * 0.5f))
            }
        }
    }
}

/**
 * Custom AuvaDesk Brand Mark (clean 4-bar arched acoustic emblem, matching top-left logo geometry).
 */
@Composable
fun AuvaBrandLogo(color: Color = Color.White, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cx = w * 0.5f
        val r = w * 0.42f
        // Arch dome
        drawArc(
            color = color,
            startAngle = 180f,
            sweepAngle = 180f,
            useCenter = false,
            topLeft = Offset(cx - r, h * 0.16f),
            size = androidx.compose.ui.geometry.Size(r * 2f, r * 2f),
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = w * 0.11f, cap = StrokeCap.Round)
        )
        // Acoustic bars inside arch
        val barW = w * 0.10f
        val xs = listOf(cx - r * 0.58f, cx - r * 0.20f, cx + r * 0.20f, cx + r * 0.58f)
        val hs = listOf(h * 0.34f, h * 0.46f, h * 0.40f, h * 0.30f)
        xs.forEachIndexed { idx, x ->
            drawLine(
                color = color,
                start = Offset(x, h * 0.84f),
                end = Offset(x, h * 0.84f - hs[idx]),
                strokeWidth = barW,
                cap = StrokeCap.Round
            )
        }
    }
}
