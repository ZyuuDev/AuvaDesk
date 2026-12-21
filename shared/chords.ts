export interface GuitarFingering {
  frets: [number, number, number, number, number, number]; // Low E -> High E (-1 = muted, 0 = open)
  baseFret?: number;
}

const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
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
  Cadd9: { frets: [-1, 3, 2, 0, 3, 3] },
  'C#': { frets: [-1, 4, 6, 6, 6, 4], baseFret: 4 },
  'C#m': { frets: [-1, 4, 6, 6, 5, 4], baseFret: 4 },
  D: { frets: [-1, -1, 0, 2, 3, 2] },
  Dm: { frets: [-1, -1, 0, 2, 3, 1] },
  Dmaj7: { frets: [-1, -1, 0, 2, 2, 2] },
  D7: { frets: [-1, -1, 0, 2, 1, 2] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3] },
  'D#': { frets: [-1, 6, 8, 8, 8, 6], baseFret: 6 },
  'D#m': { frets: [-1, 6, 8, 8, 7, 6], baseFret: 6 },
  E: { frets: [0, 2, 2, 1, 0, 0] },
  Em: { frets: [0, 2, 2, 0, 0, 0] },
  Em7: { frets: [0, 2, 2, 0, 3, 0] },
  E7: { frets: [0, 2, 0, 1, 0, 0] },
  F: { frets: [1, 3, 3, 2, 1, 1] },
  Fm: { frets: [1, 3, 3, 1, 1, 1] },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0] },
  'F#': { frets: [2, 4, 4, 3, 2, 2], baseFret: 2 },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], baseFret: 2 },
  G: { frets: [3, 2, 0, 0, 0, 3] },
  Gm: { frets: [3, 5, 5, 3, 3, 3], baseFret: 3 },
  G7: { frets: [3, 2, 0, 0, 0, 1] },
  'G#': { frets: [4, 6, 6, 5, 4, 4], baseFret: 4 },
  'G#m': { frets: [4, 6, 6, 4, 4, 4], baseFret: 4 },
  A: { frets: [-1, 0, 2, 2, 2, 0] },
  Am: { frets: [-1, 0, 2, 2, 1, 0] },
  Am7: { frets: [-1, 0, 2, 0, 1, 0] },
  Amaj7: { frets: [-1, 0, 2, 1, 2, 0] },
  A7: { frets: [-1, 0, 2, 0, 2, 0] },
  'A#': { frets: [-1, 1, 3, 3, 3, 1] },
  'A#m': { frets: [-1, 1, 3, 3, 2, 1] },
  B: { frets: [-1, 2, 4, 4, 4, 2], baseFret: 2 },
  Bm: { frets: [-1, 2, 4, 4, 3, 2], baseFret: 2 },
  B7: { frets: [-1, 2, 1, 2, 0, 2] },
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
