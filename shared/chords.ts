export interface GuitarFingering {
  frets: [number, number, number, number, number, number]; // Low E -> High E (-1 = muted, 0 = open)
  baseFret?: number;
}

const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NUMBERS = ['1', '1#', '2', '2#', '3', '4', '4#', '5', '5#', '6', '6#', '7'];
const NOTE_SOLFEGE = ['Do', 'Di', 'Re', 'Ri', 'Mi', 'Fa', 'Fi', 'Sol', 'Si', 'La', 'Li', 'Si'];

const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
};

export const CHORD_DIAGRAMS: Record<string, GuitarFingering> = {
  C: { frets: [-1, 3, 2, 0, 1, 0] },
  Cm: { frets: [-1, 3, 5, 5, 4, 3], baseFret: 3 },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0] },
  C7: { frets: [-1, 3, 2, 3, 1, 0] },
  Csus2: { frets: [-1, 3, 0, 0, 1, 3] },
  Csus4: { frets: [-1, 3, 3, 0, 1, 1] },
  Cdim: { frets: [-1, 3, 4, 2, 4, -1] },
  Caug: { frets: [-1, 3, 2, 1, 1, 0] },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 3] },
  'C#': { frets: [-1, 4, 6, 6, 6, 4], baseFret: 4 },
  'C#m': { frets: [-1, 4, 6, 6, 5, 4], baseFret: 4 },
  D: { frets: [-1, -1, 0, 2, 3, 2] },
  Dm: { frets: [-1, -1, 0, 2, 3, 1] },
  Dm7: { frets: [-1, -1, 0, 2, 1, 1] },
  Dmaj7: { frets: [-1, -1, 0, 2, 2, 2] },
  D7: { frets: [-1, -1, 0, 2, 1, 2] },
  Dsus2: { frets: [-1, -1, 0, 2, 3, 0] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3] },
  Ddim: { frets: [-1, -1, 0, 1, 3, 1] },
  Daug: { frets: [-1, -1, 0, 3, 3, 2] },
  'D#': { frets: [-1, 6, 8, 8, 8, 6], baseFret: 6 },
  'D#m': { frets: [-1, 6, 8, 8, 7, 6], baseFret: 6 },
  E: { frets: [0, 2, 2, 1, 0, 0] },
  Em: { frets: [0, 2, 2, 0, 0, 0] },
  Em7: { frets: [0, 2, 2, 0, 3, 0] },
  Emaj7: { frets: [0, 2, 1, 1, 0, 0] },
  E7: { frets: [0, 2, 0, 1, 0, 0] },
  Esus4: { frets: [0, 2, 2, 2, 0, 0] },
  Edim: { frets: [0, 1, 2, 0, 2, 0] },
  Eaug: { frets: [0, 3, 2, 1, 1, 0] },
  F: { frets: [1, 3, 3, 2, 1, 1] },
  Fm: { frets: [1, 3, 3, 1, 1, 1] },
  Fm7: { frets: [1, 3, 1, 1, 1, 1] },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0] },
  F7: { frets: [1, 3, 1, 2, 1, 1] },
  Fsus2: { frets: [-1, -1, 3, 0, 1, 1] },
  Fsus4: { frets: [1, 3, 3, 3, 1, 1] },
  'F#': { frets: [2, 4, 4, 3, 2, 2], baseFret: 2 },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], baseFret: 2 },
  G: { frets: [3, 2, 0, 0, 0, 3] },
  Gm: { frets: [3, 5, 5, 3, 3, 3], baseFret: 3 },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2] },
  G7: { frets: [3, 2, 0, 0, 0, 1] },
  Gsus4: { frets: [3, 3, 0, 0, 1, 3] },
  'G#': { frets: [4, 6, 6, 5, 4, 4], baseFret: 4 },
  'G#m': { frets: [4, 6, 6, 4, 4, 4], baseFret: 4 },
  A: { frets: [-1, 0, 2, 2, 2, 0] },
  Am: { frets: [-1, 0, 2, 2, 1, 0] },
  Am7: { frets: [-1, 0, 2, 0, 1, 0] },
  Amaj7: { frets: [-1, 0, 2, 1, 2, 0] },
  A7: { frets: [-1, 0, 2, 0, 2, 0] },
  Asus2: { frets: [-1, 0, 2, 2, 0, 0] },
  Asus4: { frets: [-1, 0, 2, 2, 3, 0] },
  Adim: { frets: [-1, 0, 1, 2, 1, 2] },
  Aaug: { frets: [-1, 0, 3, 2, 2, 1] },
  'A#': { frets: [-1, 1, 3, 3, 3, 1] },
  'A#m': { frets: [-1, 1, 3, 3, 2, 1] },
  B: { frets: [-1, 2, 4, 4, 4, 2], baseFret: 2 },
  Bm: { frets: [-1, 2, 4, 4, 3, 2], baseFret: 2 },
  Bm7: { frets: [-1, 2, 4, 2, 3, 2], baseFret: 2 },
  B7: { frets: [-1, 2, 1, 2, 0, 2] },
  Bsus4: { frets: [-1, 2, 4, 4, 5, 2], baseFret: 2 },
};

