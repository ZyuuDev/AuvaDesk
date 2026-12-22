import type { AudioQualityTier, HomeFeed, HomeSection, MoodMixPreset, NewReleaseItem, SearchResult, ShelfItem, Song, StreamInfo } from '../shared/types';
import type { CapturedFullStream } from './ytSession';

const YTM_BASE = 'https://music.youtube.com/youtubei/v1';
const YT_BASE = 'https://www.youtube.com/youtubei/v1';
const WEB_REMIX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export interface StreamCacheEntry {
  videoId: string;
  itag: number;
  info: StreamInfo;
  directUrl: string;
  userAgent: string;
  contentLength: number | null;
  isFullLength: boolean;
  fullStream: CapturedFullStream | null;
  upgradePromise: Promise<CapturedFullStream | null> | null;
}

const streamCache = new Map<string, StreamCacheEntry>();
let cachedVisitorData = '';
let authHeaderProvider: (() => Promise<Record<string, string>>) | null = null;
let fullStreamResolver:
  | ((videoId: string, preferredItag?: number, expectedClen?: number | null) => Promise<CapturedFullStream | null>)
  | null = null;
let cachedFullStreamGetter: ((videoId: string) => CapturedFullStream | null) | null = null;
let streamUpgradedNotifier: ((videoId: string) => void) | null = null;

export function configureInnerTubeSession(opts: {
  getAuthHeaders: () => Promise<Record<string, string>>;
  resolveFullTrackStream: (
    videoId: string,
    preferredItag?: number,
    expectedClen?: number | null
  ) => Promise<CapturedFullStream | null>;
  getCachedFullStream: (videoId: string) => CapturedFullStream | null;
  onStreamLayoutUpgraded?: (videoId: string) => void;
}): void {
  authHeaderProvider = opts.getAuthHeaders;
  fullStreamResolver = opts.resolveFullTrackStream;
  cachedFullStreamGetter = opts.getCachedFullStream;
  streamUpgradedNotifier = opts.onStreamLayoutUpgraded ?? null;
}

export function clearStreamCache(): void {
  streamCache.clear();
}

async function ensureVisitorData(): Promise<string> {
  if (cachedVisitorData) return cachedVisitorData;
  try {
    const res = await fetch(`${YTM_BASE}/visitor_id?prettyPrint=false`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': WEB_REMIX_UA,
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20250312.01.00',
            hl: 'id',
            gl: 'ID',
          },
        },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const json = (await res.json()) as { responseContext?: { visitorData?: string } };
      if (json.responseContext?.visitorData) {
        cachedVisitorData = json.responseContext.visitorData;
      }
    }
  } catch {
    // Non-fatal
  }
  return cachedVisitorData;
}

async function ytmPost(
  endpoint: string,
  body: Record<string, unknown>,
  gl = 'ID',
  hl = 'id'
): Promise<Record<string, unknown>> {
  const [visitorData, authHeaders] = await Promise.all([
    ensureVisitorData(),
    authHeaderProvider ? authHeaderProvider() : Promise.resolve({} as Record<string, string>),
  ]);
  const res = await fetch(`${YTM_BASE}/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': WEB_REMIX_UA,
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'X-YouTube-Client-Name': '67',
      'X-YouTube-Client-Version': '1.20250312.01.00',
      ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      ...authHeaders,
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250312.01.00',
          gl,
          hl,
          ...(visitorData ? { visitorData } : {}),
        },
      },
      ...body,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`YouTube Music HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

function getRunsText(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const rec = obj as Record<string, unknown>;
  if (typeof rec.simpleText === 'string') return rec.simpleText;
  if (Array.isArray(rec.runs)) {
    return rec.runs
      .map((r) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).text ?? '') : ''))
      .join('');
  }
  return '';
}

function getBestThumbnail(obj: unknown): string | null {
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  const list =
    (rec.thumbnails as Array<{ url?: string; width?: number }>) ??
    ((rec.musicThumbnailRenderer as Record<string, unknown>)?.thumbnail as Record<string, unknown>)?.thumbnails ??
    ((rec.thumbnail as Record<string, unknown>)?.thumbnails as Array<{ url?: string; width?: number }>);
  if (!Array.isArray(list) || list.length === 0) return null;
  const sorted = [...list].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const url = sorted[0]?.url;
  if (!url) return null;
  return url.startsWith('//') ? `https:${url}` : url.replace(/=w\d+-h\d+/, '=w544-h544');
}

