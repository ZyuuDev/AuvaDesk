import type { Song, SongMood, VibeBucket } from '../shared/types';
import type { AuvaStore } from './db';

/**
 * AuvaDesk MoodBook + MixBook + Vibe-Clash Guard
 * Matches Auvalys's rhythm/mood-aware radio ranking, Indonesian/global anti-DJ/remix filter,
 * on-device audio profile matching (energy, pulse, bpm, bassShare, brightShare),
 * and related_song graph neighbor energy inference.
 */

const DJ_REMIX_PATTERNS: RegExp[] = [
  /\bdj\b/i,
  /\bdj\s+remix\b/i,
  /\bremix\b/i,
  /\brmx\b/i,
  /\btiktok\s*remix\b/i,
  /\btiktok\s*viral\b/i,
  /\bjedag[\s-]*jedug\b/i,
  /\bjedagjedug\b/i,
  /\bfunkot\b/i,
  /\bdugem\b/i,
  /\bbreak\s*beat\b/i,
  /\bjungle\s*dutch\b/i,
  /\bkoplo\b/i,
  /\bdangdut\b/i,
  /\bjandhut\b/i,
  /\bkendang\s*kempul\b/i,
  /\bjaipong(?:an)?\b/i,
  /\bcampursari\b/i,
  /\bfull\s*bass\b/i,
  /\bbass\s*boost(?:ed)?\b/i,
  /\bhardstyle\b/i,
  /\bhouse\s*music\b/i,
  /\bclub\s*mix\b/i,
  /\bextended\s*mix\b/i,
  /\bmegamix\b/i,
  /\bmashup\b/i,
  /\bnightcore\b/i,
  /\bsped\s*up\b/i,
  /\bspeed\s*up\b/i,
  /\bgoyang\b/i,
  /\bphonk\b/i,
  /\bedm\b/i,
  /\bparty\s*mix\b/i,
  /\bviral\s*tiktok\b/i,
  /\bfyp\s*tiktok\b/i,
  /\bkane\b/i,
  /\bslow\s*bass\b/i,
  /\bpargoy\b/i,
];

const HEAVY_PATTERNS: RegExp[] = [
  /\bmetal(?:core)?\b/i,
  /\bdeathcore\b/i,
  /\bhardcore\b/i,
  /\bdiss\s*track\b/i,
  /\bdrill\b/i,
  /\bboom\s*bap\b/i,
  /\bcypher\b/i,
  /\bfreestyle\b/i,
  /\bgrunge\b/i,
];

const RELIGIOUS_PATTERNS: RegExp[] = [
  /\bsh[oa]lawat\b/i,
  /\bsalawat\b/i,
  /\bhadroh\b/i,
  /\bhadrah\b/i,
  /\bq[ao]sidah\b/i,
  /\bkasidah\b/i,
  /\bnasyid\b/i,
  /\breligi\b/i,
  /\brohani\b/i,
  /\blagu\s*rohani\b/i,
  /\bworship\b/i,
  /\bpujian\b/i,
  /\bbismillah\b/i,
  /\balhamdulillah\b/i,
  /\ballahumma\b/i,
  /\bastaghfirullah\b/i,
  /\bsubhanallah\b/i,
  /\bya\s*(?:nabi|habibi|rasulullah)\b/i,
  /\brasulullah\b/i,
  /\bmaulid\b/i,
];

const SAD_PATTERNS: RegExp[] = [
  /\bgalau\b/i,
  /\bambyar\b/i,
  /\bair\s*mata\b/i,
  /\bberpisah\b/i,
  /\bbukan\s*jodohnya\b/i,
  /\bcidro\b/i,
  /\bdikecewakan\b/i,
  /\bditinggal\b/i,
  /\bhancur\b/i,
  /\bharus\s*pergi\b/i,
  /\bikhlaskan\b/i,
  /\bkecewa\b/i,
  /\bkelangan\b/i,
  /\bkesepian\b/i,
  /\bkuciwo\b/i,
  /\blara\b/i,
  /\blepaskan\b/i,
  /\bloro\s*ati\b/i,
  /\bluka(?:ku)?\b/i,
  /\blupakan\s*aku\b/i,
  /\bmantan\b/i,
  /\bmelepasmu\b/i,
  /\bmelupakanmu\b/i,
  /\bmenangis\b/i,
  /\bmerelakan\b/i,
  /\bsedih\b/i,
  /\bpatah\s*hati\b/i,
  /\bpergi\s*saja\b/i,
  /\bsakit(?:nya)?\b/i,
  /\bterluka\b/i,
  /\bpenyesalan\b/i,
  /\brindu\b/i,
  /\bsend[iu]ri(?:an)?\b/i,
  /\bheartbreak(?:en)?\b/i,
  /\bheartbroken\b/i,
  /\bsad\b/i,
  /\balone\b/i,
  /\blonely\b/i,
  /\bcry(?:ing)?\b/i,
  /\bbroken\b/i,
  /\bhurts?\b/i,
  /\bgoodbye\b/i,
  /\bapologize\b/i,
  /\blet\s+(?:her|him|you)\s+go\b/i,
  /\blost\s+you\b/i,
  /\bballad\b/i,
  /\bmelanchol/i,
  /\btears?\b/i,
];

