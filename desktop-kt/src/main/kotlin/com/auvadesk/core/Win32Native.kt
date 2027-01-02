package com.auvadesk.core

import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.Structure
import com.sun.jna.platform.win32.Advapi32Util
import com.sun.jna.platform.win32.WinDef
import com.sun.jna.platform.win32.WinReg
import com.sun.jna.win32.StdCallLibrary
import com.sun.jna.win32.W32APIOptions
import java.awt.GraphicsEnvironment
import java.awt.Rectangle
import java.awt.Toolkit
import java.awt.Window

/**
 * Native Windows integration via JNA 5.17.0:
 * - SetWindowDisplayAffinity (hide Dynamic Island / Mini Player from OBS / Zoom / screen capture)
 * - GetSystemPowerStatus (auto battery-saver below 20%)
 * - GetLastInputInfo (idle screensaver "Layar Santai" trigger)
 * - Monitor-aware taskbar-respecting work area calculation for undecorated maximize
 * - Windows Startup registry toggle ("Buka saat Windows dimulai")
 */
object Win32Native {
    private const val WDA_NONE = 0x00000000
    private const val WDA_MONITOR = 0x00000001
    private const val WDA_EXCLUDEFROMCAPTURE = 0x00000011

    @Structure.FieldOrder("ACLineStatus", "BatteryFlag", "BatteryLifePercent", "SystemStatusFlag", "BatteryLifeTime", "BatteryFullLifeTime")
    class SYSTEM_POWER_STATUS : Structure() {
        @JvmField var ACLineStatus: Byte = 1
        @JvmField var BatteryFlag: Byte = 0
        @JvmField var BatteryLifePercent: Byte = 100
        @JvmField var SystemStatusFlag: Byte = 0
        @JvmField var BatteryLifeTime: Int = -1
        @JvmField var BatteryFullLifeTime: Int = -1
    }

    @Structure.FieldOrder("cbSize", "dwTime")
    class LASTINPUTINFO : Structure() {
        @JvmField var cbSize: Int = 8
        @JvmField var dwTime: Int = 0
    }

    interface User32Ext : StdCallLibrary {
        fun SetWindowDisplayAffinity(hwnd: WinDef.HWND, dwAffinity: Int): Boolean
        fun GetLastInputInfo(plii: LASTINPUTINFO): Boolean
        companion object {
            val INSTANCE: User32Ext? = runCatching {
                Native.load("user32", User32Ext::class.java, W32APIOptions.DEFAULT_OPTIONS)
            }.getOrNull()
        }
    }

    interface Kernel32Ext : StdCallLibrary {
        fun GetSystemPowerStatus(lpSystemPowerStatus: SYSTEM_POWER_STATUS): Boolean
        fun GetTickCount(): Int
        companion object {
            val INSTANCE: Kernel32Ext? = runCatching {
                Native.load("kernel32", Kernel32Ext::class.java, W32APIOptions.DEFAULT_OPTIONS)
            }.getOrNull()
        }
    }

    data class PowerInfo(val onBattery: Boolean, val batteryPercent: Int)

    fun getPowerInfo(): PowerInfo {
        return runCatching {
            val st = SYSTEM_POWER_STATUS()
            if (Kernel32Ext.INSTANCE?.GetSystemPowerStatus(st) == true) {
                val pct = st.BatteryLifePercent.toInt() and 0xFF
                PowerInfo(onBattery = st.ACLineStatus.toInt() == 0, batteryPercent = if (pct in 0..100) pct else 100)
            } else PowerInfo(false, 100)
        }.getOrDefault(PowerInfo(false, 100))
    }

    fun getIdleDurationMs(): Long {
        return runCatching {
            val lii = LASTINPUTINFO()
            lii.cbSize = lii.size()
            if (User32Ext.INSTANCE?.GetLastInputInfo(lii) == true) {
                val now = (Kernel32Ext.INSTANCE?.GetTickCount() ?: 0).toLong() and 0xFFFFFFFFL
                val last = lii.dwTime.toLong() and 0xFFFFFFFFL
                ((now - last) and 0xFFFFFFFFL)
            } else 0L
        }.getOrDefault(0L)
    }

    /**
     * Returns the exact taskbar-respecting usable work area for the monitor currently hosting [window].
     */
    fun getMonitorWorkArea(window: Window?): Rectangle {
        return runCatching {
            val gc = window?.graphicsConfiguration
                ?: GraphicsEnvironment.getLocalGraphicsEnvironment().defaultScreenDevice.defaultConfiguration
            val bounds = gc.bounds
            val insets = Toolkit.getDefaultToolkit().getScreenInsets(gc)
            Rectangle(
                bounds.x + insets.left,
                bounds.y + insets.top,
                (bounds.width - insets.left - insets.right).coerceAtLeast(640),
                (bounds.height - insets.top - insets.bottom).coerceAtLeast(480)
            )
        }.getOrElse {
            GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
        }
    }

    fun setWindowExcludeFromCapture(window: Window, exclude: Boolean): Boolean {
        if (!window.isDisplayable) return false
        return runCatching {
            val ptr: Pointer = Native.getWindowPointer(window)
            val hwnd = WinDef.HWND(ptr)
            val u32 = User32Ext.INSTANCE ?: return false
            if (exclude) {
                u32.SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) ||
                    u32.SetWindowDisplayAffinity(hwnd, WDA_MONITOR)
            } else {
                u32.SetWindowDisplayAffinity(hwnd, WDA_NONE)
            }
        }.getOrDefault(false)
    }

    fun setStartWithWindows(enabled: Boolean): Boolean {
        return runCatching {
            val keyPath = "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            if (enabled) {
                val exe = ProcessHandle.current().info().command().orElse("")
                // Only register packaged AuvaDesk.exe, never bare java.exe/javaw.exe
                if (exe.isBlank() || exe.endsWith("java.exe", true) || exe.endsWith("javaw.exe", true)) {
                    return false
                }
                Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, keyPath, "AuvaDesk", "\"$exe\"")
            } else {
                if (Advapi32Util.registryValueExists(WinReg.HKEY_CURRENT_USER, keyPath, "AuvaDesk")) {
                    Advapi32Util.registryDeleteValue(WinReg.HKEY_CURRENT_USER, keyPath, "AuvaDesk")
                }
            }
            true
        }.getOrDefault(false)
    }

    fun getDiagnosticInfo(): String {
        val rt = Runtime.getRuntime()
        val memMb = (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024)
        val allocMb = rt.totalMemory() / (1024 * 1024)
        val maxMb = rt.maxMemory() / (1024 * 1024)
        val os = "${System.getProperty("os.name")} ${System.getProperty("os.version")} (${System.getProperty("os.arch")})"
        val javaVer = System.getProperty("java.version")
        val pwr = getPowerInfo()
        return buildString {
            appendLine("AuvaDesk v3.0.1 (Kotlin + Compose Multiplatform + Skia GPU)")
            appendLine("OS: $os")
            appendLine("Runtime: OpenJDK $javaVer | CPU: ${rt.availableProcessors()} core")
            appendLine("Memori JVM: $memMb MB terpakai ($allocMb MB / maks $maxMb MB) | Baterai: ${pwr.batteryPercent}% (${if (pwr.onBattery) "Baterai" else "Listrik"})")
        }
    }
}
