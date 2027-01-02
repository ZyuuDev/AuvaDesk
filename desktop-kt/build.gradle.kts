import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
    kotlin("jvm") version "2.1.20"
    kotlin("plugin.serialization") version "2.1.20"
    id("org.jetbrains.compose") version "1.8.0"
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20"
}

group = "com.auvadesk"
version = "3.0.1"

kotlin {
    jvmToolchain(17)
}

dependencies {
    testImplementation(kotlin("test-junit"))

    implementation(compose.desktop.currentOs)
    implementation(compose.foundation)
    implementation(compose.animation)
    implementation(compose.material3)
    implementation(compose.materialIconsExtended)

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")

    // Networking (same core stack: OkHttp + Okio)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Audio decoding: Concentus pure-JVM Opus + JAAD pure-JVM MP4/M4A/AAC + MP3/FLAC
    implementation("io.github.jaredmdobson:concentus:1.0.2")
    implementation("com.tianscar.javasound:jaad:0.9.4")
    implementation("com.googlecode.soundlibs:mp3spi:1.9.5.4")
    implementation("org.jflac:jflac-codec:1.5.2")

    // Native Windows integration (Dynamic Island, Mini Player, Hotkeys, Tray, WDA, Media Foundation)
    implementation("net.java.dev.jna:jna:5.17.0")
    implementation("net.java.dev.jna:jna-platform:5.17.0")

    // Lossless SQLite compatibility with existing %APPDATA%\auvadesk\auvadesk.db
    implementation("org.xerial:sqlite-jdbc:3.47.1.0")
}

compose.desktop {
    application {
        mainClass = "com.auvadesk.MainKt"

        jvmArgs += listOf(
            "-Xms32m",
            "-Xmx384m",
            "-XX:+UseG1GC",
            "-XX:MaxHeapFreeRatio=25",
            "-XX:MinHeapFreeRatio=10",
            "-XX:G1PeriodicGCInterval=15000",
            "-Dsun.java2d.uiScale.enabled=true"
        )

        nativeDistributions {
            targetFormats(TargetFormat.Exe, TargetFormat.Msi)
            packageName = "AuvaDesk"
            packageVersion = project.version.toString()
            description = "AuvaDesk Native Desktop Music Studio"
            vendor = "ZyuuDev"
            copyright = "Copyright (c) 2026 Arrasyd Nanda Fairuz (ZyuuDev)"
            appResourcesRootDir.set(project.layout.projectDirectory.dir("app-resources"))

            includeAllModules = false
            modules(
                "java.base",
                "java.desktop",
                "java.logging",
                "java.naming",
                "java.net.http",
                "java.prefs",
                "java.sql",
                "jdk.crypto.ec",
                "jdk.httpserver",
                "jdk.unsupported"
            )

            windows {
                menuGroup = "AuvaDesk"
                shortcut = true
                perUserInstall = true
                dirChooser = true
                upgradeUuid = "9a3d5c1e-7b2f-4e8a-9c41-auvadesk3000".take(36).let {
                    "9a3d5c1e-7b2f-4e8a-9c41-0a1b2c3d4e5f"
                }
                val iconIco = project.file("../build/icon.ico")
                if (iconIco.exists()) {
                    iconFile.set(iconIco)
                }
            }
        }
    }
}