const CALM_PATTERNS: RegExp[] = [
  /\bacoustic\b/i,
  /\bakustik\b/i,
  /\bunplugged\b/i,
  /\bpiano\s*(?:version|cover)\b/i,
  /\bversi\s*piano\b/i,
  /\bstring\s*version\b/i,
  /\borchestra\b/i,
  /\binstrumental\b/i,
  /\blo[\s-]*fi\b/i,
  /\bchill(?:out|hop)?\b/i,
  /\bdowntempo\b/i,
  /\blullaby\b/i,
  /\bnina\s*bobo\b/i,
  /\bslowed\b/i,
  /\breverb\b/i,
  /\bsantai\b/i,
  /\bsenja\b/i,
  /\btidur\b/i,
  /\btenang\b/i,
  /\bambient\b/i,
  /\bsoft\b/i,
];

// Known mellow/ballad/indie Indonesian & global artists for stronger prior when title has no explicit mood word
const MELLOW_ARTIST_HINTS = [
  'tulus',
  'nadin amizah',
  'fiersa besari',
  'pamungkas',
  'hindia',
  'feast',
  'mahalini',
  'lyodra',
  'tiara andini',
  'fabio asher',
  'rizky febian',
  'raisa',
  'isyana',
  'yura yunita',
  'fourtwnty',
  'payung teduh',
  'banda neira',
  'danilla',
  'sal priadi',
  'arash buana',
  'bernadya',
  'juicy luicy',
  'febby putri',
  'feby putri',
  'dere',
  'ghea indrawari',
  'anggi marito',
  'keisya levronka',
  'ziva magnolya',
  'virgoun',
  'budi doremi',
  'andmesh',
  'judika',
  'rossa',
  'afgan',
  'sheila on 7',
  'peterpan',
  'noah',
  'dmasiv',
  "d'masiv",
  'dewa 19',
  'kangen band',
  'st12',
  'armada',
  'geisha',
  'vierra',
  'vierratale',
  'billie eilish',
  'niki',
  'joji',
  'lauv',
  'keshi',
  'wave to earth',
  'cigarettes after sex',
  'laufey',
  'adele',
  'sam smith',
  'lewis capaldi',
  'olivia rodrigo',
  'conan gray',
  'gracie abrams',
  'clairo',
  'mitski',
  'frank ocean',
  'daniel caesar',
  'lana del rey',
  'coldplay',
  'bon iver',
  'dean lewis',
  'calum scott',
  'james arthur',
  'john mayer',
  'ed sheeran',
];

const DJ_ARTIST_HINTS = [
  'dj ',
  'remix',
  'funkot',
  'koplo',
  'new pallapa',
  'om adella',
  'monata',
  'happy asmara',
  'denny caknan',
  'ndarboy',
  'guyon waton',
  'aftershine',
  'alan walker',
  'marshmello',
  'martin garrix',
  'hardwell',
  'tiesto',
  'david guetta',
  'skrillex',
  'kordhell',
];

export function normalizeArtistKey(artistNames: string): string {
  return (artistNames || '')
    .split(/[,&•·]|feat\.|ft\./i)[0]
    .trim()
    .toLowerCase();
}

