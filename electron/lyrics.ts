import type { LyricLine, LyricsRecord, Song, TranslationProvider } from '../shared/types';

const UA = 'AuvaDesk/1.0.0 (Desktop Music Studio)';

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
        isDuetAlt: text.startsWith('v2:') || text.startsWith('(') && text.endsWith(')'),
      });
    }
  }
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return lines;
}

export async function fetchLyricsMultiProvider(song: Song): Promise<LyricsRecord | null> {
  const cleanTitle = song.title
    .replace(/\s*\((?:Official|Lyric|Audio|Music|Visualizer|HD|HQ|Live)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyric|Audio|Music|Visualizer|HD|HQ)[^\]]*\]/gi, '')
    .trim();
  const primaryArtist = song.artistNames.split(/[,&•]/)[0]?.trim() ?? '';

  // 1. LRCLIB exact / search (https://lrclib.net/api/search)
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
      signal: AbortSignal.timeout(7000),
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
      signal: AbortSignal.timeout(7000),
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
          };
        }
      }
    }
  } catch {
    // Continue to BetterLyrics
  }

  // 2. BetterLyrics (https://api.betterlyrics.org/getLyrics)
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
          };
        }
      }
    }
  } catch {
    // Continue to Paxsenix
  }

  // 3. Paxsenix Apple Music lyrics (https://lyrics.paxsenix.org/apple-music/lyrics)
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
          .filter((c) => typeof c.text === 'string')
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
          };
        }
      }
    }
  } catch {
    // Exhausted providers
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

// ---- Multi-script Romanization (Japanese Kana, Korean Hangul, Cyrillic, Devanagari, Thai) ----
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
  // Check if string has non-Latin script
  if (!/[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff]/.test(input)) {
    return '';
  }
  // Convert katakana to hiragana first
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

    // Hangul syllable block decomposition (Revised Romanization)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const ini = Math.floor(idx / 588);
      const med = Math.floor((idx % 588) / 28);
      const fin = idx % 28;
      out += HANGUL_INITIALS[ini] + HANGUL_MEDIALS[med] + HANGUL_FINALS[fin];
      continue;
    }

    // Japanese small tsu (gemination)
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

// ---- Lyrics Translation (Free Google GTX plus BYOK providers) ----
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
      const joined = lines.join('\n');
      // Chunk to keep URL length safe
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
      if (joined.length === 0) return { ok: true, lines: [] };
      return { ok: true, lines: translatedAll };
    } catch (err) {
      return { ok: false, lines: [], error: err instanceof Error ? err.message : 'Translation failed' };
    }
  }

  // BYOK OpenAI-compatible (OpenAI, Gemini OpenAI-compat, OpenRouter)
  try {
    let endpoint = opts.endpoint?.trim();
    if (!endpoint) {
      if (opts.provider === 'gemini') endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
      else if (opts.provider === 'openrouter') endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      else if (opts.provider === 'deepl') endpoint = 'https://api-free.deepl.com/v2/translate';
      else endpoint = 'https://api.openai.com/v1/chat/completions';
    }

    if (opts.provider === 'deepl') {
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

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: opts.model || 'gpt-4o-mini',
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
