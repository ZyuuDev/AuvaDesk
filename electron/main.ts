import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  powerMonitor,
  screen,
  shell,
  Tray,
} from 'electron';
import { parseAutoEqText } from '../shared/autoeq';
import type {
  AppSettings,
  AudioQualityTier,
  ChordAnalysisResult,
  ChordSheet,
  IslandPayload,
  LanguageCode,
  LicenseComponent,
  MoodMixPreset,
  PersistedQueueState,
  PublishConfig,
  RomanizeScripts,
  RoutineRule,
  Song,
  SongMood,
  TebakScoreEntry,
  TranslationProvider,
  YtAccountInfo,
} from '../shared/types';
import { AuvaStore } from './db';
import { OfflineDownloader } from './downloader';
import { GoogleChromeOAuth } from './googleOAuth';
import {
  formatPlaylistExport,
  importMappedRowsToPlaylist,
  importPlaylistOrTrackFromLink,
  previewPlaylistFile,
} from './importer';
import {
  clearStreamCache,
  configureInnerTubeSession,
  fetchCollectionTracks,
  fetchHomeFeed,
  fetchMoodCollection,
  fetchMoodMixCandidates,
  fetchNewReleases,
  fetchRadioBatchRaw,
  fetchSearchSuggestions,
  fetchUserYtLikedAndPlaylists,
  getCachedStreamTarget,
  invalidateStreamCacheKey,
  resolveAudioStream,
  searchYtMusic,
} from './innertube';
import { liveRoom } from './liveRoom';
import { scanLocalFolder } from './localMusic';
import {
  detectChorusFromLyrics,
  fetchLyricsMultiProvider,
  LYRICS_PROVIDERS,
  romanizeText,
  searchLyricsVariants,
  translateLyricsLines,
} from './lyrics';
import { buildSmartShuffleQueue, rankRadioCandidates } from './moodEngine';
import { PublishConfigManager } from './publishConfig';
import { TanyaEngine } from './tanya';
import { AppAutoUpdater } from './updater';
import { ytSession } from './ytSession';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.platform === 'win32') {
  app.setAppUserModelId('dev.zyuu.auvadesk');
}

let mainWindow: BrowserWindow | null = null;
let islandWindow: BrowserWindow | null = null;
let miniPlayerWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let preRestoreSnapshot: Record<string, unknown> | null = null;
let appReady = false;
let isQuitting = false;
let store: AuvaStore;
let downloader: OfflineDownloader;
let tanya: TanyaEngine;
let publishConfigMgr: PublishConfigManager;
let chromeOAuth: GoogleChromeOAuth;
let appUpdater: AppAutoUpdater;
let coverCacheDir = '';
let mediaServer: http.Server | null = null;
let mediaBaseUrl = '';
const mediaToken = crypto.randomBytes(12).toString('hex');

function sendToMain(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (isQuitting) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else if (appReady) {
      createWindow();
    }
  });
}

function getResourcesDir(): string {
  const packagedPath = path.join(process.resourcesPath, 'resources');
  if (app.isPackaged && fs.existsSync(packagedPath)) return packagedPath;
  return path.join(app.getAppPath(), 'resources');
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function getMimeForExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/opus',
    '.wma': 'audio/x-ms-wma',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  return map[ext] ?? 'application/octet-stream';
}

function serveLocalFile(filePath: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const mime = getMimeForExt(filePath);
  const range = req.headers.range;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mime);

  if (total === 0) {
    res.statusCode = 200;
    res.setHeader('Content-Length', '0');
    res.end();
    return;
  }

  const pipeStream = (opts?: { start: number; end: number }) => {
    const stream = opts ? fs.createReadStream(filePath, opts) : fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      if (!res.writableEnded) res.end();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  };

  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (!m || (!m[1] && !m[2])) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    let start: number;
    let end: number;
    if (!m[1] && m[2]) {
      const suffix = parseInt(m[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else {
      start = parseInt(m[1], 10);
      end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Length', String(end - start + 1));
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeStream({ start, end });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(total));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  pipeStream();
}

async function startMediaProxyServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      try {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Range',
          });
          res.end();
          return;
        }

        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length < 3 || parts[0] !== mediaToken) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        const kind = parts[1];
        const key = decodeURIComponent(parts.slice(2).join('/'));

        if (kind === 'stream') {
          const entry = getCachedStreamTarget(key);
          if (!entry) {
            res.writeHead(404);
            res.end('Stream expired');
            return;
          }

          // Determine total length (fallback via a quick 1-byte range probe if missing)
          let totalLen = entry.contentLength;
          if (!totalLen) {
            const probe = await net.fetch(entry.directUrl, {
              headers: { 'User-Agent': entry.userAgent, Range: 'bytes=0-0' },
              redirect: 'follow',
            });
            const crProbe = probe.headers.get('content-range');
            const mTot = crProbe?.match(/\/(\d+)$/);
            if (mTot) totalLen = parseInt(mTot[1], 10);
            probe.body?.cancel().catch(() => {});
          }

          if (!totalLen || totalLen <= 0) {
            res.writeHead(502);
            res.end('Unable to determine audio stream size');
            return;
          }

          let start = 0;
          let reqEnd = totalLen - 1;
          let isRangeReq = false;
          const reqRange = req.headers.range;
          if (reqRange) {
            const m = reqRange.match(/bytes=(\d+)-(\d*)/);
            if (m) {
              isRangeReq = true;
              start = parseInt(m[1], 10) || 0;
              if (m[2]) reqEnd = Math.min(totalLen - 1, parseInt(m[2], 10));
            }
          }

          if (start >= totalLen || start > reqEnd) {
            res.writeHead(416, { 'Content-Range': `bytes */${totalLen}` });
            res.end();
            return;
          }

          const CHUNK_SIZE = 512 * 1024;

          const outHeaders: Record<string, string> = {
            'Access-Control-Allow-Origin': '*',
            'Accept-Ranges': 'bytes',
            'Content-Type': entry.info.mimeType || 'audio/mp4',
            'Content-Length': String(reqEnd - start + 1),
          };
          if (isRangeReq) {
            outHeaders['Content-Range'] = `bytes ${start}-${reqEnd}/${totalLen}`;
          }

          res.writeHead(isRangeReq ? 206 : 200, outHeaders);
          if (req.method === 'HEAD') {
            res.end();
            return;
          }

          // Stitch closed 512 KB chunks seamlessly into one continuous HTTP response via pure HTTP net.fetch
          const ac = new AbortController();
          let closed = false;
          res.on('close', () => {
            if (!res.writableEnded) {
              closed = true;
              ac.abort();
            }
          });

          const fetchUpstreamChunk = async (url: string, headers: Record<string, string>) => {
            for (let attempt = 0; attempt < 2 && !closed; attempt++) {
              try {
                const resp = await net.fetch(url, {
                  headers,
                  redirect: 'follow',
                  signal: AbortSignal.any([ac.signal, AbortSignal.timeout(12000)]),
                });
                if (resp.ok || resp.status === 403 || attempt === 1) return resp;
                resp.body?.cancel().catch(() => {});
              } catch (err) {
                if (closed || attempt === 1) throw err;
              }
            }
            return null;
          };

          let activeEntry = entry;
          let refreshedOnce = false;

          for (let pos = start; pos <= reqEnd && !closed; ) {
            const chunkEnd = Math.min(pos + CHUNK_SIZE - 1, reqEnd);
            let upstream = await fetchUpstreamChunk(activeEntry.directUrl, {
              'User-Agent': activeEntry.userAgent,
              Accept: '*/*',
              Range: `bytes=${pos}-${chunkEnd}`,
            });

            // If signed URL expired mid-playback (403), refresh once via pure HTTP InnerTube API
            if (upstream && upstream.status === 403 && !refreshedOnce && !closed) {
              refreshedOnce = true;
              upstream.body?.cancel().catch(() => {});
              invalidateStreamCacheKey(key);
              const refreshedInfo = await resolveAudioStream(activeEntry.videoId, activeEntry.quality, mediaBaseUrl);
              const refreshedEntry = getCachedStreamTarget(key);
              if (!refreshedInfo.error && refreshedEntry && refreshedEntry.contentLength === totalLen) {
                activeEntry = refreshedEntry;
                upstream = await fetchUpstreamChunk(activeEntry.directUrl, {
                  'User-Agent': activeEntry.userAgent,
                  Accept: '*/*',
                  Range: `bytes=${pos}-${chunkEnd}`,
                });
              }
            }

            if (!upstream || !upstream.ok || !upstream.body) {
              break;
            }
            const reader = upstream.body.getReader();
            while (!closed) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value && value.byteLength > 0) {
                const ok = res.write(Buffer.from(value));
                if (!ok && !closed) {
                  await new Promise<void>((resolve) => res.once('drain', resolve));
                }
              }
            }
            pos = chunkEnd + 1;
          }

          if (!res.writableEnded) res.end();
          return;
        }

        if (kind === 'audio') {
          const dlPath = downloader.getDownloadedFilePath(key);
          if (dlPath) {
            serveLocalFile(dlPath, req, res);
            return;
          }
          const song = store.getSongById(key);
          if (!song?.localPath || !fs.existsSync(song.localPath)) {
            res.writeHead(404);
            res.end('Audio file not found');
            return;
          }
          serveLocalFile(song.localPath, req, res);
          return;
        }

        if (kind === 'cover') {
          const target = path.join(coverCacheDir, path.basename(key));
          if (!fs.existsSync(target)) {
            res.writeHead(404);
            res.end('Cover not found');
            return;
          }
          serveLocalFile(target, req, res);
          return;
        }

        res.writeHead(404);
        res.end('Not found');
      } catch {
        if (!res.headersSent) res.writeHead(502);
        if (!res.writableEnded) res.end();
      }
    });

    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local media proxy'));
        return;
      }
      mediaServer = srv;
      mediaBaseUrl = `http://127.0.0.1:${addr.port}/${mediaToken}`;
      resolve(mediaBaseUrl);
    });
  });
}

