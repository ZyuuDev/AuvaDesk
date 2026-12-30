import fs from 'node:fs';
import path from 'node:path';
import type { FileImportPreview, ImportResult, Playlist, Song } from '../shared/types';
import type { AuvaStore } from './db';
import { fetchCollectionTracks, fetchSingleVideoTrack, searchYtMusic } from './innertube';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export async function importPlaylistOrTrackFromLink(url: string, store: AuvaStore): Promise<ImportResult> {
  const trimmed = url.trim();
  if (!trimmed) {
    return { ok: false, importedCount: 0, sourceLabel: '', error: 'Tautan kosong.' };
  }

  // 1. YouTube / YouTube Music playlist URL
  const ytListMatch = trimmed.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (ytListMatch) {
    try {
      const col = await fetchCollectionTracks(ytListMatch[1]);
      if (col.songs.length === 0) {
        return {
          ok: false,
          importedCount: 0,
          sourceLabel: 'YouTube Music',
          error: 'Tidak ada lagu ditemukan di tautan playlist ini.',
        };
      }
      const pl = store.createPlaylist(col.title || 'Impor YouTube Music', col.songs, trimmed);
      return { ok: true, playlist: pl, importedCount: col.songs.length, sourceLabel: 'YouTube Music' };
    } catch (err) {
      return {
        ok: false,
        importedCount: 0,
        sourceLabel: 'YouTube Music',
        error: err instanceof Error ? err.message : 'Gagal membaca playlist YouTube Music',
      };
    }
  }

  // 2. Single YouTube / YouTube Music track URL (watch?v=... or youtu.be/...)
  const ytVidMatch =
    trimmed.match(/(?:youtube\.com\/watch\?[^#\s]*v=|youtu\.be\/)([A-Za-z0-9_-]{11})/i) ??
    trimmed.match(/music\.youtube\.com\/watch\?[^#\s]*v=([A-Za-z0-9_-]{11})/i);
  if (ytVidMatch) {
    try {
      const track = await fetchSingleVideoTrack(ytVidMatch[1]);
      if (!track) {
        return { ok: false, importedCount: 0, sourceLabel: 'YouTube Music', error: 'Lagu tidak ditemukan.' };
      }
      store.upsertSong(track);
      const pl = store.createPlaylist(track.title, [track], trimmed);
      return { ok: true, playlist: pl, importedCount: 1, sourceLabel: 'YouTube Music' };
    } catch (err) {
      return {
        ok: false,
        importedCount: 0,
        sourceLabel: 'YouTube Music',
        error: err instanceof Error ? err.message : 'Gagal mengimpor lagu YouTube.',
      };
    }
  }

  // 3. Spotify public track / playlist / album embed parser -> matches on YouTube Music
  const spotMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/i);
  if (spotMatch) {
    const [, kind, spotId] = spotMatch;
    try {
      const embedUrl = `https://open.spotify.com/embed/${kind}/${spotId}`;
      const res = await fetch(embedUrl, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`Spotify embed HTTP ${res.status}`);
      const html = await res.text();
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!nextDataMatch) {
        throw new Error('Metadata Spotify tidak ditemukan pada tautan tersebut.');
      }
      const nextData = JSON.parse(nextDataMatch[1]) as Record<string, unknown>;
      const entity = (
        ((nextData.props as Record<string, unknown>)?.pageProps as Record<string, unknown>)?.state as Record<
          string,
          unknown
        >
      )?.data as Record<string, unknown> | undefined;
      const item = (entity?.entity as Record<string, unknown>) ?? {};
      const title = String(item.name ?? item.title ?? `Spotify ${kind}`);

      const queries: string[] = [];
      if (kind === 'track') {
        const artists = Array.isArray(item.artists)
          ? (item.artists as Array<{ name?: string }>).map((a) => a.name).filter(Boolean).join(' ')
          : '';
        queries.push(`${title} ${artists}`.trim());
      } else if (Array.isArray(item.trackList)) {
        for (const t of (item.trackList as Array<{ title?: string; subtitle?: string }>).slice(0, 30)) {
          if (t.title) queries.push(`${t.title} ${t.subtitle ?? ''}`.trim());
        }
      }

      const matchedSongs: Song[] = [];
      for (const q of queries) {
        const sr = await searchYtMusic(q);
        if (sr.songs[0]) matchedSongs.push(sr.songs[0]);
      }

      if (matchedSongs.length === 0) {
        return { ok: false, importedCount: 0, sourceLabel: 'Spotify', error: 'Tidak ada lagu yang berhasil dicocokkan.' };
      }

      if (kind === 'track') {
        store.upsertSong(matchedSongs[0]);
        const pl = store.createPlaylist(title, matchedSongs, trimmed);
        return { ok: true, playlist: pl, importedCount: 1, sourceLabel: 'Spotify' };
      }

      const pl = store.createPlaylist(title, matchedSongs, trimmed);
      return { ok: true, playlist: pl, importedCount: matchedSongs.length, sourceLabel: 'Spotify' };
    } catch (err) {
      return {
        ok: false,
        importedCount: 0,
        sourceLabel: 'Spotify',
        error: err instanceof Error ? err.message : 'Gagal membaca tautan Spotify',
      };
    }
  }

  // 4. Apple Music album / song / playlist URL
  const appleMatch = trimmed.match(/music\.apple\.com\/([a-z]{2})\/(album|playlist|song)\/[^?#]*?\/((?:pl\.)?[a-zA-Z0-9.-]+)/i);
  if (appleMatch) {
    const [, country, kind, appleId] = appleMatch;
    try {
      let title = `Apple Music ${kind}`;
      const queries: string[] = [];

      // Fast path for album/song numeric IDs via iTunes Lookup API
      const urlObj = new URL(trimmed);
      const songParamId = urlObj.searchParams.get('i');
      const numericId = songParamId || (/^\d+$/.test(appleId) ? appleId : null);

      if (numericId) {
        const lookupUrl = `https://itunes.apple.com/lookup?id=${encodeURIComponent(numericId)}&country=${country}&entity=song&limit=30`;
        const res = await fetch(lookupUrl, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(10000) });
        if (res.ok) {
          const json = (await res.json()) as {
            results?: Array<{ wrapperType?: string; collectionName?: string; trackName?: string; artistName?: string }>;
          };
          for (const r of json.results ?? []) {
            if (r.wrapperType === 'collection' && r.collectionName) {
              title = r.collectionName;
            } else if (r.wrapperType === 'track' && r.trackName) {
              if (songParamId) title = r.trackName;
              queries.push(`${r.trackName} ${r.artistName ?? ''}`.trim());
            }
          }
        }
      }

      // Fallback / Playlist path: parse JSON-LD / meta tags from Apple Music web page
      if (queries.length === 0) {
        const res = await fetch(trimmed, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(12000) });
        if (!res.ok) throw new Error(`Apple Music HTTP ${res.status}`);
        const html = await res.text();
        const ldMatches = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
        for (const m of ldMatches) {
          try {
            const ld = JSON.parse(m[1]) as Record<string, unknown>;
            if (typeof ld.name === 'string') title = ld.name;
            const tracks = Array.isArray(ld.track) ? (ld.track as Array<Record<string, unknown>>) : [];
            for (const tr of tracks.slice(0, 30)) {
              const tName = typeof tr.name === 'string' ? tr.name : '';
              const by =
                typeof tr.byArtist === 'object' && tr.byArtist
                  ? Array.isArray(tr.byArtist)
                    ? String((tr.byArtist[0] as Record<string, unknown>)?.name ?? '')
                    : String((tr.byArtist as Record<string, unknown>).name ?? '')
                  : '';
              if (tName) queries.push(`${tName} ${by}`.trim());
            }
          } catch {
            // Skip malformed JSON-LD block
          }
        }
      }

      const matchedSongs: Song[] = [];
      for (const q of queries.slice(0, 30)) {
        const sr = await searchYtMusic(q);
        if (sr.songs[0]) matchedSongs.push(sr.songs[0]);
      }

      if (matchedSongs.length === 0) {
        return {
          ok: false,
          importedCount: 0,
          sourceLabel: 'Apple Music',
          error: 'Tidak ada lagu Apple Music yang berhasil dicocokkan.',
        };
      }
      const pl = store.createPlaylist(title, matchedSongs, trimmed);
      return { ok: true, playlist: pl, importedCount: matchedSongs.length, sourceLabel: 'Apple Music' };
    } catch (err) {
      return {
        ok: false,
        importedCount: 0,
        sourceLabel: 'Apple Music',
        error: err instanceof Error ? err.message : 'Gagal membaca tautan Apple Music',
      };
    }
  }

  return {
    ok: false,
    importedCount: 0,
    sourceLabel: '',
    error: 'Format tautan belum dikenali. Gunakan tautan YouTube Music, Spotify, atau Apple Music.',
  };
}

function parseCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === delim && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function previewPlaylistFile(filePath: string): FileImportPreview {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size > 8 * 1024 * 1024) {
      return {
        ok: false,
        fileName: path.basename(filePath),
        format: 'txt',
        headers: [],
        rows: [],
        detectedMapping: { titleCol: 0, artistCol: -1, albumCol: -1, linkCol: -1 },
        error: 'File terlalu besar. Batas maksimal 8 MB.',
      };
    }
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const ext = path.extname(filePath).toLowerCase();
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      return {
        ok: false,
        fileName: path.basename(filePath),
        format: 'txt',
        headers: [],
        rows: [],
        detectedMapping: { titleCol: 0, artistCol: -1, albumCol: -1, linkCol: -1 },
        error: 'Tidak ada lagu di file ini.',
      };
    }

    if (ext === '.m3u' || ext === '.m3u8' || lines[0].startsWith('#EXTM3U')) {
      const rows: string[][] = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('#EXTINF:')) {
          const info = lines[i].replace(/^#EXTINF:[^,]*,/, '').trim();
          const link = lines[i + 1] && !lines[i + 1].startsWith('#') ? lines[i + 1] : '';
          const parts = info.split(/\s+-\s+/);
          if (parts.length >= 2) {
            rows.push([parts.slice(1).join(' - '), parts[0], '', link]);
          } else {
            rows.push([info, '', '', link]);
          }
        } else if (!lines[i].startsWith('#') && !lines[i - 1]?.startsWith('#EXTINF:')) {
          const base = path.basename(lines[i], path.extname(lines[i]));
          rows.push([base, '', '', lines[i]]);
        }
      }
      return {
        ok: rows.length > 0,
        fileName: path.basename(filePath),
        format: 'm3u',
        headers: ['Title', 'Artist', 'Album', 'Link'],
        rows: rows.slice(0, 200),
        detectedMapping: { titleCol: 0, artistCol: 1, albumCol: 2, linkCol: 3 },
        error: rows.length === 0 ? 'Tidak ada entri lagu pada file M3U.' : undefined,
      };
    }

    if (ext === '.csv' || ext === '.tsv') {
      const sample = lines[0];
      const counts = [',', ';', '\t', '|'].map((d) => ({ d, n: (sample.match(new RegExp(`\\${d}`, 'g')) || []).length }));
      counts.sort((a, b) => b.n - a.n);
      const delim = counts[0].n > 0 ? counts[0].d : ',';
      const parsed = lines.map((l) => parseCsvLine(l, delim));
      const headers = parsed[0];
      const rows = parsed.slice(1, 201).filter((r) => r.some((c) => c.length > 0));
      const lower = headers.map((h) => h.toLowerCase());
      const findCol = (patterns: RegExp[]) => lower.findIndex((h) => patterns.some((rx) => rx.test(h)));
      const titleCol = Math.max(0, findCol([/track.?name|^title$|judul|song.?name/i]));
      const artistCol = findCol([/artist.?name|artists?|artis/i]);
      const albumCol = findCol([/album/i]);
      const linkCol = findCol([/link|url|youtube|video.?id|tautan/i]);
      return {
        ok: rows.length > 0,
        fileName: path.basename(filePath),
        format: 'csv',
        headers,
        rows,
        detectedMapping: { titleCol, artistCol, albumCol, linkCol },
        error: rows.length === 0 ? 'Tidak ada baris lagu di file CSV.' : undefined,
      };
    }

    // Plain TXT: "Artist - Title" or "Title" per line
    const rows = lines.slice(0, 200).map((line) => {
      const parts = line.split(/\s+-\s+/);
      if (parts.length >= 2) return [parts.slice(1).join(' - '), parts[0], '', ''];
      return [line, '', '', ''];
    });
    return {
      ok: rows.length > 0,
      fileName: path.basename(filePath),
      format: 'txt',
      headers: ['Title', 'Artist', 'Album', 'Link'],
      rows,
      detectedMapping: { titleCol: 0, artistCol: 1, albumCol: 2, linkCol: 3 },
    };
  } catch (err) {
    return {
      ok: false,
      fileName: path.basename(filePath),
      format: 'txt',
      headers: [],
      rows: [],
      detectedMapping: { titleCol: 0, artistCol: -1, albumCol: -1, linkCol: -1 },
      error: err instanceof Error ? err.message : 'File tidak bisa dibaca. Pakai CSV, M3U, atau TXT.',
    };
  }
}

