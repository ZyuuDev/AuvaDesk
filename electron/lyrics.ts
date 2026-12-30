import type { LyricLine, LyricsRecord, LyricWord, RomanizeScripts, Song, TranslationProvider } from '../shared/types';

const UA = 'AuvaDesk/1.2.0 (Desktop Music Studio)';

export const ALL_LYRICS_PROVIDERS = [
  'BetterLyrics',
  'lrc.red',
  'BiniLyrics',
  'LyricsPlus',
  'Unison',
  'LrcLib',
  'Paxsenix',
  'KuGou',
  'File',
] as const;

export const LYRICS_PROVIDERS = ALL_LYRICS_PROVIDERS;

export function detectChorusFromLyrics(lines: LyricLine[], durationSec: number): number[] {
  if (!lines || lines.length < 8) return [];
  const lastMs = lines[lines.length - 1]?.timeMs ?? 0;
  const totalMs = durationSec > 30 ? durationSec * 1000 : Math.max(lastMs + 8000, 1);
  if (totalMs < 45000) return [];
  const norm = lines.map((l) =>
    l.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  const blockMap = new Map<string, number[]>();
  for (let i = 0; i < norm.length - 1; i++) {
    const a = norm[i];
    const b = norm[i + 1];
    if (a.length < 6 || b.length < 6) continue;
    const key = `${a} || ${b}`;
    const list = blockMap.get(key) ?? [];
    const ms = lines[i].timeMs;
    if (list.length === 0 || ms - list[list.length - 1] >= 18000) {
      list.push(ms);
      blockMap.set(key, list);
    }
  }
  let bestTimes: number[] = [];
  let bestScore = 0;
  for (const [key, times] of blockMap.entries()) {
    if (times.length < 2) continue;
    const valid = times.filter((t) => t / totalMs >= 0.12 && t / totalMs <= 0.92);
    if (valid.length < 2) continue;
    const score = valid.length * 10 + Math.min(20, key.length / 4);
    if (score > bestScore) {
      bestScore = score;
      bestTimes = valid;
    }
  }
  const ratios: number[] = [];
  for (const ms of bestTimes.sort((a, b) => a - b)) {
    const r = Math.max(0.08, Math.min(0.94, ms / totalMs));
    if (ratios.every((prev) => Math.abs(prev - r) >= 0.1)) {
      ratios.push(Number(r.toFixed(4)));
    }
  }
  return ratios.slice(0, 4);
}

export function parseLrc(lrc: string): { lines: LyricLine[]; hasWordTiming: boolean } {
  const lines: LyricLine[] = [];
  const lineRx = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const wordRx = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;
  let hasWordTiming = false;

  const toMs = (m: string, s: string, f?: string) => {
    const min = parseInt(m, 10);
    const sec = parseInt(s, 10);
    const fracStr = f ?? '0';
    const ms = fracStr.length === 2 ? parseInt(fracStr, 10) * 10 : parseInt(fracStr.padEnd(3, '0'), 10);
    return min * 60000 + sec * 1000 + ms;
  };

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    lineRx.lastIndex = 0;
    while ((match = lineRx.exec(rawLine)) !== null) {
      timestamps.push(toMs(match[1], match[2], match[3]));
    }
    if (timestamps.length === 0) continue;

    const rest = rawLine.replace(lineRx, '').trim();
    const words: LyricWord[] = [];
    let wm: RegExpExecArray | null;
    wordRx.lastIndex = 0;
    while ((wm = wordRx.exec(rest)) !== null) {
      const wText = wm[4];
      if (wText.trim()) {
        words.push({ timeMs: toMs(wm[1], wm[2], wm[3]), text: wText });
      }
    }
    if (words.length > 0) hasWordTiming = true;
    const cleanText = words.length > 0 ? words.map((w) => w.text).join('').trim() : rest;

    for (const timeMs of timestamps) {
      lines.push({
        timeMs,
        text: cleanText || '♪',
        ...(words.length > 0 ? { words } : {}),
        isDuetAlt: cleanText.startsWith('v2:') || (cleanText.startsWith('(') && cleanText.endsWith(')')),
      });
    }
  }
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { lines, hasWordTiming };
}