function registerIpc(): void {
  ipcMain.handle('window:control', (_e, action: 'minimize' | 'maximize' | 'close') => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') {
      mainWindow.close();
    }
  });

  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const next = store.updateSettings(patch);
    if (typeof patch.autoCheckUpdates === 'boolean') {
      appUpdater?.setAutoDownload(patch.autoCheckUpdates);
    }
    syncSystemIntegration(next);
    if (islandWindow && !islandWindow.isDestroyed() && patch.islandConfig) {
      islandWindow.setContentProtection(Boolean(next.islandConfig?.hideFromCapture));
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed() && patch.miniPlayerConfig) {
      miniPlayerWindow.setContentProtection(Boolean(next.miniPlayerConfig?.hideFromCapture));
      miniPlayerWindow.setAlwaysOnTop(next.miniPlayerConfig?.alwaysOnTop !== false);
    }
    return next;
  });

  ipcMain.handle('music:home', (_e, country?: string, lang?: string) => {
    const s = store.getSettings();
    return fetchHomeFeed(country || s.contentCountry || 'ID', lang || s.language || 'id');
  });

  ipcMain.handle('music:moodCollection', (_e, browseId: string, params?: string) => {
    const s = store.getSettings();
    return fetchMoodCollection(browseId, params, s.contentCountry || 'ID', s.language || 'id');
  });

  ipcMain.handle('music:buildMoodMix', async (_e, mood: MoodMixPreset, artistHint?: string) => {
    const s = store.getSettings();
    const raw = await fetchMoodMixCandidates(mood, artistHint, s.contentCountry || 'ID', s.language || 'id');
    const seedVibeWord =
      mood === 'sad'
        ? 'lagu galau sedih ballad'
        : mood === 'calm' || mood === 'focus' || mood === 'night'
          ? 'acoustic calm lofi tenang'
          : mood === 'energetic'
            ? 'upbeat energetic pop'
            : 'nostalgia pop band';
    const syntheticSeed: Song = {
      id: `__seed_${mood}`,
      title: seedVibeWord,
      artistNames: artistHint || '',
      artistIds: '',
      albumId: null,
      albumTitle: null,
      durationSec: 210,
      thumbnailUrl: null,
      explicit: false,
      isVideo: false,
      likedAt: null,
      addedAt: null,
      source: 'ytmusic',
    };
    const { ranked } = rankRadioCandidates(syntheticSeed, raw.songs, store, new Set(), s.hideExplicit);
    return { title: raw.title, songs: ranked.slice(0, 22) };
  });

  ipcMain.handle('music:search', async (_e, query: string) => {
    store.addSearchQuery(query);
    const s = store.getSettings();
    const res = await searchYtMusic(query, s.contentCountry || 'ID', s.language || 'id');
    const blocked = new Set(store.getBlockedSongIds());
    return {
      ...res,
      songs: res.songs.filter((song) => !blocked.has(song.id) && (!s.hideExplicit || !song.explicit)),
    };
  });

  ipcMain.handle('music:suggestions', (_e, query: string) => fetchSearchSuggestions(query));

  ipcMain.handle(
    'music:smartRadio',
    async (_e, opts: { seedSong: Song; continuation?: string | null; excludeIds?: string[] }) => {
      const s = store.getSettings();
      const raw = await fetchRadioBatchRaw(opts.seedSong.id, {
        continuation: opts.continuation,
        country: s.contentCountry || 'ID',
        lang: s.language || 'id',
      });
      if (raw.tracks.length > 0 && !opts.continuation) {
        store.saveRelatedSongs(
          opts.seedSong.id,
          raw.tracks.map((t) => t.id)
        );
      }
      const excludeSet = new Set(opts.excludeIds ?? []);
      const { ranked, seedVibe } = rankRadioCandidates(
        opts.seedSong,
        raw.tracks,
        store,
        excludeSet,
        s.hideExplicit
      );
      return {
        tracks: ranked,
        continuation: raw.continuation,
        relatedBrowseId: raw.relatedBrowseId,
        lyricsBrowseId: raw.lyricsBrowseId,
        seedVibe,
      };
    }
  );

  ipcMain.handle('music:radio', async (_e, songId: string) => {
    const s = store.getSettings();
    const saved = store.getSongById(songId);
    const raw = await fetchRadioBatchRaw(songId, { country: s.contentCountry || 'ID', lang: s.language || 'id' });
    if (raw.tracks.length > 0) {
      store.saveRelatedSongs(
        songId,
        raw.tracks.map((t) => t.id)
      );
    }
    const seed: Song = saved ?? {
      id: songId,
      title: '',
      artistNames: '',
      artistIds: '',
      albumId: null,
      albumTitle: null,
      durationSec: null,
      thumbnailUrl: null,
      explicit: false,
      isVideo: false,
      likedAt: null,
      addedAt: null,
      source: 'ytmusic',
    };
    const { ranked } = rankRadioCandidates(seed, raw.tracks, store, new Set(), s.hideExplicit);
    return ranked;
  });

  ipcMain.handle('music:collection', (_e, browseId: string) => fetchCollectionTracks(browseId));

  ipcMain.handle('mood:save', (_e, mood: SongMood, artistNames?: string) => store.saveSongMood(mood, artistNames));
  ipcMain.handle('mood:get', (_e, songId: string) => store.getSongMood(songId));
  ipcMain.handle('queue:smartShuffle', (_e, songs: Song[], currentIndex: number) =>
    buildSmartShuffleQueue(songs, currentIndex, store)
  );
  ipcMain.handle('song:toggleBlock', (_e, songId: string) => store.toggleBlockSong(songId));
  ipcMain.handle('song:getBlocked', () => store.getBlockedSongIds());
  ipcMain.handle('queue:getState', () => store.getQueueState());
  ipcMain.handle('queue:saveState', (_e, state: PersistedQueueState) => store.saveQueueState(state));

  const getRealChorusMarks = (songId: string, durationSec: number | null): number[] | undefined => {
    const analysis = store.getChordAnalysis(songId);
    if (analysis && analysis.chorusRatios.length > 0) return analysis.chorusRatios;
    const cachedLyr = store.getCachedLyrics(songId);
    if (cachedLyr && cachedLyr.synced.length > 0) {
      const detected = detectChorusFromLyrics(cachedLyr.synced, durationSec ?? 0);
      if (detected.length > 0) return detected;
    }
    return undefined;
  };

  ipcMain.handle('music:stream', async (_e, songId: string, quality: AudioQualityTier) => {
    const dlPath = downloader.getDownloadedFilePath(songId);
    if (dlPath) {
      const savedSong = store.getSongById(songId);
      return {
        songId,
        url: `${mediaBaseUrl}/audio/${encodeURIComponent(songId)}`,
        mimeType: getMimeForExt(dlPath),
        codec: path.extname(dlPath).slice(1).toUpperCase() + ' (Offline)',
        bitrateBps: 152000,
        sampleRateHz: 48000,
        loudnessDb: null,
        durationSec: savedSong?.durationSec ?? null,
        source: 'local' as const,
        expiresAt: Date.now() + 86_400_000,
        chorusMarks: getRealChorusMarks(songId, savedSong?.durationSec ?? null),
      };
    }

    const localSong = store.getSongById(songId);
    if (localSong?.source === 'local' && localSong.localPath && fs.existsSync(localSong.localPath)) {
      return {
        songId,
        url: `${mediaBaseUrl}/audio/${encodeURIComponent(songId)}`,
        mimeType: getMimeForExt(localSong.localPath),
        codec: localSong.codec || path.extname(localSong.localPath).slice(1).toUpperCase(),
        bitrateBps: localSong.bitrateBps || 320000,
        sampleRateHz: localSong.sampleRateHz || 44100,
        loudnessDb: null,
        durationSec: localSong.durationSec,
        source: 'local' as const,
        expiresAt: Date.now() + 86_400_000,
        chorusMarks: getRealChorusMarks(songId, localSong.durationSec),
      };
    }

    const info = await resolveAudioStream(songId, quality, mediaBaseUrl);
    if (!info.error) {
      store.saveHeardStream(songId, info.loudnessDb, info.codec, info.bitrateBps, info.sampleRateHz);
      const realChorus = getRealChorusMarks(songId, info.durationSec);
      if (realChorus) info.chorusMarks = realChorus;
    }
    return info;
  });

  ipcMain.handle('lyrics:get', async (_e, song: Song, preferredSource?: string | null) => {
    const savedPick = preferredSource ?? store.getLyricsPick(song.id);
    if (!preferredSource) {
      const cached = store.getCachedLyrics(song.id);
      if (cached && (cached.synced.length > 0 || cached.plain)) {
        return { ...cached, availableSources: [...LYRICS_PROVIDERS] };
      }
    }
    const s = store.getSettings();
    const fetched = await fetchLyricsMultiProvider(song, savedPick, s.lyricsProvidersOrder);
    if (fetched) {
      if (preferredSource) store.saveLyricsPick(song.id, fetched.source);
      store.saveLyrics(fetched);
      return { ...fetched, availableSources: [...LYRICS_PROVIDERS] };
    }
    return null;
  });

  ipcMain.handle('lyrics:variants', async (_e, song: Song, customQuery?: string) => {
    return searchLyricsVariants(song, customQuery);
  });

  ipcMain.handle('lyrics:romanizeScripts', (_e, lines: string[], scripts?: Partial<RomanizeScripts>) =>
    lines.map((l) => romanizeText(l, scripts))
  );

  ipcMain.handle('music:versions', async (_e, song: Song) => {
    const s = store.getSettings();
    const cleanTitle = song.title.replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, '').trim();
    const artist = song.artistNames.split(/[,&•]/)[0]?.trim() || '';
    const [res1, res2] = await Promise.allSettled([
      searchYtMusic(`${cleanTitle} ${artist} acoustic live cover`, s.contentCountry || 'ID', s.language || 'id'),
      searchYtMusic(`${cleanTitle} ${artist} slowed sped up remix`, s.contentCountry || 'ID', s.language || 'id'),
    ]);
    const out: Song[] = [];
    const seen = new Set<string>([song.id]);
    for (const r of [res1, res2]) {
      if (r.status === 'fulfilled') {
        for (const item of r.value.songs) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            out.push(item);
          }
        }
      }
    }
    return out.slice(0, 18);
  });

  ipcMain.handle('lyrics:shift', (_e, songId: string, shiftMs: number) => {
    store.updateLyricsShift(songId, shiftMs);
  });

  ipcMain.handle(
    'lyrics:translate',
    async (
      _e,
      lines: string[],
      opts: {
        provider: TranslationProvider;
        targetLang: string;
        apiKey?: string;
        model?: string;
        endpoint?: string;
        songId?: string;
      }
    ) => {
      const res = await translateLyricsLines(lines, opts);
      if (res.ok && opts.songId && res.lines.length > 0) {
        store.saveLyricsTranslation(opts.songId, opts.targetLang, res.lines);
      }
      return res;
    }
  );

  ipcMain.handle('lyrics:romanize', (_e, lines: string[]) => lines.map((l) => romanizeText(l)));

  ipcMain.handle('tanya:ask', (_e, query: string, lang: LanguageCode) => tanya.ask(query, lang));
  ipcMain.handle('tanya:catalog', (_e, query?: string) => tanya.searchCatalog(query));

  ipcMain.handle('library:overview', () => store.getLibraryOverview());
  ipcMain.handle('library:toggleLike', (_e, song: Song) => store.toggleLikeSong(song));
  ipcMain.handle('library:upsertSong', (_e, song: Song) => store.upsertSong(song));
  ipcMain.handle('library:createPlaylist', (_e, title: string, songs?: Song[]) => store.createPlaylist(title, songs));
  ipcMain.handle('library:deletePlaylist', (_e, playlistId: string) => store.deletePlaylist(playlistId));
  ipcMain.handle('library:renamePlaylist', (_e, playlistId: string, title: string) =>
    store.renamePlaylist(playlistId, title)
  );
  ipcMain.handle('library:togglePinPlaylist', (_e, playlistId: string) => store.togglePinPlaylist(playlistId));
  ipcMain.handle('library:getPlaylistSongs', (_e, playlistId: string) => store.getPlaylistSongs(playlistId));
  ipcMain.handle('library:addSongToPlaylist', (_e, playlistId: string, song: Song) =>
    store.addSongToPlaylist(playlistId, song)
  );
  ipcMain.handle('library:removeSongFromPlaylist', (_e, playlistId: string, songId: string) =>
    store.removeSongFromPlaylist(playlistId, songId)
  );
  ipcMain.handle('library:setPlaylistCover', (_e, playlistId: string, dataUrl: string | null) =>
    store.setPlaylistCover(playlistId, dataUrl)
  );

  ipcMain.handle('local:pickFolder', async () => {
    if (!mainWindow) return { canceled: true, addedCount: 0 };
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Pilih Folder Musik Lokal',
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, addedCount: 0 };
    }
    const folder = result.filePaths[0];
    const current = store.getSettings();
    const folders = Array.from(new Set([...current.localFolders, folder]));
    store.updateSettings({ localFolders: folders });
    const scan = await scanLocalFolder(folder, store, coverCacheDir, mediaBaseUrl);
    return { canceled: false, addedCount: scan.addedCount, folder };
  });

  ipcMain.handle('local:scanAll', async () => {
    const folders = store.getSettings().localFolders;
    let totalFiles = 0;
    let addedCount = 0;
    for (const f of folders) {
      const r = await scanLocalFolder(f, store, coverCacheDir, mediaBaseUrl);
      totalFiles += r.totalFiles;
      addedCount += r.addedCount;
    }
    return { totalFiles, addedCount };
  });

  ipcMain.handle('local:removeFolder', (_e, folder: string) => {
    const current = store.getSettings();
    store.updateSettings({ localFolders: current.localFolders.filter((f) => f !== folder) });
    store.removeLocalFolderEntries(folder);
  });

  ipcMain.handle('stats:recordPlay', (_e, song: Song, playedMs: number) => store.recordPlayEvent(song, playedMs));
  ipcMain.handle('stats:get', () => store.getStats());
  ipcMain.handle('stats:clearHistory', () => store.clearHistory());
  ipcMain.handle('stats:deleteHistoryMatching', (_e, query: string) => ({
    removed: store.deleteHistoryMatching(query),
  }));
  ipcMain.handle('stats:clearSearches', () => store.clearSearchHistory());

  ipcMain.handle('import:link', (_e, url: string) => importPlaylistOrTrackFromLink(url, store));
  ipcMain.handle('import:pickFile', async () => {
    if (!mainWindow) {
      return {
        ok: false,
        fileName: '',
        format: 'txt',
        headers: [],
        rows: [],
        detectedMapping: { titleCol: 0, artistCol: -1, albumCol: -1, linkCol: -1 },
        error: 'Window unavailable',
      };
    }
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: 'Pilih file playlist (CSV, M3U, M3U8, TXT)',
      filters: [{ name: 'Playlist Files', extensions: ['csv', 'm3u', 'm3u8', 'txt', 'tsv'] }],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return {
        ok: false,
        fileName: '',
        format: 'txt',
        headers: [],
        rows: [],
        detectedMapping: { titleCol: 0, artistCol: -1, albumCol: -1, linkCol: -1 },
      };
    }
    return previewPlaylistFile(res.filePaths[0]);
  });

  ipcMain.handle(
    'import:mappedRows',
    (_e, opts: { playlistName: string; rows: Array<{ title: string; artist?: string; link?: string }> }) =>
      importMappedRowsToPlaylist(opts.playlistName, opts.rows, store)
  );

  ipcMain.handle('export:playlist', async (_e, playlistId: string, format: 'csv' | 'm3u8') => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const playlists = store.getPlaylists();
    const pl = playlists.find((p) => p.id === playlistId);
    const songs = store.getPlaylistSongs(playlistId);
    if (songs.length === 0) return { ok: false, error: 'Playlist kosong.' };
    const safeName = (pl?.title || 'AuvaDesk-Playlist').replace(/[\\/:*?"<>|]/g, '_');
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `${safeName}.${format}`,
      filters:
        format === 'csv'
          ? [{ name: 'CSV Spreadsheet', extensions: ['csv'] }]
          : [{ name: 'M3U8 Playlist', extensions: ['m3u8'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    try {
      fs.writeFileSync(res.filePath, formatPlaylistExport(songs, format), 'utf8');
      return { ok: true, path: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal ekspor playlist.' };
    }
  });

  ipcMain.handle('downloads:saveCopies', async (_e, songs: Song[], format: 'm4a' | 'opus') => {
    if (!mainWindow) return { ok: false, saved: 0, error: 'Window unavailable' };
    const pick = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Pilih Folder Tujuan Salinan Audio',
    });
    if (pick.canceled || pick.filePaths.length === 0) return { ok: false, saved: 0 };
    try {
      const out = await downloader.saveAudioCopies(songs, pick.filePaths[0], format);
      return { ok: out.saved > 0, saved: out.saved, folder: out.folder };
    } catch (err) {
      return { ok: false, saved: 0, error: err instanceof Error ? err.message : 'Gagal menyimpan salinan.' };
    }
  });

  ipcMain.handle('storage:stats', () => {
    let coversBytes = 0;
    try {
      if (fs.existsSync(coverCacheDir)) {
        for (const f of fs.readdirSync(coverCacheDir)) {
          try {
            coversBytes += fs.statSync(path.join(coverCacheDir, f)).size;
          } catch {}
        }
      }
    } catch {}
    return {
      downloadsBytes: downloader.getTotalDownloadsBytes(),
      downloadsCount: downloader.listDownloads().filter((d) => d.state === 'done').length,
      coversBytes,
      dbBytes: store.getDbSizeBytes(),
      downloadsDir: downloader.getDownloadsDir(),
    };
  });

  ipcMain.handle('storage:pickDownloadFolder', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const pick = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Pilih Folder Unduhan Offline',
    });
    if (pick.canceled || pick.filePaths.length === 0) return { ok: false };
    try {
      downloader.setDownloadsDir(pick.filePaths[0]);
      return { ok: true, folder: pick.filePaths[0] };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Folder tidak bisa dipakai.' };
    }
  });

  ipcMain.handle('storage:clearRarelyPlayed', () => ({
    removed: downloader.clearRarelyPlayedDownloads(30),
  }));

  ipcMain.handle('system:info', () => ({
    appVersion: app.getVersion(),
    platform: process.platform,
    osRelease: os.release(),
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model || 'Unknown CPU',
    cpuCores: os.cpus().length,
    totalMemMb: Math.round(os.totalmem() / 1048576),
    freeMemMb: Math.round(os.freemem() / 1048576),
    displays: screen.getAllDisplays().map((d, idx) => `Layar ${idx + 1}: ${d.size.width}x${d.size.height} (${d.scaleFactor}x)`),
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('backup:export', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `AuvaDesk-Backup-${stamp}.json`,
      filters: [{ name: 'AuvaDesk Backup JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    try {
      const data = store.exportBackupData();
      fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2), 'utf8');
      return { ok: true, path: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Export failed' };
    }
  });

  ipcMain.handle('backup:restore', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'AuvaDesk Backup JSON', extensions: ['json'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    try {
      preRestoreSnapshot = store.exportBackupData();
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8')) as Record<string, unknown>;
      const out = store.restoreBackupData(parsed);
      return { ok: true, ...out };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Restore failed' };
    }
  });

  ipcMain.handle('backup:undoRestore', () => {
    if (!preRestoreSnapshot) {
      return { ok: false, error: 'Tidak ada data sebelum pemulihan yang tersimpan.' };
    }
    try {
      store.restoreBackupData(preRestoreSnapshot);
      preRestoreSnapshot = null;
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal membatalkan pemulihan.' };
    }
  });

  ipcMain.handle('eq:importAutoEq', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'AutoEq Profile (.txt)', extensions: ['txt'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    try {
      const filePath = res.filePaths[0];
      const text = fs.readFileSync(filePath, 'utf8');
      const parsed = parseAutoEqText(text);
      return {
        ok: true,
        name: path.basename(filePath, '.txt'),
        preampDb: parsed.preampDb,
        bands: parsed.bands,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid AutoEq file' };
    }
  });

  ipcMain.handle('about:licenses', (): LicenseComponent[] => {
    try {
      const licPath = path.join(getResourcesDir(), 'licenses', 'index.json');
      const json = JSON.parse(fs.readFileSync(licPath, 'utf8')) as { components?: LicenseComponent[] };
      return json.components ?? [];
    } catch {
      return [];
    }
  });

  ipcMain.handle('app:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return Promise.resolve();
  });

  const getCombinedAccount = async (): Promise<YtAccountInfo> => {
    const oauthInfo = chromeOAuth.getAccountInfo();
    if (oauthInfo.signedIn) return oauthInfo;
    const ytInfo = await ytSession.getAccountInfo();
    return {
      ...ytInfo,
      authMode: ytInfo.signedIn ? 'yt_session' : null,
      oauthConfigured: publishConfigMgr.isOAuthConfigured(),
    };
  };

  ipcMain.handle('auth:getAccount', () => getCombinedAccount());

  // Primary Publish-Ready Login: opens user's real Chrome / default browser via Google OAuth 2.0 + PKCE (1-click, no re-typing password)
  ipcMain.handle('auth:signInChrome', async () => {
    const res = await chromeOAuth.signInViaBrowser(mainWindow);
    if (res.ok) {
      sendToMain('auth:changed', res.account);
    }
    return res;
  });

  // Secondary Optional Login: in-app YouTube Music session (for personalized WEB_REMIX feed without OAuth Client ID)
  ipcMain.handle('auth:signIn', async () => {
    const info = await ytSession.openGoogleLogin(mainWindow);
    clearStreamCache();
    const combined: YtAccountInfo = {
      ...info,
      authMode: info.signedIn ? 'yt_session' : null,
      oauthConfigured: publishConfigMgr.isOAuthConfigured(),
    };
    sendToMain('auth:changed', combined);
    return combined;
  });

  ipcMain.handle('auth:signOut', async () => {
    clearStreamCache();
    await chromeOAuth.signOut();
    await ytSession.signOut();
    const out: YtAccountInfo = {
      signedIn: false,
      name: null,
      handle: null,
      photoUrl: null,
      authMode: null,
      oauthConfigured: publishConfigMgr.isOAuthConfigured(),
    };
    sendToMain('auth:changed', out);
    return out;
  });

  ipcMain.handle('auth:syncLibrary', async () => {
    try {
      const acct = await getCombinedAccount();
      if (!acct.signedIn) {
        return { ok: false, likedAdded: 0, playlistsAdded: 0, error: 'Silakan masuk ke akun Google terlebih dahulu.' };
      }

      // If signed in via Chrome Google OAuth 2.0, sync via official YouTube Data API v3
      if (acct.authMode === 'chrome_oauth') {
        const { likedSongs, playlists } = await chromeOAuth.fetchYouTubeLibrary();
        for (const s of likedSongs) store.upsertSong(s);
        let playlistsAdded = 0;
        const existingPls = store.getPlaylists();
        for (const pl of playlists) {
          if (existingPls.some((p) => p.importedFrom === `ytapi:${pl.id}`)) continue;
          if (pl.songs.length > 0) {
            store.createPlaylist(pl.title, pl.songs, `ytapi:${pl.id}`);
            playlistsAdded++;
          }
        }
        return { ok: true, likedAdded: likedSongs.length, playlistsAdded };
      }

      const { likedSongs, playlists } = await fetchUserYtLikedAndPlaylists();
      for (const s of likedSongs) {
        store.upsertSong(s);
      }
      let playlistsAdded = 0;
      const existingPls = store.getPlaylists();
      for (const pl of playlists) {
        if (existingPls.some((p) => p.importedFrom === `ytm:${pl.browseId}`)) continue;
        try {
          const col = await fetchCollectionTracks(pl.browseId);
          if (col.songs.length > 0) {
            store.createPlaylist(pl.title || col.title, col.songs, `ytm:${pl.browseId}`);
            playlistsAdded++;
          }
        } catch {
          // Skip inaccessible playlist
        }
      }
      return { ok: true, likedAdded: likedSongs.length, playlistsAdded };
    } catch (err) {
      return {
        ok: false,
        likedAdded: 0,
        playlistsAdded: 0,
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan pustaka YouTube.',
      };
    }
  });

  // ---- Publish Config & Auto-Updater (Delta .blockmap updates without re-downloading .exe) ----
  ipcMain.handle('publish:getConfig', () => publishConfigMgr.getConfig());
  ipcMain.handle('publish:saveConfig', async (_e, patch: Partial<PublishConfig>) => {
    const next = publishConfigMgr.saveLocalOverride(patch);
    const acct = await getCombinedAccount();
    sendToMain('auth:changed', acct);
    sendToMain('updater:state', appUpdater.getState());
    return next;
  });

  ipcMain.handle('updater:getState', () => appUpdater.getState());
  ipcMain.handle('updater:check', () => appUpdater.checkForUpdates());
  ipcMain.handle('updater:download', () => appUpdater.downloadUpdate());
  ipcMain.handle('updater:install', () => {
    appUpdater.installNow();
  });

  ipcMain.handle('music:prefetch', (_e, songId: string) => {
    if (!songId || songId.startsWith('local_')) return;
    if (downloader.getDownloadedFilePath(songId)) return;
    const quality = store.getSettings().audioQuality;
    resolveAudioStream(songId, quality, mediaBaseUrl).catch(() => {});
  });

  // ---- Offline Downloads ----
  ipcMain.handle('downloads:list', () => downloader.listDownloads());
  ipcMain.handle('downloads:start', (_e, song: Song) => downloader.downloadSong(song));
  ipcMain.handle('downloads:delete', (_e, songId: string) => downloader.deleteDownload(songId));
  ipcMain.handle('downloads:deleteAll', () => downloader.deleteAllDownloads());

  // ---- Live Room (Dengar Bersama LAN) ----
  ipcMain.handle('live:state', () => liveRoom.getState());
  ipcMain.handle('live:host', (_e, hostName: string, song: Song | null, isPlaying: boolean, pos: number) =>
    liveRoom.hostRoom(hostName, song, isPlaying, pos)
  );
  ipcMain.handle('live:join', (_e, url: string, guestName: string) => liveRoom.joinRoom(url, guestName));
  ipcMain.handle('live:leave', () => liveRoom.leaveRoom());
  ipcMain.handle('live:updatePlayback', (_e, song: Song | null, isPlaying: boolean, pos: number) =>
    liveRoom.updateHostPlayback(song, isPlaying, pos)
  );
  ipcMain.handle('live:chat', (_e, text: string) => liveRoom.sendChat(text));
  ipcMain.handle('live:requestSong', (_e, song: Song) => liveRoom.requestSong(song));
  ipcMain.handle('live:approveRequest', (_e, requestId: string) => liveRoom.approveRequest(requestId));
  ipcMain.handle('live:dismissRequest', (_e, requestId: string) => liveRoom.dismissRequest(requestId));
  ipcMain.handle('live:voteSkip', () => liveRoom.voteSkip());
  ipcMain.handle('live:pinMessage', (_e, messageId: string) => liveRoom.pinMessage(messageId));
  ipcMain.handle('live:regenerateCode', () => liveRoom.regenerateCode());

  // ---- New Releases (Kabar Rilis) ----
  ipcMain.handle('music:newReleases', () => {
    const s = store.getSettings();
    const ov = store.getLibraryOverview();
    const known = new Set<string>();
    for (const song of [...ov.liked, ...ov.allSongs]) {
      const primary = song.artistNames.split(/[,&•]/)[0]?.trim();
      if (primary) known.add(primary);
    }
    return fetchNewReleases(known, s.contentCountry || 'ID', s.language || 'id');
  });

  // ---- Routines, Tebak Lagu & Chords ----
  ipcMain.handle('routines:get', () => store.getRoutines());
  ipcMain.handle('routines:save', (_e, rules: RoutineRule[]) => store.saveRoutines(rules));
  ipcMain.handle('tebak:getScores', () => store.getTebakScores());
  ipcMain.handle('tebak:saveScore', (_e, entry: Omit<TebakScoreEntry, 'id' | 'playedAt'>) =>
    store.addTebakScore(entry)
  );
  ipcMain.handle('chords:get', (_e, songId: string) => store.getChordSheet(songId));
  ipcMain.handle('chords:save', (_e, sheet: ChordSheet) => store.saveChordSheet(sheet));
  ipcMain.handle('chords:getAnalysis', (_e, songId: string) => store.getChordAnalysis(songId));
  ipcMain.handle('chords:saveAnalysis', (_e, analysis: ChordAnalysisResult) => store.saveChordAnalysis(analysis));

  // ---- Desktop Island Pro & Floating Mini Player ----
  ipcMain.handle('island:isOpen', () => Boolean(islandWindow && !islandWindow.isDestroyed()));
  ipcMain.handle('island:toggle', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.close();
      islandWindow = null;
      return false;
    }
    createDesktopIslandWindow();
    return true;
  });
  ipcMain.handle('island:update', (_e, payload: IslandPayload) => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    islandWindow.webContents.executeJavaScript(`window.__updateIsland && window.__updateIsland(${JSON.stringify(payload)})`).catch(() => {});
  });
  ipcMain.on('island:action', (_e, cmd: string) => {
    if (cmd === 'focus') {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      } else if (appReady && !isQuitting) {
        createWindow();
      }
      return;
    }
    if (cmd === 'morph_mini') {
      if (islandWindow && !islandWindow.isDestroyed()) {
        islandWindow.close();
        islandWindow = null;
      }
      if (!miniPlayerWindow || miniPlayerWindow.isDestroyed()) {
        createMiniPlayerWindow();
      }
      sendToMain('island:command', 'morph_mini');
      return;
    }
    sendToMain('island:command', cmd);
  });

  ipcMain.handle('mini:isOpen', () => Boolean(miniPlayerWindow && !miniPlayerWindow.isDestroyed()));
  ipcMain.handle('mini:toggle', () => {
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.close();
      miniPlayerWindow = null;
      return false;
    }
    createMiniPlayerWindow();
    return true;
  });
  ipcMain.handle('mini:update', (_e, payload: IslandPayload) => {
    if (!miniPlayerWindow || miniPlayerWindow.isDestroyed()) return;
    miniPlayerWindow.webContents.executeJavaScript(`window.__updateMini && window.__updateMini(${JSON.stringify(payload)})`).catch(() => {});
  });
  ipcMain.on('mini:action', (_e, cmd: string) => {
    if (cmd === 'focus') {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      } else if (appReady && !isQuitting) {
        createWindow();
      }
      return;
    }
    if (cmd === 'morph_island') {
      if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
        miniPlayerWindow.close();
        miniPlayerWindow = null;
      }
      if (!islandWindow || islandWindow.isDestroyed()) {
        createDesktopIslandWindow();
      }
      sendToMain('mini:command', 'morph_island');
      return;
    }
    sendToMain('mini:command', cmd);
  });

  // ---- Creative Export (PNG / WebM / MP4 / WAV) ----
  ipcMain.handle(
    'export:saveFile',
    async (_e, opts: { defaultName: string; dataBase64: string; kind: 'png' | 'webm' | 'mp4' | 'wav' }) => {
      if (!mainWindow) return { ok: false, error: 'Window unavailable' };
      const filters =
        opts.kind === 'png'
          ? [{ name: 'PNG Image', extensions: ['png'] }]
          : opts.kind === 'wav'
            ? [{ name: 'WAV Audio', extensions: ['wav'] }]
            : opts.kind === 'mp4'
              ? [{ name: 'MP4 Video', extensions: ['mp4'] }, { name: 'WebM Video', extensions: ['webm'] }]
              : [{ name: 'WebM Video', extensions: ['webm'] }];
      const res = await dialog.showSaveDialog(mainWindow, {
        defaultPath: opts.defaultName,
        filters,
      });
      if (res.canceled || !res.filePath) return { ok: false };
      try {
        const raw = Buffer.from(opts.dataBase64, 'base64');
        if (opts.kind === 'mp4' && res.filePath.toLowerCase().endsWith('.mp4')) {
          const tmpWebm = path.join(os.tmpdir(), `auva-vid-${Date.now()}.webm`);
          fs.writeFileSync(tmpWebm, raw);
          try {
            await new Promise<void>((resolve, reject) => {
              execFile(
                'ffmpeg',
                ['-y', '-i', tmpWebm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', res.filePath!],
                { timeout: 45000 },
                (err) => (err ? reject(err) : resolve())
              );
            });
            try {
              fs.unlinkSync(tmpWebm);
            } catch {}
            return { ok: true, path: res.filePath };
          } catch {
            // Fallback to .webm next to target path if ffmpeg unavailable (cross-drive safe)
            const fallbackPath = res.filePath.replace(/\.mp4$/i, '.webm');
            try {
              fs.renameSync(tmpWebm, fallbackPath);
            } catch {
              fs.copyFileSync(tmpWebm, fallbackPath);
              try {
                fs.unlinkSync(tmpWebm);
              } catch {}
            }
            return { ok: true, path: fallbackPath };
          }
        }
        fs.writeFileSync(res.filePath, raw);
        return { ok: true, path: res.filePath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan file.' };
      }
    }
  );
}

function syncSystemIntegration(s: AppSettings): void {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({
        openAtLogin: Boolean(s.startWithWindows),
        args: ['--minimized'],
      });
    }
  } catch {}

  try {
    globalShortcut.unregisterAll();
    if (s.globalMediaKeys !== false) {
      globalShortcut.register('MediaPlayPause', () => sendToMain('media:command', 'toggle'));
      globalShortcut.register('MediaNextTrack', () => sendToMain('media:command', 'next'));
      globalShortcut.register('MediaPreviousTrack', () => sendToMain('media:command', 'prev'));
    }
    const rawIslandKey = s.islandConfig?.hotkey || 'CommandOrControl+Alt+I';
    const islandKey = rawIslandKey.replace(/\bCtrl\b/gi, 'CommandOrControl');
    if (islandKey) {
      try {
        globalShortcut.register(islandKey, () => {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.close();
            islandWindow = null;
          } else {
            createDesktopIslandWindow();
          }
          sendToMain('media:command', 'island');
        });
      } catch {}
    }
    try {
      globalShortcut.register('CommandOrControl+Alt+M', () => {
        if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
          miniPlayerWindow.close();
          miniPlayerWindow = null;
        } else {
          createMiniPlayerWindow();
        }
        sendToMain('media:command', 'mini');
      });
    } catch {}
  } catch {}
}

