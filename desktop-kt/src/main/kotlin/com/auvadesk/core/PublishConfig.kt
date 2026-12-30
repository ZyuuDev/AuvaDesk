package com.auvadesk.core

import kotlinx.serialization.json.Json
import java.io.File

object PublishConfigManager {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true; encodeDefaults = true }

    fun getAppDataDir(): File {
        val override = System.getProperty("auvadesk.dataDir")?.takeIf { it.isNotBlank() }
            ?: System.getenv("AUVADESK_DATA_DIR")?.takeIf { it.isNotBlank() }
        if (override != null) {
            return File(override).apply { mkdirs() }
        }
        val appData = System.getenv("APPDATA")
        val base = if (!appData.isNullOrBlank()) File(appData, "auvadesk")
        else File(System.getProperty("user.home"), ".auvadesk")
        base.mkdirs()
        return base
    }

    private fun readJsonSafe(file: File): PublishConfig? {
        return try {
            if (!file.exists()) return null
            val text = file.readText(Charsets.UTF_8).removePrefix("\uFEFF")
            json.decodeFromString(PublishConfig.serializer(), text)
        } catch (_: Exception) {
            null
        }
    }

    fun getConfig(): PublishConfig {
        val dataDir = getAppDataDir()
        val local = readJsonSafe(File(dataDir, "publish-config.local.json"))
        val candidates = listOf(
            File("resources/publish-config.local.json"),
            File("../resources/publish-config.local.json"),
            File("resources/publish-config.json"),
            File("../resources/publish-config.json")
        )
        val devLocal = candidates.firstNotNullOfOrNull { readJsonSafe(it) }

        fun pick(env: String?, a: String?, b: String?, fallback: String): String =
            env?.trim()?.takeIf { it.isNotEmpty() }
                ?: a?.trim()?.takeIf { it.isNotEmpty() }
                ?: b?.trim()?.takeIf { it.isNotEmpty() }
                ?: fallback

        return PublishConfig(
            googleOAuthClientId = pick(
                System.getenv("AUVA_GOOGLE_CLIENT_ID"),
                local?.googleOAuthClientId,
                devLocal?.googleOAuthClientId,
                ""
            ),
            googleOAuthClientSecret = pick(
                System.getenv("AUVA_GOOGLE_CLIENT_SECRET"),
                local?.googleOAuthClientSecret,
                devLocal?.googleOAuthClientSecret,
                ""
            ),
            githubOwner = pick(
                System.getenv("AUVA_GITHUB_OWNER"),
                local?.githubOwner,
                devLocal?.githubOwner,
                "ZyuuDev"
            ),
            githubRepo = pick(
                System.getenv("AUVA_GITHUB_REPO"),
                local?.githubRepo,
                devLocal?.githubRepo,
                "AuvaDesk"
            )
        )
    }

    fun saveLocalOverride(cfg: PublishConfig) {
        val f = File(getAppDataDir(), "publish-config.local.json")
        f.parentFile?.mkdirs()
        f.writeText(json.encodeToString(PublishConfig.serializer(), cfg), Charsets.UTF_8)
    }

    fun isOAuthConfigured(): Boolean {
        val c = getConfig()
        return c.googleOAuthClientId.isNotBlank() && !c.googleOAuthClientId.contains("YOUR_")
    }
}
