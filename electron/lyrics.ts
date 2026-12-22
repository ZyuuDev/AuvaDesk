import type { LyricLine, LyricsRecord, Song, TranslationProvider } from '../shared/types';
import { fetchYtMusicLyricsText } from './innertube';

const UA = 'AuvaDesk/1.0.2 (Desktop Music Studio)';

export const LYRICS_PROVIDERS = [
  'LRCLIB',
  'BetterLyrics',
  'Paxsenix',
  'LrcRed',
  'Kugou',
  'YouTube Music',
] as const;

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((match = regex.exec(rawLine)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const fracStr = match[3] ?? '0';
      const ms = fracStr.length === 2 ? parseInt(fracStr, 10) * 10 : parseInt(fracStr.padEnd(3, '0'), 10);
      timestamps.push(min * 60000 + sec * 1000 + ms);
    }
    const text = rawLine.replace(regex, '').trim();
    if (timestamps.length === 0) continue;
    for (const timeMs of timestamps) {
      lines.push({
        timeMs,
        text: text || '♪',
        isDuetAlt: text.startsWith('v2:') || (text.startsWith('(') && text.endsWith(')')),
      });
    }
  }
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return lines;
}

/**
 * Real Chorus / Reff Detector from Synced Lyrics:
 * Finds repeated lyrical blocks (2+ normalized lines recurring at least 18s apart)
 * and returns normalized seek ratios (0..1) of each chorus entry.
 */
export function detectChorusFromLyrics(synced: LyricLine[], durationSec: number | null): number[] {
  if (!synced || synced.length < 8) return [];
  const lastMs = synced[synced.length - 1]?.timeMs ?? 0;
  const totalMs = durationSec && durationSec > 30 ? durationSec * 1000 : Math.max(lastMs + 8000, 1);
  if (totalMs < 45000) return [];

  const norm = synced.map((l) =>
    l.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
  );

  // Count repeated 2-line shingles across distinct timestamps
  const blockMap = new Map<string, number[]>();
  for (let i = 0; i < norm.length - 1; i++) {
    const a = norm[i];
    const b = norm[i + 1];
    if (a.length < 6 || b.length < 6) continue;
    const key = `${a} || ${b}`;
    const list = blockMap.get(key) ?? [];
    const ms = synced[i].timeMs;
    if (list.length === 0 || ms - list[list.length - 1] >= 18000) {
      list.push(ms);
      blockMap.set(key, list);
    }
  }

  // Pick the most repeated block that starts after intro (>= 12% into track)
  let bestTimes: number[] = [];
  let bestScore = 0;
  for (const [key, times] of blockMap.entries()) {
    if (times.length < 2) continue;
    const validTimes = times.filter((t) => t / totalMs >= 0.12 && t / totalMs <= 0.92);
    if (validTimes.length < 2) continue;
    const score = validTimes.length * 10 + Math.min(20, key.length / 4);
    if (score > bestScore) {
      bestScore = score;
      bestTimes = validTimes;
    }
  }

  // Deduplicate entries within 15s of each other
  const ratios: number[] = [];
  for (const ms of bestTimes.sort((a, b) => a - b)) {
    const r = Math.max(0.08, Math.min(0.94, ms / totalMs));
    if (ratios.every((prev) => Math.abs(prev - r) >= 0.1)) {
      ratios.push(Number(r.toFixed(4)));
    }
  }
  return ratios.slice(0, 4);
}

async function fetchFromLrclib(song: Song, cleanTitle: string, primaryArtist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: primaryArtist,
    });
    if (song.durationSec && song.durationSec > 0) {
      params.set('duration', String(Math.round(song.durationSec)));
    }
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6500),
    });
    if (res.ok) {
      const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string };
      if (data.syncedLyrics || data.plainLyrics) {
        return {
          songId: song.id,
          source: 'LRCLIB',
          synced: data.syncedLyrics ? parseLrc(data.syncedLyrics) : [],
          plain: data.plainLyrics ?? null,
          timingShiftMs: 0,
          fetchedAt: Date.now(),
          availableSources: [...LYRICS_PROVIDERS],
        };
      }
    }
  } catch {
    // Fallback to search
  }

  try {
    const q = encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim());
    const res = await fetch(`https://lrclib.net/api/search?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6500),
    });
    if (res.ok) {
      const items = (await res.json()) as Array<{
        syncedLyrics?: string;
        plainLyrics?: string;
        duration?: number;
      }>;
      if (Array.isArray(items) && items.length > 0) {
        const syncedMatch = items.find((i) => i.syncedLyrics) ?? items[0];
        if (syncedMatch.syncedLyrics || syncedMatch.plainLyrics) {
          return {
            songId: song.id,
            source: 'LRCLIB',
            synced: syncedMatch.syncedLyrics ? parseLrc(syncedMatch.syncedLyrics) : [],
            plain: syncedMatch.plainLyrics ?? null,
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            availableSources: [...LYRICS_PROVIDERS],
          };
        }
      }
    }
  } catch {
    // Next provider
  }
  return null;
}

async function fetchFromBetterLyrics(song: Song, cleanTitle: string, primaryArtist: string): Promise<LyricsRecord | null> {
  try {
    const params = new URLSearchParams({
      s: cleanTitle,
      a: primaryArtist,
      d: String(Math.round(song.durationSec ?? 0)),
    });
    const res = await fetch(`https://api.betterlyrics.org/getLyrics?${params.toString()}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as { ttml?: string; lyrics?: string };
      if (data.ttml) {
        const parsed = parseTtml(data.ttml);
        if (parsed.length > 0) {
          return {
            songId: song.id,
            source: 'BetterLyrics',
            synced: parsed,
            plain: parsed.map((l) => l.text).join('\n'),
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            availableSources: [...LYRICS_PROVIDERS],
          };
        }
      }
    }
  } catch {
    // Next provider
  }
  return null;
}