function parseDurationText(txt: string): number | null {
  const m = txt.trim().match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/);
  if (!m) return null;
  if (m[3]) return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function parseResponsiveItem(renderer: Record<string, unknown>): { song?: Song; shelf?: ShelfItem } {
  const flexCols = (renderer.flexColumns as Array<Record<string, unknown>>) ?? [];
  const fixedCols = (renderer.fixedColumns as Array<Record<string, unknown>>) ?? [];
  const col0 = ((flexCols[0]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown>)?.text ??
    null) as Record<string, unknown> | null;
  const col1 = ((flexCols[1]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown>)?.text ??
    null) as Record<string, unknown> | null;
  const col2 = ((flexCols[2]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown>)?.text ??
    null) as Record<string, unknown> | null;

  const title = getRunsText(col0).trim();
  if (!title) return {};

  const thumb = getBestThumbnail(renderer.thumbnail);

  // Extract videoId from playlistItemData, overlay, or col0 navigationEndpoint
  let videoId: string | null =
    ((renderer.playlistItemData as Record<string, unknown>)?.videoId as string) ?? null;
  if (!videoId) {
    const overlay = renderer.overlay as Record<string, unknown> | undefined;
    const playBtn = overlay?.musicItemThumbnailOverlayRenderer as Record<string, unknown> | undefined;
    const playNav = (
      (playBtn?.content as Record<string, unknown>)?.musicPlayButtonRenderer as Record<string, unknown>
    )?.playNavigationEndpoint as Record<string, unknown> | undefined;
    videoId = ((playNav?.watchEndpoint as Record<string, unknown>)?.videoId as string) ?? null;
  }
  if (!videoId && Array.isArray(col0?.runs)) {
    const nav = (col0.runs[0] as Record<string, unknown>)?.navigationEndpoint as Record<string, unknown> | undefined;
    videoId = ((nav?.watchEndpoint as Record<string, unknown>)?.videoId as string) ?? null;
  }

  const navEndpoint = renderer.navigationEndpoint as Record<string, unknown> | undefined;
  const browseId = ((navEndpoint?.browseEndpoint as Record<string, unknown>)?.browseId as string) ?? null;

  // Parse subtitle runs (artist, album, duration)
  const subRuns = Array.isArray(col1?.runs) ? (col1.runs as Array<Record<string, unknown>>) : [];
  const parts = subRuns
    .flatMap((r) => String(r.text ?? '').split(/[•·]/))
    .map((t) => t.trim())
    .filter(Boolean);

  let durationSec: number | null = null;
  for (const fc of fixedCols) {
    const t = getRunsText((fc.musicResponsiveListItemFixedColumnRenderer as Record<string, unknown>)?.text);
    const d = parseDurationText(t);
    if (d !== null) durationSec = d;
  }
  const cleanParts: string[] = [];
  for (const p of parts) {
    const d = parseDurationText(p);
    if (d !== null) {
      durationSec = d;
    } else if (!/^(Song|Video|Lagu|Album|Single|EP|Playlist|Artist|Artis|Podcast|\d[\d.,\s]*(?:jt|rb|M|K|B)?\s*(?:x\s*)?(?:plays|views|diputar|tayangan|ditonton))$/i.test(p)) {
      cleanParts.push(p);
    }
  }
  const artistNames = cleanParts[0] || parts[0] || 'Unknown Artist';
  const albumTitle = cleanParts[1] || getRunsText(col2).trim() || null;

  const explicit = JSON.stringify(renderer.badges ?? '').includes('MUSIC_EXPLICIT_BADGE');
  const rawJson = JSON.stringify(renderer.overlay ?? flexCols[0] ?? '');
  const isVideo =
    parts.some((p) => /^video$/i.test(p)) ||
    rawJson.includes('MUSIC_VIDEO_TYPE_UGC') ||
    rawJson.includes('MUSIC_VIDEO_TYPE_OMV') ||
    /\b(video\s*lirik|lyric\s*video|official\s*(?:music\s*)?video|mv\b)/i.test(title);

  if (videoId) {
    const song: Song = {
      id: videoId,
      title,
      artistNames,
      artistIds: '',
      albumId: null,
      albumTitle: null,
      durationSec,
      thumbnailUrl: thumb,
      explicit,
      isVideo,
      likedAt: null,
      addedAt: null,
      source: 'ytmusic',
    };
    return {
      song,
      shelf: {
        id: videoId,
        kind: 'song',
        title,
        subtitle: artistNames,
        thumbnailUrl: thumb,
        durationSec,
        explicit,
      },
    };
  }

  if (browseId) {
    const kind: ShelfItem['kind'] = browseId.startsWith('UC')
      ? 'artist'
      : browseId.startsWith('MPRE')
        ? 'album'
        : 'playlist';
    return {
      shelf: {
        id: browseId,
        browseId,
        kind,
        title,
        subtitle: cleanParts.join(' · ') || parts.join(' · '),
        thumbnailUrl: thumb,
      },
    };
  }
  return {};
}

function parseTwoRowItem(renderer: Record<string, unknown>): ShelfItem | null {
  const title = getRunsText(renderer.title).trim();
  if (!title) return null;
  const subtitle = getRunsText(renderer.subtitle).trim();
  const thumb = getBestThumbnail(renderer.thumbnailRenderer);
  const nav = renderer.navigationEndpoint as Record<string, unknown> | undefined;
  const watchVid = ((nav?.watchEndpoint as Record<string, unknown>)?.videoId as string) ?? null;
  const browseId = ((nav?.browseEndpoint as Record<string, unknown>)?.browseId as string) ?? null;

  if (watchVid) {
    return {
      id: watchVid,
      kind: 'song',
      title,
      subtitle,
      thumbnailUrl: thumb,
    };
  }
  if (browseId) {
    const kind: ShelfItem['kind'] = browseId.startsWith('UC')
      ? 'artist'
      : browseId.startsWith('MPRE')
        ? 'album'
        : 'playlist';
    return {
      id: browseId,
      browseId,
      kind,
      title,
      subtitle,
      thumbnailUrl: thumb,
    };
  }
  return null;
}

function walkObjects(node: unknown, visitor: (obj: Record<string, unknown>) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkObjects(item, visitor);
    return;
  }
  const rec = node as Record<string, unknown>;
  visitor(rec);
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') walkObjects(val, visitor);
  }
}