function parseClockToMs(clock: string): number {
  const parts = clock.split(':');
  if (parts.length === 3) {
    return Math.round((parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2])) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parseFloat(parts[0]) * 60 + parseFloat(parts[1])) * 1000);
  }
  return Math.round(parseFloat(clock.replace(/s$/i, '')) * 1000) || 0;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseTtml(ttml: string): { lines: LyricLine[]; hasWordTiming: boolean } {
  const lines: LyricLine[] = [];
  let hasWordTiming = false;
  const pRegex = /<p\b[^>]*begin="([^"]+)"[^>]*>([\s\S]*?)<\/p>/gi;
  const spanRegex = /<span\b[^>]*begin="([^"]+)"(?:[^>]*end="([^"]+)")?[^>]*>([\s\S]*?)<\/span>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(ttml)) !== null) {
    const timeMs = parseClockToMs(m[1]);
    const inner = m[2];
    const words: LyricWord[] = [];
    let sm: RegExpExecArray | null;
    spanRegex.lastIndex = 0;
    while ((sm = spanRegex.exec(inner)) !== null) {
      const wText = decodeHtmlEntities(sm[3].replace(/<[^>]+>/g, ''));
      const afterChar = inner[spanRegex.lastIndex] ?? '';
      const trailingSpace = /\s/.test(afterChar) ? ' ' : '';
      if (wText.trim()) {
        words.push({
          timeMs: parseClockToMs(sm[1]),
          ...(sm[2] ? { endMs: parseClockToMs(sm[2]) } : {}),
          text: wText + trailingSpace,
        });
      }
    }
    if (words.length > 1) hasWordTiming = true;
    const text = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')).trim();
    if (text) {
      lines.push({
        timeMs,
        text,
        ...(words.length > 1 ? { words } : {}),
      });
    }
  }
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { lines, hasWordTiming };
}

function cleanTrackMeta(song: Song, customQuery?: string): { title: string; artist: string } {
  if (customQuery?.trim()) {
    const parts = customQuery.split(/\s*[-–]\s*/);
    if (parts.length >= 2) {
      return { title: parts[0].trim(), artist: parts.slice(1).join(' ').trim() };
    }
    return { title: customQuery.trim(), artist: '' };
  }
  const title = song.title
    .replace(/\s*\((?:Official|Lyric|Audio|Music|Visualizer|HD|HQ|Live)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyric|Audio|Music|Visualizer|HD|HQ)[^\]]*\]/gi, '')
    .trim();
  const artist = song.artistNames.split(/[,&•]/)[0]?.trim() ?? '';
  return { title, artist };
}

async function tryLrcLib(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({ track_name: title, artist_name: artist });
    if (song.durationSec && song.durationSec > 0) params.set('duration', String(Math.round(song.durationSec)));
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string };
      if (data.syncedLyrics || data.plainLyrics) {
        const parsed = data.syncedLyrics ? parseLrc(data.syncedLyrics) : { lines: [], hasWordTiming: false };
        return {
          songId: song.id,
          source: 'LrcLib',
          synced: parsed.lines,
          plain: data.plainLyrics ?? null,
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          hasWordTiming: parsed.hasWordTiming,
        };
      }
    }
  } catch {}
  try {
    const q = encodeURIComponent(`${title} ${artist}`.trim());
    const res = await fetch(`https://lrclib.net/api/search?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const items = (await res.json()) as Array<{ syncedLyrics?: string; plainLyrics?: string }>;
      if (Array.isArray(items) && items.length > 0) {
        const hit = items.find((i) => i.syncedLyrics) ?? items[0];
        if (hit.syncedLyrics || hit.plainLyrics) {
          const parsed = hit.syncedLyrics ? parseLrc(hit.syncedLyrics) : { lines: [], hasWordTiming: false };
          return {
            songId: song.id,
            source: 'LrcLib',
            synced: parsed.lines,
            plain: hit.plainLyrics ?? null,
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            hasWordTiming: parsed.hasWordTiming,
          };
        }
      }
    }
  } catch {}
  return null;
}

async function tryBetterLyrics(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({ s: title, a: artist, d: String(Math.round(song.durationSec ?? 0)) });
    const res = await fetch(`https://api.betterlyrics.org/getLyrics?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ttml?: string; lyrics?: string };
    if (data.ttml) {
      const parsed = parseTtml(data.ttml);
      if (parsed.lines.length > 0) {
        return {
          songId: song.id,
          source: 'BetterLyrics',
          synced: parsed.lines,
          plain: parsed.lines.map((l) => l.text).join('\n'),
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          hasWordTiming: parsed.hasWordTiming,
        };
      }
    }
  } catch {}
  return null;
}

