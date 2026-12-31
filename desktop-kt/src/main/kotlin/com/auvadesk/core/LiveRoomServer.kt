package com.auvadesk.core

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.*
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
 * Thread-safe Local/LAN Dengar Bersama (Live Listening Room) HTTP server + polling guest client:
 * Host creates an instant 8-char room code, registers guests via /join, broadcasts state & playback,
 * handles live chat, song requests, and vote-skip. Guests poll every 1s on Dispatchers.IO so tracks,
 * play/pause, position, chats, requests, and vote-skip stay synchronized in real time!
 */
class LiveRoomManager(private val http: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val lock = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile private var server: HttpServer? = null
    @Volatile private var guestPollJob: Job? = null
    @Volatile var state: LiveRoomState = LiveRoomState()
        private set

    var onStateUpdated: ((LiveRoomState) -> Unit)? = null
    var onHostShouldSkip: (() -> Unit)? = null
    var onGuestRemotePlayback: ((song: Song?, isPlaying: Boolean, positionSec: Double) -> Unit)? = null

    private fun readLimitedBody(stream: java.io.InputStream, maxBytes: Int = 65_536): String {
        val buf = ByteArray(maxBytes)
        var total = 0
        while (total < maxBytes) {
            val r = stream.read(buf, total, maxBytes - total)
            if (r <= 0) break
            total += r
        }
        return String(buf, 0, total, Charsets.UTF_8)
    }

    private fun localLanIp(): String {
        return runCatching {
            val virtualHints = listOf("wsl", "docker", "vethernet", "hyper-v", "virtual", "vmware", "vbox", "tailscale", "zerotier", "loopback")
            val candidates = NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback && !it.isVirtual }
                .flatMap { ni ->
                    val name = "${ni.name} ${ni.displayName}".lowercase()
                    val isVirtual = virtualHints.any { name.contains(it) }
                    ni.inetAddresses.toList()
                        .filterIsInstance<Inet4Address>()
                        .filter { !it.isLoopbackAddress && !it.isLinkLocalAddress }
                        .map { addr -> Triple(addr.hostAddress, isVirtual, addr.hostAddress.startsWith("192.168.")) }
                }
            candidates.sortedWith(
                compareBy<Triple<String, Boolean, Boolean>> { it.second }
                    .thenByDescending { it.third }
            ).firstOrNull()?.first ?: "127.0.0.1"
        }.getOrDefault("127.0.0.1")
    }

    private fun updateState(transform: (LiveRoomState) -> LiveRoomState): LiveRoomState {
        val next = synchronized(lock) {
            val updated = transform(state)
            state = updated
            updated
        }
        onStateUpdated?.invoke(next)
        return next
    }

    fun startHostRoom(roomName: String, username: String, currentSong: Song?, isPlaying: Boolean, posSec: Double): LiveRoomState {
        stopRoom()
        val code = UUID.randomUUID().toString().replace("-", "").take(8).uppercase()
        val srv = HttpServer.create(InetSocketAddress("0.0.0.0", 0), 0)
        val port = srv.address.port
        val hostUrl = "http://${localLanIp()}:$port"
        val hostUser = username.trim().ifEmpty { "Host" }

        val initial = updateState {
            LiveRoomState(
                active = true,
                isHost = true,
                roomCode = code,
                roomName = roomName.trim().ifEmpty { "Ruang Dengar Bersama" },
                hostUrl = hostUrl,
                username = hostUser,
                members = listOf(hostUser),
                currentSong = currentSong,
                isPlaying = isPlaying,
                positionSec = posSec,
                messages = listOf(
                    LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "Ruang $code dibuka di $hostUrl", isSystem = true)
                )
            )
        }

        srv.createContext("/state") { ex ->
            val snapshot = synchronized(lock) { state }
            val bytes = json.encodeToString(snapshot).toByteArray(Charsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json; charset=utf-8")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        srv.createContext("/join") { ex ->
            val guest = readLimitedBody(ex.requestBody).trim().ifEmpty { "Tamu" }.take(40)
            updateState { st ->
                val members = (st.members + guest).distinct()
                val msgs = if (guest !in st.members) {
                    (st.messages + LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "$guest bergabung ke ruang", isSystem = true)).takeLast(120)
                } else st.messages
                st.copy(members = members, messages = msgs)
            }
            val bytes = json.encodeToString(synchronized(lock) { state }).toByteArray(Charsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "application/json; charset=utf-8")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        srv.createContext("/chat") { ex ->
            val body = readLimitedBody(ex.requestBody)
            val parsed = runCatching { json.decodeFromString(LiveRoomMessage.serializer(), body) }.getOrNull()
            if (parsed != null && parsed.text.isNotBlank()) {
                appendMessage(parsed)
                val ok = "{\"ok\":true}".toByteArray()
                ex.sendResponseHeaders(200, ok.size.toLong())
                ex.responseBody.use { it.write(ok) }
            } else {
                val err = "{\"ok\":false}".toByteArray()
                ex.sendResponseHeaders(400, err.size.toLong())
                ex.responseBody.use { it.write(err) }
            }
        }
        srv.createContext("/request") { ex ->
            val body = readLimitedBody(ex.requestBody)
            val req = runCatching { json.decodeFromString(LiveSongRequest.serializer(), body) }.getOrNull()
            if (req != null) {
                updateState { st ->
                    st.copy(
                        requests = st.requests + req,
                        messages = (st.messages + LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "${req.requester} meminta ${req.song.title}", isSystem = true)).takeLast(120)
                    )
                }
                val ok = "{\"ok\":true}".toByteArray()
                ex.sendResponseHeaders(200, ok.size.toLong())
                ex.responseBody.use { it.write(ok) }
            } else {
                val err = "{\"ok\":false}".toByteArray()
                ex.sendResponseHeaders(400, err.size.toLong())
                ex.responseBody.use { it.write(err) }
            }
        }
        srv.createContext("/vote-skip") { ex ->
            val voter = readLimitedBody(ex.requestBody).trim().ifEmpty { "Tamu" }.take(40)
            voteSkip(voter)
            val ok = "{\"ok\":true}".toByteArray()
            ex.sendResponseHeaders(200, ok.size.toLong())
            ex.responseBody.use { it.write(ok) }
        }
        srv.start()
        server = srv
        return initial
    }

    suspend fun joinRoom(hostUrlRaw: String, username: String): Result<LiveRoomState> = withContext(Dispatchers.IO) {
        runCatching {
            val cleaned = hostUrlRaw.trim().trimEnd('/')
            if (cleaned.isEmpty()) error("Alamat ruang tidak boleh kosong")
            val base = if (cleaned.startsWith("http://", true) || cleaned.startsWith("https://", true)) cleaned else "http://$cleaned"
            val guestName = username.trim().ifEmpty { "Tamu" }

            // Register guest via POST /join (falls back to GET /state if older host)
            val remote = runCatching {
                val joinReq = Request.Builder()
                    .url("$base/join")
                    .post(guestName.toRequestBody("text/plain; charset=utf-8".toMediaType()))
                    .build()
                http.newCall(joinReq).execute().use { res ->
                    if (!res.isSuccessful) error("HTTP ${res.code}")
                    json.decodeFromString(LiveRoomState.serializer(), res.body?.string() ?: error("Kosong"))
                }
            }.getOrElse {
                val req = Request.Builder().url("$base/state").get().build()
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Ruang tidak ditemukan (HTTP ${res.code})")
                    json.decodeFromString(LiveRoomState.serializer(), res.body?.string() ?: error("Kosong"))
                }
            }

            stopRoom()
            val joined = updateState {
                remote.copy(
                    active = true,
                    isHost = false,
                    hostUrl = base,
                    username = guestName,
                    members = (remote.members + guestName).distinct()
                )
            }
            onGuestRemotePlayback?.invoke(joined.currentSong, joined.isPlaying, joined.positionSec)
            startGuestSyncLoop(base, guestName)
            joined
        }
    }

    private fun startGuestSyncLoop(base: String, guestName: String) {
        guestPollJob?.cancel()
        guestPollJob = scope.launch {
            while (isActive) {
                delay(1200L)
                val cur = synchronized(lock) { state }
                if (!cur.active || cur.isHost) break
                runCatching {
                    val req = Request.Builder().url("$base/state").get().build()
                    http.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) return@use
                        val remote = json.decodeFromString(LiveRoomState.serializer(), res.body?.string() ?: return@use)
                        val prevSongId = cur.currentSong?.id
                        val prevPlaying = cur.isPlaying
                        val next = updateState {
                            remote.copy(
                                active = true,
                                isHost = false,
                                hostUrl = base,
                                username = guestName,
                                members = (remote.members + guestName).distinct()
                            )
                        }
                        if (remote.currentSong?.id != prevSongId || remote.isPlaying != prevPlaying ||
                            kotlin.math.abs(remote.positionSec - cur.positionSec) > 3.5
                        ) {
                            onGuestRemotePlayback?.invoke(next.currentSong, next.isPlaying, next.positionSec)
                        }
                    }
                }
            }
        }
    }

    /**
     * Updates host playback position without triggering high-frequency UI recompositions when only position ticks.
     */
    fun syncPlayback(song: Song?, isPlaying: Boolean, posSec: Double) {
        var shouldEmit = false
        val next = synchronized(lock) {
            if (!state.active || !state.isHost) return
            val songChanged = song?.id != state.currentSong?.id
            val playChanged = isPlaying != state.isPlaying
            shouldEmit = songChanged || playChanged
            val updated = state.copy(
                currentSong = song,
                isPlaying = isPlaying,
                positionSec = posSec,
                skipVotes = if (songChanged) emptySet() else state.skipVotes
            )
            state = updated
            updated
        }
        if (shouldEmit) onStateUpdated?.invoke(next)
    }

    fun sendChat(text: String) {
        val clean = text.trim()
        val snap = synchronized(lock) { state }
        if (!snap.active || clean.isEmpty()) return
        val msg = LiveRoomMessage(UUID.randomUUID().toString(), snap.username, clean)
        if (snap.isHost) {
            appendMessage(msg)
        } else {
            appendMessage(msg)
            scope.launch {
                runCatching {
                    val req = Request.Builder()
                        .url("${snap.hostUrl}/chat")
                        .post(json.encodeToString(msg).toRequestBody(jsonMedia))
                        .build()
                    http.newCall(req).execute().close()
                }
            }
        }
    }

    fun requestSong(song: Song) {
        val snap = synchronized(lock) { state }
        if (!snap.active) return
        val reqObj = LiveSongRequest(UUID.randomUUID().toString(), snap.username, song)
        if (snap.isHost) {
            updateState { st ->
                st.copy(
                    requests = st.requests + reqObj,
                    messages = (st.messages + LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "${st.username} meminta ${song.title}", isSystem = true)).takeLast(120)
                )
            }
        } else {
            scope.launch {
                runCatching {
                    val req = Request.Builder()
                        .url("${snap.hostUrl}/request")
                        .post(json.encodeToString(reqObj).toRequestBody(jsonMedia))
                        .build()
                    http.newCall(req).execute().close()
                }
            }
        }
    }

    fun resolveRequest(requestId: String, accept: Boolean) {
        updateState { st ->
            st.copy(requests = st.requests.map {
                if (it.id == requestId) it.copy(status = if (accept) "accepted" else "rejected") else it
            })
        }
    }

    fun voteSkip(voter: String? = null) {
        val snap = synchronized(lock) { state }
        if (!snap.active) return
        val who = voter ?: snap.username
        if (!snap.isHost) {
            // Guest forwards vote-skip asynchronously to host!
            scope.launch {
                runCatching {
                    val req = Request.Builder()
                        .url("${snap.hostUrl}/vote-skip")
                        .post(who.toRequestBody("text/plain; charset=utf-8".toMediaType()))
                        .build()
                    http.newCall(req).execute().close()
                }
            }
            return
        }
        var shouldSkip = false
        updateState { st ->
            val nextVotes = st.skipVotes + who
            val needed = (st.members.size / 2) + 1
            if (nextVotes.size >= needed) {
                shouldSkip = true
                st.copy(
                    skipVotes = emptySet(),
                    messages = (st.messages + LiveRoomMessage(UUID.randomUUID().toString(), "Sistem", "Vote lewati lagu tercapai!", isSystem = true)).takeLast(120)
                )
            } else {
                st.copy(skipVotes = nextVotes)
            }
        }
        if (shouldSkip) onHostShouldSkip?.invoke()
    }

    private fun appendMessage(msg: LiveRoomMessage) {
        updateState { st -> st.copy(messages = (st.messages + msg).takeLast(120)) }
    }

    fun stopRoom() {
        guestPollJob?.cancel()
        guestPollJob = null
        runCatching { server?.stop(0) }
        server = null
        updateState { LiveRoomState() }
    }

    fun shutdown() {
        stopRoom()
        scope.cancel()
    }
}