export async function fetchHomeFeed(country = 'ID', lang = 'id'): Promise<HomeFeed> {
  const sections: HomeSection[] = [];
  const moods: { title: string; params: string; browseId: string }[] = [];

  try {
    const [homeJson, chartsJson, moodsJson] = await Promise.allSettled([
      ytmPost('browse', { browseId: 'FEmusic_home' }, country, lang),
      ytmPost('browse', { browseId: 'FEmusic_charts' }, country, lang),
      ytmPost('browse', { browseId: 'FEmusic_moods_and_genres' }, country, lang),
    ]);

    if (homeJson.status === 'fulfilled') {
      walkObjects(homeJson.value, (obj) => {
        const shelf = obj.musicCarouselShelfRenderer as Record<string, unknown> | undefined;
        if (!shelf) return;
        const header = (
          (shelf.header as Record<string, unknown>)?.musicCarouselShelfBasicHeaderRenderer as Record<string, unknown>
        )?.title;
        const title = getRunsText(header).trim();
        if (!title) return;

        const contents = (shelf.contents as Array<Record<string, unknown>>) ?? [];
        const items: ShelfItem[] = [];
        let hasResponsiveSongs = false;
        for (const c of contents) {
          if (c.musicResponsiveListItemRenderer) {
            const parsed = parseResponsiveItem(c.musicResponsiveListItemRenderer as Record<string, unknown>);
            if (parsed.shelf) {
              items.push(parsed.shelf);
              if (parsed.shelf.kind === 'song') hasResponsiveSongs = true;
            }
          } else if (c.musicTwoRowItemRenderer) {
            const parsed = parseTwoRowItem(c.musicTwoRowItemRenderer as Record<string, unknown>);
            if (parsed) items.push(parsed);
          }
        }
        if (items.length > 0 && sections.length < 7) {
          sections.push({
            id: `home_${sections.length}`,
            title,
            kind: hasResponsiveSongs && sections.length === 0 ? 'quick_picks' : 'carousel',
            items: items.slice(0, 16),
          });
        }
      });
    }

    if (chartsJson.status === 'fulfilled') {
      const chartItems: ShelfItem[] = [];
      walkObjects(chartsJson.value, (obj) => {
        if (obj.musicResponsiveListItemRenderer && chartItems.length < 12) {
          const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
          if (parsed.shelf && parsed.shelf.kind === 'song') {
            if (!chartItems.some((i) => i.id === parsed.shelf!.id)) {
              chartItems.push(parsed.shelf);
            }
          }
        }
      });
      if (chartItems.length > 0) {
        sections.push({
          id: 'charts_top',
          title: lang === 'id' ? 'Tangga Lagu Populer' : 'Top Charts',
          kind: 'charts',
          items: chartItems,
        });
      }
    }

    if (moodsJson.status === 'fulfilled') {
      walkObjects(moodsJson.value, (obj) => {
        const btn = obj.musicNavigationButtonRenderer as Record<string, unknown> | undefined;
        if (!btn) return;
        const title = getRunsText(btn.buttonText).trim();
        const ep = (btn.clickCommand as Record<string, unknown>)?.browseEndpoint as Record<string, unknown> | undefined;
        if (title && ep?.browseId && moods.length < 18) {
          moods.push({
            title,
            browseId: String(ep.browseId),
            params: String(ep.params ?? ''),
          });
        }
      });
    }

    return {
      sections,
      moods,
      fetchedAt: Date.now(),
      offlineFallback: sections.length === 0,
    };
  } catch (err) {
    return {
      sections: [],
      moods: [],
      fetchedAt: Date.now(),
      offlineFallback: true,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function searchYtMusic(query: string, country = 'ID', lang = 'id'): Promise<SearchResult> {
  try {
    const data = await ytmPost('search', { query }, country, lang);
    const songs: Song[] = [];
    const albums: ShelfItem[] = [];
    const artists: ShelfItem[] = [];
    const playlists: ShelfItem[] = [];
    const seenIds = new Set<string>();

    walkObjects(data, (obj) => {
      const card = obj.musicCardShelfRenderer as Record<string, unknown> | undefined;
      if (card) {
        const title = getRunsText(card.title).trim();
        const sub = getRunsText(card.subtitle).trim();
        const thumb = getBestThumbnail(card.thumbnail);
        const onTap = card.onTap as Record<string, unknown> | undefined;
        const vid = ((onTap?.watchEndpoint as Record<string, unknown>)?.videoId as string) ?? null;
        if (vid && title && !seenIds.has(vid)) {
          seenIds.add(vid);
          const subParts = sub
            .split(/[•·]/)
            .map((s) => s.trim())
            .filter(Boolean);
          let cardDur: number | null = null;
          const cardArtists: string[] = [];
          for (const sp of subParts) {
            const d = parseDurationText(sp);
            if (d !== null) cardDur = d;
            else if (!/^(Song|Video|Lagu|Album|\d[\d.,\s]*(?:jt|rb|M|K|B)?\s*(?:x\s*)?(?:plays|views|diputar|tayangan|ditonton))$/i.test(sp)) {
              cardArtists.push(sp);
            }
          }
          const cardIsVideo =
            subParts.some((sp) => /^video$/i.test(sp)) ||
            JSON.stringify(onTap ?? '').includes('MUSIC_VIDEO_TYPE_UGC') ||
            JSON.stringify(onTap ?? '').includes('MUSIC_VIDEO_TYPE_OMV') ||
            /\b(video\s*lirik|lyric\s*video|official\s*(?:music\s*)?video|mv\b)/i.test(title);
          songs.push({
            id: vid,
            title,
            artistNames: cardArtists[0] || sub,
            artistIds: '',
            albumId: null,
            albumTitle: null,
            durationSec: cardDur,
            thumbnailUrl: thumb,
            explicit: false,
            isVideo: cardIsVideo,
            likedAt: null,
            addedAt: null,
            source: 'ytmusic',
          });
        }
      }

      if (obj.musicResponsiveListItemRenderer) {
        const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
        if (parsed.song && !seenIds.has(parsed.song.id)) {
          seenIds.add(parsed.song.id);
          songs.push(parsed.song);
        } else if (parsed.shelf && !seenIds.has(parsed.shelf.id)) {
          seenIds.add(parsed.shelf.id);
          if (parsed.shelf.kind === 'album') albums.push(parsed.shelf);
          else if (parsed.shelf.kind === 'artist') artists.push(parsed.shelf);
          else if (parsed.shelf.kind === 'playlist') playlists.push(parsed.shelf);
        }
      }
    });

    // Prioritize official YouTube Music audio tracks (ATV) over UGC lyric/music videos
    const orderedSongs = [
      ...songs.filter((s) => !s.isVideo),
      ...songs.filter((s) => s.isVideo),
    ];

    return {
      query,
      songs: orderedSongs.slice(0, 28),
      albums: albums.slice(0, 8),
      artists: artists.slice(0, 8),
      playlists: playlists.slice(0, 8),
    };
  } catch (err) {
    return {
      query,
      songs: [],
      albums: [],
      artists: [],
      playlists: [],
      error: err instanceof Error ? err.message : 'Search failed',
    };
  }
}

export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  if (!query.trim()) return [];
  try {
    const data = await ytmPost('music/get_search_suggestions', { input: query });
    const out: string[] = [];
    walkObjects(data, (obj) => {
      const s = obj.searchSuggestionRenderer as Record<string, unknown> | undefined;
      if (s) {
        const txt = getRunsText(s.suggestion).trim();
        if (txt && !out.includes(txt)) out.push(txt);
      }
    });
    return out.slice(0, 6);
  } catch {
    return [];
  }
}

export interface RawRadioResult {
  tracks: Song[];
  continuation: string | null;
  relatedBrowseId: string | null;
  lyricsBrowseId: string | null;
}

export async function fetchRadioBatchRaw(
  videoId: string,
  opts?: { continuation?: string | null; country?: string; lang?: string }
): Promise<RawRadioResult> {
  try {
    const gl = opts?.country || 'ID';
    const hl = opts?.lang || 'id';
    const body: Record<string, unknown> = opts?.continuation
      ? { continuation: opts.continuation, isAudioOnly: true }
      : {
          videoId,
          playlistId: `RDAMVM${videoId}`,
          isAudioOnly: true,
          params: 'wAEB',
        };
    const data = await ytmPost('next', body, gl, hl);
    const songs: Song[] = [];
    const seen = new Set<string>([videoId]);
    let continuation: string | null = null;
    let relatedBrowseId: string | null = null;
    let lyricsBrowseId: string | null = null;

    walkObjects(data, (obj) => {
      // Capture continuation token for infinite radio
      const radioCont = obj.nextRadioContinuationData as Record<string, unknown> | undefined;
      if (radioCont?.continuation && !continuation) {
        continuation = String(radioCont.continuation);
      }
      const nextCont = obj.nextContinuationData as Record<string, unknown> | undefined;
      if (nextCont?.continuation && !continuation) {
        continuation = String(nextCont.continuation);
      }

      // Capture Lyrics & Related tabs browseIds (Auvalys Queue(lyricsBrowseId=..., relatedBrowseId=...))
      const tab = obj.tabRenderer as Record<string, unknown> | undefined;
      if (tab) {
        const title = String(tab.title ?? '').toLowerCase();
        const bid = ((tab.endpoint as Record<string, unknown>)?.browseEndpoint as Record<string, unknown>)?.browseId;
        if (typeof bid === 'string') {
          if (bid.startsWith('MPLYt') || title.includes('lyric') || title.includes('lirik')) {
            lyricsBrowseId = bid;
          } else if (bid.startsWith('MPTRt') || title.includes('related') || title.includes('terkait')) {
            relatedBrowseId = bid;
          }
        }
      }

      const item = obj.playlistPanelVideoRenderer as Record<string, unknown> | undefined;
      if (!item) return;
      const vid = String(item.videoId ?? '');
      if (!vid || seen.has(vid)) return;
      seen.add(vid);
      const explicit = JSON.stringify(item.badges ?? '').includes('MUSIC_EXPLICIT_BADGE');
      songs.push({
        id: vid,
        title: getRunsText(item.title).trim() || 'Unknown Track',
        artistNames: getRunsText(item.shortBylineText).trim() || getRunsText(item.longBylineText).trim(),
        artistIds: '',
        albumId: null,
        albumTitle: null,
        durationSec: parseDurationText(getRunsText(item.lengthText)),
        thumbnailUrl: getBestThumbnail(item.thumbnail),
        explicit,
        isVideo: false,
        likedAt: null,
        addedAt: null,
        source: 'ytmusic',
      });
    });

    // Pull additional "You might also like" songs from relatedBrowseId (Auvalys MixBook enrichment)
    if (relatedBrowseId && !opts?.continuation) {
      try {
        const relData = await ytmPost('browse', { browseId: relatedBrowseId }, gl, hl);
        walkObjects(relData, (obj) => {
          if (obj.musicResponsiveListItemRenderer) {
            const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
            if (parsed.song && !seen.has(parsed.song.id)) {
              seen.add(parsed.song.id);
              songs.push(parsed.song);
            }
          }
        });
      } catch {
        // Non-fatal: keep primary radio tracks
      }
    }

    return {
      tracks: songs.slice(0, 45),
      continuation,
      relatedBrowseId,
      lyricsBrowseId,
    };
  } catch {
    return { tracks: [], continuation: null, relatedBrowseId: null, lyricsBrowseId: null };
  }
}

export async function fetchRadioTracks(videoId: string): Promise<Song[]> {
  const res = await fetchRadioBatchRaw(videoId);
  return res.tracks.slice(0, 20);
}

export async function fetchYtMusicLyricsText(videoId: string): Promise<string | null> {
  if (!videoId || videoId.startsWith('local_')) return null;
  try {
    const nextData = await ytmPost('next', { videoId, isAudioOnly: true });
    let lyricsBrowseId: string | null = null;
    walkObjects(nextData, (obj) => {
      const tab = obj.tabRenderer as Record<string, unknown> | undefined;
      if (!tab || lyricsBrowseId) return;
      const bid = ((tab.endpoint as Record<string, unknown>)?.browseEndpoint as Record<string, unknown>)?.browseId;
      if (typeof bid === 'string' && bid.startsWith('MPLYt')) {
        lyricsBrowseId = bid;
      }
    });
    if (!lyricsBrowseId) return null;
    const browseData = await ytmPost('browse', { browseId: lyricsBrowseId });
    let text = '';
    walkObjects(browseData, (obj) => {
      const shelf = obj.musicDescriptionShelfRenderer as Record<string, unknown> | undefined;
      if (shelf?.description && !text) {
        text = getRunsText(shelf.description).trim();
      }
    });
    return text.length > 20 ? text : null;
  } catch {
    return null;
  }
}

export async function fetchMoodCollection(
  browseId: string,
  params?: string,
  country = 'ID',
  lang = 'id'
): Promise<{ title: string; subtitle: string; thumbnailUrl: string | null; songs: Song[]; playlists: ShelfItem[] }> {
  const data = await ytmPost('browse', { browseId, ...(params ? { params } : {}) }, country, lang);
  let title = '';
  let subtitle = '';
  let thumbnailUrl: string | null = null;
  const songs: Song[] = [];
  const playlists: ShelfItem[] = [];
  const seen = new Set<string>();

  walkObjects(data, (obj) => {
    const hdr =
      (obj.musicHeaderRenderer as Record<string, unknown>) ??
      (obj.musicResponsiveHeaderRenderer as Record<string, unknown>) ??
      (obj.musicDetailHeaderRenderer as Record<string, unknown>);
    if (hdr && !title) {
      title = getRunsText(hdr.title).trim();
      subtitle = getRunsText(hdr.subtitle).trim();
      thumbnailUrl = getBestThumbnail(hdr.thumbnail);
    }
    if (obj.musicResponsiveListItemRenderer) {
      const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
      if (parsed.song && !seen.has(parsed.song.id)) {
        seen.add(parsed.song.id);
        songs.push(parsed.song);
      } else if (parsed.shelf && parsed.shelf.browseId && !seen.has(parsed.shelf.id)) {
        seen.add(parsed.shelf.id);
        playlists.push(parsed.shelf);
      }
    }
    if (obj.musicTwoRowItemRenderer) {
      const parsed = parseTwoRowItem(obj.musicTwoRowItemRenderer as Record<string, unknown>);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        if (parsed.kind === 'song') {
          songs.push({
            id: parsed.id,
            title: parsed.title,
            artistNames: parsed.subtitle || 'YouTube Music',
            artistIds: '',
            albumId: null,
            albumTitle: null,
            durationSec: parsed.durationSec ?? null,
            thumbnailUrl: parsed.thumbnailUrl,
            explicit: false,
            isVideo: false,
            likedAt: null,
            addedAt: null,
            source: 'ytmusic',
          });
        } else {
          playlists.push(parsed);
        }
      }
    }
  });

  // If mood page returned playlists instead of direct tracks, pull tracks from top playlist so user can hit Play immediately
  if (songs.length === 0 && playlists[0]?.browseId) {
    try {
      const col = await fetchCollectionTracks(playlists[0].browseId);
      songs.push(...col.songs);
      if (!thumbnailUrl) thumbnailUrl = col.thumbnailUrl;
    } catch {
      // Keep playlists list
    }
  }

  return { title: title || 'Suasana', subtitle, thumbnailUrl, songs: songs.slice(0, 40), playlists: playlists.slice(0, 18) };
}

export async function fetchSingleVideoTrack(videoId: string): Promise<Song | null> {
  try {
    const data = await ytmPost('next', { videoId, isAudioOnly: true });
    let found: Song | null = null;
    walkObjects(data, (obj) => {
      if (found) return;
      const item = obj.playlistPanelVideoRenderer as Record<string, unknown> | undefined;
      if (item && String(item.videoId ?? '') === videoId) {
        found = {
          id: videoId,
          title: getRunsText(item.title).trim() || 'YouTube Track',
          artistNames: getRunsText(item.shortBylineText).trim() || getRunsText(item.longBylineText).trim() || 'YouTube Music',
          artistIds: '',
          albumId: null,
          albumTitle: null,
          durationSec: parseDurationText(getRunsText(item.lengthText)),
          thumbnailUrl: getBestThumbnail(item.thumbnail),
          explicit: false,
          isVideo: false,
          likedAt: null,
          addedAt: null,
          source: 'ytmusic',
        };
      }
    });
    return found;
  } catch {
    return null;
  }
}

export async function fetchMoodMixCandidates(
  mood: MoodMixPreset,
  artistHint?: string,
  country = 'ID',
  lang = 'id'
): Promise<{ title: string; songs: Song[] }> {
  const isId = lang === 'id';
  const moodConfig: Record<MoodMixPreset, { titleId: string; titleEn: string; queries: string[] }> = {
    sad: {
      titleId: 'Mix Galau & Sedih',
      titleEn: 'Sad & Heartbreak Mix',
      queries: artistHint
        ? [`${artistHint} lagu sedih galau`, `${artistHint} ballad akustik`]
        : isId
          ? ['lagu galau sedih indonesia terbaik', 'indie ballad sedih akustik indonesia']
          : ['sad acoustic ballad songs', 'heartbreak indie slow songs'],
    },
    calm: {
      titleId: 'Mix Santai & Akustik',
      titleEn: 'Calm & Acoustic Mix',
      queries: artistHint
        ? [`${artistHint} acoustic unplugged`, `${artistHint} santai`]
        : isId
          ? ['lagu akustik santai senja indonesia', 'indie folk tenang indonesia']
          : ['chill acoustic coffeehouse songs', 'soft indie folk calm'],
    },
    focus: {
      titleId: 'Mix Fokus & Belajar',
      titleEn: 'Deep Focus & Study Mix',
      queries: artistHint
        ? [`${artistHint} instrumental piano`, `${artistHint} lofi`]
        : ['lofi chill beats study instrumental', 'soft piano ambient focus music'],
    },
    energetic: {
      titleId: 'Mix Semangat & Cerah',
      titleEn: 'Upbeat & Energy Mix',
      queries: artistHint
        ? [`${artistHint} upbeat hits`, `${artistHint} pop`]
        : isId
          ? ['lagu pop indonesia semangat ceria', 'upbeat pop hits workout']
          : ['upbeat feel good pop hits', 'energetic indie pop'],
    },
    night: {
      titleId: 'Mix Tengah Malam',
      titleEn: 'Late Night Drive Mix',
      queries: artistHint
        ? [`${artistHint} late night chill`, `${artistHint} slow`]
        : isId
          ? ['lagu malam tenang syahdu indonesia', 'late night r&b indie chill']
          : ['late night chill r&b indie', 'midnight calm dreamy pop'],
    },
    nostalgia: {
      titleId: 'Mix Nostalgia 2000an',
      titleEn: '2000s Nostalgia Mix',
      queries: artistHint
        ? [`${artistHint} nostalgia klasik`]
        : isId
          ? ['lagu pop band indonesia 2000an nostalgia', 'sheila on 7 peterpan dewa 19 hits']
          : ['2000s nostalgic pop rock classics', 'throwback acoustic 2000s'],
    },
  };

  const cfg = moodConfig[mood] ?? moodConfig.calm;
  const results = await Promise.allSettled(cfg.queries.map((q) => searchYtMusic(q, country, lang)));
  const pool: Song[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const s of r.value.songs) {
        if (!seen.has(s.id)) {
          seen.add(s.id);
          pool.push(s);
        }
      }
    }
  }
  const title = artistHint
    ? `${isId ? cfg.titleId : cfg.titleEn} · ${artistHint}`
    : isId
      ? cfg.titleId
      : cfg.titleEn;
  return { title, songs: pool };
}

