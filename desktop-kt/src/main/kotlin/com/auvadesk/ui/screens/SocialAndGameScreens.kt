package com.auvadesk.ui.screens

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.core.Song
import com.auvadesk.core.TebakScoreEntry
import com.auvadesk.state.AppController
import com.auvadesk.ui.components.CoverArtImage
import com.auvadesk.ui.theme.LocalAuvaPalette
import com.auvadesk.ui.theme.auvaTextFieldColors
import com.auvadesk.ui.theme.trackTextInputFocus
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.awt.Toolkit
import java.awt.datatransfer.StringSelection

private fun copyToClipboard(text: String) {
    runCatching {
        Toolkit.getDefaultToolkit().systemClipboard.setContents(StringSelection(text), null)
    }
}

/**
 * Dengar Bersama (LAN Live Listening Room):
 * Host/Join room via LAN URL, copyable room link, live auto-scrolling chat, song requests, and vote-skip.
 */
@Composable
fun SocialScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    val room = app.liveRoomState
    var roomNameInput by remember { mutableStateOf("Ruang ${app.settings.profileName.ifBlank { "AuvaDesk" }}") }
    var usernameInput by remember { mutableStateOf(app.settings.profileName.ifBlank { "Pendengar" }) }
    var joinUrlInput by remember { mutableStateOf("") }
    var chatInput by remember { mutableStateOf("") }
    val chatListState = rememberLazyListState()

    LaunchedEffect(room.messages.size) {
        if (room.messages.isNotEmpty()) {
            chatListState.animateScrollToItem(room.messages.lastIndex)
        }
    }

    val sendChat = {
        val clean = chatInput.trim()
        if (clean.isNotEmpty()) {
            app.liveRoom.sendChat(clean)
            chatInput = ""
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Text("Dengar Bersama", color = pal.textPrimary, fontSize = 40.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.0).sp)
        Text("Dengarkan musik bersama teman secara real-time di jaringan lokal (LAN).", color = pal.textSecondary, fontSize = 14.sp)

        if (!room.active) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Buat Ruang Baru (Host)", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = roomNameInput,
                        onValueChange = { roomNameInput = it },
                        label = { Text("Nama ruang") },
                        singleLine = true,
                        colors = auvaTextFieldColors(pal),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                    OutlinedTextField(
                        value = usernameInput,
                        onValueChange = { usernameInput = it },
                        label = { Text("Nama tampilan kamu") },
                        singleLine = true,
                        colors = auvaTextFieldColors(pal),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                    Button(
                        onClick = {
                            runCatching {
                                val st = app.liveRoom.startHostRoom(roomNameInput, usernameInput, app.currentSong, app.isPlaying, app.currentTimeSec)
                                app.showToast("Ruang dibuka: ${st.hostUrl}")
                            }.onFailure {
                                app.showToast("Gagal membuka ruang LAN: ${it.message ?: "port sibuk"}")
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                    ) { Text("Buka Ruang Sekarang", fontWeight = FontWeight.Bold) }
                }

                Column(Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Gabung Ruang Teman", color = pal.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = joinUrlInput,
                        onValueChange = { joinUrlInput = it },
                        label = { Text("Alamat ruang (contoh: http://192.168.1.5:54321)") },
                        singleLine = true,
                        colors = auvaTextFieldColors(pal),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                    OutlinedTextField(
                        value = usernameInput,
                        onValueChange = { usernameInput = it },
                        label = { Text("Nama tampilan kamu") },
                        singleLine = true,
                        colors = auvaTextFieldColors(pal),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                    Button(
                        onClick = {
                            scope.launch {
                                val res = app.liveRoom.joinRoom(joinUrlInput, usernameInput)
                                res.onSuccess { app.showToast("Bergabung ke ${it.roomName}") }
                                    .onFailure { app.showToast(it.message ?: "Gagal bergabung") }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.accent, contentColor = pal.onAccent)
                    ) { Text("Gabung Ruang", fontWeight = FontWeight.Bold) }
                }
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(Modifier.weight(1f)) {
                    Text("${room.roomName} • Kode ${room.roomCode}", color = pal.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Alamat LAN: ${room.hostUrl} • ${room.members.size} mendengarkan", color = pal.skyBlue, fontSize = 13.sp)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = {
                        copyToClipboard(room.hostUrl)
                        app.showToast("Alamat LAN disalin: ${room.hostUrl}")
                    }) { Text("Salin Alamat") }
                    OutlinedButton(onClick = { app.liveRoom.voteSkip() }) {
                        Text("Vote Lewati (${room.skipVotes.size}/${(room.members.size / 2) + 1})")
                    }
                    Button(
                        onClick = { app.liveRoom.stopRoom(); app.showToast("Keluar dari ruang") },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626), contentColor = Color.White)
                    ) { Text(if (room.isHost) "Akhiri Ruang" else "Keluar") }
                }
            }

            Row(Modifier.fillMaxWidth().height(380.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1.3f).fillMaxHeight().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(18.dp)) {
                    Text("Obrolan Ruang", color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Spacer(Modifier.height(10.dp))
                    LazyColumn(state = chatListState, modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(room.messages, key = { it.id }) { m ->
                            Column(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                    .background(if (m.isSystem) pal.subtleBg else pal.chipBg)
                                    .padding(10.dp)
                            ) {
                                Text(m.sender, color = if (m.isSystem) pal.skyBlue else pal.accent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                Text(m.text, color = pal.textPrimary, fontSize = 13.sp)
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = chatInput,
                            onValueChange = { chatInput = it },
                            placeholder = { Text("Tulis pesan...") },
                            singleLine = true,
                            colors = auvaTextFieldColors(pal),
                            modifier = Modifier
                                .weight(1f)
                                .trackTextInputFocus(app)
                                .onPreviewKeyEvent { ev ->
                                    if (ev.type == KeyEventType.KeyDown && ev.key == Key.Enter) {
                                        sendChat()
                                        true
                                    } else false
                                }
                        )
                        Button(onClick = sendChat) { Text("Kirim") }
                    }
                }

                Column(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Permintaan Lagu (${room.requests.count { it.status == "pending" }})", color = pal.textPrimary, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    if (room.requests.isEmpty()) {
                        Text("Belum ada permintaan lagu. Klik tombol Opsi (•••) di lagu mana saja lalu pilih 'Minta di ruang'.", color = pal.textSecondary, fontSize = 12.5.sp)
                    } else {
                        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            room.requests.forEach { r ->
                                Row(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(pal.subtleBg).padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    CoverArtImage(r.song.thumbnailUrl, r.song.title, Modifier.size(36.dp).clip(RoundedCornerShape(7.dp)))
                                    Column(Modifier.weight(1f)) {
                                        Text(r.song.title, color = pal.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("Diminta oleh ${r.requester} • ${r.status}", color = pal.textSecondary, fontSize = 11.sp)
                                    }
                                    if (room.isHost && r.status == "pending") {
                                        TextButton(onClick = { app.liveRoom.resolveRequest(r.id, true); app.addToQueueNext(r.song) }) { Text("Putar") }
                                        TextButton(onClick = { app.liveRoom.resolveRequest(r.id, false) }) { Text("Tolak", color = Color(0xFFF87171)) }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Tebak Lagu (1s / 3s / 10s + Speed Bonus + Streak + Friend Challenge + Spoiler Shield).
 */
@Composable
fun GuessSongScreen(app: AppController) {
    val pal = LocalAuvaPalette.current
    val scope = rememberCoroutineScope()
    var snippetSec by remember { mutableStateOf(1) }
    var sourceMode by remember { mutableStateOf("all") }
    var playing by remember { mutableStateOf(false) }
    var roundIdx by remember { mutableStateOf(0) }
    var score by remember { mutableStateOf(0) }
    var streak by remember { mutableStateOf(0) }
    var bestStreak by remember { mutableStateOf(0) }
    var correctCount by remember { mutableStateOf(0) }
    var pool by remember { mutableStateOf<List<Song>>(emptyList()) }
    var choices by remember { mutableStateOf<List<Song>>(emptyList()) }
    var answeredId by remember { mutableStateOf<String?>(null) }
    var roundStartMs by remember { mutableStateOf(0L) }
    var finished by remember { mutableStateOf(false) }
    var challengeTargetScore by remember { mutableStateOf<Int?>(null) }
    var challengeInput by remember { mutableStateOf("") }
    var snippetTimerJob by remember { mutableStateOf<Job?>(null) }

    // Spoiler shield masks player capsule & floating windows during active rounds!
    LaunchedEffect(playing) { app.tebakRoundActive = playing }
    DisposableEffect(Unit) {
        onDispose {
            snippetTimerJob?.cancel()
            app.tebakRoundActive = false
        }
    }

    fun playSnippetForRound(song: Song, idx: Int) {
        snippetTimerJob?.cancel()
        app.playSong(song)
        snippetTimerJob = scope.launch {
            // Wait until audio stream actually begins playing (up to 12s) before starting the snippet timer!
            val waitDeadline = System.currentTimeMillis() + 12_000L
            while (System.currentTimeMillis() < waitDeadline && (!app.isPlaying || app.isLoadingAudio)) {
                delay(80L)
            }
            if (playing && roundIdx == idx && answeredId == null) {
                roundStartMs = System.currentTimeMillis()
                delay(snippetSec * 1000L)
                if (playing && roundIdx == idx && answeredId == null) {
                    app.audio.pause()
                }
            }
        }
    }

    fun buildRound(allSongs: List<Song>, idx: Int) {
        val target = allSongs.getOrNull(idx) ?: return
        val distractors = allSongs.filter { it.id != target.id }.shuffled().take(3)
        choices = (listOf(target) + distractors).shuffled()
        answeredId = null
        roundStartMs = System.currentTimeMillis()
        playSnippetForRound(target, idx)
    }

    fun startGame(keepChallenge: Boolean = false) {
        if (!keepChallenge) challengeTargetScore = null
        val base = when (sourceMode) {
            "liked" -> app.likedSongs
            "top" -> app.stats.topSongs.map { it.song }
            else -> (app.likedSongs + app.stats.topSongs.map { it.song } + app.homeFeed.sections.flatMap { it.items }.filter { it.kind == "song" }.map {
                Song(it.id, it.title, it.subtitle, durationSec = it.durationSec, thumbnailUrl = it.thumbnailUrl)
            }).distinctBy { it.id }
        }.shuffled()
        if (base.size < 4) {
            app.showToast("Butuh minimal 4 lagu di Pustaka/Beranda untuk main Tebak Lagu")
            return
        }
        pool = base.take(10)
        roundIdx = 0; score = 0; streak = 0; bestStreak = 0; correctCount = 0; finished = false; playing = true
        buildRound(pool, 0)
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .padding(start = 88.dp, end = 28.dp, top = 74.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(pal.cardSurface).clickable { app.navigateBack() }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.ChevronLeft, "Kembali", tint = pal.textPrimary)
            }
            Text("Tebak Lagu", color = pal.textPrimary, fontSize = 38.sp, fontWeight = FontWeight.ExtraBold)
        }

        if (!playing && !finished) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1.3f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("Tebak judul lagu dari $snippetSec detik!", color = pal.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                    Text("10 ronde. Jawaban cepat dapat bonus hingga +50 poin per ronde.", color = pal.textSecondary, fontSize = 13.5.sp)

                    Text("Durasi cuplikan", color = pal.textSecondary, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(1 to "1 detik (Pro)", 3 to "3 detik", 10 to "10 detik").forEach { (sec, lbl) ->
                            Box(
                                Modifier.clip(RoundedCornerShape(14.dp)).background(if (snippetSec == sec) pal.activePillBg else pal.chipBg)
                                    .clickable { snippetSec = sec }.padding(horizontal = 14.dp, vertical = 8.dp)
                            ) { Text(lbl, color = if (snippetSec == sec) pal.activePillInk else pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
                        }
                    }

                    Text("Sumber lagu", color = pal.textSecondary, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("all" to "Semua", "liked" to "Disukai", "top" to "Sering diputar").forEach { (id, lbl) ->
                            Box(
                                Modifier.clip(RoundedCornerShape(14.dp)).background(if (sourceMode == id) pal.accent else pal.chipBg)
                                    .clickable { sourceMode = id }.padding(horizontal = 14.dp, vertical = 8.dp)
                            ) { Text(lbl, color = if (sourceMode == id) pal.onAccent else pal.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }

                    Button(
                        onClick = { startGame(keepChallenge = false) },
                        colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                    ) { Text("Mulai Permainan", fontWeight = FontWeight.Bold) }
                }

                Column(Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(pal.cardSurface).padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Tantangan Teman", color = pal.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = challengeInput,
                        onValueChange = { challengeInput = it },
                        placeholder = { Text("Tempel kode skor teman (contoh: AUVA-TEBAK-850)") },
                        singleLine = true,
                        colors = auvaTextFieldColors(pal),
                        modifier = Modifier.fillMaxWidth().trackTextInputFocus(app)
                    )
                    OutlinedButton(onClick = {
                        val target = challengeInput.filter { it.isDigit() }.toIntOrNull()
                        if (target != null && target > 0) {
                            challengeTargetScore = target
                            startGame(keepChallenge = true)
                        } else {
                            app.showToast("Masukkan angka atau kode skor tantangan yang valid")
                        }
                    }) { Text("Terima Tantangan") }

                    HorizontalDivider(color = pal.divider)
                    Text("Skor Terbaik Kamu", color = pal.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    if (app.tebakScores.isEmpty()) Text("Belum ada rekor skor.", color = pal.textMuted, fontSize = 12.5.sp)
                    app.tebakScores.take(5).forEachIndexed { idx, entry ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("#${idx + 1} • ${entry.snippetSec} dtk (${entry.correctCount}/${entry.totalRounds})", color = pal.textSecondary, fontSize = 12.5.sp)
                            Text("${entry.score} poin", color = pal.accent, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }
            }
        } else if (finished) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(pal.cardSurface).padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Permainan Selesai!", color = pal.skyBlue, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Text("$score Poin", color = pal.textPrimary, fontSize = 52.sp, fontWeight = FontWeight.ExtraBold)
                Text("Benar $correctCount dari ${pool.size} • Beruntun terbaik: $bestStreak", color = pal.textSecondary, fontSize = 15.sp)
                challengeTargetScore?.let { t ->
                    Text(
                        if (score > t) "MENANG! Kamu mengalahkan target $t poin!" else "Target tantangan: $t poin. Coba lagi!",
                        color = if (score > t) Color(0xFF34D399) else Color(0xFFFBBF24),
                        fontWeight = FontWeight.Bold
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Button(onClick = { startGame(keepChallenge = false) }, colors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)) {
                        Text("Main Lagi", fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(onClick = {
                        val code = "AUVA-TEBAK-$score"
                        copyToClipboard(code)
                        app.showToast("Kode tantangan disalin: $code")
                    }) { Text("Salin Kode Tantangan") }
                    OutlinedButton(onClick = { finished = false; challengeTargetScore = null }) { Text("Kembali") }
                }
            }
        } else {
            val target = pool.getOrNull(roundIdx)
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(pal.cardSurface).padding(28.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Ronde ${roundIdx + 1} / ${pool.size}", color = pal.skyBlue, fontWeight = FontWeight.Bold)
                    Text("Skor: $score  •  $streak beruntun", color = pal.textPrimary, fontWeight = FontWeight.Bold)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(onClick = { target?.let { playSnippetForRound(it, roundIdx) } }) {
                        Text(if (app.isLoadingAudio) "Memuat audio..." else "Dengar lagi ($snippetSec dtk)")
                    }
                    if (answeredId != null && target != null) {
                        Text(
                            if (answeredId == target.id) "Benar!" else "Jawaban: ${target.title}",
                            color = if (answeredId == target.id) Color(0xFF34D399) else Color(0xFFF87171),
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                    }
                }
                choices.forEach { ch ->
                    val isCorrect = ch.id == target?.id
                    val bg = when {
                        answeredId == null -> pal.chipBg
                        isCorrect -> Color(0xFF16A34A).copy(alpha = 0.35f)
                        answeredId == ch.id -> Color(0xFFDC2626).copy(alpha = 0.35f)
                        else -> pal.subtleBg
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(bg)
                            .clickable(enabled = answeredId == null) {
                                snippetTimerJob?.cancel()
                                answeredId = ch.id
                                if (isCorrect) {
                                    val elapsedSec = ((System.currentTimeMillis() - roundStartMs) / 1000.0).coerceAtLeast(0.5)
                                    val speedBonus = (50 - (elapsedSec * 6).toInt()).coerceIn(0, 50)
                                    streak++; correctCount++
                                    if (streak > bestStreak) bestStreak = streak
                                    score += 100 + speedBonus + streak * 10
                                } else {
                                    streak = 0
                                }
                                scope.launch {
                                    delay(1400L)
                                    if (roundIdx < pool.lastIndex) {
                                        roundIdx++
                                        buildRound(pool, roundIdx)
                                    } else {
                                        playing = false; finished = true
                                        app.db.saveTebakScore(TebakScoreEntry(score = score, correctCount = correctCount, totalRounds = pool.size, snippetSec = snippetSec, bestStreak = bestStreak))
                                        app.refreshLibraryFromDb()
                                    }
                                }
                            }
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(ch.title, color = pal.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text(ch.artistNames, color = pal.textSecondary, fontSize = 12.5.sp)
                        }
                    }
                }
            }
        }
    }
}
