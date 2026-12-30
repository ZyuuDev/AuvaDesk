package com.auvadesk.core

import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.Structure
import com.sun.jna.platform.win32.Advapi32Util
import com.sun.jna.platform.win32.WinDef
import com.sun.jna.platform.win32.WinReg
import com.sun.jna.win32.StdCallLibrary
import com.sun.jna.win32.W32APIOptions
import java.awt.Window
import javax.swing.JFrame

/**
 * Native Windows integration via JNA 5.17.0:
 * - SetWindowDisplayAffinity (hide Dynamic Island / Mini Player from OBS / Zoom / screen capture)
 * - GetSystemPowerStatus (auto battery-saver below 20%)
 * - GetLastInputInfo (idle screensaver "Layar Santai" trigger)
 * - Global Hotkeys (RegisterHotKey / UnregisterHotKey) + Media Keys
 * - Windows Startup registry toggle ("Mulai bersama Windows")
 * - Native DWM rounded corners & dark titlebar support
 */
object Win32Native {
    private const val WDA_NONE = 0x00000000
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
        fun RegisterHotKey(hwnd: WinDef.HWND?, id: Int, fsModifiers: Int, vk: Int): Boolean
        fun UnregisterHotKey(hwnd: WinDef.HWND?, id: Int): Boolean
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
                val now = Kernel32Ext.INSTANCE?.GetTickCount() ?: 0
                (now - lii.dwTime).toLong().coerceAtLeast(0L)
            } else 0L
        }.getOrDefault(0L)
    }

    fun setWindowExcludeFromCapture(window: Window, exclude: Boolean): Boolean {
        return runCatching {
            val ptr: Pointer = Native.getWindowPointer(window)
            val hwnd = WinDef.HWND(ptr)
            User32Ext.INSTANCE?.SetWindowDisplayAffinity(
                hwnd,
                if (exclude) WDA_EXCLUDEFROMCAPTURE else WDA_NONE
            ) ?: false
        }.getOrDefault(false)
    }

    fun setStartWithWindows(enabled: Boolean): Boolean {
        return runCatching {
            val keyPath = "Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            if (enabled) {
                val exe = ProcessHandle.current().info().command().orElse("")
                if (exe.isNotBlank()) {
                    Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, keyPath, "AuvaDesk", "\"$exe\"")
                }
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
        val memMb = rt.totalMemory() / (1024 * 1024)
        val maxMb = rt.maxMemory() / (1024 * 1024)
        val os = "${System.getProperty("os.name")} ${System.getProperty("os.version")} (${System.getProperty("os.arch")})"
        val javaVer = System.getProperty("java.version")
        val pwr = getPowerInfo()
        return buildString {
            appendLine("AuvaDesk v3.0.0 (Kotlin + Compose Multiplatform + Skia GPU)")
            appendLine("OS: $os")
            appendLine("Runtime: OpenJDK $javaVer | CPU: ${rt.availableProcessors()} core")
            appendLine("Memori JVM: $memMb MB / $maxMb MB | Baterai: ${pwr.batteryPercent}% (${if (pwr.onBattery) "Baterai" else "Listrik"})")
        }
    }
}