export async function fetchCollectionTracks(
  browseId: string
): Promise<{ title: string; subtitle: string; thumbnailUrl: string | null; songs: Song[] }> {
  const normalizedId = browseId.startsWith('PL') || browseId.startsWith('OLAK') || browseId.startsWith('RD')
    ? `VL${browseId}`
    : browseId;
  const data = await ytmPost('browse', { browseId: normalizedId });
  let title = '';
  let subtitle = '';
  let thumbnailUrl: string | null = null;
  const songs: Song[] = [];
  const seen = new Set<string>();

  walkObjects(data, (obj) => {
    const hdr =
      (obj.musicResponsiveHeaderRenderer as Record<string, unknown>) ??
      (obj.musicDetailHeaderRenderer as Record<string, unknown>) ??
      (obj.musicImmersiveHeaderRenderer as Record<string, unknown>);
    if (hdr && !title) {
      title = getRunsText(hdr.title).trim();
      subtitle = getRunsText(hdr.subtitle).trim();
      thumbnailUrl = getBestThumbnail(hdr.thumbnail);
    }
    if (obj.musicResponsiveListItemRenderer) {
      const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
      if (parsed.song && !seen.has(parsed.song.id)) {
        seen.add(parsed.song.id);
        songs.push({
          ...parsed.song,
          thumbnailUrl: parsed.song.thumbnailUrl ?? thumbnailUrl,
          albumTitle: parsed.song.albumTitle ?? (title || null),
        });
      }
    }
  });

  return { title: title || 'Playlist', subtitle, thumbnailUrl, songs };
}