export function transposeChord(chord: string, semitones: number): string {
  if (!semitones) return chord;
  return chord.replace(/([A-G][#b]?)/g, (root) => {
    const normalized = FLAT_TO_SHARP[root] ?? root;
    const idx = NOTES_SHARP.indexOf(normalized);
    if (idx < 0) return root;
    const next = (idx + semitones + 120) % 12;
    return NOTES_SHARP[next];
  });
}

export function simplifyChord(chord: string, mode: 'original' | 'easy' | 'key_c', keyLabel?: string): string {
  if (mode === 'original') return chord;
  let working = chord.split('/')[0].trim();
  if (mode === 'key_c' && keyLabel) {
    const keyRoot = keyLabel.match(/^([A-G][#b]?)/)?.[1];
    if (keyRoot) {
      const normKey = FLAT_TO_SHARP[keyRoot] ?? keyRoot;
      const idx = NOTES_SHARP.indexOf(normKey);
      if (idx > 0) working = transposeChord(working, -idx);
    }
  }
  if (mode === 'easy' || mode === 'key_c') {
    const m = working.match(/^([A-G][#b]?)(m)?/);
    if (m) return `${m[1]}${m[2] || ''}`;
  }
  return working;
}

export function getChordMidiNotes(chordName: string): number[] {
  const clean = chordName.split('/')[0].trim();
  const m = clean.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return [0, 4, 7];
  const rootStr = FLAT_TO_SHARP[m[1]] ?? m[1];
  const root = Math.max(0, NOTES_SHARP.indexOf(rootStr));
  const qual = m[2].toLowerCase();

  let intervals = [0, 4, 7];
  if (qual.startsWith('maj7')) intervals = [0, 4, 7, 11];
  else if (qual.startsWith('m7')) intervals = [0, 3, 7, 10];
  else if (qual.startsWith('m') && !qual.startsWith('maj')) intervals = [0, 3, 7];
  else if (qual.startsWith('7')) intervals = [0, 4, 7, 10];
  else if (qual.startsWith('sus2')) intervals = [0, 2, 7];
  else if (qual.startsWith('sus4')) intervals = [0, 5, 7];
  else if (qual.startsWith('dim')) intervals = [0, 3, 6];
  else if (qual.startsWith('aug')) intervals = [0, 4, 8];
  else if (qual.startsWith('add9')) intervals = [0, 4, 7, 14];

  return intervals.map((iv) => root + iv);
}

export function formatPianoKeyLabel(semitone: number, mode: 'letters' | 'numbers' | 'solfege'): string {
  const idx = ((semitone % 12) + 12) % 12;
  if (mode === 'numbers') return NOTE_NUMBERS[idx];
  if (mode === 'solfege') return NOTE_SOLFEGE[idx];
  return NOTES_SHARP[idx];
}

export function transposeChordSheet(text: string, semitones: number): string {
  if (!semitones) return text;
  return text.replace(/\[([A-G][#b]?[^\]]*)\]/g, (_m, inner: string) => `[${transposeChord(inner, semitones)}]`);
}

export function extractUniqueChords(text: string): string[] {
  const seen = new Set<string>();
  const rx = /\[([A-G][#b]?[^\]]*)\]/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    seen.add(m[1].trim());
  }
  return Array.from(seen);
}

export function lookupDiagram(chordName: string): GuitarFingering | null {
  const clean = chordName.split('/')[0].trim();
  const normalized = clean.replace(/^([A-G]b)/, (r) => FLAT_TO_SHARP[r] ?? r);
  if (CHORD_DIAGRAMS[normalized]) return CHORD_DIAGRAMS[normalized];
  const baseMinor = normalized.match(/^([A-G]#?m)/)?.[1];
  if (baseMinor && CHORD_DIAGRAMS[baseMinor]) return CHORD_DIAGRAMS[baseMinor];
  const baseMajor = normalized.match(/^([A-G]#?)/)?.[1];
  if (baseMajor && CHORD_DIAGRAMS[baseMajor]) return CHORD_DIAGRAMS[baseMajor];
  return null;
}

export function buildTemplateChordSheet(songTitle: string, artist: string, lyricLines: string[]): string {
  const prog = ['C', 'G', 'Am', 'F'];
  if (lyricLines.length === 0) {
    return `# ${songTitle} - ${artist}\n[C]  [G]  [Am]  [F]\n[Dm]  [G]  [C]  [C7]\n\n(Ketuk Edit untuk menulis atau menempel progresi chord lagu ini)`;
  }
  return lyricLines
    .slice(0, 24)
    .map((line, i) => `[${prog[i % prog.length]}] ${line}`)
    .join('\n');
}
