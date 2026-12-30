package com.auvadesk.core

import com.sun.net.httpserver.HttpServer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.UUID

/**
 * Local/LAN Dengar Bersama (Live Listening Room) HTTP server + client:
 * Host creates an instant 8-char room code, friends join over LAN, chat live, request songs, and vote-skip.
 */
class LiveRoomManager(private val http: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    @Volatile private var server: HttpServer? = null
    @Volatile var state: LiveRoomState = LiveRoomState()
        private set
    var onStateUpdated: ((LiveRoomState) -> Unit)? = null
    var onHostShouldSkip: (() -> Unit)? = null

    private fun localLanIp(): String {
        return runCatching {
            NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { it.inetAddresses.toList() }
                .firstOrNull { it is Inet4Address && !it.isLoopbackAddress }
                ?.hostAddress ?: "127.0.0.1"
        }.getOrDefault("127.0.0.1")
    }

    fun startHostRoom(roomName: String, username: String, currentSong: Song?, isPlaying: Boolean, posSec: Double): LiveRoomState {
        stopRoom()
        val code = UUID.randomUUID().toString().replace("-", "").take(8).uppercase()
        val srv = HttpServer.create(InetSocketAddress("0.0.0.0", 0), 0)
        val port = srv.address.port
        val hostUrl = "http://${localLanIp()}:$port"

        state = LiveRoomState(
            active = true,
            isHost = true,
            roomCode = code,
            roomName = roomName.trim().ifEmpty { "Ruang Dengar Bersama" },
            hostUrl = hostUrl,
            username = username.trim().ifEmpty { "Host" },
            members = listOf(username.trim().ifEmpty { "Host" }),
            currentSong = currentSong,
            isPlaying = isPlaying,
            positionSec = posSec,
            messages = listOf(
                LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "Ruang $code dibuka di $hostUrl", isSystem = true)
            )
        )

        srv.createContext("/state") { ex ->
            val bytes = json.encodeToString(state).toByteArray(Charsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json; charset=utf-8")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        srv.createContext("/chat") { ex ->
            val body = ex.requestBody.bufferedReader().readText()
            runCatching {
                val msg = json.decodeFromString(LiveRoomMessage.serializer(), body)
                appendMessage(msg)
            }
            val ok = "{\"ok\":true}".toByteArray()
            ex.sendResponseHeaders(200, ok.size.toLong())
            ex.responseBody.use { it.write(ok) }
        }
        srv.createContext("/request") { ex ->
            val body = ex.requestBody.bufferedReader().readText()
            runCatching {
                val req = json.decodeFromString(LiveSongRequest.serializer(), body)
                state = state.copy(requests = state.requests + req)
                onStateUpdated?.invoke(state)
            }
            val ok = "{\"ok\":true}".toByteArray()
            ex.sendResponseHeaders(200, ok.size.toLong())
            ex.responseBody.use { it.write(ok) }
        }
        srv.createContext("/vote-skip") { ex ->
            val voter = ex.requestBody.bufferedReader().readText().trim().ifEmpty { "Tamu" }
            voteSkip(voter)
            val ok = "{\"ok\":true}".toByteArray()
            ex.sendResponseHeaders(200, ok.size.toLong())
            ex.responseBody.use { it.write(ok) }
        }
        srv.start()
        server = srv
        onStateUpdated?.invoke(state)
        return state
    }

    fun joinRoom(hostUrlRaw: String, username: String): Result<LiveRoomState> = runCatching {
        val base = hostUrlRaw.trim().trimEnd('/')
        val req = Request.Builder().url("$base/state").get().build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) error("Ruang tidak ditemukan (HTTP ${res.code})")
            val remote = json.decodeFromString(LiveRoomState.serializer(), res.body?.string() ?: error("Kosong"))
            state = remote.copy(
                active = true,
                isHost = false,
                hostUrl = base,
                username = username.trim().ifEmpty { "Tamu" },
                members = (remote.members + username.trim().ifEmpty { "Tamu" }).distinct()
            )
            onStateUpdated?.invoke(state)
            state
        }
    }

    fun syncPlayback(song: Song?, isPlaying: Boolean, posSec: Double) {
        if (!state.active || !state.isHost) return
        val resetVotes = song?.id != state.currentSong?.id
        state = state.copy(
            currentSong = song,
            isPlaying = isPlaying,
            positionSec = posSec,
            skipVotes = if (resetVotes) emptySet() else state.skipVotes
        )
        onStateUpdated?.invoke(state)
    }

    fun sendChat(text: String) {
        val clean = text.trim()
        if (!state.active || clean.isEmpty()) return
        val msg = LiveRoomMessage(UUID.randomUUID().toString(), state.username, clean)
        if (state.isHost) {
            appendMessage(msg)
        } else {
            appendMessage(msg)
            runCatching {
                val req = Request.Builder()
                    .url("${state.hostUrl}/chat")
                    .post(json.encodeToString(msg).toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().close()
            }
        }
    }

    fun requestSong(song: Song) {
        if (!state.active) return
        val reqObj = LiveSongRequest(UUID.randomUUID().toString(), state.username, song)
        state = state.copy(requests = state.requests + reqObj)
        appendMessage(LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "${state.username} meminta ${song.title}", isSystem = true))
        if (!state.isHost) {
            runCatching {
                val req = Request.Builder()
                    .url("${state.hostUrl}/request")
                    .post(json.encodeToString(reqObj).toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().close()
            }
        }
    }

    fun resolveRequest(requestId: String, accept: Boolean) {
        state = state.copy(requests = state.requests.map {
            if (it.id == requestId) it.copy(status = if (accept) "accepted" else "rejected") else it
        })
        onStateUpdated?.invoke(state)
    }

    fun voteSkip(voter: String = state.username) {
        if (!state.active) return
        val nextVotes = state.skipVotes + voter
        state = state.copy(skipVotes = nextVotes)
        val needed = (state.members.size / 2) + 1
        if (nextVotes.size >= needed) {
            state = state.copy(skipVotes = emptySet())
            appendMessage(LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "Vote lewati lagu tercapai!", isSystem = true))
            onHostShouldSkip?.invoke()
        } else {
            onStateUpdated?.invoke(state)
        }
    }

    private fun appendMessage(msg: LiveRoomMessage) {
        state = state.copy(messages = (state.messages + msg).takeLast(120))
        onStateUpdated?.invoke(state)
    }

    fun stopRoom() {
        runCatching { server?.stop(0) }
        server = null
        state = LiveRoomState()
        onStateUpdated?.invoke(state)
    }
}