// ---- Audio Stream Resolver (Direct InnerTube Player API -> proxied via local loopback) ----
interface PlayerClientProfile {
  name: string;
  bodyClient: Record<string, unknown>;
  userAgent: string;
  clientHeaderName: string;
  clientHeaderVersion: string;
  isFullLength: boolean;
}

const PLAYER_CLIENTS: PlayerClientProfile[] = [
  // Primary full-track client:
  // Serves full-length AAC (itag 140 130kbps / itag 139 49kbps) with HTTP 206 all the way to EOF (zero 1 MiB / 57s cap!)
  {
    name: 'IOS_PRODUCER',
    bodyClient: {
      clientName: 'IOS_PRODUCER',
      clientVersion: '0.147.945',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US',
    },
    userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    clientHeaderName: '93',
    clientHeaderVersion: '0.147.945',
    isFullLength: true,
  },
  {
    name: 'IOS',
    bodyClient: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US',
    },
    userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    clientHeaderName: '5',
    clientHeaderVersion: '20.10.4',
    isFullLength: false,
  },
  {
    name: 'ANDROID_VR',
    bodyClient: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.65.10',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
      androidSdkVersion: 32,
      hl: 'en',
      gl: 'US',
    },
    userAgent: 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    clientHeaderName: '28',
    clientHeaderVersion: '1.65.10',
    isFullLength: false,
  },
];

