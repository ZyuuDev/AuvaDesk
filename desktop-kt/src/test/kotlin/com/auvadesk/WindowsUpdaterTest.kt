package com.auvadesk

import com.auvadesk.core.WindowsUpdater
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.security.MessageDigest
import java.util.HexFormat
import kotlin.test.*

class WindowsUpdaterTest {
    private val payload = "test installer".encodeToByteArray()
    private val version = "3.0.9"
    private val url = "https://github.com/ZyuuDev/AuvaDesk/releases/download/v$version/AuvaDesk-Setup-$version.exe"
    private val checksum = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(payload))

    @Test
    fun downloadsOnlyTheVerifiedSetupAndReusesIt() = runBlocking {
        inTempDir { temp ->
            var downloads = 0
            val updater = createUpdater(temp) { downloads++; payload }
            val update = assertNotNull(updater.check("3.0.2"))
            assertEquals(version, update.version)
            assertEquals(url, update.installerUrl)
            assertNull(updater.check("3.0.10"))
            val progress = mutableListOf<Int>()
            updater.download(update) { progress.add(it) }
            assertContentEquals(payload, temp.resolve("AuvaDesk-Setup.exe").readBytes())
            assertEquals(100, progress.last())
            updater.download(update) {}
            assertEquals(1, downloads)
        }
    }

    @Test
    fun rejectsTamperedSetupWithoutLeavingAnExecutable() = runBlocking {
        inTempDir { temp ->
            val updater = createUpdater(temp) { ByteArray(payload.size) { 42 } }
            val update = assertNotNull(updater.check("3.0.2"))
            assertFailsWith<IOException> { updater.download(update) {} }
            assertTrue(temp.listFiles().orEmpty().isEmpty())
        }
    }

    private fun createUpdater(temp: File, download: () -> ByteArray): WindowsUpdater {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            val reply = when (request.url.host) {
                "api.github.com" -> """
                    {"tag_name":"v$version","assets":[
                        {"name":"AuvaDesk-$version.exe","state":"uploaded",
                         "browser_download_url":"https://github.com/ZyuuDev/AuvaDesk/releases/download/v$version/AuvaDesk-$version.exe"},
                        {"name":"AuvaDesk-Setup-$version.exe","state":"uploaded",
                         "browser_download_url":"$url","size":${payload.size},"digest":"sha256:$checksum"}
                    ]}
                """.trimIndent().toResponseBody()
                "github.com" -> {
                    assertEquals(url, request.url.toString())
                    download().toResponseBody()
                }
                else -> error("Unexpected hosts cannot reach the network")
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("OK").body(reply).build()
        }.build()
        return WindowsUpdater(client, temp)
    }

    private suspend fun inTempDir(block: suspend (File) -> Unit) {
        val dir = Files.createTempDirectory("auvadesk-updater-test-").toFile()
        try {
            block(dir)
        } finally {
            check(dir.deleteRecursively())
        }
    }
}
