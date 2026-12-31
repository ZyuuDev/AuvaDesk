package com.auvadesk.core

import kotlinx.serialization.json.Json
import java.io.File

object PublishConfigManager {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true; encodeDefaults = true }
    @Volatile private var cachedConfig: PublishConfig? = null
    @Volatile private var cachedDirKey: String? = null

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
        val dirKey = dataDir.absolutePath
        cachedConfig?.let { if (cachedDirKey == dirKey) return it }

        val local = readJsonSafe(File(dataDir, "publish-config.local.json"))
        val resDir = System.getProperty("compose.application.resources.dir")?.let { File(it) }
        val candidates = buildList {
            if (resDir != null) {
                add(File(resDir, "publish-config.local.json"))
                add(File(resDir, "publish-config.json"))
            }
            add(File("resources/publish-config.local.json"))
            add(File("../resources/publish-config.local.json"))
            add(File("resources/publish-config.json"))
            add(File("../resources/publish-config.json"))
        }
        val devLocal = candidates.firstNotNullOfOrNull { readJsonSafe(it) }

        fun pick(env: String?, a: String?, b: String?, fallback: String): String =
            env?.trim()?.takeIf { it.isNotEmpty() }
                ?: a?.trim()?.takeIf { it.isNotEmpty() }
                ?: b?.trim()?.takeIf { it.isNotEmpty() }
                ?: fallback

        val resolved = PublishConfig(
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
        cachedConfig = resolved
        cachedDirKey = dirKey
        return resolved
    }

    fun saveLocalOverride(cfg: PublishConfig) {
        val f = File(getAppDataDir(), "publish-config.local.json")
        f.parentFile?.mkdirs()
        f.writeText(json.encodeToString(PublishConfig.serializer(), cfg), Charsets.UTF_8)
        cachedConfig = null
    }

    fun isOAuthConfigured(): Boolean {
        val c = getConfig()
        return c.googleOAuthClientId.isNotBlank() && !c.googleOAuthClientId.contains("YOUR_")
    }
}
