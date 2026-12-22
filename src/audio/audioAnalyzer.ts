import type { ChordAnalysisResult, ChordSegment, LyricLine, SongMood, VibeBucket } from '@shared/types';

/**
 * AuvaDesk On-Device Audio Analyzer (AuvalysChord + MoodBook + Reff Detector parity)
 * - 12-pitch-class multi-octave Goertzel Chromagram
 * - Krumhansl-Schmuckler musical Key detection
 * - 24 Major/Minor chord template matching + Viterbi-like temporal smoothing
 * - Onset-flux autocorrelation BPM detection
 * - Structural chorus / reff peak & self-similarity detection
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler tonal hierarchy profiles
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

interface ChordTemplate {
  name: string;
  root: number;
  quality: 'maj' | 'min';
  weights: number[];
}

const CHORD_TEMPLATES: ChordTemplate[] = (() => {
  const list: ChordTemplate[] = [];
  for (let root = 0; root < 12; root++) {
    const maj = new Array<number>(12).fill(0);
    maj[root] = 1.0;
    maj[(root + 4) % 12] = 0.82;
    maj[(root + 7) % 12] = 0.90;
    list.push({ name: NOTE_NAMES[root], root, quality: 'maj', weights: maj });

    const min = new Array<number>(12).fill(0);
    min[root] = 1.0;
    min[(root + 3) % 12] = 0.82;
    min[(root + 7) % 12] = 0.90;
    list.push({ name: `${NOTE_NAMES[root]}m`, root, quality: 'min', weights: min });
  }
  return list;
})();

function goertzelPower(samples: Float32Array, start: number, len: number, sampleRate: number, freq: number): number {
  const omega = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  const end = Math.min(samples.length, start + len);
  for (let i = start; i < end; i++) {
    // Hann window approximation
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - start)) / len);
    s0 = samples[i] * w + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const p = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return p > 0 ? Math.sqrt(p) / len : 0;
}

function computeFrameChroma(samples: Float32Array, start: number, frameLen: number, sampleRate: number): Float32Array {
  const chroma = new Float32Array(12);
  // Sum pitch energy across octaves 2..5 (MIDI 36..83, ~65 Hz .. 988 Hz)
  for (let pc = 0; pc < 12; pc++) {
    let sum = 0;
    for (let oct = 2; oct <= 5; oct++) {
      const midi = (oct + 1) * 12 + pc;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      if (freq >= sampleRate * 0.44) continue;
      const weight = oct === 3 || oct === 4 ? 1.0 : 0.72;
      sum += goertzelPower(samples, start, frameLen, sampleRate, freq) * weight;
    }
    chroma[pc] = sum;
  }
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i] * chroma[i];
  const inv = norm > 1e-12 ? 1 / Math.sqrt(norm) : 0;
  for (let i = 0; i < 12; i++) chroma[i] *= inv;
  return chroma;
}

function detectKey(avgChroma: Float32Array): { tonic: number; mode: 'maj' | 'min'; label: string; diatonicRoots: Set<string> } {
  let bestScore = -Infinity;
  let bestTonic = 0;
  let bestMode: 'maj' | 'min' = 'maj';

  const correlate = (profile: number[], shift: number) => {
    let dot = 0;
    for (let i = 0; i < 12; i++) {
      dot += avgChroma[(i + shift) % 12] * profile[i];
    }
    return dot;
  };

  for (let t = 0; t < 12; t++) {
    const majS = correlate(KS_MAJOR, t);
    if (majS > bestScore) {
      bestScore = majS;
      bestTonic = t;
      bestMode = 'maj';
    }
    const minS = correlate(KS_MINOR, t);
    if (minS > bestScore) {
      bestScore = minS;
      bestTonic = t;
      bestMode = 'min';
    }
  }

  const diatonicRoots = new Set<string>();
  if (bestMode === 'maj') {
    diatonicRoots.add(NOTE_NAMES[bestTonic]);
    diatonicRoots.add(`${NOTE_NAMES[(bestTonic + 2) % 12]}m`);
    diatonicRoots.add(`${NOTE_NAMES[(bestTonic + 4) % 12]}m`);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 5) % 12]);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 7) % 12]);
    diatonicRoots.add(`${NOTE_NAMES[(bestTonic + 9) % 12]}m`);
  } else {
    diatonicRoots.add(`${NOTE_NAMES[bestTonic]}m`);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 3) % 12]);
    diatonicRoots.add(`${NOTE_NAMES[(bestTonic + 5) % 12]}m`);
    diatonicRoots.add(`${NOTE_NAMES[(bestTonic + 7) % 12]}m`);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 7) % 12]);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 8) % 12]);
    diatonicRoots.add(NOTE_NAMES[(bestTonic + 10) % 12]);
  }

  const label = bestMode === 'maj' ? `${NOTE_NAMES[bestTonic]} Major` : `${NOTE_NAMES[bestTonic]} Minor`;
  return { tonic: bestTonic, mode: bestMode, label, diatonicRoots };
}

function estimateBpmFromEnvelope(env: Float32Array, envRateHz: number): number {
  if (env.length < 40) return 105;
  // Positive first-order difference (onset flux)
  const flux = new Float32Array(env.length);
  for (let i = 1; i < env.length; i++) {
    const diff = env[i] - env[i - 1];
    flux[i] = diff > 0 ? diff : 0;
  }

  const minLag = Math.max(2, Math.round((envRateHz * 60) / 172));
  const maxLag = Math.min(Math.floor(flux.length / 2), Math.round((envRateHz * 60) / 64));
  if (maxLag <= minLag) return 105;

  let bestLag = minLag;
  let bestCorr = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const n = flux.length - lag;
    for (let i = 0; i < n; i++) {
      corr += flux[i] * flux[i + lag];
    }
    const bpm = (envRateHz * 60) / lag;
    // Slight perceptual weighting toward 80..145 BPM to avoid octave errors
    const tempoPrior = 1 - 0.16 * Math.abs(Math.log2(bpm / 112));
    const score = (corr / Math.max(1, n)) * tempoPrior;
    if (score > bestCorr) {
      bestCorr = score;
      bestLag = lag;
    }
  }

  let bpm = (envRateHz * 60) / bestLag;
  while (bpm < 65) bpm *= 2;
  while (bpm > 175) bpm /= 2;
  return Math.round(bpm);
}

/**
 * Detect structural chorus / reff positions from audio chroma self-similarity + RMS energy envelope.
 */