async function fetchFromPaxsenix(song: Song, cleanTitle: string, primaryArtist: string): Promise<LyricsRecord | null> {
  try {
    const q = encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim());
    const res = await fetch(`https://lyrics.paxsenix.org/apple-music/lyrics?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as { content?: Array<{ timestamp?: number; text?: string }> };
      if (Array.isArray(data.content) && data.content.length > 0) {
        const lines: LyricLine[] = data.content
          .filter((c) => typeof c.text === 'string' && c.text.trim())
          .map((c) => ({
            timeMs: Math.round((c.timestamp ?? 0) * 1000),
            text: c.text!.trim(),
          }));
        if (lines.length > 0) {
          return {
            songId: song.id,
            source: 'Paxsenix',
            synced: lines,
            plain: lines.map((l) => l.text).join('\n'),
            timingShiftMs: 0,
            fetchedAt: Date.now(),
            availableSources: [...LYRICS_PROVIDERS],
          };
        }
      }
    }
  } catch {
    // Next provider
  }
  return null;
}

async function fetchFromLrcRed(song: Song, cleanTitle: string, primaryArtist: string): Promise<LyricsRecord | null> {
  try {
    const q = encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim());
    const res = await fetch(`https://lrc.red/search.json?q=${q}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ id?: string; path?: string; url?: string; lrc?: string }>;
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) return null;
    let rawLrc = first.lrc || '';
    if (!rawLrc && (first.url || first.path || first.id)) {
      const target = first.url || (first.path ? `https://lrc.red${first.path}` : `https://lrc.red/s/${first.id}`);
      const r2 = await fetch(target, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5500) });
      if (r2.ok) rawLrc = await r2.text();
    }
    if (!rawLrc.trim()) return null;
    const synced = parseLrc(rawLrc);
    if (synced.length > 0) {
      return {
        songId: song.id,
        source: 'LrcRed',
        synced,
        plain: synced.map((l) => l.text).join('\n'),
        timingShiftMs: 0,
        fetchedAt: Date.now(),
        availableSources: [...LYRICS_PROVIDERS],
      };
    }
  } catch {
    // Next provider
  }
  return null;
}