interface AdaptiveFormat {
  itag: number;
  url?: string;
  mimeType: string;
  bitrate?: number;
  averageBitrate?: number;
  audioSampleRate?: string;
  approxDurationMs?: string;
  contentLength?: string;
}

function pickAudioFormat(formats: AdaptiveFormat[], quality: AudioQualityTier): AdaptiveFormat | null {
  const audioOnly = formats.filter((f) => Boolean(f.url) && f.mimeType?.startsWith('audio/'));
  if (audioOnly.length === 0) return null;

  // Prefer open-source WebM/Opus formats supported natively by every Electron Chromium build
  const opusFormats = audioOnly
    .filter((f) => f.mimeType.includes('webm') || f.mimeType.includes('opus'))
    .sort((a, b) => (b.averageBitrate ?? b.bitrate ?? 0) - (a.averageBitrate ?? a.bitrate ?? 0));

  const pool = opusFormats.length > 0 ? opusFormats : [...audioOnly].sort((a, b) => (b.averageBitrate ?? b.bitrate ?? 0) - (a.averageBitrate ?? a.bitrate ?? 0));

  if (quality === 'saver') {
    return pool[pool.length - 1];
  }
  if (quality === 'balanced') {
    return pool.find((f) => (f.averageBitrate ?? f.bitrate ?? 0) <= 135000) ?? pool[0];
  }
  return pool[0];
}