function detectChorusFromAudio(chromas: Float32Array[], energies: number[], durationSec: number): number[] {
  const n = chromas.length;
  if (n < 30 || durationSec < 50) return [];

  // 8-frame (~6s) window similarity + energy scoring
  const win = 8;
  const maxE = Math.max(1e-6, ...energies);
  const scores = new Float32Array(n);

  for (let i = Math.floor(n * 0.14); i < Math.floor(n * 0.88); i++) {
    let bestRepeat = 0;
    for (let j = i + Math.floor(n * 0.16); j < n - win; j++) {
      let sim = 0;
      for (let k = 0; k < win; k++) {
        const a = chromas[i + k];
        const b = chromas[j + k];
        if (!a || !b) continue;
        let dot = 0;
        for (let p = 0; p < 12; p++) dot += a[p] * b[p];
        sim += dot;
      }
      sim /= win;
      if (sim > bestRepeat) bestRepeat = sim;
    }
    // Average energy in window
    let eSum = 0;
    for (let k = 0; k < win && i + k < n; k++) eSum += energies[i + k];
    const normE = eSum / (win * maxE);
    scores[i] = bestRepeat * 0.62 + normE * 0.38;
  }

  // Pick top 3 well-separated peaks (at least 16% of track apart)
  const candidates = Array.from(scores)
    .map((val, idx) => ({ idx, val }))
    .filter((x) => x.val > 0.58)
    .sort((a, b) => b.val - a.val);

  const peaks: number[] = [];
  for (const c of candidates) {
    const ratio = c.idx / n;
    if (ratio < 0.14 || ratio > 0.9) continue;
    if (peaks.every((p) => Math.abs(p - ratio) >= 0.16)) {
      peaks.push(Number(ratio.toFixed(4)));
      if (peaks.length >= 3) break;
    }
  }
  return peaks.sort((a, b) => a - b);
}

