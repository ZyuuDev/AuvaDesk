import fs from 'node:fs';
import path from 'node:path';
import { net } from 'electron';
import type { DownloadItem, Song } from '../shared/types';
import type { AuvaStore } from './db';
import { resolveDirectDownloadStream } from './innertube';
import { ytSession } from './ytSession';

export class OfflineDownloader {
  private downloadsDir: string;
  private activeDownloads = new Map<string, DownloadItem>();
  private inFlight = new Map<string, Promise<DownloadItem>>();
  private onProgressCb: ((item: DownloadItem) => void) | null = null;

  constructor(userDataDir: string, private store: AuvaStore) {
    this.downloadsDir = path.join(userDataDir, 'downloads');
    fs.mkdirSync(this.downloadsDir, { recursive: true });
  }

  onProgress(cb: (item: DownloadItem) => void): void {
    this.onProgressCb = cb;
  }

  getDownloadsDir(): string {
    return this.downloadsDir;
  }

  getDownloadedFilePath(songId: string): string | null {
    const rec = this.store.getDownloadBySongId(songId);
    if (rec && rec.state === 'done' && rec.filePath && fs.existsSync(rec.filePath)) {
      return rec.filePath;
    }
    return null;
  }

  listDownloads(): DownloadItem[] {
    const saved = this.store.getAllDownloads();
    const map = new Map<string, DownloadItem>();
    for (const d of saved) map.set(d.songId, d);
    for (const [k, v] of this.activeDownloads.entries()) map.set(k, v);
    return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  deleteDownload(songId: string): void {
    const rec = this.store.getDownloadBySongId(songId);
    if (rec?.filePath && fs.existsSync(rec.filePath)) {
      try {
        fs.unlinkSync(rec.filePath);
      } catch {
        // Ignore busy file
      }
    }
    this.activeDownloads.delete(songId);
    this.store.deleteDownloadRecord(songId);
  }

  deleteAllDownloads(): void {
    for (const d of this.store.getAllDownloads()) {
      if (d.filePath && fs.existsSync(d.filePath)) {
        try {
          fs.unlinkSync(d.filePath);
        } catch {}
      }
    }
    this.activeDownloads.clear();
    this.store.clearAllDownloads();
  }

  async downloadSong(song: Song): Promise<DownloadItem> {
    const running = this.inFlight.get(song.id);
    if (running) return running;

    const job = this.runDownload(song).finally(() => {
      this.inFlight.delete(song.id);
    });
    this.inFlight.set(song.id, job);
    return job;
  }

  private async runDownload(song: Song): Promise<DownloadItem> {
    this.store.upsertSong(song);
    const existing = this.getDownloadedFilePath(song.id);
    if (existing) {
      const rec = this.store.getDownloadBySongId(song.id)!;
      return rec;
    }

    const now = Date.now();
    const item: DownloadItem = {
      songId: song.id,
      song,
      state: 'downloading',
      bytes: 0,
      totalBytes: 0,
      filePath: null,
      mimeType: 'audio/webm',
      error: null,
      createdAt: now,
      doneAt: null,
    };
    this.activeDownloads.set(song.id, item);
    this.store.saveDownloadRecord(item);
    this.onProgressCb?.({ ...item });

    let ws: fs.WriteStream | null = null;
    let tmpPath: string | null = null;

    try {
      // Fast primary path: direct full-length audio stream (0.4s resolve, ~2s full download)
      const direct = await resolveDirectDownloadStream(song.id);
      let streamUrl: string;
      let contentLength: number;
      let mimeType: string;
      let userAgent: string;
      let useQueryRange = false;

      if (direct) {
        streamUrl = direct.url;
        contentLength = direct.contentLength;
        mimeType = direct.mimeType;
        userAgent = direct.userAgent;
      } else {
        const full = await ytSession.resolveFullTrackStream(song.id, 251);
        if (!full || !full.baseUrl || full.contentLength <= 0) {
          throw new Error('Gagal mendapatkan sumber audio penuh untuk unduhan.');
        }
        streamUrl = full.baseUrl;
        contentLength = full.contentLength;
        mimeType = full.mimeType;
        userAgent = full.userAgent;
        useQueryRange = true;
      }

      const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
      const safeId = song.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const outPath = path.join(this.downloadsDir, `${safeId}.${ext}`);
      tmpPath = `${outPath}.part`;

      item.totalBytes = contentLength;
      item.mimeType = mimeType;
      this.onProgressCb?.({ ...item });

      ws = fs.createWriteStream(tmpPath);
      const CHUNK = 1024 * 1024;
      for (let pos = 0; pos < contentLength; pos += CHUNK) {
        const end = Math.min(pos + CHUNK - 1, contentLength - 1);
        let reqUrl = streamUrl;
        const hdrs: Record<string, string> = {
          'User-Agent': userAgent,
          Accept: '*/*',
        };
        if (useQueryRange) {
          const u = new URL(streamUrl);
          u.searchParams.set('range', `${pos}-${end}`);
          reqUrl = u.toString();
          hdrs.Origin = 'https://music.youtube.com';
          hdrs.Referer = 'https://music.youtube.com/';
        } else {
          hdrs.Range = `bytes=${pos}-${end}`;
        }

        const res = await net.fetch(reqUrl, {
          headers: hdrs,
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} saat mengunduh`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (!ws.write(buf)) {
          await new Promise<void>((resolve, reject) => {
            ws!.once('drain', resolve);
            ws!.once('error', reject);
          });
        }
        item.bytes += buf.byteLength;
        this.onProgressCb?.({ ...item });
      }

      const streamToFinish = ws;
      await new Promise<void>((resolve, reject) => {
        streamToFinish.on('finish', resolve);
        streamToFinish.on('error', reject);
        streamToFinish.end();
      });
      ws = null;

      fs.renameSync(tmpPath, outPath);
      tmpPath = null;
      item.state = 'done';
      item.filePath = outPath;
      item.doneAt = Date.now();
      this.store.saveDownloadRecord(item);
      this.activeDownloads.delete(song.id);
      this.onProgressCb?.({ ...item });
      return item;
    } catch (err) {
      if (ws && !ws.destroyed) {
        ws.destroy();
      }
      if (tmpPath && fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {}
      }
      item.state = 'error';
      item.error = err instanceof Error ? err.message : 'Unduhan gagal';
      this.store.saveDownloadRecord(item);
      this.activeDownloads.delete(song.id);
      this.onProgressCb?.({ ...item });
      return item;
    }
  }
}