export async function fetchNewReleases(knownArtists: Set<string>, country = 'ID', lang = 'id'): Promise<NewReleaseItem[]> {
  try {
    const data = await ytmPost('browse', { browseId: 'FEmusic_new_releases_albums' }, country, lang);
    const items: NewReleaseItem[] = [];
    const seen = new Set<string>();

    walkObjects(data, (obj) => {
      if (!obj.musicTwoRowItemRenderer) return;
      const parsed = parseTwoRowItem(obj.musicTwoRowItemRenderer as Record<string, unknown>);
      if (!parsed || !parsed.browseId || seen.has(parsed.browseId)) return;
      seen.add(parsed.browseId);

      const parts = parsed.subtitle.split(/[•·]/).map((s) => s.trim()).filter(Boolean);
      const year = parts.find((p) => /^(19|20)\d{2}$/.test(p)) || '';
      const artist = parts.filter((p) => p !== year && !/^(Album|Single|EP)$/i.test(p)).join(', ') || parsed.subtitle;
      const fromLibraryArtist = Array.from(knownArtists).some(
        (ka) => ka.length >= 2 && artist.toLowerCase().includes(ka.toLowerCase())
      );

      items.push({
        id: parsed.id,
        browseId: parsed.browseId,
        title: parsed.title,
        artist,
        year,
        thumbnailUrl: parsed.thumbnailUrl,
        fromLibraryArtist,
      });
    });

    items.sort((a, b) => Number(b.fromLibraryArtist) - Number(a.fromLibraryArtist));
    return items.slice(0, 36);
  } catch {
    return [];
  }
}

export async function fetchUserYtLikedAndPlaylists(): Promise<{
  likedSongs: Song[];
  playlists: Array<{ title: string; browseId: string; thumbnailUrl: string | null }>;
}> {
  const likedSongs: Song[] = [];
  const playlists: Array<{ title: string; browseId: string; thumbnailUrl: string | null }> = [];
  const seenSong = new Set<string>();
  const seenPl = new Set<string>();

  const [likedRes, plRes] = await Promise.allSettled([
    ytmPost('browse', { browseId: 'VLLM' }),
    ytmPost('browse', { browseId: 'FEmusic_liked_playlists' }),
  ]);

  if (likedRes.status === 'fulfilled') {
    walkObjects(likedRes.value, (obj) => {
      if (obj.musicResponsiveListItemRenderer) {
        const parsed = parseResponsiveItem(obj.musicResponsiveListItemRenderer as Record<string, unknown>);
        if (parsed.song && !seenSong.has(parsed.song.id)) {
          seenSong.add(parsed.song.id);
          likedSongs.push({ ...parsed.song, likedAt: Date.now() });
        }
      }
    });
  }

  if (plRes.status === 'fulfilled') {
    walkObjects(plRes.value, (obj) => {
      if (obj.musicTwoRowItemRenderer) {
        const parsed = parseTwoRowItem(obj.musicTwoRowItemRenderer as Record<string, unknown>);
        if (parsed && parsed.kind === 'playlist' && parsed.browseId && !seenPl.has(parsed.browseId)) {
          if (parsed.browseId === 'VLLM' || parsed.browseId === 'VLSE') return;
          seenPl.add(parsed.browseId);
          playlists.push({ title: parsed.title, browseId: parsed.browseId, thumbnailUrl: parsed.thumbnailUrl });
        }
      }
    });
  }

  return { likedSongs: likedSongs.slice(0, 100), playlists: playlists.slice(0, 20) };
}

