import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, net, screen, shell } from 'electron';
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
import { importPlaylistOrTrackFromLink } from './importer';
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
          const IOS_HARD_LIMIT = 1048576; // YouTube IOS client enforces 1 MiB byte cap without PO-token

          // If this entry uses a 1 MiB-capped fallback client and request starts at/past 1 MiB,
          // ensure full pot+n stream is ready before sending headers
          if (!entry.isFullLength && start >= IOS_HARD_LIMIT && !entry.fullStream) {
            if (entry.upgradePromise) {
              await entry.upgradePromise;
            }
            if (!entry.fullStream) {
              const retryFull = await ytSession.resolveFullTrackStream(entry.videoId, entry.itag, totalLen);
              if (retryFull) entry.fullStream = retryFull;
            }
            if (!entry.fullStream) {
              res.writeHead(502);
              res.end('Full-track audio stream unavailable');
              return;
            }
          }
          if (!entry.isFullLength && start >= IOS_HARD_LIMIT && entry.fullStream && entry.fullStream.contentLength !== totalLen) {
            res.writeHead(409);
            res.end('Stream layout upgraded; reload at current position');
            return;
          }

          const outHeaders: Record<string, string> = {
            'Access-Control-Allow-Origin': '*',
            'Accept-Ranges': 'bytes',
            'Content-Type': entry.info.mimeType || 'audio/webm',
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

          // Stitch closed 512 KB chunks seamlessly into one continuous HTTP response.
          // Chunks below 900 KB start instantly from IOS; once fullStream (pot+n) is ready or pos >= 900 KB,
          // seamlessly hot-swap to the full-length authenticated Chromium URL so audio NEVER stops at 0:57!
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

          const fetchChunkFromFull = async (pos: number, chunkEnd: number) => {
            const full = entry.fullStream;
            if (!full || full.contentLength !== totalLen) return null;
            const cappedEnd = Math.min(chunkEnd, full.contentLength - 1);
            if (pos > cappedEnd) return null;
            const u = new URL(full.baseUrl);
            u.searchParams.set('range', `${pos}-${cappedEnd}`);
            const hdrs: Record<string, string> = {
              'User-Agent': full.userAgent,
              Origin: full.origin,
              Referer: full.referer,
              Accept: '*/*',
            };
            let resp = await fetchUpstreamChunk(u.toString(), hdrs);
            // If CDN rejected with 403 past 1 MiB, refresh full stream once and retry
            if (resp && resp.status === 403 && pos >= IOS_HARD_LIMIT) {
              resp.body?.cancel().catch(() => {});
              ytSession.invalidateCachedStream(entry.videoId);
              const refreshed = await ytSession.resolveFullTrackStream(entry.videoId, entry.itag);
              if (refreshed && refreshed.contentLength === totalLen) {
                entry.fullStream = refreshed;
                const u2 = new URL(refreshed.baseUrl);
                u2.searchParams.set('range', `${pos}-${cappedEnd}`);
                resp = await fetchUpstreamChunk(u2.toString(), {
                  'User-Agent': refreshed.userAgent,
                  Origin: refreshed.origin,
                  Referer: refreshed.referer,
                  Accept: '*/*',
                });
              }
            }
            return resp;
          };

          for (let pos = start; pos <= reqEnd && !closed; ) {
            const rawEnd = Math.min(pos + CHUNK_SIZE - 1, reqEnd);
            let chunkEnd = rawEnd;
            let upstream: globalThis.Response | null = null;

            if (entry.isFullLength && !entry.fullStream) {
              // Full-length direct client: stream every 512 KB chunk cleanly to EOF via Chromium net.fetch (HTTP/2 + QUIC)
              upstream = await fetchUpstreamChunk(entry.directUrl, {
                'User-Agent': entry.userAgent,
                Accept: '*/*',
                Range: `bytes=${pos}-${chunkEnd}`,
              });
            } else if (entry.fullStream && entry.fullStream.contentLength === totalLen) {
              // Full-length Chromium PO-token stream with matching byte layout
              upstream = await fetchChunkFromFull(pos, chunkEnd);
            } else if (pos < IOS_HARD_LIMIT) {
              // Fast-start any bytes strictly below 1 MiB immediately from fallback IOS while background upgrade finishes
              chunkEnd = Math.min(rawEnd, IOS_HARD_LIMIT - 1);
              upstream = await fetchUpstreamChunk(entry.directUrl, {
                'User-Agent': entry.userAgent,
                Accept: '*/*',
                Range: `bytes=${pos}-${chunkEnd}`,
              });
              if ((!upstream || !upstream.ok) && entry.upgradePromise) {
                upstream?.body?.cancel().catch(() => {});
                await entry.upgradePromise;
                upstream = await fetchChunkFromFull(pos, chunkEnd);
              }
            } else {
              // Past 1 MiB (~57s) on capped fallback client: use upgraded full pot+n stream
              if (!entry.fullStream && entry.upgradePromise) {
                await entry.upgradePromise;
              }
              if (!entry.fullStream) {
                const retryFull = await ytSession.resolveFullTrackStream(entry.videoId, entry.itag, totalLen);
                if (retryFull) entry.fullStream = retryFull;
              }
              upstream = await fetchChunkFromFull(pos, chunkEnd);
            }

            if (!upstream || !upstream.ok || !upstream.body) {
              // Destroy socket if stream layout mismatched mid-response so <audio> immediately triggers seamless recovery
              if (entry.fullStream && entry.fullStream.contentLength !== totalLen) {
                res.destroy();
              }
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
      const detected = detectChorusFromLyrics(cachedLyr.synced, durationSec);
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
    const fetched = await fetchLyricsMultiProvider(song, savedPick);
    if (fetched) {
      if (preferredSource) store.saveLyricsPick(song.id, fetched.source);
      store.saveLyrics(fetched);
      return { ...fetched, availableSources: [...LYRICS_PROVIDERS] };
    }
    return null;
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
  ipcMain.handle('stats:clearSearches', () => store.clearSearchHistory());

  ipcMain.handle('import:link', (_e, url: string) => importPlaylistOrTrackFromLink(url, store));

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
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8')) as Record<string, unknown>;
      const out = store.restoreBackupData(parsed);
      return { ok: true, ...out };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Restore failed' };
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
    ytSession.resolveFullTrackStream(songId, 251).catch(() => {});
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

  // ---- Desktop Island (Floating Compact Always-On-Top Mini Player) ----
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
  ipcMain.on('island:action', (_e, cmd: 'toggle' | 'next' | 'prev' | 'focus') => {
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
    sendToMain('island:command', cmd);
  });

  // ---- Creative Export (PNG / WebM / MP4 via ffmpeg if installed) ----
  ipcMain.handle(
    'export:saveFile',
    async (_e, opts: { defaultName: string; dataBase64: string; kind: 'png' | 'webm' | 'mp4' }) => {
      if (!mainWindow) return { ok: false, error: 'Window unavailable' };
      const filters =
        opts.kind === 'png'
          ? [{ name: 'PNG Image', extensions: ['png'] }]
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

function createDesktopIslandWindow(): void {
  const { width: screenW } = screen.getPrimaryDisplay().workAreaSize;
  const w = 348;
  const h = 72;

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI',system-ui,sans-serif;}
  body{background:transparent;overflow:hidden;user-select:none;}
  .pill{width:340px;height:64px;margin:4px;border-radius:22px;background:rgba(16,16,20,0.94);border:1px solid rgba(255,255,255,0.14);color:#f4f4f6;display:flex;align-items:center;gap:10px;padding:8px 12px;-webkit-app-region:drag;position:relative;overflow:hidden;}
  .art{width:44px;height:44px;border-radius:11px;object-fit:cover;background:#24242b;flex-shrink:0;}
  .meta{flex:1;min-width:0;cursor:pointer;-webkit-app-region:no-drag;}
  .t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .a{font-size:11px;color:#a6a6b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}
  .ctrls{display:flex;align-items:center;gap:4px;-webkit-app-region:no-drag;}
  button{width:28px;height:28px;border-radius:999px;border:none;background:rgba(255,255,255,0.08);color:#f4f4f6;cursor:pointer;font-size:12px;display:flex;align-items:center;justify-content:center;}
  button:hover{background:rgba(255,255,255,0.18);}
  button.play{background:#d97736;color:#111;font-weight:700;}
  .bar{position:absolute;left:14px;right:14px;bottom:3px;height:2.5px;background:rgba(255,255,255,0.12);border-radius:99px;overflow:hidden;}
  .fill{height:100%;width:0%;background:#d97736;transition:width .25s linear;}
</style></head><body>
<div class="pill">
  <img id="art" class="art" src="" alt="">
  <div class="meta" id="focusBtn" title="Buka AuvaDesk">
    <div class="t" id="title">AuvaDesk</div>
    <div class="a" id="artist">Belum ada lagu diputar</div>
  </div>
  <div class="ctrls">
    <button id="prev" title="Previous">&#9664;</button>
    <button id="toggle" class="play" title="Play/Pause">&#9654;</button>
    <button id="next" title="Next">&#9654;&#9654;</button>
  </div>
  <div class="bar"><div id="fill" class="fill"></div></div>
</div>
<script>
  const { ipcRenderer } = require('electron');
  document.getElementById('prev').onclick = () => ipcRenderer.send('island:action', 'prev');
  document.getElementById('toggle').onclick = () => ipcRenderer.send('island:action', 'toggle');
  document.getElementById('next').onclick = () => ipcRenderer.send('island:action', 'next');
  document.getElementById('focusBtn').onclick = () => ipcRenderer.send('island:action', 'focus');
  window.__updateIsland = (p) => {
    document.getElementById('title').textContent = p.title || 'AuvaDesk';
    document.getElementById('artist').textContent = p.artist || '';
    const art = document.getElementById('art');
    if (p.thumbnailUrl) { art.src = p.thumbnailUrl; art.style.display = 'block'; }
    else { art.style.display = 'none'; }
    const playBtn = document.getElementById('toggle');
    playBtn.innerHTML = p.isPlaying ? '&#10074;&#10074;' : '&#9654;';
    if (p.accentHex) {
      playBtn.style.background = p.accentHex;
      document.getElementById('fill').style.background = p.accentHex;
    }
    document.getElementById('fill').style.width = Math.max(0, Math.min(100, (p.progress || 0) * 100)) + '%';
  };
</script></body></html>`;

  const island = new BrowserWindow({
    width: w,
    height: h,
    x: Math.round((screenW - w) / 2),
    y: 16,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  island.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  island.on('closed', () => {
    islandWindow = null;
  });
  islandWindow = island;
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

  win.on('closed', () => {
    clearTimeout(showFallbackTimer);
    if (mainWindow === win) mainWindow = null;
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.destroy();
      islandWindow = null;
    }
    // Tear down hidden YouTube resolver/login windows so the app never lingers as a background zombie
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

      tanya = new TanyaEngine(resourcesDir);
      tanya.init();

      configureInnerTubeSession({
        getAuthHeaders: () => ytSession.getAuthHeaders(),
        resolveFullTrackStream: (videoId, preferredItag, expectedClen) =>
          ytSession.resolveFullTrackStream(videoId, preferredItag, expectedClen),
        getCachedFullStream: (videoId) => ytSession.getCachedFullStream(videoId),
        onStreamLayoutUpgraded: (videoId) => {
          sendToMain('music:streamUpgraded', videoId);
        },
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
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
