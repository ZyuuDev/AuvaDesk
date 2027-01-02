package com.auvadesk.core

import com.sun.jna.platform.win32.Advapi32Util
import com.sun.jna.platform.win32.WinReg
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.HexFormat

internal data class WindowsUpdate(val version: String, val installerUrl: String, val size: Long, val sha256: String)

internal class WindowsUpdater(http: OkHttpClient, private val directory: File) {
    private companion object {
        const val REPO = "ZyuuDev/AuvaDesk"
        const val API = "https://api.github.com/repos/$REPO/releases/latest"
        val allowedHosts = setOf("api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
        val versionPattern = Regex("[0-9]+[.][0-9]+[.][0-9]+")
        val digestPattern = Regex("sha256:[0-9a-f]{64}")
        val hex = HexFormat.of()
    }

    private val client = http.newBuilder()
        .followSslRedirects(false)
        .addNetworkInterceptor { chain ->
            val url = chain.request().url
            if (!url.isHttps || url.host !in allowedHosts) throw IOException("Alamat unduhan pembaruan tidak valid.")
            chain.proceed(chain.request())
        }
        .build()
    private val stagedInstaller get() = directory.resolve("AuvaDesk-Setup.exe")

    suspend fun check(currentVersion: String): WindowsUpdate? = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(API)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "AuvaDesk/$currentVersion")
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("Gagal memeriksa pembaruan (HTTP ${response.code}).")
            val release = Json.parseToJsonElement(response.body?.string().orEmpty()).jsonObject
            if (release["draft"]?.jsonPrimitive?.booleanOrNull == true ||
                release["prerelease"]?.jsonPrimitive?.booleanOrNull == true) return@withContext null
            val version = release["tag_name"]?.jsonPrimitive?.contentOrNull?.removePrefix("v")
                ?: throw IOException("Versi rilis tidak tersedia.")
            if (compareVersions(version, currentVersion) <= 0) return@withContext null
            val filename = "AuvaDesk-Setup-$version.exe"
            val url = "https://github.com/$REPO/releases/download/v$version/$filename"
            val asset = release["assets"]?.jsonArray?.map { it.jsonObject }?.singleOrNull {
                it["name"]?.jsonPrimitive?.contentOrNull == filename &&
                    it["state"]?.jsonPrimitive?.contentOrNull == "uploaded" &&
                    it["browser_download_url"]?.jsonPrimitive?.contentOrNull == url
            } ?: throw IOException("Installer AuvaDesk v$version belum tersedia.")
            val size = asset["size"]?.jsonPrimitive?.longOrNull?.takeIf { it > 0 }
                ?: throw IOException("Ukuran installer tidak tersedia.")
            val digest = asset["digest"]?.jsonPrimitive?.contentOrNull?.takeIf(digestPattern::matches)
                ?: throw IOException("Checksum installer tidak tersedia.")
            WindowsUpdate(version, url, size, digest.removePrefix("sha256:"))
        }
    }

    suspend fun download(update: WindowsUpdate, onProgress: suspend (Int) -> Unit) = withContext(Dispatchers.IO) {
        if (matches(stagedInstaller, update)) {
            onProgress(100)
            return@withContext
        }

        Files.createDirectories(directory.toPath())
        val partial = Files.createTempFile(directory.toPath(), "setup-", ".part")
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            val request = Request.Builder().url(update.installerUrl).build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) throw IOException("Gagal mengunduh installer (HTTP ${response.code}).")
                val body = response.body ?: throw IOException("Installer tidak tersedia.")
                if (body.contentLength() >= 0 && body.contentLength() != update.size) {
                    throw IOException("Ukuran installer tidak cocok.")
                }
                var received = 0L
                var lastProgress = -1
                body.byteStream().use { input ->
                    Files.newOutputStream(partial).buffered().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            ensureActive()
                            val count = input.read(buffer)
                            if (count < 0) break
                            received += count
                            if (received > update.size) throw IOException("Ukuran installer tidak cocok.")
                            output.write(buffer, 0, count)
                            digest.update(buffer, 0, count)
                            val progress = (received.toDouble() / update.size * 100).toInt().coerceAtMost(99)
                            if (progress != lastProgress) {
                                onProgress(progress)
                                lastProgress = progress
                            }
                        }
                    }
                }
                if (received != update.size || hex.formatHex(digest.digest()) != update.sha256) {
                    throw IOException("Checksum atau ukuran installer tidak cocok.")
                }
            }
            ensureActive()
            try {
                Files.move(partial, stagedInstaller.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(partial, stagedInstaller.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
            onProgress(100)
        } finally {
            Files.deleteIfExists(partial)
        }
    }

    suspend fun startInstaller(update: WindowsUpdate) = withContext(Dispatchers.IO) {
        if (!matches(stagedInstaller, update)) throw IOException("Installer berubah. Unduh ulang pembaruan.")
        ensureActive()
        val process = ProcessHandle.current()
        val exe = process.info().command().orElse(null)
        val launcher = process.parent().orElse(null)?.takeIf {
            exe != null && it.info().command().orElse("").equals(exe, ignoreCase = true)
        } ?: process
        val args = mutableListOf(stagedInstaller.absolutePath, "--auvadesk-pid=${launcher.pid()}")
        if (isNsisInstallation(process)) args.addAll(listOf("--updated", "--force-run"))
        ProcessBuilder(args).directory(directory).start()
        Unit
    }

    private fun isNsisInstallation(process: ProcessHandle): Boolean = runCatching {
        val location = Advapi32Util.registryGetStringValue(
            WinReg.HKEY_CURRENT_USER, "Software\\AuvaDesk", "InstallLocation"
        )
        val current = process.info().command().orElse(null) ?: return@runCatching false
        File(location, "AuvaDesk.exe").canonicalPath.equals(File(current).canonicalPath, ignoreCase = true)
    }.getOrDefault(false)

    private fun matches(file: File, update: WindowsUpdate): Boolean {
        if (!file.isFile || file.length() != update.size) return false
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return hex.formatHex(digest.digest()) == update.sha256
    }

    private fun compareVersions(candidate: String, current: String): Int {
        if (!versionPattern.matches(candidate) || !versionPattern.matches(current)) {
            throw IOException("Format versi pembaruan tidak dikenal.")
        }
        val newParts = candidate.split('.')
        val currentParts = current.split('.')
        for (index in newParts.indices) {
            val left = newParts[index].toIntOrNull() ?: throw IOException("Format versi pembaruan tidak dikenal.")
            val right = currentParts[index].toIntOrNull() ?: throw IOException("Format versi aplikasi tidak dikenal.")
            val order = left.compareTo(right)
            if (order != 0) return order
        }
        return 0
    }
}