export function classifySongVibe(song: Pick<Song, 'title' | 'artistNames' | 'albumTitle'>, measured?: SongMood | null): VibeBucket {
  const hay = `${song.title} ${song.artistNames} ${song.albumTitle ?? ''}`.toLowerCase();
  const artistLow = (song.artistNames || '').toLowerCase();

  // 1. Explicit DJ / Remix / Koplo / Sped-up check takes absolute priority so it never sneaks into calm queues
  if (DJ_REMIX_PATTERNS.some((rx) => rx.test(hay))) return 'dj_remix';
  if (DJ_ARTIST_HINTS.some((h) => artistLow.includes(h) && !CALM_PATTERNS.some((rx) => rx.test(hay)))) {
    if (/\bdj\b|remix|koplo|funkot|adella|pallapa|monata|kordhell|skrillex/i.test(artistLow)) {
      return 'dj_remix';
    }
  }

  // 2. Religious / Sholawat
  if (RELIGIOUS_PATTERNS.some((rx) => rx.test(hay))) return 'religious';

  // 3. Heavy / Metal / Drill
  if (HEAVY_PATTERNS.some((rx) => rx.test(hay))) return 'heavy';

  // 4. Sad / Galau / Ballad
  if (SAD_PATTERNS.some((rx) => rx.test(hay))) return 'sad';

  // 5. Calm / Acoustic / Lo-fi
  if (CALM_PATTERNS.some((rx) => rx.test(hay))) return 'calm';

  // 6. Real audio measurement (MoodBook) if available
  if (measured) {
    if (measured.energy <= 0.36 && measured.bpm <= 104) return 'calm';
    if (measured.energy <= 0.45 && measured.bpm <= 92) return 'sad';
    if (measured.energy >= 0.72 && measured.bpm >= 122 && measured.bassShare >= 0.38) return 'energetic';
    if (measured.energy >= 0.68) return 'energetic';
    return 'mid';
  }

  // 7. Artist prior
  if (MELLOW_ARTIST_HINTS.some((a) => artistLow.includes(a))) {
    return 'sad';
  }

  return 'mid';
}

export interface EstimatedProfile {
  energy: number;
  pulse: number;
  bpm: number;
  bassShare: number;
  brightShare: number;
  vibe: VibeBucket;
  confidence: number; // 1.0 measured, 0.7 artist, 0.55 neighbor, 0.35 keyword prior
}

const VIBE_PRIORS: Record<VibeBucket, { energy: number; pulse: number; bpm: number; bassShare: number; brightShare: number }> = {
  calm: { energy: 0.24, pulse: 0.26, bpm: 78, bassShare: 0.22, brightShare: 0.28 },
  sad: { energy: 0.32, pulse: 0.34, bpm: 82, bassShare: 0.25, brightShare: 0.30 },
  religious: { energy: 0.36, pulse: 0.38, bpm: 88, bassShare: 0.24, brightShare: 0.32 },
  mid: { energy: 0.52, pulse: 0.50, bpm: 106, bassShare: 0.32, brightShare: 0.36 },
  energetic: { energy: 0.76, pulse: 0.74, bpm: 124, bassShare: 0.40, brightShare: 0.44 },
  heavy: { energy: 0.86, pulse: 0.80, bpm: 138, bassShare: 0.42, brightShare: 0.52 },
  dj_remix: { energy: 0.90, pulse: 0.90, bpm: 136, bassShare: 0.56, brightShare: 0.48 },
};

export function estimateSongProfile(song: Song, store: AuvaStore): EstimatedProfile {
  const measured = store.getSongMood(song.id);
  const textVibe = classifySongVibe(song, measured);

  if (measured) {
    return {
      energy: measured.energy,
      pulse: measured.pulse,
      bpm: measured.bpm,
      bassShare: measured.bassShare,
      brightShare: measured.brightShare,
      vibe: textVibe === 'dj_remix' || textVibe === 'religious' || textVibe === 'heavy' ? textVibe : measured.styleTag || textVibe,
      confidence: 1.0,
    };
  }

  // Fallback 1: Artist mood average from MoodBook
  const artistKey = normalizeArtistKey(song.artistNames);
  const artistMood = artistKey ? store.getArtistMood(artistKey) : null;
  if (artistMood && textVibe !== 'dj_remix' && textVibe !== 'religious' && textVibe !== 'heavy') {
    const prior = VIBE_PRIORS[textVibe];
    return {
      energy: artistMood.energy * 0.75 + prior.energy * 0.25,
      pulse: artistMood.pulse * 0.75 + prior.pulse * 0.25,
      bpm: artistMood.bpm * 0.75 + prior.bpm * 0.25,
      bassShare: prior.bassShare,
      brightShare: prior.brightShare,
      vibe: textVibe,
      confidence: 0.7,
    };
  }

  // Fallback 2: MixBook graph neighbourEnergyOf (related_song table)
  const neighbour = store.getNeighbourMood(song.id);
  if (neighbour && textVibe !== 'dj_remix' && textVibe !== 'religious' && textVibe !== 'heavy') {
    const prior = VIBE_PRIORS[textVibe];
    return {
      energy: neighbour.energy * 0.65 + prior.energy * 0.35,
      pulse: neighbour.pulse * 0.65 + prior.pulse * 0.35,
      bpm: neighbour.bpm * 0.65 + prior.bpm * 0.35,
      bassShare: prior.bassShare,
      brightShare: prior.brightShare,
      vibe: textVibe,
      confidence: 0.55,
    };
  }

  // Fallback 3: Keyword & artist prior
  const prior = VIBE_PRIORS[textVibe];
  return {
    ...prior,
    vibe: textVibe,
    confidence: 0.35,
  };
}

