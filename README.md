# AuvaDesk

Desktop music streaming, local library, Web Audio DSP studio, synced lyrics, guitar chords, and creative music companion for Windows, built with **Electron + React + TypeScript + SQLite**.

Created by **Arrasyd Nanda Fairuz** ([ZyuuDev](https://github.com/ZyuuDev)).

---

## Features

- **Full-Track Streaming & Local Library**
  - Search and play songs, albums, artists, and song radio with smooth HTTP 206 playback past every length barrier.
  - Scan local folders (`MP3`, `FLAC`, `M4A`, `OGG`, `OPUS`, `WAV`) with embedded cover art extraction and metadata indexing in SQLite (`sql.js`).
  - One-click **Offline Downloads** saved locally with automatic offline playback priority.
- **Sound Shape (10-Band Web Audio DSP)**
  - 10-band parametric equalizer (`32 Hz` to `16 kHz`), Preamp, AutoEQ `.txt` profile import, Bass Warmth, Room Reverb, Speed/Pitch control, Loudness Normalization, Limiter, Crossfade, and a real-time 32-bar spectrum analyser.
- **Synced Lyrics & Guitar Chord Viewer**
  - Multi-provider synced lyrics with millisecond offset tuning, non-Latin romanization, and lyrics translation.
  - Built-in **Guitar Chord Viewer** with SVG fretboard diagrams, Transpose (`-6` to `+6`), Capo (`0` to `7`), and per-song chord sheet editor.
- **Tanya Auva (On-Device ONNX Assistant)**
  - Fast local intent classifier (`intent.onnx`) running completely offline on your computer to play songs, adjust settings, control playback, and jump to features.
- **Creative Studio**
  - **Poster Maker** (4 aspect ratios, 4 styles, custom photo, PNG export), **Song Card** (selectable lyric quotes, PNG export / copy), **Lyric Video Maker** (9:16 animated export to MP4 via FFmpeg or WebM), and **Look Back Recap** PNG export.
- **Social, Games & Automation**
  - **Tebak Lagu** (10-second audio quiz with streak & local leaderboard).
  - **Dengar Bersama** (local LAN listen-together rooms with playback sync and live chat).
  - **Titik Temu** (taste code comparison & automatic blend playlist builder).
  - **Kabar Rilis** (new releases radar with highlights for artists in your library).
  - **Routines & Morning Music** (scheduled playback + natural-language routine creator).
  - **Desktop Island** (frameless always-on-top mini player pill), **Ambient Mode**, and **OLED Night Screen**.
- **Publish-Ready Auth & Auto-Updates**
  - **Chrome Browser Google Sign-In (OAuth 2.0 + PKCE)** with Windows DPAPI (`safeStorage`) encrypted tokens and YouTube Data API v3 library sync.
  - **Automatic Delta Updates** via `electron-updater` + `.blockmap` on GitHub Releases so users never need to manually re-download the `.exe` installer.

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js** v22 or newer (`v24` recommended)
- **Windows 10 / 11** (64-bit)
- Optional: `ffmpeg` on `PATH` for `.mp4` Lyric Video exports (falls back to `.webm` automatically if absent)

### Install & Run
```powershell
git clone https://github.com/ZyuuDev/AuvaDesk.git
cd AuvaDesk
npm install
npm start
```

### Typecheck & Build
```powershell
npm run typecheck
npm run build
```

### Build Windows Installer (`.exe` + `.blockmap`)
```powershell
npm run dist
```
The compiled NSIS installer is written to `release/`.

---

## Publishing, Chrome OAuth & Auto-Update Setup

See [docs/PUBLISH_GUIDE.md](docs/PUBLISH_GUIDE.md) for the complete 2-minute guide to:
1. Creating a free Google Cloud Desktop OAuth Client ID for 1-click Chrome sign-in.
2. Pushing version tags (`git tag v1.0.1 && git push origin main --tags`) to trigger `.github/workflows/release.yml` and push automatic delta updates to all installed users.

---

## Tech Stack
- **Shell & Main Process:** Electron 35, Node.js, esbuild, `electron-updater`
- **Renderer UI:** React 19, TypeScript 5.7, Vite 6
- **Storage & Audio:** `sql.js` (SQLite WASM), `music-metadata`, Web Audio API DSP
- **Design System:** Warm Obsidian / Pure Black OLED / Warm Paper themes, cover-reactive accent palette, 11 bundled OFL-1.1 typefaces (see [DESIGN.md](DESIGN.md))

---

## License

MIT License. Copyright (c) 2026 Arrasyd Nanda Fairuz ([zyuudev](https://github.com/zyuudev)). See [LICENSE](LICENSE).