async function fetchFromKugou(song: Song, cleanTitle: string, primaryArtist: string): Promise<LyricsRecord | null> {
  try {
    const durMs = Math.round((song.durationSec ?? 210) * 1000);
    const kw = encodeURIComponent(`${cleanTitle} ${primaryArtist}`.trim());
    const searchUrl = `https://lyrics.kugou.com/search?ver=1&man=yes&client=mobi&keyword=${kw}&duration=${durMs}`;
    const res = await fetch(searchUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ id?: string; accesskey?: string }>;
    };
    const cand = data.candidates?.[0];
    if (!cand?.id || !cand.accesskey) return null;
    const dlUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=lrc&charset=utf8`;
    const dlRes = await fetch(dlUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5500) });
    if (!dlRes.ok) return null;
    const dlJson = (await dlRes.json()) as { content?: string };
    if (!dlJson.content) return null;
    const lrcText = Buffer.from(dlJson.content, 'base64').toString('utf8');
    const synced = parseLrc(lrcText);
    if (synced.length > 0) {
      return {
        songId: song.id,
        source: 'Kugou',
        synced,
        plain: synced.map((l) => l.text).join('\n'),
        timingShiftMs: 0,
        fetchedAt: Date.now(),
        availableSources: [...LYRICS_PROVIDERS],
      };
    }
  } catch {
    // Next provider
  }
  return null;
}

async function fetchFromYouTubeMusic(song: Song): Promise<LyricsRecord | null> {
  if (song.source !== 'ytmusic') return null;
  const text = await fetchYtMusicLyricsText(song.id);
  if (!text) return null;
  return {
    songId: song.id,
    source: 'YouTube Music',
    synced: [],
    plain: text,
    timingShiftMs: 0,
    fetchedAt: Date.now(),
    availableSources: [...LYRICS_PROVIDERS],
  };
}

export async function fetchLyricsMultiProvider(
  song: Song,
  preferredSource?: string | null
): Promise<LyricsRecord | null> {
  const cleanTitle = song.title
    .replace(/\s*\((?:Official|Lyric|Audio|Music|Visualizer|HD|HQ|Live|Video)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyric|Audio|Music|Visualizer|HD|HQ|Video)[^\]]*\]/gi, '')
    .trim();
  const primaryArtist = song.artistNames.split(/[,&•·]/)[0]?.trim() ?? '';

  const runners: Array<{ name: string; run: () => Promise<LyricsRecord | null> }> = [
    { name: 'LRCLIB', run: () => fetchFromLrclib(song, cleanTitle, primaryArtist) },
    { name: 'BetterLyrics', run: () => fetchFromBetterLyrics(song, cleanTitle, primaryArtist) },
    { name: 'Paxsenix', run: () => fetchFromPaxsenix(song, cleanTitle, primaryArtist) },
    { name: 'LrcRed', run: () => fetchFromLrcRed(song, cleanTitle, primaryArtist) },
    { name: 'Kugou', run: () => fetchFromKugou(song, cleanTitle, primaryArtist) },
    { name: 'YouTube Music', run: () => fetchFromYouTubeMusic(song) },
  ];

  // If user explicitly picked a provider, try it first (and if only checking that provider, still fall back gracefully)
  if (preferredSource) {
    const idx = runners.findIndex((r) => r.name.toLowerCase() === preferredSource.toLowerCase());
    if (idx > 0) {
      const [chosen] = runners.splice(idx, 1);
      runners.unshift(chosen);
    }
  }

  for (const provider of runners) {
    const res = await provider.run();
    if (res && (res.synced.length > 0 || (res.plain && res.plain.trim().length > 0))) {
      return res;
    }
  }

  return null;
}

function parseTtml(ttml: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const pRegex = /<p\b[^>]*begin="([^"]+)"[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(ttml)) !== null) {
    const timeMs = parseClockToMs(m[1]);
    const text = m[2]
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .trim();
    if (text) lines.push({ timeMs, text });
  }
  return lines.sort((a, b) => a.timeMs - b.timeMs);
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

// ---- Multi-script Romanization (Japanese Kana, Korean Hangul, Cyrillic) ----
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

export function romanizeText(input: string): string {
  if (!/[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff]/.test(input)) {
    return '';
  }
  let s = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= 0x30a1 && code <= 0x30f6) {
      s += String.fromCharCode(code - 0x60);
    } else {
      s += ch;
    }
  }

  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = ch.charCodeAt(0);

    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const ini = Math.floor(idx / 588);
      const med = Math.floor((idx % 588) / 28);
      const fin = idx % 28;
      out += HANGUL_INITIALS[ini] + HANGUL_MEDIALS[med] + HANGUL_FINALS[fin];
      continue;
    }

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

    const low = ch.toLowerCase();
    if (CYRILLIC_MAP[low] !== undefined) {
      const r = CYRILLIC_MAP[low];
      out += ch !== low ? r.toUpperCase() : r;
      continue;
    }

    out += ch;
  }
  return out.trim() === input.trim() ? '' : out;
}

// ---- Lyrics Translation (Free Google GTX + BYOK: Gemini, OpenAI, Anthropic Claude, xAI Grok, DeepL, OpenRouter) ----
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
    // DeepL
    if (opts.provider === 'deepl') {
      const endpoint = opts.endpoint?.trim() || 'https://api-free.deepl.com/v2/translate';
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

    // Anthropic Claude Messages API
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
          system: `Translate each lyric line naturally into language "${target}". Return EXACTLY ${lines.length} lines, one translated line per input line, no numbering or extra text.`,
          messages: [{ role: 'user', content: lines.join('\n') }],
        }),
      });
      if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      const content = data.content?.[0]?.text ?? '';
      const out = content.split('\n').map((s) => s.trim());
      return { ok: true, lines: lines.map((_, idx) => out[idx] ?? '') };
    }

    // OpenAI-compatible (OpenAI, Gemini OpenAI-compat, xAI Grok, OpenRouter)
    let endpoint = opts.endpoint?.trim();
    if (!endpoint) {
      if (opts.provider === 'gemini') endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
      else if (opts.provider === 'xai') endpoint = 'https://api.x.ai/v1/chat/completions';
      else if (opts.provider === 'openrouter') endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      else endpoint = 'https://api.openai.com/v1/chat/completions';
    }

    const defaultModel =
      opts.provider === 'gemini'
        ? 'gemini-2.0-flash'
        : opts.provider === 'xai'
          ? 'grok-2-latest'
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
            content: `Translate each lyric line naturally into language "${target}". Return EXACTLY the same number of lines (${lines.length}), one translated line per input line, no numbering or extra text.`,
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
