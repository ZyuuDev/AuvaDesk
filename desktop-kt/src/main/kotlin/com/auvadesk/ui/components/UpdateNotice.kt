package com.auvadesk.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.auvadesk.state.AppController
import com.auvadesk.ui.theme.LocalAuvaPalette

@Composable
internal fun UpdateNotice(app: AppController, modifier: Modifier = Modifier) {
    val pal = LocalAuvaPalette.current
    Surface(
        modifier = modifier.widthIn(max = 390.dp),
        shape = RoundedCornerShape(18.dp),
        color = pal.cardSurface.copy(alpha = 0.98f),
        shadowElevation = 12.dp
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Pembaruan AuvaDesk", color = pal.textPrimary, fontWeight = FontWeight.Bold)
            UpdateControls(app, showCheck = false)
        }
    }
}

@Composable
internal fun UpdateControls(app: AppController, showCheck: Boolean) {
    val pal = LocalAuvaPalette.current
    val state = app.updateState
    val status = when (state.status) {
        "checking" -> "Memeriksa pembaruan…"
        "not-available" -> "Kamu sudah memakai versi terbaru."
        "available" -> "Versi ${state.latestVersion} tersedia."
        "downloading" -> "Mengunduh v${state.latestVersion} · ${state.progressPct}%"
        "downloaded" -> "Versi ${state.latestVersion} siap dipasang."
        "installing" -> "Menjalankan installer…"
        "error" -> state.error ?: "Pembaruan gagal."
        else -> null
    }
    val busy = state.status in listOf("checking", "downloading", "installing")
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        status?.let { Text(it, color = pal.textSecondary, fontSize = 13.sp) }
        if (state.status == "downloading") {
            LinearProgressIndicator(
                progress = { state.progressPct / 100f },
                modifier = Modifier.fillMaxWidth()
            )
        }
        if (showCheck || !busy || state.status == "downloading") {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val buttonColors = ButtonDefaults.buttonColors(containerColor = pal.activePillBg, contentColor = pal.activePillInk)
                when {
                    state.status == "available" ->
                        Button(onClick = app::downloadUpdate, colors = buttonColors) { Text("Unduh") }
                    state.status == "downloaded" ->
                        Button(onClick = app::installUpdate, colors = buttonColors) { Text("Pasang & mulai ulang") }
                    state.status == "error" && state.latestVersion != null ->
                        Button(onClick = app::downloadUpdate, colors = buttonColors) { Text("Unduh ulang") }
                }
                if (showCheck) {
                    TextButton(onClick = app::checkForUpdate, enabled = !busy) { Text("Periksa pembaruan") }
                } else if (state.status != "installing") {
                    TextButton(onClick = app::dismissUpdateNotice) { Text("Nanti") }
                }
            }
        }
    }
}