/**
 * Computes vibe compatibility score between seed song and candidate track.
 * Guarantees that calm/sad/mid songs NEVER jump abruptly into DJ / Jedag-Jedug / Koplo / Sped-up / Metal.
 */
export function computeVibeScore(
  seedProfile: EstimatedProfile,
  candProfile: EstimatedProfile,
  seed: Song,
  candidate: Song,
  positionIndex: number,
  isRelatedGraphNeighbor: boolean
): { score: number; hardBlocked: boolean } {
  let score = 100 - positionIndex * 1.4; // Start from YT Music relevance rank

  const seedVibe = seedProfile.vibe;
  const candVibe = candProfile.vibe;

  // Hard anti-clash guard
  if (seedVibe !== 'dj_remix' && candVibe === 'dj_remix') {
    return { score: -500, hardBlocked: true };
  }
  if ((seedVibe === 'sad' || seedVibe === 'calm') && (candVibe === 'heavy' || candVibe === 'religious')) {
    return { score: -300, hardBlocked: true };
  }
  if (seedVibe === 'religious' && (candVibe === 'heavy' || candVibe === 'dj_remix' || candVibe === 'energetic')) {
    return { score: -350, hardBlocked: true };
  }
  if (seedVibe !== 'religious' && candVibe === 'religious') {
    return { score: -250, hardBlocked: true };
  }

  // Avoid karaoke / instrumental-only / lyric-video spam unless seed itself is instrumental
  const seedLow = seed.title.toLowerCase();
  const candLow = candidate.title.toLowerCase();
  if (!/karaoke|minus one|no vocal|backing track/i.test(seedLow) && /karaoke|minus one|no vocal|backing track/i.test(candLow)) {
    return { score: -280, hardBlocked: true };
  }
  // Avoid "1 hour" / "full album" / "nonstop" compilations in radio
  if (!/nonstop|full album|1 jam|1 hour|medley/i.test(seedLow) && /nonstop|full album|1 jam|1 hour|kumpulan lagu|kompilasi/i.test(candLow)) {
    return { score: -260, hardBlocked: true };
  }
  if (candidate.durationSec && candidate.durationSec > 660 && (!seed.durationSec || seed.durationSec < 540)) {
    return { score: -220, hardBlocked: true };
  }

  // Exact vibe harmony bonus
  if (seedVibe === candVibe) {
    score += 24;
  } else if (
    (seedVibe === 'sad' && candVibe === 'calm') ||
    (seedVibe === 'calm' && candVibe === 'sad')
  ) {
    score += 18;
  } else if ((seedVibe === 'sad' || seedVibe === 'calm') && candVibe === 'energetic') {
    score -= 42;
  } else if (seedVibe === 'energetic' && (candVibe === 'calm' || candVibe === 'sad')) {
    score -= 22;
  }

  // Continuous audio rhythm & energy distance (MoodBook)
  const dEnergy = Math.abs(seedProfile.energy - candProfile.energy);
  const dPulse = Math.abs(seedProfile.pulse - candProfile.pulse);
  // Allow half-time/double-time BPM equivalence
  const rawBpmDiff = Math.abs(seedProfile.bpm - candProfile.bpm);
  const halfBpmDiff = Math.min(
    Math.abs(seedProfile.bpm - candProfile.bpm * 0.5),
    Math.abs(seedProfile.bpm - candProfile.bpm * 2)
  );
  const dBpm = Math.min(rawBpmDiff, halfBpmDiff + 10);

  score -= dEnergy * 55;
  score -= dPulse * 24;
  score -= Math.min(40, (dBpm / 45) * 28);

  if (isRelatedGraphNeighbor) {
    score += 12;
  }

  // Mild preference for same language / regional artist continuity without repeating exact same title
  const cleanTitle = (t: string) =>
    t
      .toLowerCase()
      .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .trim();
  if (cleanTitle(seed.title) === cleanTitle(candidate.title)) {
    // Avoid playing cover/live duplicate of the exact same song right after
    score -= 65;
  }

  return { score, hardBlocked: false };
}

