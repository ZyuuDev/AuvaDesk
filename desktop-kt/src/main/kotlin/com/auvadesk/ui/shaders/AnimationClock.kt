package com.auvadesk.ui.shaders

import androidx.compose.runtime.*
import kotlinx.coroutines.flow.first

/**
 * Single shared VSync frame clock driven by Compose withFrameNanos.
 * Runs ONLY when at least one animated visual subscriber is active and the window is not paused/minimized.
 * Consumers read [elapsedSeconds] strictly inside Canvas / drawBehind / graphicsLayer draw lambdas,
 * eliminating per-widget delay(16L) coroutines and keeping Compose recompositions near 0/sec.
 */
@Stable
class SharedAnimationClock {
    private var startNanos: Long = 0L
    var elapsedSeconds by mutableFloatStateOf(0f)
        private set
    private var subscriberCount by mutableIntStateOf(0)
    var paused by mutableStateOf(false)

    val isActive: Boolean
        get() = subscriberCount > 0 && !paused

    fun addSubscriber() {
        subscriberCount++
    }

    fun removeSubscriber() {
        subscriberCount = (subscriberCount - 1).coerceAtLeast(0)
    }

    suspend fun runLoop() {
        while (true) {
            if (!isActive) {
                snapshotFlow { isActive }.first { it }
                startNanos = 0L
            }
            withFrameNanos { frameNanos ->
                if (startNanos == 0L) {
                    startNanos = frameNanos - (elapsedSeconds * 1_000_000_000.0).toLong()
                }
                val sec = ((frameNanos - startNanos) / 1_000_000_000.0).toFloat()
                elapsedSeconds = sec
            }
        }
    }
}

val LocalAnimationClock = compositionLocalOf<SharedAnimationClock?> { null }

@Composable
fun ProvideSharedAnimationClock(
    paused: Boolean = false,
    content: @Composable () -> Unit
) {
    val clock = remember { SharedAnimationClock() }
    LaunchedEffect(paused) {
        clock.paused = paused
    }
    LaunchedEffect(clock) {
        clock.runLoop()
    }
    CompositionLocalProvider(LocalAnimationClock provides clock, content = content)
}

/**
 * Subscribes to the shared VSync clock when [enabled] is true.
 * Returns a lambda that reads elapsed time strictly in the draw phase without triggering recomposition.
 */
@Composable
fun rememberVSyncTimeProvider(enabled: Boolean = true): () -> Float {
    val shared = LocalAnimationClock.current
    if (shared != null) {
        DisposableEffect(shared, enabled) {
            if (enabled) shared.addSubscriber()
            onDispose {
                if (enabled) shared.removeSubscriber()
            }
        }
        return remember(shared, enabled) {
            { if (enabled) shared.elapsedSeconds else 0f }
        }
    }
    // Standalone fallback if rendered outside ProvideSharedAnimationClock
    val localClock = remember { SharedAnimationClock() }
    LaunchedEffect(localClock, enabled) {
        if (enabled) {
            localClock.addSubscriber()
            try {
                localClock.runLoop()
            } finally {
                localClock.removeSubscriber()
            }
        }
    }
    return remember(localClock, enabled) {
        { if (enabled) localClock.elapsedSeconds else 0f }
    }
}
