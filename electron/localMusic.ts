import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../shared/types';
import type { AuvaStore } from './db';

type ParseFileFn = (filePath: string, options?: { duration?: boolean }) => Promise<{
  common: {
    title?: string;
    artist?: string;
    artists?: string[];
    album?: string;
    picture?: Array<{ data: Uint8Array; format?: string }>;
  };
  format: {
    duration?: number;
    codec?: string;
    bitrate?: number;
    sampleRate?: number;
  };
}>;

let cachedParseFile: ParseFileFn | null = null;
async function getParseFile(): Promise<ParseFileFn | null> {
  if (cachedParseFile) return cachedParseFile;
  try {
    const dynImport = new Function('specifier', 'return import(specifier)') as (
      s: string
    ) => Promise<{ parseFile?: ParseFileFn }>;
    const mod = await dynImport('music-metadata');
    cachedParseFile = mod.parseFile ?? null;
    return cachedParseFile;
  } catch {
    return null;
  }
}

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.wma']);

function walkAudioFiles(dir: string, out: string[] = [], depth = 0): string[] {
  if (depth > 5 || !fs.existsSync(dir)) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkAudioFiles(full, out, depth + 1);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) out.push(full);
    }
  }
  return out;
}

export async function scanLocalFolder(
  folder: string,
  store: AuvaStore,
  coverCacheDir: string,
  mediaBaseUrl = ''
): Promise<{ totalFiles: number; addedCount: number }> {
  fs.mkdirSync(coverCacheDir, { recursive: true });
  const files = walkAudioFiles(folder);
  let addedCount = 0;

  for (const filePath of files) {
    try {
      const stat = fs.statSync(filePath);
      const hash = crypto.createHash('sha1').update(filePath.toLowerCase()).digest('hex').slice(0, 16);
      const songId = `local_${hash}`;

      let title = path.basename(filePath, path.extname(filePath));
      let artistNames = 'File Lokal';
      let albumTitle: string | null = path.basename(path.dirname(filePath));
      let durationSec = 0;
      let thumbnailUrl: string | null = null;
      let codec = path.extname(filePath).slice(1).toUpperCase();
      let bitrateBps = 0;
      let sampleRateHz: number | null = null;

      try {
        const parseFileFn = await getParseFile();
        if (!parseFileFn) throw new Error('metadata parser unavailable');
        const meta = await parseFileFn(filePath, { duration: true });
        if (meta.common.title) title = meta.common.title;
        if (meta.common.artists?.length) artistNames = meta.common.artists.join(', ');
        else if (meta.common.artist) artistNames = meta.common.artist;
        if (meta.common.album) albumTitle = meta.common.album;
        if (meta.format.duration) durationSec = Math.round(meta.format.duration);
        if (meta.format.codec) codec = meta.format.codec;
        if (meta.format.bitrate) bitrateBps = Math.round(meta.format.bitrate);
        if (meta.format.sampleRate) sampleRateHz = meta.format.sampleRate;

        const pic = meta.common.picture?.[0];
        if (pic && pic.data?.length) {
          const ext = pic.format?.includes('png') ? 'png' : 'jpg';
          const coverPath = path.join(coverCacheDir, `${songId}.${ext}`);
          if (!fs.existsSync(coverPath)) {
            fs.writeFileSync(coverPath, Buffer.from(pic.data));
          }
          thumbnailUrl = mediaBaseUrl
            ? `${mediaBaseUrl}/cover/${encodeURIComponent(`${songId}.${ext}`)}`
            : null;
        }
      } catch {
        // Fallback to filename metadata
      }

      const song: Song = {
        id: songId,
        title,
        artistNames,
        artistIds: '',
        albumId: null,
        albumTitle,
        durationSec: durationSec || null,
        thumbnailUrl,
        explicit: false,
        isVideo: false,
        likedAt: null,
        addedAt: Date.now(),
        source: 'local',
        localPath: filePath,
        codec,
        bitrateBps: bitrateBps || null,
        sampleRateHz,
      };

      store.upsertLocalFile(song, {
        uri: filePath,
        folder,
        fileName: path.basename(filePath),
        dateModified: Math.round(stat.mtimeMs),
        durationSec,
        sizeBytes: stat.size,
      });
      if (codec || bitrateBps) {
        store.saveHeardStream(songId, null, codec, bitrateBps, sampleRateHz);
      }
      addedCount++;
    } catch {
      // Skip unreadable file
    }
  }

  return { totalFiles: files.length, addedCount };
}