function setupTray(): void {
  if (tray) return;
  try {
    const iconPath = resolveAppIconPath();
    if (!iconPath) return;
    const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('AuvaDesk');
    const menu = Menu.buildFromTemplate([
      {
        label: 'Buka AuvaDesk',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            createWindow();
          }
        },
      },
      { type: 'separator' },
      { label: 'Putar / Jeda', click: () => sendToMain('media:command', 'toggle') },
      { label: 'Lagu Berikutnya', click: () => sendToMain('media:command', 'next') },
      { label: 'Lagu Sebelumnya', click: () => sendToMain('media:command', 'prev') },
      { type: 'separator' },
      {
        label: 'Dynamic Island',
        click: () => {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.close();
            islandWindow = null;
          } else {
            createDesktopIslandWindow();
          }
        },
      },
      {
        label: 'Pemutar Mini',
        click: () => {
          if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
            miniPlayerWindow.close();
            miniPlayerWindow = null;
          } else {
            createMiniPlayerWindow();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Keluar AuvaDesk',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      } else {
        createWindow();
      }
    });
  } catch {}
}

function createDesktopIslandWindow(): void {
  const { width: screenW } = screen.getPrimaryDisplay().workAreaSize;
  const cfg = store?.getSettings().islandConfig;
  const w = 420;
  const h = 118;
  const posX =
    cfg?.position === 'left'
      ? 24
      : cfg?.position === 'right'
        ? Math.max(24, screenW - w - 24)
        : Math.round((screenW - w) / 2);

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI',system-ui,sans-serif;}
  body{background:transparent;overflow:hidden;user-select:none;padding:4px 6px;}
  .island{width:100%;border-radius:26px;background:rgba(14,14,18,0.92);border:1px solid rgba(255,255,255,0.16);color:#f4f4f6;backdrop-filter:blur(20px);padding:9px 14px;position:relative;overflow:hidden;transition:all .22s cubic-bezier(.22,1,.36,1);box-shadow:0 12px 32px rgba(0,0,0,0.45);-webkit-app-region:drag;}
  .island.notch{border-top-left-radius:10px;border-top-right-radius:10px;}
  .island.skin-light{background:rgba(246,246,249,0.94);color:#141418;border-color:rgba(0,0,0,0.12);}
  .island.skin-glass{background:rgba(18,18,24,0.72);border-color:rgba(255,255,255,0.24);}
  .island.skin-cover{background:linear-gradient(135deg, var(--acc, #d97736) 0%, rgba(18,18,22,0.92) 78%);}
  .row{display:flex;align-items:center;gap:10px;}
  .art-wrap{position:relative;width:44px;height:44px;flex-shrink:0;}
  .art{width:44px;height:44px;border-radius:11px;object-fit:cover;background:#24242b;transition:border-radius .2s;}
  .art.circle{border-radius:999px;}
  .art.vinyl{border-radius:999px;animation:spin 7s linear infinite;border:2px solid rgba(255,255,255,0.2);}
  .art.paused{animation-play-state:paused;}
  @keyframes spin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}
  .meta{flex:1;min-width:0;cursor:pointer;-webkit-app-region:no-drag;}
  .t{font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .a{font-size:11px;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}
  .lyr{font-size:11px;color:var(--acc, #f3a46d);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px;font-weight:600;}
  .viz{display:flex;align-items:flex-end;gap:2px;height:18px;padding:0 2px;}
  .viz span{width:3px;border-radius:3px;background:var(--acc, #d97736);height:4px;transition:height .1s linear;}
  .ctrls{display:flex;align-items:center;gap:4px;-webkit-app-region:no-drag;}
  button{width:28px;height:28px;border-radius:999px;border:none;background:rgba(255,255,255,0.1);color:inherit;cursor:pointer;font-size:11px;display:flex;align-items:center;justify-content:center;}
  button:hover{background:rgba(255,255,255,0.22);}
  button.play{background:var(--acc, #d97736);color:#111;font-weight:800;}
  .sub{display:flex;align-items:center;justify-content:space-between;margin-top:7px;font-size:10.5px;opacity:.8;-webkit-app-region:no-drag;}
  .bar{position:absolute;left:14px;right:14px;bottom:3px;height:2.5px;background:rgba(255,255,255,0.14);border-radius:99px;overflow:hidden;}
  .fill{height:100%;width:0%;background:var(--acc, #d97736);transition:width .25s linear;}
  .notice{font-size:11px;color:#34d399;font-weight:600;margin-top:3px;}
</style></head><body>
<div id="box" class="island">
  <div class="row">
    <div class="art-wrap"><img id="art" class="art" src="" alt=""></div>
    <div class="meta" id="focusBtn" title="Klik buka AuvaDesk | Scroll untuk volume">
      <div class="t" id="title">AuvaDesk</div>
      <div class="a" id="artist">Belum ada lagu diputar</div>
      <div class="lyr" id="lyric" style="display:none"></div>
      <div class="notice" id="notice" style="display:none"></div>
    </div>
    <div class="viz" id="viz"><span></span><span></span><span></span><span></span><span></span></div>
    <div class="ctrls">
      <button id="like" title="Suka">&#9825;</button>
      <button id="prev" title="Sebelumnya">&#9664;</button>
      <button id="toggle" class="play" title="Putar/Jeda">&#9654;</button>
      <button id="next" title="Berikutnya">&#9654;&#9654;</button>
      <button id="toMini" title="Ubah ke Pemutar Mini">&#9635;</button>
    </div>
  </div>
  <div class="sub">
    <span id="timeTxt">0:00 / 0:00</span>
    <span id="clockTxt"></span>
  </div>
  <div class="bar" id="bar"><div id="fill" class="fill"></div></div>
</div>
<script>
  const { ipcRenderer } = require('electron');
  const send = (c) => ipcRenderer.send('island:action', c);
  document.getElementById('like').onclick = () => send('like');
  document.getElementById('prev').onclick = () => send('prev');
  document.getElementById('toggle').onclick = () => send('toggle');
  document.getElementById('next').onclick = () => send('next');
  document.getElementById('toMini').onclick = () => send('morph_mini');
  document.getElementById('focusBtn').onclick = () => send('focus');
  let wheelMode = 'volume';
  window.addEventListener('wheel', (e) => {
    if (wheelMode === 'none') return;
    if (wheelMode === 'volume') send(e.deltaY < 0 ? 'vol_up' : 'vol_down');
    else if (wheelMode === 'track') send(e.deltaY < 0 ? 'prev' : 'next');
    else if (wheelMode === 'seek') send(e.deltaY < 0 ? 'seek_fwd' : 'seek_back');
  }, { passive: true });
  const fmt = (s) => { const m = Math.floor((s||0)/60); const r = Math.floor((s||0)%60); return m + ':' + String(r).padStart(2,'0'); };
  setInterval(() => {
    const d = new Date();
    document.getElementById('clockTxt').textContent = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  }, 1000);
  window.__updateIsland = (p) => {
    const box = document.getElementById('box');
    const cfg = p.config || {};
    wheelMode = cfg.wheelAction || 'volume';
    box.style.setProperty('--acc', p.accentHex || '#d97736');
    box.className = 'island' + (cfg.notchCurve ? ' notch' : '') + (cfg.skin === 'light' ? ' skin-light' : cfg.skin === 'glass' ? ' skin-glass' : cfg.skin === 'cover' || cfg.skin === 'blur_cover' ? ' skin-cover' : '');
    document.getElementById('title').textContent = p.title || 'AuvaDesk';
    document.getElementById('artist').textContent = p.artist || '';
    const art = document.getElementById('art');
    if (p.thumbnailUrl) { art.src = p.thumbnailUrl; art.style.display = 'block'; }
    else { art.style.display = 'none'; }
    art.className = 'art ' + (cfg.coverShape || 'square') + (p.isPlaying ? '' : ' paused');
    document.getElementById('toggle').innerHTML = p.isPlaying ? '&#10074;&#10074;' : '&#9654;';
    document.getElementById('like').innerHTML = p.liked ? '&#9829;' : '&#9825;';
    document.getElementById('fill').style.width = Math.max(0, Math.min(100, (p.progress || 0) * 100)) + '%';
    document.getElementById('bar').style.display = cfg.progressStyle === 'none' ? 'none' : 'block';
    document.getElementById('timeTxt').textContent = fmt(p.currentSec) + ' / ' + fmt(p.durationSec);
    const lyr = document.getElementById('lyric');
    if (cfg.lyricsMode !== 'off' && p.lyricLine) { lyr.textContent = p.lyricLine; lyr.style.display = 'block'; }
    else { lyr.style.display = 'none'; }
    const ntc = document.getElementById('notice');
    if (p.notice) { ntc.textContent = p.notice; ntc.style.display = 'block'; } else { ntc.style.display = 'none'; }
    const viz = document.getElementById('viz');
    viz.style.display = cfg.visualizer === 'off' ? 'none' : 'flex';
    const bars = Array.isArray(p.spectrum) && p.spectrum.length >= 5 ? p.spectrum : [0.2,0.5,0.8,0.4,0.3];
    Array.from(viz.children).forEach((el, idx) => {
      const h = p.isPlaying ? Math.max(4, Math.round((bars[idx] || 0.25) * 18)) : 4;
      el.style.height = h + 'px';
    });
  };
</script></body></html>`;

  const island = new BrowserWindow({
    width: w,
    height: h,
    x: posX,
    y: cfg?.notchCurve ? 0 : 12,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  if (cfg?.hideFromCapture) island.setContentProtection(true);
  island.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  island.on('closed', () => {
    islandWindow = null;
  });
  islandWindow = island;
}

function createMiniPlayerWindow(): void {
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
  const cfg = store?.getSettings().miniPlayerConfig;
  const w = 310;
  const h = 196;

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI',system-ui,sans-serif;}
  body{background:transparent;overflow:hidden;user-select:none;padding:8px;}
  .card{width:100%;height:180px;border-radius:20px;background:rgba(16,16,22,0.92);border:1px solid rgba(255,255,255,0.16);color:#f4f4f6;backdrop-filter:blur(22px);padding:12px;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden;-webkit-app-region:drag;box-shadow:0 16px 38px rgba(0,0,0,0.48);transition:opacity .25s ease, transform .18s ease;}
  .card.skin-cover{background:linear-gradient(160deg, var(--acc, #d97736) 0%, rgba(14,14,18,0.95) 85%);}
  .top{display:flex;gap:11px;align-items:center;}
  .art{width:62px;height:62px;border-radius:13px;object-fit:cover;background:#24242b;flex-shrink:0;transition:transform .2s ease;}
  .art.circle,.art.vinyl{border-radius:999px;}
  .art.vinyl{animation:spin 8s linear infinite;}
  .art.paused{animation-play-state:paused;}
  @keyframes spin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}
  .meta{flex:1;min-width:0;-webkit-app-region:no-drag;cursor:pointer;}
  .t{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .a{font-size:11.5px;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;}
  .lyr{font-size:11.5px;color:var(--acc, #f3a46d);margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;}
  .prog{height:4px;border-radius:99px;background:rgba(255,255,255,0.14);overflow:hidden;margin:6px 0;}
  .fill{height:100%;width:0%;background:var(--acc, #d97736);transition:width .25s linear;}
  .ctrls{display:flex;align-items:center;justify-content:space-between;-webkit-app-region:no-drag;}
  .grp{display:flex;gap:6px;align-items:center;}
  button{width:30px;height:30px;border-radius:999px;border:none;background:rgba(255,255,255,0.1);color:inherit;cursor:pointer;font-size:12px;display:flex;align-items:center;justify-content:center;}
  button:hover{background:rgba(255,255,255,0.22);}
  button.play{width:36px;height:36px;background:var(--acc, #d97736);color:#111;font-weight:800;}
</style></head><body>
<div id="card" class="card">
  <div class="top">
    <img id="art" class="art" src="" alt="">
    <div class="meta" id="focusBtn" title="Klik buka AuvaDesk">
      <div class="t" id="title">AuvaDesk</div>
      <div class="a" id="artist">Pemutar Mini</div>
      <div class="lyr" id="lyric"></div>
    </div>
  </div>
  <div>
    <div class="prog"><div id="fill" class="fill"></div></div>
    <div class="ctrls">
      <div class="grp">
        <button id="like" title="Suka">&#9825;</button>
        <button id="shuffle" title="Acak">&#8645;</button>
      </div>
      <div class="grp">
        <button id="prev" title="Sebelumnya">&#9664;</button>
        <button id="toggle" class="play" title="Putar/Jeda">&#9654;</button>
        <button id="next" title="Berikutnya">&#9654;&#9654;</button>
      </div>
      <div class="grp">
        <button id="toIsland" title="Kembali ke Dynamic Island">&#8593;</button>
      </div>
    </div>
  </div>
</div>
<script>
  const { ipcRenderer } = require('electron');
  const send = (c) => ipcRenderer.send('mini:action', c);
  document.getElementById('like').onclick = () => send('like');
  document.getElementById('shuffle').onclick = () => send('shuffle');
  document.getElementById('prev').onclick = () => send('prev');
  document.getElementById('toggle').onclick = () => send('toggle');
  document.getElementById('next').onclick = () => send('next');
  document.getElementById('toIsland').onclick = () => send('morph_island');
  document.getElementById('focusBtn').onclick = () => send('focus');
  window.addEventListener('wheel', (e) => {
    send(e.deltaY < 0 ? 'vol_up' : 'vol_down');
  }, { passive: true });
  window.__updateMini = (p) => {
    const card = document.getElementById('card');
    const cfg = p.miniConfig || {};
    card.style.setProperty('--acc', p.accentHex || '#d97736');
    card.className = 'card' + (cfg.skin === 'cover' || cfg.skin === 'blur_cover' ? ' skin-cover' : '');
    document.getElementById('title').textContent = p.title || 'AuvaDesk';
    document.getElementById('artist').textContent = p.artist || 'Pemutar Mini';
    document.getElementById('lyric').textContent = p.lyricLine || '';
    const art = document.getElementById('art');
    if (p.thumbnailUrl) { art.src = p.thumbnailUrl; art.style.display = 'block'; } else { art.style.display = 'none'; }
    art.className = 'art ' + (cfg.coverShape || 'square') + (p.isPlaying ? '' : ' paused');
    document.getElementById('toggle').innerHTML = p.isPlaying ? '&#10074;&#10074;' : '&#9654;';
    document.getElementById('like').innerHTML = p.liked ? '&#9829;' : '&#9825;';
    document.getElementById('fill').style.width = Math.max(0, Math.min(100, (p.progress || 0) * 100)) + '%';
  };
</script></body></html>`;

  const mini = new BrowserWindow({
    width: w,
    height: h,
    x: Math.max(24, screenW - w - 24),
    y: Math.max(24, screenH - h - 24),
    frame: false,
    transparent: true,
    alwaysOnTop: cfg?.alwaysOnTop !== false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  if (cfg?.hideFromCapture) mini.setContentProtection(true);
  mini.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  mini.on('closed', () => {
    miniPlayerWindow = null;
  });
  miniPlayerWindow = mini;
}

function createWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  const iconPath = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0F0F12',
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  mainWindow = win;

  let shown = false;
  const revealWindow = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    win.show();
    win.focus();
  };

  win.once('ready-to-show', revealWindow);
  const showFallbackTimer = setTimeout(revealWindow, 4000);

  win.on('maximize', () => sendToMain('window:maximized', true));
  win.on('unmaximize', () => sendToMain('window:maximized', false));

  win.on('close', (e) => {
    if (!isQuitting && store?.getSettings().closeToTray && tray) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    clearTimeout(showFallbackTimer);
    if (mainWindow === win) mainWindow = null;
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.destroy();
      islandWindow = null;
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.destroy();
      miniPlayerWindow = null;
    }
    ytSession.destroy();
    if (process.platform !== 'darwin' && !isQuitting) {
      app.quit();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

if (gotSingleInstanceLock) {
  app
    .whenReady()
    .then(async () => {
      const userData = app.getPath('userData');
      const resourcesDir = getResourcesDir();
      coverCacheDir = path.join(userData, 'covers');
      store = new AuvaStore(userData);
      await store.init();

      publishConfigMgr = new PublishConfigManager(userData, resourcesDir);
      chromeOAuth = new GoogleChromeOAuth(userData, publishConfigMgr);
      appUpdater = new AppAutoUpdater(publishConfigMgr);
      const initialSettings = store.getSettings();
      appUpdater.init(initialSettings.autoCheckUpdates !== false);
      appUpdater.onStateChanged((st) => {
        sendToMain('updater:state', st);
      });

      downloader = new OfflineDownloader(userData, store);
      downloader.onProgress((item) => {
        sendToMain('downloads:progress', item);
      });

      liveRoom.onStateChanged((st) => {
        sendToMain('live:changed', st);
      });
      liveRoom.onHostAction({
        onSkip: () => sendToMain('media:command', 'next'),
        onApproveSong: () => {},
      });

      tanya = new TanyaEngine(resourcesDir);
      tanya.init();

      configureInnerTubeSession({
        getAuthHeaders: () => ytSession.getAuthHeaders(),
      });

      ytSession.onAccountChanged((info) => {
        if (!chromeOAuth.isSignedIn()) {
          sendToMain('auth:changed', {
            ...info,
            authMode: info.signedIn ? 'yt_session' : null,
            oauthConfigured: publishConfigMgr.isOAuthConfigured(),
          });
        }
      });

      await startMediaProxyServer();
      store.setMediaBaseUrl(mediaBaseUrl);
      registerIpc();
      setupTray();
      syncSystemIntegration(initialSettings);
      powerMonitor.on('on-battery', () => {
        sendToMain('system:power', { onBattery: true, notice: 'Memakai baterai' });
      });
      powerMonitor.on('on-ac', () => {
        sendToMain('system:power', { onBattery: false, notice: 'Pengisi daya terpasang' });
      });

      appReady = true;
      createWindow();

      // Check for delta updates silently in background on packaged release builds
      if (app.isPackaged && initialSettings.autoCheckUpdates !== false) {
        const updateCheckTimer = setTimeout(() => {
          if (!isQuitting) appUpdater.checkForUpdates().catch(() => {});
        }, 4500);
        updateCheckTimer.unref?.();
      }

      app.on('activate', () => {
        if (!mainWindow || mainWindow.isDestroyed()) createWindow();
      });
    })
    .catch((err) => {
      console.error('[AuvaDesk] Fatal startup error:', err);
      dialog.showErrorBox(
        'AuvaDesk gagal dibuka',
        `Terjadi kesalahan saat memulai AuvaDesk:\n${err instanceof Error ? err.message : String(err)}`
      );
      app.quit();
    });

  app.on('before-quit', () => {
    isQuitting = true;
    try {
      globalShortcut.unregisterAll();
    } catch {}
    store?.persistNow();
    if (mediaServer) {
      try {
        mediaServer.close();
        mediaServer.closeAllConnections?.();
      } catch {}
      mediaServer = null;
    }
    chromeOAuth?.cancelPendingSignIn();
    ytSession.destroy();
    liveRoom.leaveRoom().catch(() => {});
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.destroy();
      islandWindow = null;
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.destroy();
      miniPlayerWindow = null;
    }
    if (tray) {
      try {
        tray.destroy();
      } catch {}
      tray = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !store?.getSettings().closeToTray) app.quit();
  });
}