/**
 * Full on-device audio chord, key, BPM, and chorus analysis for a song stream URL.
 */
export async function analyzeAudioChordsAndStructure(
  songId: string,
  streamUrl: string
): Promise<ChordAnalysisResult> {
  const res = await fetch(streamUrl);
  if (!res.ok) throw new Error(`Audio fetch HTTP ${res.status}`);
  const arrBuf = await res.arrayBuffer();

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const durationSec = decoded.duration;
    const origRate = decoded.sampleRate;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;

    // Downsample to ~11025 Hz mono for fast accurate chord analysis (analyze up to 6 minutes)
    const targetRate = 11025;
    const step = Math.max(1, Math.round(origRate / targetRate));
    const effectiveRate = origRate / step;
    const maxOrigSamples = Math.min(ch0.length, Math.floor(origRate * 360));
    const monoLen = Math.floor(maxOrigSamples / step);
    const mono = new Float32Array(monoLen);
    for (let i = 0; i < monoLen; i++) {
      const idx = i * step;
      mono[i] = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
    }

    // 1. BPM from 50ms RMS envelope (20 Hz)
    const envWin = Math.max(1, Math.floor(effectiveRate * 0.05));
    const envLen = Math.floor(mono.length / envWin);
    const env = new Float32Array(envLen);
    for (let i = 0; i < envLen; i++) {
      let sq = 0;
      const base = i * envWin;
      for (let j = 0; j < envWin; j++) {
        const v = mono[base + j];
        sq += v * v;
      }
      env[i] = Math.sqrt(sq / envWin);
    }
    const bpm = estimateBpmFromEnvelope(env, effectiveRate / envWin);

    // 2. Chromagram frames (0.75s hop, 1.0s analysis window)
    const hopSec = 0.75;
    const hopSamples = Math.floor(effectiveRate * hopSec);
    const winSamples = Math.min(mono.length, Math.floor(effectiveRate * 0.95));
    const chromas: Float32Array[] = [];
    const frameEnergies: number[] = [];
    const avgChroma = new Float32Array(12);

    for (let pos = 0; pos + winSamples <= mono.length; pos += hopSamples) {
      let sq = 0;
      for (let j = 0; j < winSamples; j += 2) {
        const v = mono[pos + j];
        sq += v * v;
      }
      const rms = Math.sqrt(sq / (winSamples / 2));
      frameEnergies.push(rms);

      const chroma = computeFrameChroma(mono, pos, winSamples, effectiveRate);
      chromas.push(chroma);
      for (let p = 0; p < 12; p++) avgChroma[p] += chroma[p] * (0.25 + rms);
    }

    const keyInfo = detectKey(avgChroma);

    // 3. Score each frame against 24 Major/Minor templates with diatonic key guidance + hysteresis
    const maxRms = Math.max(1e-6, ...frameEnergies);
    const rawChords: Array<{ name: string; conf: number }> = [];
    let prevChordName = '';

    for (let i = 0; i < chromas.length; i++) {
      const chroma = chromas[i];
      if (frameEnergies[i] < maxRms * 0.06) {
        rawChords.push({ name: 'N.C.', conf: 0 });
        continue;
      }
      let bestName = keyInfo.tonic >= 0 ? NOTE_NAMES[keyInfo.tonic] : 'C';
      let bestScore = -Infinity;
      let secondScore = -Infinity;

      for (const tpl of CHORD_TEMPLATES) {
        let dot = 0;
        let tplNorm = 0;
        for (let p = 0; p < 12; p++) {
          dot += chroma[p] * tpl.weights[p];
          tplNorm += tpl.weights[p] * tpl.weights[p];
        }
        let score = dot / Math.sqrt(tplNorm);
        if (keyInfo.diatonicRoots.has(tpl.name)) score *= 1.14;
        if (tpl.name === prevChordName) score *= 1.07; // temporal stability
        if (score > bestScore) {
          secondScore = bestScore;
          bestScore = score;
          bestName = tpl.name;
        } else if (score > secondScore) {
          secondScore = score;
        }
      }
      prevChordName = bestName;
      const conf = Math.max(0.1, Math.min(1, bestScore - Math.max(0, secondScore) + 0.5));
      rawChords.push({ name: bestName, conf });
    }

    // 4. 3-frame majority smoothing to eliminate single-frame jitter
    const smoothed = rawChords.map((cur, i) => {
      const prev = rawChords[i - 1]?.name;
      const next = rawChords[i + 1]?.name;
      if (prev && next && prev === next && cur.name !== prev) {
        return { name: prev, conf: cur.conf };
      }
      return cur;
    });

    // 5. Merge consecutive frames into clean ChordSegments
    const segments: ChordSegment[] = [];
    for (let i = 0; i < smoothed.length; i++) {
      const startMs = Math.round(i * hopSec * 1000);
      const endMs = Math.round(Math.min(durationSec * 1000, (i + 1) * hopSec * 1000));
      const c = smoothed[i];
      if (c.name === 'N.C.') continue;
      const last = segments[segments.length - 1];
      if (last && last.chord === c.name && startMs - last.endMs <= Math.round(hopSec * 1500)) {
        last.endMs = endMs;
        last.confidence = Number(((last.confidence + c.conf) / 2).toFixed(2));
      } else {
        segments.push({
          startMs,
          endMs,
          chord: c.name,
          confidence: Number(c.conf.toFixed(2)),
        });
      }
    }

    const chorusRatios = detectChorusFromAudio(chromas, frameEnergies, durationSec);

    return {
      songId,
      keyLabel: keyInfo.label,
      bpm,
      segments,
      chorusRatios,
      analyzedAt: Date.now(),
    };
  } finally {
    ctx.close().catch(() => {});
  }
}

