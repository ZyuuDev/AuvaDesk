import fs from 'node:fs';
import path from 'node:path';
import type {
  LanguageCode,
  TanyaAction,
  TanyaFeatureMatch,
  TanyaProblemMatch,
  TanyaResult,
} from '../shared/types';

interface ModelMeta {
  dim: number;
  hidden: number;
  intents: string[];
  sure: number;
  clarifyFloor: number;
  temperature: number;
  unknownBias: number;
}

interface LexiconData {
  slang: Record<string, string>;
  vocab: string[];
  domain: string[];
  markers: { c: string[]; o: string[] };
}

interface CatalogFeature {
  id: string;
  kind?: string;
  page?: string | null;
  part?: string | null;
  title?: { id?: string; en?: string };
  path?: { id?: string; en?: string };
  syn?: string[];
  sub?: { id?: string; en?: string };
}

interface CatalogProblem {
  id: string;
  title?: { id?: string; en?: string };
  syn?: string[];
  checks?: { id?: string[]; en?: string[] };
  how?: { id?: string; en?: string };
}

interface CatalogData {
  features: CatalogFeature[];
  problems: CatalogProblem[];
}

// Minimal protobuf parser for the local intent.onnx ModelProto (w1, b1, w2, b2 float32 tensors)
function readVarint(buf: Buffer, pos: number): [number, number] {
  let val = 0;
  let shift = 0;
  let p = pos;
  while (p < buf.length) {
    const b = buf[p++];
    val += (b & 0x7f) * Math.pow(2, shift);
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return [val, p];
}

function parsePbFields(buf: Buffer): Array<{ fn: number; wt: number; val: Buffer | number }> {
  const fields: Array<{ fn: number; wt: number; val: Buffer | number }> = [];
  let pos = 0;
  while (pos < buf.length) {
    const [tag, p1] = readVarint(buf, pos);
    pos = p1;
    const fn = Math.floor(tag / 8);
    const wt = tag & 7;
    if (wt === 0) {
      const [v, p2] = readVarint(buf, pos);
      pos = p2;
      fields.push({ fn, wt, val: v });
    } else if (wt === 1) {
      fields.push({ fn, wt, val: buf.subarray(pos, pos + 8) });
      pos += 8;
    } else if (wt === 2) {
      const [ln, p2] = readVarint(buf, pos);
      pos = p2;
      fields.push({ fn, wt, val: buf.subarray(pos, pos + ln) });
      pos += ln;
    } else if (wt === 5) {
      fields.push({ fn, wt, val: buf.subarray(pos, pos + 4) });
      pos += 4;
    } else {
      break;
    }
  }
  return fields;
}

function extractOnnxWeights(onnxBuf: Buffer): {
  w1: Float32Array;
  b1: Float32Array;
  w2: Float32Array;
  b2: Float32Array;
} {
  const tensors: Record<string, Float32Array> = {};
  const top = parsePbFields(onnxBuf);
  for (const f of top) {
    if (f.fn === 7 && f.wt === 2 && Buffer.isBuffer(f.val)) {
      const gFields = parsePbFields(f.val);
      for (const gf of gFields) {
        if (gf.fn === 5 && gf.wt === 2 && Buffer.isBuffer(gf.val)) {
          const tf = parsePbFields(gf.val);
          let name = '';
          let rawBuf: Buffer | null = null;
          const floatChunks: Buffer[] = [];
          for (const entry of tf) {
            if (entry.fn === 8 && Buffer.isBuffer(entry.val)) {
              name = entry.val.toString('utf8');
            } else if (entry.fn === 9 && Buffer.isBuffer(entry.val)) {
              rawBuf = entry.val;
            } else if (entry.fn === 4 && Buffer.isBuffer(entry.val)) {
              floatChunks.push(entry.val);
            }
          }
          if (name) {
            const bytes = rawBuf ?? Buffer.concat(floatChunks);
            const copy = new Uint8Array(bytes.byteLength);
            copy.set(bytes);
            tensors[name] = new Float32Array(copy.buffer);
          }
        }
      }
    }
  }
  if (!tensors.w1 || !tensors.b1 || !tensors.w2 || !tensors.b2) {
    throw new Error('intent.onnx missing expected MLP weights (w1, b1, w2, b2)');
  }
  return { w1: tensors.w1, b1: tensors.b1, w2: tensors.w2, b2: tensors.b2 };
}

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  const bytes = Buffer.from(str, 'utf8');
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export class TanyaEngine {
  private meta!: ModelMeta;
  private lexicon!: LexiconData;
  private catalog!: CatalogData;
  private w1!: Float32Array;
  private b1!: Float32Array;
  private w2!: Float32Array;
  private b2!: Float32Array;
  private ready = false;

  constructor(private resourcesDir: string) {}

  init(): void {
    const tanyaDir = path.join(this.resourcesDir, 'tanya');
    this.meta = JSON.parse(fs.readFileSync(path.join(tanyaDir, 'model-meta.json'), 'utf8'));
    this.lexicon = JSON.parse(fs.readFileSync(path.join(tanyaDir, 'lexicon.json'), 'utf8'));
    this.catalog = JSON.parse(fs.readFileSync(path.join(tanyaDir, 'catalog.json'), 'utf8'));
    const onnxBytes = fs.readFileSync(path.join(tanyaDir, 'intent.onnx'));
    const weights = extractOnnxWeights(onnxBytes);
    this.w1 = weights.w1;
    this.b1 = weights.b1;
    this.w2 = weights.w2;
    this.b2 = weights.b2;
    this.ready = true;
  }

  private normalize(raw: string): string[] {
    const clean = raw
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return [];
    const tokens = clean.split(' ');
    return tokens.map((t) => this.lexicon.slang[t] ?? t);
  }

  private featurize(raw: string): Map<number, number> {
    const words = this.normalize(raw);
    const dimMask = this.meta.dim - 1;
    const feats = new Map<number, number>();
    const add = (key: string, weight = 1.0) => {
      const idx = fnv1a32(key) & dimMask;
      feats.set(idx, (feats.get(idx) ?? 0) + weight);
    };

    for (const w of words) {
      add(`w:${w}`, 1.0);
    }
    for (let i = 0; i < words.length - 1; i++) {
      add(`b:${words[i]}_${words[i + 1]}`, 1.0);
    }
    const joined = words.join(' ');
    const padded = ` ${joined} `;
    for (const n of [3, 4]) {
      for (let i = 0; i <= padded.length - n; i++) {
        add(`c:${padded.slice(i, i + n)}`, 1.0);
      }
    }
    for (const cMarker of this.lexicon.markers.c) {
      if (joined.includes(cMarker)) add(`m:${cMarker}`, 1.0);
    }
    for (const oMarker of this.lexicon.markers.o) {
      if (joined.includes(oMarker)) add(`o:${oMarker}`, 1.0);
    }
    return feats;
  }

  private infer(raw: string): { intent: string; confidence: number; topIntents: { intent: string; prob: number }[] } {
    const feats = this.featurize(raw);
    let normSq = 0;
    for (const v of feats.values()) normSq += v * v;
    const invNorm = normSq > 0 ? 1 / Math.sqrt(normSq) : 1;

    const hiddenSize = this.meta.hidden;
    const numClasses = this.meta.intents.length;
    const h = new Float32Array(hiddenSize);
    h.set(this.b1);

    for (const [idx, val] of feats.entries()) {
      const scaled = val * invNorm;
      const base = idx * hiddenSize;
      for (let j = 0; j < hiddenSize; j++) {
        h[j] += scaled * this.w1[base + j];
      }
    }
    for (let j = 0; j < hiddenSize; j++) {
      if (h[j] < 0) h[j] = 0;
    }

    const logits = new Float32Array(numClasses);
    logits.set(this.b2);
    for (let i = 0; i < hiddenSize; i++) {
      const hi = h[i];
      if (hi === 0) continue;
      const base = i * numClasses;
      for (let j = 0; j < numClasses; j++) {
        logits[j] += hi * this.w2[base + j];
      }
    }

    const temp = this.meta.temperature || 1.0;
    let maxL = -Infinity;
    for (let j = 0; j < numClasses; j++) {
      logits[j] = logits[j] / temp;
      if (logits[j] > maxL) maxL = logits[j];
    }
    const exps = new Float32Array(numClasses);
    let sum = 0;
    for (let j = 0; j < numClasses; j++) {
      const e = Math.exp(logits[j] - maxL);
      exps[j] = e;
      sum += e;
    }

    const ranked = this.meta.intents
      .map((intent, i) => ({ intent, prob: exps[i] / sum }))
      .sort((a, b) => b.prob - a.prob);

    return {
      intent: ranked[0].intent,
      confidence: ranked[0].prob,
      topIntents: ranked.slice(0, 3),
    };
  }

  searchCatalog(query = ''): TanyaFeatureMatch[] {
    if (!this.ready) return [];
    const q = query.toLowerCase().trim();
    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = this.catalog.features.map((f) => {
      const hay = [
        f.id,
        f.title?.id ?? '',
        f.title?.en ?? '',
        f.path?.id ?? '',
        f.path?.en ?? '',
        f.sub?.id ?? '',
        f.sub?.en ?? '',
        ...(f.syn ?? []),
      ]
        .join(' ')
        .toLowerCase();
      let score = 0;
      if (!q) {
        score = 1;
      } else {
        if (hay.includes(q)) score += 10;
        for (const t of tokens) {
          if (t.length >= 2 && hay.includes(t)) score += 3;
        }
      }
      return { f, score };
    });

    return scored
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, q ? 6 : 24)
      .map(({ f }) => ({
        id: f.id,
        titleId: f.title?.id ?? f.id,
        titleEn: f.title?.en ?? f.id,
        pathId: f.path?.id ?? 'AuvaDesk',
        pathEn: f.path?.en ?? 'AuvaDesk',
        page: f.page ?? null,
        part: f.part ?? null,
      }));
  }

  private matchProblem(query: string): TanyaProblemMatch | null {
    const q = query.toLowerCase();
    const tokens = this.normalize(query);
    let best: { p: CatalogProblem; score: number } | null = null;
    for (const p of this.catalog.problems) {
      const hay = [p.title?.id ?? '', p.title?.en ?? '', ...(p.syn ?? [])].join(' ').toLowerCase();
      let score = 0;
      if (hay.includes(q)) score += 12;
      for (const t of tokens) {
        if (t.length >= 3 && hay.includes(t)) score += 3;
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { p, score };
      }
    }
    if (!best) return null;
    const p = best.p;
    return {
      id: p.id,
      titleId: p.title?.id ?? p.id,
      titleEn: p.title?.en ?? p.id,
      checksId: p.checks?.id ?? [],
      checksEn: p.checks?.en ?? [],
      howId: p.how?.id ?? '',
      howEn: p.how?.en ?? '',
    };
  }

  ask(query: string, _lang: LanguageCode): TanyaResult {
    const t0 = performance.now();
    const clean = query.trim();
    const { intent, confidence, topIntents } = this.infer(clean);
    const featureMatches = this.searchCatalog(clean);
    const problemMatch = intent === 'TROUBLESHOOT' ? this.matchProblem(clean) : null;
    const low = clean.toLowerCase();

    // Refine intent when strong deterministic setting/navigation keywords exist
    let finalIntent = intent;
    if (
      intent === 'UNKNOWN' &&
      /(ganti bahasa|bahasa inggris|bahasa indonesia|dark mode|light mode|hitam pekat|tema gelap|tema terang)/i.test(low)
    ) {
      finalIntent = 'SETTING_SET';
    } else if (intent === 'UNKNOWN' && featureMatches.length > 0 && /(buka|cari|dimana|di mana|equalizer|eq|pengaturan|lirik|statistik|kilas balik)/i.test(low)) {
      finalIntent = 'FIND_FEATURE';
    }

    let action: TanyaAction = { type: 'none' };
    let replyId = 'Maaf, aku belum menangkap maksudnya. Coba tanyakan tentang pemutaran lagu, pengaturan, equalizer, atau lirik.';
    let replyEn = 'Sorry, I did not catch that. Try asking to play a song, change a setting, open the equalizer, or fix lyrics.';

    if (finalIntent === 'PLAY') {
      const songQuery = clean
        .replace(/^(tolong\s+)?(putar|putarin|play|stel|setel|nyalain|dengerin|dengarkan|mainkan)\s+(lagu\s+|musik\s+)?/i, '')
        .trim();
      action = { type: 'play_query', payload: { query: songQuery || clean } };
      replyId = songQuery
        ? `Mencari dan memutar "${songQuery}" dari YouTube Music atau pustaka lokal.`
        : 'Memulai pemutaran musik untuk kamu.';
      replyEn = songQuery
        ? `Searching and playing "${songQuery}" from YouTube Music or your local library.`
        : 'Starting music playback for you.';
    } else if (finalIntent === 'CONTROL') {
      let cmd: 'toggle' | 'pause' | 'play' | 'next' | 'prev' | 'shuffle' | 'repeat' = 'toggle';
      if (/(jeda|pause|berhenti|stop)/i.test(low)) cmd = 'pause';
      else if (/(lanjut|resume|terusin)/i.test(low)) cmd = 'play';
      else if (/(berikut|next|selanjutnya|skip|lewati|ganti lagu)/i.test(low)) cmd = 'next';
      else if (/(sebelum|prev|balik|mundur)/i.test(low)) cmd = 'prev';
      else if (/(acak|shuffle)/i.test(low)) cmd = 'shuffle';
      else if (/(ulang|repeat|loop)/i.test(low)) cmd = 'repeat';
      action = { type: 'control', payload: { command: cmd } };
      replyId = `Menjalankan perintah kontrol pemutar: ${cmd}.`;
      replyEn = `Running player control: ${cmd}.`;
    } else if (finalIntent === 'APP_VOLUME') {
      const numMatch = low.match(/(\d{1,3})\s*%?/);
      let volume: number | null = null;
      let delta: number | null = null;
      if (/(bisu|mute|senyap)/i.test(low)) volume = 0;
      else if (/(penuh|maks|max|100)/i.test(low)) volume = 100;
      else if (numMatch) volume = Math.max(0, Math.min(100, parseInt(numMatch[1], 10)));
      else if (/(kecil|turun|pelan|lower|down)/i.test(low)) delta = -15;
      else if (/(besar|naik|keras|kencang|louder|up)/i.test(low)) delta = 15;
      action = { type: 'set_volume', payload: { volume, delta } };
      replyId = volume !== null ? `Mengatur volume AuvaDesk ke ${volume}%.` : 'Menyesuaikan volume AuvaDesk.';
      replyEn = volume !== null ? `Setting AuvaDesk volume to ${volume}%.` : 'Adjusting AuvaDesk volume.';
    } else if (finalIntent === 'SETTING_SET') {
      const patch: Record<string, unknown> = {};
      if (/(hitam pekat|oled|pure black|amoled)/i.test(low)) patch.themeMode = 'black';
      else if (/(terang|light|putih|cerah)/i.test(low)) patch.themeMode = 'light';
      else if (/(gelap|dark)/i.test(low)) patch.themeMode = 'dark';
      if (/(inggris|english)/i.test(low)) patch.language = 'en';
      else if (/(indonesia)/i.test(low)) patch.language = 'id';
      if (/(cahaya sampul|cover glow)/i.test(low)) patch.coverGlow = !/(mati|off|nonaktif|hapus)/i.test(low);
      if (/(ikuti sampul|follow cover)/i.test(low)) patch.followCoverColor = !/(mati|off|nonaktif)/i.test(low);
      if (/(romanisasi|romaji)/i.test(low)) patch.romanizeMode = /(mati|off)/i.test(low) ? 'off' : 'under';
      if (/(equalizer|eq)/i.test(low)) patch.enableEq = !/(mati|off|nonaktif)/i.test(low);

      if (Object.keys(patch).length > 0) {
        action = { type: 'apply_setting', payload: patch };
        replyId = 'Pengaturan telah diperbarui sesuai permintaan kamu.';
        replyEn = 'Settings have been updated as requested.';
      } else {
        action = { type: 'open_setting', payload: { page: featureMatches[0]?.page ?? 'look' } };
        replyId = 'Membuka halaman Pengaturan yang cocok.';
        replyEn = 'Opening the matching Settings section.';
      }
    } else if (finalIntent === 'FIND_FEATURE') {
      const top = featureMatches[0];
      if (/(equalizer|bentuk suara|autoeq|bass|reverb|ruang)/i.test(low) || top?.id === 'screen.equalizer') {
        action = { type: 'navigate', payload: { tab: 'eq' } };
        replyId = 'Membuka Bentuk Suara (Equalizer 10-band, AutoEq, dan Ruang & Laju).';
        replyEn = 'Opening Sound Shape (10-band Equalizer, AutoEq, and Room & Pace).';
      } else if (/(statistik|kilas balik|recap|streak|riwayat)/i.test(low)) {
        action = { type: 'navigate', payload: { tab: 'you' } };
        replyId = 'Membuka halaman Kamu (Statistik, Streak, Riwayat, dan Kilas Balik).';
        replyEn = 'Opening the You page (Stats, Streak, History, and Look Back).';
      } else if (/(pustaka|library|playlist|lokal|impor|cadangan)/i.test(low)) {
        action = { type: 'navigate', payload: { tab: 'library' } };
        replyId = 'Membuka Pustaka kamu.';
        replyEn = 'Opening your Library.';
      } else if (/(ambient|malam|night)/i.test(low)) {
        action = { type: 'navigate', payload: { overlay: /(malam|night)/i.test(low) ? 'night' : 'ambient' } };
        replyId = /(malam|night)/i.test(low) ? 'Membuka Layar Malam.' : 'Membuka Mode Ambient.';
        replyEn = /(malam|night)/i.test(low) ? 'Opening Night Screen.' : 'Opening Ambient Mode.';
      } else {
        action = { type: 'open_setting', payload: { page: top?.page ?? 'general', query: clean } };
        replyId = top
          ? `Fitur ditemukan: ${top.titleId} (${top.pathId}).`
          : 'Membuka Pengaturan untuk melihat fitur terkait.';
        replyEn = top
          ? `Found feature: ${top.titleEn} (${top.pathEn}).`
          : 'Opening Settings for matching controls.';
      }
    } else if (finalIntent === 'LYRICS_OPEN') {
      action = { type: 'open_lyrics' };
      replyId = 'Membuka panel Lirik Sinkron untuk lagu yang sedang diputar.';
      replyEn = 'Opening Synced Lyrics for the active song.';
    } else if (finalIntent === 'LYRICS_SYNC') {
      const shift = /(cepat|maju|faster|early)/i.test(low) ? -250 : 250;
      action = { type: 'sync_lyrics', payload: { deltaMs: shift } };
      replyId = `Membuka panel lirik dan menggeser sinkronisasi ${shift > 0 ? '+' : ''}${shift} ms.`;
      replyEn = `Opening lyrics and shifting sync timing by ${shift > 0 ? '+' : ''}${shift} ms.`;
    } else if (finalIntent === 'MAKE_PLAYLIST') {
      const name = clean
        .replace(/^(buat|bikin|create|make)\s+(playlist\s+|daftar putar\s+)?/i, '')
        .trim() || 'Racikan Tanya';
      action = { type: 'create_playlist', payload: { title: name } };
      replyId = `Membuat playlist baru "${name}" di Pustaka kamu.`;
      replyEn = `Creating a new playlist "${name}" in your Library.`;
    } else if (finalIntent === 'STATS') {
      action = { type: 'navigate', payload: { tab: 'you' } };
      replyId = 'Membuka statistik dengar, streak, dan Kilas Balik kamu.';
      replyEn = 'Opening your listening stats, streak, and Look Back.';
    } else if (finalIntent === 'SAVE_SONG') {
      action = { type: 'save_current' };
      replyId = 'Menyimpan lagu yang sedang diputar ke daftar Disukai.';
      replyEn = 'Saving the current track to your Liked songs.';
    } else if (finalIntent === 'TROUBLESHOOT') {
      action = { type: 'troubleshoot', payload: { problemId: problemMatch?.id ?? null } };
      replyId = problemMatch
        ? `${problemMatch.titleId}: ${problemMatch.howId}`
        : 'Periksa koneksi internet, coba segarkan aliran lagu, atau cek pengaturan audio di Bentuk Suara.';
      replyEn = problemMatch
        ? `${problemMatch.titleEn}: ${problemMatch.howEn}`
        : 'Check your network connection, retry the stream, or verify your audio settings in Sound Shape.';
    } else if (finalIntent === 'WHO_ARE_YOU' || finalIntent === 'ABOUT_APP') {
      replyId = 'Aku Tanya Auva di AuvaDesk. Model ONNX intent ini berjalan sepenuhnya lokal di komputer kamu tanpa mengirim pertanyaan ke server mana pun.';
      replyEn = 'I am Ask Auva in AuvaDesk. This ONNX intent model runs completely locally on your computer without sending your queries to any server.';
    } else if (finalIntent === 'GREETING') {
      replyId = 'Halo! Mau putar lagu apa, atur suara, atau cari fitur di AuvaDesk?';
      replyEn = 'Hello! What would you like to play, tune, or find in AuvaDesk?';
    } else if (finalIntent === 'THANKS') {
      replyId = 'Sama-sama! Selamat mendengarkan musik.';
      replyEn = 'You are welcome! Enjoy your music.';
    } else if (finalIntent === 'HELP') {
      replyId = 'Kamu bisa suruh aku: putar lagu ("putar lagu tulus"), atur volume ("volume 60%"), ubah tema ("nyalakan hitam pekat"), buka equalizer, buat playlist, atau bantu masalah lirik.';
      replyEn = 'You can ask me to play a song ("play tulus"), adjust volume ("volume 60%"), change theme ("turn on pure black"), open the equalizer, create a playlist, or troubleshoot lyrics.';
    } else if (finalIntent === 'FIND_BY_LYRICS') {
      action = { type: 'play_query', payload: { query: clean, searchOnly: true } };
      replyId = `Mencari lagu yang cocok dengan potongan lirik "${clean}".`;
      replyEn = `Searching songs matching the lyric snippet "${clean}".`;
    }

    const inferenceMs = Math.round((performance.now() - t0) * 100) / 100;
    return {
      query: clean,
      intent: finalIntent,
      confidence,
      topIntents,
      replyId,
      replyEn,
      action,
      featureMatches,
      problemMatch,
      inferenceMs,
    };
  }
}
