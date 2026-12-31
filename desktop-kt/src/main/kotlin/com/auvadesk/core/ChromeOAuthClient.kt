package com.auvadesk.core

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.FormBody
import okhttp3.OkHttpClient
import okhttp3.Request
import java.awt.Desktop
import java.io.File
import java.net.InetSocketAddress
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/**
 * RFC 8252 Native Desktop OAuth 2.0 + PKCE opening the user's Chrome/default browser.
 */
class ChromeOAuthClient(private val http: OkHttpClient) {
    @Serializable
    private data class StoredSession(
        val accessToken: String,
        val refreshToken: String? = null,
        val expiresAt: Long = 0L,
        val name: String? = null,
        val email: String? = null,
        val photoUrl: String? = null
    )

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val sessionFile = File(PublishConfigManager.getAppDataDir(), "google-oauth-kt.json")
    @Volatile private var session: StoredSession? = loadSession()
    @Volatile private var activeServer: HttpServer? = null
    @Volatile private var pendingFuture: CompletableFuture<String?>? = null

    private fun loadSession(): StoredSession? {
        return runCatching {
            if (!sessionFile.exists()) return null
            json.decodeFromString(StoredSession.serializer(), sessionFile.readText(Charsets.UTF_8))
        }.getOrNull()
    }

    private fun saveSession(s: StoredSession) {
        session = s
        sessionFile.parentFile?.mkdirs()
        sessionFile.writeText(json.encodeToString(StoredSession.serializer(), s), Charsets.UTF_8)
    }

    fun getAccountInfo(): AccountInfo {
        val cfgOk = PublishConfigManager.isOAuthConfigured()
        val s = session ?: return AccountInfo(signedIn = false, oauthConfigured = cfgOk)
        return AccountInfo(
            signedIn = true,
            name = s.name ?: "Akun Google",
            handle = s.email,
            photoUrl = s.photoUrl,
            authMode = "chrome_oauth",
            oauthConfigured = cfgOk
        )
    }

    fun signOut() {
        session = null
        runCatching { if (sessionFile.exists()) sessionFile.delete() }
    }

    fun cancelPending() {
        runCatching { pendingFuture?.complete(null) }
        pendingFuture = null
        runCatching { activeServer?.stop(0) }
        activeServer = null
    }

    suspend fun signInViaBrowser(): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        val cfg = PublishConfigManager.getConfig()
        if (!PublishConfigManager.isOAuthConfigured()) {
            return@withContext false to "OAuth Client ID belum dikonfigurasi di publish-config.local.json"
        }
        if (!Desktop.isDesktopSupported() || !Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
            return@withContext false to "Browser desktop tidak tersedia pada sistem ini"
        }
        cancelPending()
        val verifierBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val verifier = Base64.getUrlEncoder().withoutPadding().encodeToString(verifierBytes)
        val challenge = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val state = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(16).also { SecureRandom().nextBytes(it) })

        val codeFuture = CompletableFuture<String?>()
        pendingFuture = codeFuture
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val port = server.address.port
        val redirectUri = "http://127.0.0.1:$port/callback"

        server.createContext("/callback") { ex ->
            val query = ex.requestURI.rawQuery.orEmpty()
            val params = query.split("&").mapNotNull { kv ->
                val parts = kv.split("=", limit = 2)
                if (parts.size == 2) URLDecoder.decode(parts[0], "UTF-8") to URLDecoder.decode(parts[1], "UTF-8") else null
            }.toMap()
            val ok = params["state"] == state && !params["code"].isNullOrBlank()
            val html = if (ok) {
                "<html><body style='background:#0f0f12;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh'><div><h2>AuvaDesk Terhubung!</h2><p>Kamu bisa menutup tab ini dan kembali ke AuvaDesk.</p></div></body></html>"
            } else {
                "<html><body style='background:#0f0f12;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh'><div><h2>Login Dibatalkan</h2><p>Silakan coba lagi dari AuvaDesk.</p></div></body></html>"
            }
            val bytes = html.toByteArray(Charsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "text/html; charset=utf-8")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
            codeFuture.complete(if (ok) params["code"] else null)
        }
        server.start()
        activeServer = server

        try {
            val enc = { s: String -> URLEncoder.encode(s, "UTF-8") }
            val scope = "openid email profile https://www.googleapis.com/auth/youtube.readonly"
            val authUrl = "https://accounts.google.com/o/oauth2/v2/auth" +
                "?client_id=${enc(cfg.googleOAuthClientId)}" +
                "&redirect_uri=${enc(redirectUri)}" +
                "&response_type=code" +
                "&scope=${enc(scope)}" +
                "&code_challenge=${enc(challenge)}" +
                "&code_challenge_method=S256" +
                "&state=${enc(state)}" +
                "&access_type=offline&prompt=select_account"

            Desktop.getDesktop().browse(URI(authUrl))
            val code = runCatching { codeFuture.get(180, TimeUnit.SECONDS) }.getOrNull()
                ?: return@withContext false to "Login dibatalkan atau waktu habis"

            val form = FormBody.Builder()
                .add("code", code)
                .add("client_id", cfg.googleOAuthClientId)
                .apply { if (cfg.googleOAuthClientSecret.isNotBlank()) add("client_secret", cfg.googleOAuthClientSecret) }
                .add("redirect_uri", redirectUri)
                .add("grant_type", "authorization_code")
                .add("code_verifier", verifier)
                .build()
            val tokenReq = Request.Builder().url("https://oauth2.googleapis.com/token").post(form).build()
            http.newCall(tokenReq).execute().use { res ->
                if (!res.isSuccessful) return@withContext false to "Gagal menukar token Google (HTTP ${res.code})"
                val obj = json.parseToJsonElement(res.body?.string() ?: "{}").jsonObject
                val access = obj["access_token"]?.jsonPrimitive?.contentOrNull ?: return@withContext false to "Token akses Google kosong"
                val refresh = obj["refresh_token"]?.jsonPrimitive?.contentOrNull
                val expiresIn = obj["expires_in"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 3600L

                val profReq = Request.Builder()
                    .url("https://www.googleapis.com/oauth2/v3/userinfo")
                    .header("Authorization", "Bearer $access")
                    .get().build()
                var name: String? = null; var email: String? = null; var pic: String? = null
                http.newCall(profReq).execute().use { pr ->
                    if (pr.isSuccessful) {
                        val po = json.parseToJsonElement(pr.body?.string() ?: "{}").jsonObject
                        name = po["name"]?.jsonPrimitive?.contentOrNull
                        email = po["email"]?.jsonPrimitive?.contentOrNull
                        pic = po["picture"]?.jsonPrimitive?.contentOrNull
                    }
                }
                saveSession(StoredSession(access, refresh, System.currentTimeMillis() + expiresIn * 1000L, name, email, pic))
                true to "Berhasil masuk sebagai ${name ?: email ?: "Akun Google"}"
            }
        } catch (e: Exception) {
            false to (e.message ?: "Gagal login Google")
        } finally {
            cancelPending()
        }
    }
}