/**
 * Formats real analyzed ChordSegments aligned with synced lyrics (or bar grid if instrumental)
 * so the editable Chord Sheet uses real analyzed chords instead of C-G-Am-F placeholders.
 */
export function buildAnalyzedChordSheet(
  songTitle: string,
  artist: string,
  analysis: ChordAnalysisResult,
  syncedLyrics: LyricLine[]
): string {
  const header = `# ${songTitle} - ${artist}\n# Key: ${analysis.keyLabel} · Tempo: ${analysis.bpm} BPM`;
  if (analysis.segments.length === 0) {
    return `${header}\n\n(Belum ada segmen chord terdeteksi)`;
  }

  if (syncedLyrics.length > 0) {
    const rows: string[] = [header, ''];
    for (const line of syncedLyrics) {
      if (!line.text || line.text === '♪') continue;
      const seg =
        analysis.segments.find((s) => line.timeMs >= s.startMs - 500 && line.timeMs <= s.endMs) ??
        analysis.segments.reduce((best, cur) =>
          Math.abs(cur.startMs - line.timeMs) < Math.abs(best.startMs - line.timeMs) ? cur : best
        );
      rows.push(`[${seg.chord}] ${line.text}`);
    }
    return rows.join('\n');
  }

  // Group into 4-chord bars with timestamps
  const lines: string[] = [header, ''];
  for (let i = 0; i < analysis.segments.length; i += 4) {
    const chunk = analysis.segments.slice(i, i + 4);
    const sec = Math.floor(chunk[0].startMs / 1000);
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    lines.push(`${mm}:${ss}  ${chunk.map((c) => `[${c.chord}]`).join('  ')}`);
  }
  return lines.join('\n');
}