export async function resolveAudioStream(
  videoId: string,
  quality: AudioQualityTier,
  mediaBaseUrl = 'auva-stream://play'
): Promise<StreamInfo> {
  const cacheKey = `${videoId}__${quality}`;
  const cached = streamCache.get(cacheKey);
  if (cached && cached.info.expiresAt > Date.now() + 60_000) {
    // If background upgrade completed with a different itag/contentLength, promote fullStream so reloads stay byte-consistent
    if (cached.fullStream && cached.contentLength !== cached.fullStream.contentLength) {
      cached.itag = cached.fullStream.itag;
      cached.directUrl = cached.fullStream.baseUrl;
      cached.userAgent = cached.fullStream.userAgent;
      cached.contentLength = cached.fullStream.contentLength;
      cached.info = {
        ...cached.info,
        mimeType: cached.fullStream.mimeType,
        codec: cached.fullStream.mimeType.includes('webm') ? 'opus' : 'mp4a',
      };
    }
    return { ...cached.info, url: `${mediaBaseUrl}/stream/${encodeURIComponent(cacheKey)}?v=${Date.now()}` };
  }

  // Fast path: if full Chromium pot+n stream is already cached for this track, use it directly!
  const existingFull = cachedFullStreamGetter ? cachedFullStreamGetter(videoId) : null;
  if (existingFull) {
    const codec = existingFull.mimeType.includes('webm') ? 'opus' : 'mp4a';
    const info: StreamInfo = {
      songId: videoId,
      url: `${mediaBaseUrl}/stream/${encodeURIComponent(cacheKey)}`,
      mimeType: existingFull.mimeType,
      codec,
      bitrateBps: existingFull.itag === 251 ? 152000 : 128000,
      sampleRateHz: 48000,
      loudnessDb: null,
      durationSec: null,
      source: 'innertube',
      expiresAt: existingFull.capturedAt + 3 * 60 * 60 * 1000,
    };
    streamCache.set(cacheKey, {
      videoId,
      itag: existingFull.itag,
      info,
      directUrl: existingFull.baseUrl,
      userAgent: existingFull.userAgent,
      contentLength: existingFull.contentLength,
      isFullLength: true,
      fullStream: existingFull,
      upgradePromise: null,
    });
    return info;
  }

  let lastError = 'No playable audio stream returned';
  const visitorData = await ensureVisitorData();

  for (const profile of PLAYER_CLIENTS) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': profile.userAgent,
        'X-YouTube-Client-Name': profile.clientHeaderName,
        'X-YouTube-Client-Version': profile.clientHeaderVersion,
      };
      if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;

      const res = await fetch(`${YT_BASE}/player?prettyPrint=false`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          videoId,
          context: {
            client: {
              ...profile.bodyClient,
              ...(visitorData ? { visitorData } : {}),
            },
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        lastError = `${profile.name} HTTP ${res.status}`;
        continue;
      }

      const json = (await res.json()) as {
        playabilityStatus?: { status?: string; reason?: string };
        streamingData?: { expiresInSeconds?: string; adaptiveFormats?: AdaptiveFormat[]; formats?: AdaptiveFormat[] };
        playerConfig?: { audioConfig?: { loudnessDb?: number } };
        videoDetails?: { lengthSeconds?: string };
      };

      const formats = [
        ...(json.streamingData?.adaptiveFormats ?? []),
        ...(json.streamingData?.formats ?? []),
      ];
      const chosen = pickAudioFormat(formats, quality);
      if (!chosen?.url) {
        lastError = json.playabilityStatus?.reason || `${profile.name} returned no direct audio URL`;
        continue;
      }

      const mimeBase = chosen.mimeType.split(';')[0] || 'audio/webm';
      const codecMatch = chosen.mimeType.match(/codecs="([^"]+)"/);
      const codec = codecMatch ? codecMatch[1] : mimeBase.replace('audio/', '');
      const expiresSec = parseInt(json.streamingData?.expiresInSeconds ?? '18000', 10) || 18000;
      const durationSec =
        json.videoDetails?.lengthSeconds
          ? parseInt(json.videoDetails.lengthSeconds, 10)
          : chosen.approxDurationMs
            ? Math.round(parseInt(chosen.approxDurationMs, 10) / 1000)
            : null;

      const info: StreamInfo = {
        songId: videoId,
        url: `${mediaBaseUrl}/stream/${encodeURIComponent(cacheKey)}`,
        mimeType: mimeBase,
        codec,
        bitrateBps: chosen.averageBitrate ?? chosen.bitrate ?? 128000,
        sampleRateHz: chosen.audioSampleRate ? parseInt(chosen.audioSampleRate, 10) : 48000,
        loudnessDb: json.playerConfig?.audioConfig?.loudnessDb ?? null,
        durationSec,
        source: 'innertube',
        expiresAt: Date.now() + expiresSec * 1000,
      };

      const entry: StreamCacheEntry = {
        videoId,
        itag: chosen.itag,
        info,
        directUrl: chosen.url,
        userAgent: profile.userAgent,
        contentLength: chosen.contentLength ? parseInt(chosen.contentLength, 10) : null,
        isFullLength: profile.isFullLength,
        fullStream: null,
        upgradePromise: null,
      };

      // Only spawn background Chromium PO-token upgrade if the chosen client has a 1 MiB byte cap
      if (!profile.isFullLength && fullStreamResolver) {
        entry.upgradePromise = fullStreamResolver(videoId, chosen.itag, entry.contentLength).then((full) => {
          if (full) {
            entry.fullStream = full;
            if (entry.contentLength && full.contentLength !== entry.contentLength) {
              streamUpgradedNotifier?.(videoId);
            }
          }
          return full;
        });
      }

      streamCache.set(cacheKey, entry);
      return info;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  // Ultimate fallback: if all direct clients failed (e.g. age-restricted/members/auth-only track), resolve via logged-in Chromium directly
  if (fullStreamResolver) {
    const full = await fullStreamResolver(videoId, 251);
    if (full) {
      const codec = full.mimeType.includes('webm') ? 'opus' : 'mp4a';
      const info: StreamInfo = {
        songId: videoId,
        url: `${mediaBaseUrl}/stream/${encodeURIComponent(cacheKey)}`,
        mimeType: full.mimeType,
        codec,
        bitrateBps: full.itag === 251 ? 152000 : 128000,
        sampleRateHz: 48000,
        loudnessDb: null,
        durationSec: null,
        source: 'innertube',
        expiresAt: full.capturedAt + 3 * 60 * 60 * 1000,
      };
      streamCache.set(cacheKey, {
        videoId,
        itag: full.itag,
        info,
        directUrl: full.baseUrl,
        userAgent: full.userAgent,
        contentLength: full.contentLength,
        isFullLength: true,
        fullStream: full,
        upgradePromise: null,
      });
      return info;
    }
  }

  return {
    songId: videoId,
    url: '',
    mimeType: '',
    codec: '',
    bitrateBps: 0,
    sampleRateHz: null,
    loudnessDb: null,
    durationSec: null,
    source: 'innertube',
    expiresAt: 0,
    error: lastError,
  };
}

export function getCachedStreamTarget(cacheKey: string): StreamCacheEntry | undefined {
  return streamCache.get(cacheKey);
}

/**
 * Resolves a direct full-length audio URL for fast offline downloads.
 */
export async function resolveDirectDownloadStream(
  videoId: string
): Promise<{ url: string; userAgent: string; mimeType: string; contentLength: number } | null> {
  const profile = PLAYER_CLIENTS[0]; // IOS_PRODUCER
  const visitorData = await ensureVisitorData();
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': profile.userAgent,
      'X-YouTube-Client-Name': profile.clientHeaderName,
      'X-YouTube-Client-Version': profile.clientHeaderVersion,
    };
    if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
    const res = await fetch(`${YT_BASE}/player?prettyPrint=false`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            ...profile.bodyClient,
            ...(visitorData ? { visitorData } : {}),
          },
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      streamingData?: { adaptiveFormats?: AdaptiveFormat[]; formats?: AdaptiveFormat[] };
    };
    const formats = [...(json.streamingData?.adaptiveFormats ?? []), ...(json.streamingData?.formats ?? [])];
    const chosen = pickAudioFormat(formats, 'hifi');
    if (!chosen?.url) return null;
    const clen = chosen.contentLength ? parseInt(chosen.contentLength, 10) : 0;
    if (clen <= 0) return null;
    return {
      url: chosen.url,
      userAgent: profile.userAgent,
      mimeType: chosen.mimeType.split(';')[0] || 'audio/mp4',
      contentLength: clen,
    };
  } catch {
    return null;
  }
}