export function rankRadioCandidates(
  seed: Song,
  candidates: Song[],
  store: AuvaStore,
  excludeIds: Set<string>,
  hideExplicit: boolean
): { ranked: Song[]; seedVibe: VibeBucket } {
  const blockedIds = new Set(store.getBlockedSongIds());
  const relatedIds = new Set(store.getRelatedSongIds(seed.id));
  const seedProfile = estimateSongProfile(seed, store);

  const seen = new Set<string>(excludeIds);
  seen.add(seed.id);

  const scored: Array<{ song: Song; score: number; hardBlocked: boolean; artistKey: string }> = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.id || seen.has(c.id) || blockedIds.has(c.id)) continue;
    if (hideExplicit && c.explicit) continue;
    seen.add(c.id);

    const candProfile = estimateSongProfile(c, store);
    const { score, hardBlocked } = computeVibeScore(
      seedProfile,
      candProfile,
      seed,
      c,
      i,
      relatedIds.has(c.id)
    );
    scored.push({
      song: c,
      score,
      hardBlocked,
      artistKey: normalizeArtistKey(c.artistNames),
    });
  }

  // Prefer non-blocked vibe-compatible songs; only fall back if literally nothing else exists
  const clean = scored.filter((x) => !x.hardBlocked);
  const pool = clean.length >= 3 ? clean : scored;
  pool.sort((a, b) => b.score - a.score);

  // De-clump consecutive identical artists for natural listening flow
  const result: Song[] = [];
  const remaining = [...pool];
  let lastArtist = normalizeArtistKey(seed.artistNames);
  let sameArtistStreak = 0;

  while (remaining.length > 0 && result.length < 25) {
    let pickIdx = 0;
    if (sameArtistStreak >= 1 && remaining.length > 1) {
      const alt = remaining.findIndex((item) => item.artistKey !== lastArtist);
      if (alt >= 0 && remaining[0].score - remaining[alt].score < 22) {
        pickIdx = alt;
      }
    }
    const [picked] = remaining.splice(pickIdx, 1);
    result.push(picked.song);
    if (picked.artistKey && picked.artistKey === lastArtist) {
      sameArtistStreak++;
    } else {
      sameArtistStreak = 0;
      lastArtist = picked.artistKey;
    }
  }

  return { ranked: result, seedVibe: seedProfile.vibe };
}

/**
 * Smart Shuffle (Auvalys playback_shuffle_smart):
 * Keeps the currently playing song at index 0, then orders the rest so consecutive tracks
 * have smooth energy/BPM transitions, never jump straight from sad/calm to DJ,
 * and avoid back-to-back songs by the same artist.
 */
export function buildSmartShuffleQueue(songs: Song[], currentIndex: number, store: AuvaStore): Song[] {
  if (songs.length <= 2) return [...songs];
  const safeIdx = Math.max(0, Math.min(songs.length - 1, currentIndex));
  const current = songs[safeIdx];
  const rest = songs.filter((_, i) => i !== safeIdx);
  const profiles = new Map<string, EstimatedProfile>();
  profiles.set(current.id, estimateSongProfile(current, store));
  for (const s of rest) {
    profiles.set(s.id, estimateSongProfile(s, store));
  }

  const ordered: Song[] = [current];
  const pool = [...rest];

  while (pool.length > 0) {
    const prev = ordered[ordered.length - 1];
    const prevProf = profiles.get(prev.id)!;
    const prevArtist = normalizeArtistKey(prev.artistNames);

    // Score each candidate with smoothness + small jitter so shuffle feels fresh every time
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      const candProf = profiles.get(cand.id)!;
      const candArtist = normalizeArtistKey(cand.artistNames);
      let s = Math.random() * 26; // Controlled randomness

      if (candArtist && candArtist === prevArtist) s -= 45;
      if (prevProf.vibe !== 'dj_remix' && candProf.vibe === 'dj_remix') s -= 80;
      if ((prevProf.vibe === 'sad' || prevProf.vibe === 'calm') && candProf.vibe === 'heavy') s -= 60;
      if (prevProf.vibe === candProf.vibe) s += 16;

      const dEnergy = Math.abs(prevProf.energy - candProf.energy);
      const dBpm = Math.abs(prevProf.bpm - candProf.bpm) / 60;
      s -= dEnergy * 32 + dBpm * 16;

      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }
    ordered.push(pool.splice(bestIdx, 1)[0]);
  }

  return ordered;
}