/**
 * Live MoodBook Accumulator (runs quietly while any song plays using existing Web Audio AnalyserNode).
 * Estimates energy, pulse, bpm, bassShare, brightShare, and levelDb after ~16 seconds of playback.
 */
export class LiveMoodAccumulator {
  private songId = '';
  private artistNames = '';
  private title = '';
  private energies: number[] = [];
  private bassShares: number[] = [];
  private brightShares: number[] = [];
  private fluxes: number[] = [];
  private levelDbs: number[] = [];
  private committed = false;

  reset(songId: string, title: string, artistNames: string): void {
    this.songId = songId;
    this.title = title;
    this.artistNames = artistNames;
    this.energies = [];
    this.bassShares = [];
    this.brightShares = [];
    this.fluxes = [];
    this.levelDbs = [];
    this.committed = false;
  }

  pushSample(sample: {
    energy: number;
    bassShare: number;
    brightShare: number;
    flux: number;
    levelDb: number;
  }): SongMood | null {
    if (this.committed || !this.songId) return null;
    if (sample.energy < 0.015) return null; // skip silence/intro gaps

    this.energies.push(sample.energy);
    this.bassShares.push(sample.bassShare);
    this.brightShares.push(sample.brightShare);
    this.fluxes.push(sample.flux);
    this.levelDbs.push(sample.levelDb);

    // Commit after ~100 active frames (~15 seconds at 150ms interval)
    if (this.energies.length < 95) return null;
    this.committed = true;

    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const energy = Math.max(0.05, Math.min(0.99, avg(this.energies)));
    const bassShare = Math.max(0.05, Math.min(0.95, avg(this.bassShares)));
    const brightShare = Math.max(0.05, Math.min(0.95, avg(this.brightShares)));
    const levelDb = Math.max(-55, Math.min(0, avg(this.levelDbs)));

    // Compute pulse (onset variance/punchiness) & rough BPM from 150ms flux envelope (~6.67 Hz)
    const meanFlux = avg(this.fluxes);
    const pulse = Math.max(0.05, Math.min(0.99, meanFlux * 3.8));
    const envArr = Float32Array.from(this.fluxes);
    const bpm = estimateBpmFromEnvelope(envArr, 1000 / 150);

    const hay = `${this.title} ${this.artistNames}`.toLowerCase();
    let styleTag: VibeBucket = 'mid';
    if (/\bdj\b|remix|jedag|koplo|dangdut|funkot|sped up|nightcore|phonk|hardstyle/i.test(hay)) {
      styleTag = 'dj_remix';
    } else if (/sh[oa]lawat|hadroh|nasyid|religi|rohani|worship/i.test(hay)) {
      styleTag = 'religious';
    } else if (/galau|sedih|ambyar|kecewa|berpisah|heartbreak|sad|ballad|lonely/i.test(hay)) {
      styleTag = 'sad';
    } else if (energy <= 0.36 && pulse <= 0.38) {
      styleTag = 'calm';
    } else if (energy <= 0.46 && bpm <= 94) {
      styleTag = 'sad';
    } else if (energy >= 0.72 || (pulse >= 0.65 && bassShare >= 0.42)) {
      styleTag = 'energetic';
    }

    return {
      songId: this.songId,
      energy: Number(energy.toFixed(3)),
      pulse: Number(pulse.toFixed(3)),
      bpm,
      bassShare: Number(bassShare.toFixed(3)),
      brightShare: Number(brightShare.toFixed(3)),
      levelDb: Number(levelDb.toFixed(1)),
      styleTag,
      updatedAt: Date.now(),
    };
  }
}
