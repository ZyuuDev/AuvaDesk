import type { ImportResult, Song } from '../shared/types';
import type { AuvaStore } from './db';
import { fetchCollectionTracks, searchYtMusic } from './innertube';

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
        return { ok: false, importedCount: 0, sourceLabel: 'YouTube Music', error: 'Tidak ada lagu ditemukan di tautan playlist ini.' };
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

  // 2. Spotify public track / playlist / album embed parser -> matches on YouTube Music
  const spotMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/i);
  if (spotMatch) {
    const [, kind, spotId] = spotMatch;
    try {
      const embedUrl = `https://open.spotify.com/embed/${kind}/${spotId}`;
      const res = await fetch(embedUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        },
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
        for (const t of (item.trackList as Array<{ title?: string; subtitle?: string }>).slice(0, 25)) {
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

  return {
    ok: false,
    importedCount: 0,
    sourceLabel: '',
    error: 'Format tautan belum dikenali. Gunakan tautan playlist YouTube Music atau tautan Spotify.',
  };
}