async function tryLrcRed(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const q = encodeURIComponent(`${title} ${artist}`.trim());
    const res = await fetch(`https://lrc.red/search.json?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const items = (await res.json()) as Array<{ id?: string; slug?: string }>;
    const first = Array.isArray(items) ? items[0] : null;
    const id = first?.slug || first?.id;
    if (!id) return null;
    const ttmlRes = await fetch(`https://lrc.red/s/${encodeURIComponent(id)}.ttml`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!ttmlRes.ok) return null;
    const ttml = await ttmlRes.text();
    const parsed = parseTtml(ttml);
    if (parsed.lines.length === 0) return null;
    return {
      songId: song.id,
      source: 'lrc.red',
      synced: parsed.lines,
      plain: parsed.lines.map((l) => l.text).join('\n'),
      timingShiftMs: 0,
      fetchedAt: Date.now(),
      hasWordTiming: parsed.hasWordTiming,
    };
  } catch {}
  return null;
}

async function tryBiniLyrics(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({ title, artist });
    if (song.durationSec) params.set('duration', String(Math.round(song.durationSec)));
    const res = await fetch(`https://lyrics-api.binimum.org/?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ttml?: string;
      lyrics?: string | Array<{ time?: number; startTimeMs?: number; text?: string; words?: string }>;
    };
    if (data.ttml) {
      const parsed = parseTtml(data.ttml);
      if (parsed.lines.length > 0) {
        return {
          songId: song.id,
          source: 'BiniLyrics',
          synced: parsed.lines,
          plain: parsed.lines.map((l) => l.text).join('\n'),
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          hasWordTiming: parsed.hasWordTiming,
        };
      }
    }
    if (Array.isArray(data.lyrics) && data.lyrics.length > 0) {
      const lines: LyricLine[] = data.lyrics
        .filter((x) => x.text || x.words)
        .map((x) => ({
          timeMs: Math.round(x.startTimeMs ?? (x.time ?? 0) * 1000),
          text: String(x.text || x.words || '').trim(),
        }));
      if (lines.length > 0) {
        return {
          songId: song.id,
          source: 'BiniLyrics',
          synced: lines,
          plain: lines.map((l) => l.text).join('\n'),
          timingShiftMs: 0,
          fetchedAt: Date.now(),
        };
      }
    }
  } catch {}
  return null;
}

async function tryUnison(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({ title, artist });
    if (song.source === 'ytmusic' && song.id) params.set('videoId', song.id);
    const res = await fetch(`https://unison.boidu.dev/lyrics?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.trim().startsWith('<')) {
      const parsed = parseTtml(text);
      if (parsed.lines.length > 0) {
        return {
          songId: song.id,
          source: 'Unison',
          synced: parsed.lines,
          plain: parsed.lines.map((l) => l.text).join('\n'),
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          hasWordTiming: parsed.hasWordTiming,
        };
      }
    }
    try {
      const data = JSON.parse(text) as { ttml?: string; lrc?: string; syncedLyrics?: string; plainLyrics?: string };
      if (data.ttml) {
        const parsed = parseTtml(data.ttml);
        if (parsed.lines.length > 0) {
          return {
            songId: song.id,
            source: 'Unison',
            synced: parsed.lines,
            plain: parsed.lines.map((l) => l.text).join('\n'),
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            hasWordTiming: parsed.hasWordTiming,
          };
        }
      }
      const lrcStr = data.lrc || data.syncedLyrics;
      if (lrcStr) {
        const parsed = parseLrc(lrcStr);
        if (parsed.lines.length > 0) {
          return {
            songId: song.id,
            source: 'Unison',
            synced: parsed.lines,
            plain: data.plainLyrics ?? parsed.lines.map((l) => l.text).join('\n'),
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            hasWordTiming: parsed.hasWordTiming,
          };
        }
      }
    } catch {}
  } catch {}
  return null;
}

