package com.auvadesk

import com.auvadesk.core.AudioEngine
import com.auvadesk.core.YouTubeMusicClient
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PlaybackQualityTest {
    @Test
    fun originalBypassesPeakLimiter() {
        listOf(-1.0, -0.95, -0.4, 0.0, 0.4, 0.95, 1.0).forEach {
            assertEquals(it, AudioEngine.limitPlaybackPeak(it, true))
        }
    }

    @Test
    fun regularPlaybackLimitsOnlyPeaksNearFullScale() {
        assertEquals(0.85, AudioEngine.limitPlaybackPeak(0.85, false))
        assertTrue(AudioEngine.limitPlaybackPeak(1.0, false) in 0.9..<1.0)
        assertTrue(AudioEngine.limitPlaybackPeak(-1.5, false) in -1.0..-0.9)
    }

    @Test
    fun highQualityLooksAcrossProfilesAndRetainsFallback() {
        runBlocking { assertTrue(checkStreamQualitySelection()) }
    }

    private suspend fun checkStreamQualitySelection(): Boolean {
        var playerRequests = 0
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            val response = if (request.url.encodedPath.endsWith("/visitor_id")) {
                """{"responseContext":{"visitorData":"offline"}}"""
            } else {
                check(request.url.encodedPath.endsWith("/player"))
                playerRequests++
                val body = Buffer().also { request.body!!.writeTo(it) }.readUtf8()
                val audio = when {
                    request.header("X-YouTube-Client-Name") == "93" -> """
                        {"mimeType":"audio/mp4","url":"https://example.invalid/aac","averageBitrate":129000}
                    """
                    request.header("X-YouTube-Client-Name") == "5" && "upgrade" in body -> """
                        {"mimeType":"audio/webm","url":"https://example.invalid/opus","averageBitrate":256000},
                        {"mimeType":"audio/mp4" ,"averageBitrate":360000},
                        {"mimeType":"audio/unsupported","url":"https://example.invalid/unsupported","averageBitrate":450000}
                    """
                    else -> ""
                }
                """{"playabilityStatus":{"status":"OK"},"streamingData":{"adaptiveFormats":[$audio]}}"""
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200)
                .message("OK").body(response.toResponseBody()).build()
        }.build()
        val ytm = YouTubeMusicClient(http)
        try {
            val clear = ytm.resolveAudioStream("upgrade", "clear")
            val clearRequests = playerRequests
            val high = ytm.resolveAudioStream("upgrade", "hifi")
            val highRequests = playerRequests
            val cachedHigh = ytm.resolveAudioStream("upgrade", "hifi")
            val reusedHigh = playerRequests == highRequests && cachedHigh == high
            val fallback = ytm.resolveAudioStream("fallback", "hifi")
            return clearRequests == 1 && clear.bitrateBps == 129_000 && high.bitrateBps == 256_000 &&
                high.mimeType == "audio/webm" && reusedHigh && fallback.bitrateBps == 129_000
        } finally {
            ytm.shutdown()
        }
    }
}
