import type { ImportResult, Song } from '../shared/types';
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

  // 4. Apple Music album / song / playlist URL (Auvalys ApplePage parity)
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