export async function importMappedRowsToPlaylist(
  playlistName: string,
  rows: Array<{ title: string; artist?: string; link?: string }>,
  store: AuvaStore
): Promise<{ ok: boolean; playlist?: Playlist; matched: number; failed: number; error?: string }> {
  const matchedSongs: Song[] = [];
  let failed = 0;
  for (const row of rows.slice(0, 80)) {
    try {
      const link = row.link?.trim() || '';
      const vidMatch = link.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      if (vidMatch) {
        const track = await fetchSingleVideoTrack(vidMatch[1]);
        if (track) {
          matchedSongs.push(track);
          continue;
        }
      }
      const q = `${row.title} ${row.artist || ''}`.trim();
      if (!q) {
        failed++;
        continue;
      }
      const sr = await searchYtMusic(q);
      if (sr.songs[0]) matchedSongs.push(sr.songs[0]);
      else failed++;
    } catch {
      failed++;
    }
  }
  if (matchedSongs.length === 0) {
    return { ok: false, matched: 0, failed, error: 'Tidak ada lagu yang berhasil dicocokkan di YouTube Music.' };
  }
  const pl = store.createPlaylist(playlistName.trim() || 'Playlist Impor File', matchedSongs, 'file-import');
  return { ok: true, playlist: pl, matched: matchedSongs.length, failed };
}

export function formatPlaylistExport(songs: Song[], format: 'csv' | 'm3u8'): string {
  if (format === 'm3u8') {
    const out = ['#EXTM3U'];
    for (const s of songs) {
      const dur = Math.round(s.durationSec ?? -1);
      out.push(`#EXTINF:${dur},${s.artistNames} - ${s.title}`);
      out.push(s.source === 'local' && s.localPath ? s.localPath : `https://music.youtube.com/watch?v=${s.id}`);
    }
    return out.join('\n') + '\n';
  }
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['\uFEFFTitle,Artists,Album,Duration,Link'];
  for (const s of songs) {
    const link = s.source === 'local' && s.localPath ? s.localPath : `https://music.youtube.com/watch?v=${s.id}`;
    lines.push([esc(s.title), esc(s.artistNames), esc(s.albumTitle || ''), String(s.durationSec ?? ''), esc(link)].join(','));
  }
  return lines.join('\n') + '\n';
}