async function tryPaxsenix(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const q = encodeURIComponent(`${title} ${artist}`.trim());
    const res = await fetch(`https://lyrics.paxsenix.org/apple-music/lyrics?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      content?: Array<{ timestamp?: number; text?: string; words?: Array<{ timestamp?: number; text?: string }> }>;
    };
    if (!Array.isArray(data.content) || data.content.length === 0) return null;
    let hasWordTiming = false;
    const lines: LyricLine[] = data.content
      .filter((c) => typeof c.text === 'string')
      .map((c) => {
        const words = Array.isArray(c.words)
          ? c.words
              .filter((w) => w.text)
              .map((w) => ({ timeMs: Math.round((w.timestamp ?? c.timestamp ?? 0) * 1000), text: String(w.text) }))
          : undefined;
        if (words && words.length > 1) hasWordTiming = true;
        return {
          timeMs: Math.round((c.timestamp ?? 0) * 1000),
          text: c.text!.trim(),
          ...(words && words.length > 1 ? { words } : {}),
        };
      });
    if (lines.length === 0) return null;
    return {
      songId: song.id,
      source: 'Paxsenix',
      synced: lines,
      plain: lines.map((l) => l.text).join('\n'),
      timingShiftMs: 0,
      fetchedAt: Date.now(),
      hasWordTiming,
    };
  } catch {}
  return null;
}

async function tryKuGou(song: Song, title: string, artist: string): Promise<LyricsRecord | null> {
  try {
    const kw = encodeURIComponent(`${title} ${artist}`.trim());
    const durMs = Math.round((song.durationSec ?? 0) * 1000);
    const searchRes = await fetch(
      `https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${kw}&duration=${durMs}`,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5500) }
    );
    if (!searchRes.ok) return null;
    const searchJson = (await searchRes.json()) as {
      candidates?: Array<{ id?: string; accesskey?: string }>;
    };
    const cand = searchJson.candidates?.[0];
    if (!cand?.id || !cand?.accesskey) return null;
    const dlRes = await fetch(
      `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=lrc&charset=utf8`,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5500) }
    );
    if (!dlRes.ok) return null;
    const dlJson = (await dlRes.json()) as { content?: string };
    if (!dlJson.content) return null;
    const lrcText = Buffer.from(dlJson.content, 'base64').toString('utf8');
    const parsed = parseLrc(lrcText);
    if (parsed.lines.length === 0) return null;
    return {
      songId: song.id,
      source: 'KuGou',
      synced: parsed.lines,
      plain: parsed.lines.map((l) => l.text).join('\n'),
      timingShiftMs: 0,
      fetchedAt: Date.now(),
      hasWordTiming: parsed.hasWordTiming,
    };
  } catch {}
  return null;
}

async function tryEmbeddedFileLyrics(song: Song): Promise<LyricsRecord | null> {
  if (!song.localPath) return null;
  try {
    const fs = await import('node:fs');
    const lrcSidecar = song.localPath.replace(/\.[^.]+$/, '.lrc');
    if (fs.existsSync(lrcSidecar)) {
      const txt = fs.readFileSync(lrcSidecar, 'utf8');
      const parsed = parseLrc(txt);
      if (parsed.lines.length > 0 || txt.trim()) {
        return {
          songId: song.id,
          source: 'File',
          synced: parsed.lines,
          plain: parsed.lines.length > 0 ? parsed.lines.map((l) => l.text).join('\n') : txt.trim(),
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          hasWordTiming: parsed.hasWordTiming,
        };
      }
    }
  } catch {}
  return null;
}

type ProviderFn = (song: Song, title: string, artist: string) => Promise<LyricsRecord | null>;
const PROVIDER_MAP: Record<string, ProviderFn> = {
  BetterLyrics: tryBetterLyrics,
  'lrc.red': tryLrcRed,
  BiniLyrics: tryBiniLyrics,
  Unison: tryUnison,
  LrcLib: tryLrcLib,
  Paxsenix: tryPaxsenix,
  KuGou: tryKuGou,
  File: (song) => tryEmbeddedFileLyrics(song),
};

export async function fetchLyricsMultiProvider(
  song: Song,
  preferredSource?: string | null,
  providerOrder?: string[]
): Promise<LyricsRecord | null> {
  const { title, artist } = cleanTrackMeta(song);
  const order =
    providerOrder && providerOrder.length > 0
      ? providerOrder
      : ['File', 'BetterLyrics', 'LrcLib', 'lrc.red', 'BiniLyrics', 'Unison', 'Paxsenix', 'KuGou'];

  if (preferredSource && PROVIDER_MAP[preferredSource]) {
    const hit = await PROVIDER_MAP[preferredSource](song, title, artist);
    if (hit) {
      return { ...hit, availableSources: Object.keys(PROVIDER_MAP) };
    }
  }

  for (const name of order) {
    const fn = PROVIDER_MAP[name];
    if (!fn) continue;
    const hit = await fn(song, title, artist);
    if (hit && (hit.synced.length > 0 || hit.plain)) {
      return { ...hit, availableSources: Object.keys(PROVIDER_MAP) };
    }
  }

  return null;
}

export async function searchLyricsVariants(song: Song, customQuery?: string): Promise<LyricsRecord[]> {
  const { title, artist } = cleanTrackMeta(song, customQuery);
  const settled = await Promise.allSettled(
    Object.values(PROVIDER_MAP).map((fn) => fn(song, title, artist))
  );
  const results: LyricsRecord[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value && (s.value.synced.length > 0 || s.value.plain)) {
      results.push({ ...s.value, availableSources: Object.keys(PROVIDER_MAP) });
    }
  }
  // Prefer word-timed first, then line-synced, then plain
  results.sort((a, b) => {
    const score = (r: LyricsRecord) => (r.hasWordTiming ? 3 : r.synced.length > 0 ? 2 : 1);
    return score(b) - score(a);
  });
  return results;
}

// ---- Multi-script Romanization (8 Scripts: Korean, Japanese, Chinese Pinyin, Thai, Cyrillic, Devanagari, Greek, Arabic) ----
const HIRAGANA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo', ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
};

const HIRAGANA_MAP: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
};

const HANGUL_INITIALS = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HANGUL_MEDIALS = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HANGUL_FINALS = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'ye', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

const GREEK_MAP: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i',
  κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's',
  ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
  ά: 'a', έ: 'e', ή: 'i', ί: 'i', ό: 'o', ύ: 'y', ώ: 'o',
};

const ARABIC_MAP: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'aa', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h',
  خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd',
  ط: 't', ظ: 'z', ع: "'", غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm',
  ن: 'n', ه: 'h', و: 'w', ي: 'y', ى: 'a', ة: 'a', ء: "'",
  '\u064e': 'a', '\u064f': 'u', '\u0650': 'i',
};

const THAI_MAP: Record<string, string> = {
  ก: 'k', ข: 'kh', ค: 'kh', ง: 'ng', จ: 'ch', ช: 'ch', ซ: 's', ญ: 'y', ด: 'd',
  ต: 't', ถ: 'th', ท: 'th', ธ: 'th', น: 'n', บ: 'b', ป: 'p', ผ: 'ph', ฝ: 'f',
  พ: 'ph', ฟ: 'f', ม: 'm', ย: 'y', ร: 'r', ล: 'l', ว: 'w', ศ: 's', ส: 's',
  ห: 'h', อ: '', ฮ: 'h', ะ: 'a', '\u0e31': 'a', า: 'aa', ำ: 'am', '\u0e34': 'i', '\u0e35': 'ii',
  '\u0e36': 'ue', '\u0e37': 'ue', '\u0e38': 'u', '\u0e39': 'uu', เ: 'e', แ: 'ae', โ: 'o', ไ: 'ai', ใ: 'ai',
};

const DEVANAGARI_MAP: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
  क: 'ka', ख: 'kha', ग: 'ga', घ: 'gha', च: 'cha', छ: 'chha', ज: 'ja', झ: 'jha',
  ट: 'ta', ठ: 'tha', ड: 'da', ढ: 'dha', त: 'ta', थ: 'tha', द: 'da', ध: 'dha',
  न: 'na', प: 'pa', फ: 'pha', ब: 'ba', भ: 'bha', म: 'ma', य: 'ya', र: 'ra',
  ल: 'la', व: 'va', श: 'sha', ष: 'sha', स: 'sa', ह: 'ha',
  '\u093e': 'a', '\u093f': 'i', '\u0940': 'ee', '\u0941': 'u', '\u0942': 'oo',
  '\u0947': 'e', '\u0948': 'ai', '\u094b': 'o', '\u094c': 'au', '\u0902': 'n', '\u094d': '',
};

// High-frequency lyric Han/Kanji dictionary (covers top everyday Japanese & Mandarin lyric characters)
const COMMON_HAN_MAP: Record<string, string> = {
  愛: 'ai', 爱: 'ai', 恋: 'koi', 心: 'kokoro', 夢: 'yume', 梦: 'meng', 空: 'sora',
  夜: 'yoru', 光: 'hikari', 星: 'hoshi', 月: 'tsuki', 風: 'kaze', 风: 'feng', 雨: 'ame',
  雪: 'yuki', 花: 'hana', 海: 'umi', 世界: 'sekai', 君: 'kimi', 僕: 'boku', 私: 'watashi',
  我: 'wo', 你: 'ni', 他: 'ta', 她: 'ta', 们: 'men', 的: 'de', 是: 'shi', 不: 'bu',
  在: 'zai', 有: 'you', 了: 'le', 人: 'ren', 一: 'yi', 二: 'er', 三: 'san',
  想: 'xiang', 说: 'shuo', 說: 'shuo', 看: 'kan', 听: 'ting', 走: 'zou', 来: 'lai', 去: 'qu',
  天: 'tian', 日: 'hi', 時: 'toki', 时: 'shi', 今: 'ima', 明日: 'ashita', 昨日: 'kinou',
  涙: 'namida', 泪: 'lei', 笑: 'emi', 声: 'koe', 音: 'oto', 歌: 'uta', 道: 'michi',
  手: 'te', 目: 'me', 瞳: 'hitomi', 顔: 'kao', 言葉: 'kotoba', 思: 'omoi', 忘: 'wasure',
  会: 'ai', 好: 'hao', 大: 'dai', 小: 'xiao', 新: 'shin', 白: 'shiro', 黒: 'kuro', 青: 'ao', 赤: 'aka',
  春: 'haru', 夏: 'natsu', 秋: 'aki', 冬: 'fuyu', 永遠: 'eien', 未来: 'mirai', 記憶: 'kioku',
  一人: 'hitori', 二人: 'futari', 全部: 'zenbu', 誰: 'dare', 何: 'nani', 真: 'shin',
  神: 'kami', 命: 'inochi', 生: 'iki', 死: 'shi', 痛: 'ita', 悲: 'kanashi', 嬉: 'ureshi',
};

export function romanizeText(input: string, scripts?: Partial<RomanizeScripts>): string {
  const en = {
    korean: scripts?.korean !== false,
    japanese: scripts?.japanese !== false,
    chinese: scripts?.chinese !== false,
    thai: scripts?.thai !== false,
    cyrillic: scripts?.cyrillic !== false,
    devanagari: scripts?.devanagari !== false,
    greek: scripts?.greek !== false,
    arabic: scripts?.arabic !== false,
  };

  if (!/[\u0370-\u03ff\u0400-\u04ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(input)) {
    return '';
  }

  let s = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (en.japanese && code >= 0x30a1 && code <= 0x30f6) {
      s += String.fromCharCode(code - 0x60);
    } else {
      s += ch;
    }
  }

  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = ch.charCodeAt(0);

    // 2-char Han/Kanji compounds first
    if (en.japanese || en.chinese) {
      const pair = s.slice(i, i + 2);
      if (COMMON_HAN_MAP[pair]) {
        out += `${COMMON_HAN_MAP[pair]} `;
        i++;
        continue;
      }
      if (COMMON_HAN_MAP[ch]) {
        out += `${COMMON_HAN_MAP[ch]} `;
        continue;
      }
    }

    if (en.korean && code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const ini = Math.floor(idx / 588);
      const med = Math.floor((idx % 588) / 28);
      const fin = idx % 28;
      out += HANGUL_INITIALS[ini] + HANGUL_MEDIALS[med] + HANGUL_FINALS[fin];
      continue;
    }

    if (en.japanese) {
      if (ch === 'っ' && i + 1 < s.length) {
        const next = HIRAGANA_DIGRAPHS[s.slice(i + 1, i + 3)] ?? HIRAGANA_MAP[s[i + 1]];
        if (next && /^[a-z]/.test(next)) {
          out += next[0];
          continue;
        }
      }
      if (ch === 'ー' && out.length > 0) {
        out += out[out.length - 1];
        continue;
      }
      const dig = HIRAGANA_DIGRAPHS[s.slice(i, i + 2)];
      if (dig) {
        out += dig;
        i++;
        continue;
      }
      if (HIRAGANA_MAP[ch]) {
        out += HIRAGANA_MAP[ch];
        continue;
      }
    }

    const low = ch.toLowerCase();
    if (en.cyrillic && CYRILLIC_MAP[low] !== undefined) {
      const r = CYRILLIC_MAP[low];
      out += ch !== low ? r.toUpperCase() : r;
      continue;
    }
    if (en.greek && GREEK_MAP[low] !== undefined) {
      const r = GREEK_MAP[low];
      out += ch !== low ? r.toUpperCase() : r;
      continue;
    }
    if (en.arabic && ARABIC_MAP[ch] !== undefined) {
      out += ARABIC_MAP[ch];
      continue;
    }
    if (en.thai && THAI_MAP[ch] !== undefined) {
      out += THAI_MAP[ch];
      continue;
    }
    if (en.devanagari && DEVANAGARI_MAP[ch] !== undefined) {
      out += DEVANAGARI_MAP[ch];
      continue;
    }

    out += ch;
  }

  const cleaned = out.replace(/\s+/g, ' ').trim();
  return cleaned === input.trim() ? '' : cleaned;
}

// ---- Lyrics Translation (Free Google GTX + Gemini, OpenAI, Anthropic Claude, xAI Grok, OpenRouter, DeepL) ----
export async function translateLyricsLines(
  lines: string[],
  opts: {
    provider: TranslationProvider;
    targetLang: string;
    apiKey?: string;
    model?: string;
    endpoint?: string;
  }
): Promise<{ ok: boolean; lines: string[]; error?: string }> {
  if (lines.length === 0) return { ok: true, lines: [] };
  const target = opts.targetLang || 'id';

  if (opts.provider === 'free' || !opts.apiKey) {
    try {
      const chunks: string[][] = [];
      let cur: string[] = [];
      let len = 0;
      for (const l of lines) {
        if (len + l.length > 1400 && cur.length > 0) {
          chunks.push(cur);
          cur = [];
          len = 0;
        }
        cur.push(l);
        len += l.length + 1;
      }
      if (cur.length > 0) chunks.push(cur);

      const translatedAll: string[] = [];
      for (const chunk of chunks) {
        const q = encodeURIComponent(chunk.join('\n'));
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=${encodeURIComponent(target)}&q=${q}`;
        const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as unknown[];
        const segs = Array.isArray(data[0]) ? (data[0] as Array<[string]>) : [];
        const text = segs.map((seg) => seg[0] ?? '').join('');
        const split = text.split('\n');
        for (let i = 0; i < chunk.length; i++) {
          translatedAll.push(split[i]?.trim() ?? '');
        }
      }
      return { ok: true, lines: translatedAll };
    } catch (err) {
      return { ok: false, lines: [], error: err instanceof Error ? err.message : 'Translation failed' };
    }
  }

  try {
    // Anthropic Claude native Messages API
    if (opts.provider === 'anthropic') {
      const endpoint = opts.endpoint?.trim() || 'https://api.anthropic.com/v1/messages';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': opts.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: opts.model || 'claude-3-5-haiku-latest',
          max_tokens: 4096,
          system: `Translate each lyric line naturally into "${target}". Return EXACTLY ${lines.length} lines, one translated line per input line, no numbering or extra text.`,
          messages: [{ role: 'user', content: lines.join('\n') }],
        }),
      });
      if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      const out = (data.content?.[0]?.text ?? '').split('\n').map((s) => s.trim());
      return { ok: true, lines: lines.map((_, idx) => out[idx] ?? '') };
    }

    if (opts.provider === 'deepl') {
      const isPro = !opts.apiKey.endsWith(':fx');
      const endpoint = opts.endpoint?.trim() || (isPro ? 'https://api.deepl.com/v2/translate' : 'https://api-free.deepl.com/v2/translate');
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `DeepL-Auth-Key ${opts.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: lines, target_lang: target.toUpperCase() }),
      });
      if (!res.ok) throw new Error(`DeepL HTTP ${res.status}`);
      const data = (await res.json()) as { translations: Array<{ text: string }> };
      return { ok: true, lines: data.translations.map((t) => t.text) };
    }

    // OpenAI-compatible (OpenAI, Gemini, xAI Grok, OpenRouter, custom)
    let endpoint = opts.endpoint?.trim();
    if (!endpoint) {
      if (opts.provider === 'gemini') endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
      else if (opts.provider === 'openrouter') endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      else if (opts.provider === 'xai') endpoint = 'https://api.x.ai/v1/chat/completions';
      else endpoint = 'https://api.openai.com/v1/chat/completions';
    }

    const defaultModel =
      opts.provider === 'gemini'
        ? 'gemini-2.5-flash'
        : opts.provider === 'xai'
          ? 'grok-3-mini'
          : 'gpt-4o-mini';

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: opts.model || defaultModel,
        messages: [
          {
            role: 'system',
            content: `Translate each lyric line naturally into "${target}". Return EXACTLY ${lines.length} lines, one translated line per input line, no numbering or extra text.`,
          },
          { role: 'user', content: lines.join('\n') },
        ],
      }),
    });
    if (!res.ok) throw new Error(`AI API HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content ?? '';
    const out = content.split('\n').map((s) => s.trim());
    return { ok: true, lines: lines.map((_, idx) => out[idx] ?? '') };
  } catch (err) {
    return { ok: false, lines: [], error: err instanceof Error ? err.message : 'BYOK translation failed' };
  }
}
