# AuvaDesk v3.0.2

Native Windows desktop music player, GPU-accelerated Liquid Glass interface, real-time PCM DSP & DJ Studio, synced lyrics, multi-instrument chords, and music companion built with **Kotlin + Compose Multiplatform Desktop + Skia GPU (SKSL Shaders) + Concentus Opus + JAAD AAC + OkHttp + JNA + SQLite**.

Created by **Arrasyd Nanda Fairuz** ([ZyuuDev](https://github.com/ZyuuDev)).

---

## What's new in v3.0.2

- AuvaDesk checks for a new Windows release on startup and shows an in-app notification.
- Download and install updates from the notification or **Pengaturan > Tentang**. The installer is verified before it runs.
- If you have v3.0.0 or v3.0.1, use the v3.0.2 Setup installer once to receive future updates in the app.

## What's new in v3.0.1

- Hold **Dengar asli** to hear the track without sound effects, loudness normalization, or the peak limiter.
- The standard playback limiter only softens peaks close to full scale.
- **Kualitas audio > Tinggi** checks available AAC and Opus formats and uses the highest available bitrate. Playback falls back to the cached or standard stream if the selected stream fails to start.

## Highlights in v3.0.0 (Native Kotlin + Skia GPU)

- **True GPU Optical Liquid Glass & Hardware SKSL Shaders**
  - Live Skia `PictureRecorder` + `RuntimeEffect` SKSL shaders for quarter-circle lens refraction, 9-tap chromatic edge dispersion, click water ripples, and pointer specular glow.
  - Photorealistic SKSL cast-aluminum chassis, 96-dot strobe vinyl platter with anisotropic lacquer fans, articulated 3D metallic tonearm, and 22-flute brushed-metal rotary knobs in **AuvaDesk Studio**.
  - Audio-reactive SKSL edge fire (`burn`), aurora (`veil`), and volumetric concert beams in **Mode Panggung**.
- **Anti-57s Full-Length Audio & Real-Time 48kHz PCM DSP**
  - Full-length YouTube Music streaming (`IOS_PRODUCER` DASH Fragmented MP4 via JAAD AAC + `ANDROID_VR` WebM/Opus via Concentus 1.0.2) with HTTP 206 chunked range streaming and zero 57-second stalls.
  - 10 animated Sound Styles (`Asli`, `Bass tebal`, `Jernih`, `Lirih`, `Konser`, `8D`, `Lo-fi`, `Slowed + reverb`, `Sped up`, `Nightcore`), hold-to-compare A/B bypass (`Dengar asli`), 10-band parametric EQ + AutoEq presets, 6 speaker profiles, stem isolation, 4 LUFS targets, and audio output device picker.
- **100% Lossless Database Compatibility**
  - Directly opens existing `%APPDATA%\auvadesk\auvadesk.db` via `sqlite-jdbc` with automatic one-time `.v2-backup.db` safety backup so all playlists, liked songs, play history, streak, downloads, and settings stay intact.
- **Complete 30+ Screens & Native Windows Features**
  - Beranda (2x2 mosaic, fanned 3-cover widgets, cascading stepped spine carousel), Cari, Pustaka, Lagu Disukai, Detail Playlist (CSV/M3U8 export, custom cover, multi-select), Kamu, Statistik, Streak (10 animated Bezier flame tiers + calendar), Kilas Balik (8 slides + 12 listener personas), Suara, Pengaturan (12 sections + live Island/Mini previews + backup/restore/undo), AuvaDesk Studio (Satu lagu, Dua lagu Automix, Video lirik, Mix tersimpan, Potong `.WAV`, 12 FX pads, 10-sound PCM sampler), Dengar Bersama (LAN rooms + chat + song requests + vote skip), Tebak Lagu (1s/3s/10s + Friend Challenge), Semua Rak, Rilis Baru, Tangga Lagu (6 countries), Riwayat, Unduhan, Cache, Lagu di Perangkat, Impor (CSV/M3U/TXT column mapper + links), Performa (5s FPS benchmark), Akun (Chrome PKCE Google OAuth), Mode Panggung, Layar Santai, Timer & Jam Tidur, Gambar Lirik PNG exporter, and native JNA **Dynamic Island** & **Pemutar Mini** floating windows with `SetWindowDisplayAffinity`.

---

## Build & Run (Kotlin + Compose Multiplatform Desktop)

### Prerequisites
- **JDK 17** (Eclipse Temurin / Adoptium recommended, includes `jpackage`)
- **Windows 10 / 11** (64-bit)

### Run Locally
```powershell
cd desktop-kt
.\gradlew.bat run
```

### Build Native Windows Distributable (`AuvaDesk.exe`)
```powershell
cd desktop-kt
.\gradlew.bat createDistributable
```
The standalone native Windows app image is created at `desktop-kt/build/compose/binaries/main/app/AuvaDesk/AuvaDesk.exe`.

To build a full Windows `.exe` installer (requires WiX Toolset, preinstalled on GitHub Actions `windows-latest`):
```powershell
cd desktop-kt
.\gradlew.bat packageExe
```

---

## License

MIT License. Copyright (c) 2026 Arrasyd Nanda Fairuz ([ZyuuDev](https://github.com/ZyuuDev)). See [LICENSE](LICENSE).
