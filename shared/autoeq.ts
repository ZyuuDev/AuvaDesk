export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export interface AutoEqPreset {
  id: string;
  name: string;
  category: 'tuning' | 'autoeq-over-ear' | 'autoeq-in-ear';
  preampDb: number;
  bands: number[]; // 10 bands corresponding to EQ_FREQUENCIES
  notes: string;
}

export const AUTOEQ_PRESETS: AutoEqPreset[] = [
  {
    id: 'flat',
    name: 'Flat (Original)',
    category: 'tuning',
    preampDb: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    notes: 'Neutral frequency response without equalization.',
  },
  {
    id: 'acoustic-warm',
    name: 'Warm Acoustic',
    category: 'tuning',
    preampDb: -2.0,
    bands: [1.5, 2.5, 2.0, 1.0, 0.0, -0.5, 0.5, 1.2, 1.5, 1.0],
    notes: 'Gentle low-mid body for acoustic guitar, piano, and vocals.',
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Presence',
    category: 'tuning',
    preampDb: -2.5,
    bands: [-1.0, -0.5, 0.0, 0.8, 1.8, 2.6, 2.4, 1.5, 0.5, 0.0],
    notes: 'Brings lead vocals and lyrics forward in dense mixes.',
  },
  {
    id: 'deep-sub',
    name: 'Sub-Bass Weight',
    category: 'tuning',
    preampDb: -4.2,
    bands: [4.5, 3.8, 2.0, 0.2, -0.5, 0.0, 0.5, 1.0, 1.2, 0.8],
    notes: 'Extended sub-bass punch with headroom preamp compensation.',
  },
  {
    id: 'late-night',
    name: 'Late Night Low Volume',
    category: 'tuning',
    preampDb: -2.5,
    bands: [2.8, 2.2, 1.0, 0.0, -0.5, 0.0, 0.5, 1.2, 2.0, 1.5],
    notes: 'Fletcher-Munson loudness contour for quiet late-night listening.',
  },
  {
    id: 'autoeq-xm4',
    name: 'Sony WH-1000XM4 (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -4.8,
    bands: [-2.4, -3.6, -4.2, -2.5, 0.8, 1.6, 2.8, 4.4, 2.0, 1.8],
    notes: 'Harman Over-Ear target correction: tightens mid-bass bloat and opens upper mids.',
  },
  {
    id: 'autoeq-xm5',
    name: 'Sony WH-1000XM5 (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -4.2,
    bands: [-1.8, -2.6, -3.2, -1.6, 0.6, 1.8, 3.4, 3.6, 1.2, 2.2],
    notes: 'Harman Over-Ear target correction for WH-1000XM5.',
  },
  {
    id: 'autoeq-hd600',
    name: 'Sennheiser HD 600 (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -5.4,
    bands: [5.4, 3.2, 0.8, -1.0, -0.4, -0.3, -1.2, -1.8, 0.5, 1.6],
    notes: 'Adds sub-bass extension below 60 Hz while smoothing 3 kHz presence.',
  },
  {
    id: 'autoeq-hd650',
    name: 'Sennheiser HD 650 (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -5.6,
    bands: [5.6, 3.0, 0.2, -1.6, -0.6, 0.2, 0.6, 1.2, 1.8, 2.4],
    notes: 'Restores sub-bass and lifts upper-treble air for HD 650 / HD 6XX.',
  },
  {
    id: 'autoeq-m50x',
    name: 'Audio-Technica ATH-M50x (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -3.5,
    bands: [1.0, -1.8, -2.2, -0.5, 1.4, 1.8, 2.2, -2.0, -1.2, 1.4],
    notes: 'Balances V-shaped studio monitor signature toward Harman neutral.',
  },
  {
    id: 'autoeq-dt770',
    name: 'Beyerdynamic DT 770 Pro 80 (AutoEq)',
    category: 'autoeq-over-ear',
    preampDb: -4.0,
    bands: [2.2, 1.4, -1.2, 2.4, 1.2, 0.4, 1.8, -2.6, -4.2, -1.0],
    notes: 'Tames 8 kHz sibilance peak and fills lower midrange dip.',
  },
  {
    id: 'autoeq-airpods-pro2',
    name: 'Apple AirPods Pro 2 (AutoEq)',
    category: 'autoeq-in-ear',
    preampDb: -2.4,
    bands: [1.2, 0.4, -0.8, -0.6, 0.2, 0.8, 1.6, 1.8, -0.4, 1.2],
    notes: 'Refines upper midrange articulation for AirPods Pro (2nd gen).',
  },
  {
    id: 'autoeq-chu2',
    name: 'Moondrop Chu II (AutoEq)',
    category: 'autoeq-in-ear',
    preampDb: -2.8,
    bands: [1.4, 0.6, -0.4, -0.5, 0.4, 0.9, 0.4, -1.2, -0.8, 1.5],
    notes: 'Smooths treble glare and extends sub-bass for Moondrop Chu II IEM.',
  },
  {
    id: 'autoeq-aria',
    name: 'Moondrop Aria (AutoEq)',
    category: 'autoeq-in-ear',
    preampDb: -3.0,
    bands: [1.8, 0.8, -0.6, -0.8, 0.2, 0.6, 1.2, 0.4, -1.6, 1.8],
    notes: 'Harman In-Ear 2019 target profile for Moondrop Aria.',
  },
  {
    id: 'autoeq-buds2pro',
    name: 'Samsung Galaxy Buds2 Pro (AutoEq)',
    category: 'autoeq-in-ear',
    preampDb: -3.2,
    bands: [-0.6, -0.8, -0.5, 0.2, 0.6, 0.5, -0.8, -2.4, -2.8, 0.6],
    notes: 'Reduces upper-treble sharpness on Galaxy Buds2 Pro.',
  },
  {
    id: 'autoeq-kz-zsn-pro',
    name: 'KZ ZSN Pro X (AutoEq)',
    category: 'autoeq-in-ear',
    preampDb: -4.5,
    bands: [0.6, -1.6, -2.2, -0.8, 2.2, 1.8, -3.2, -4.6, -3.8, -1.2],
    notes: 'Controls aggressive V-shape BA treble peaks on KZ ZSN Pro X.',
  },
];

/**
 * Parse a standard AutoEq GraphicEQ.txt or ParametricEQ.txt file into our 10-band EQ model.
 */
export function parseAutoEqText(content: string): { preampDb: number; bands: number[] } {
  let preampDb = 0;
  const preampMatch = content.match(/Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
  if (preampMatch) {
    preampDb = Math.max(-12, Math.min(6, parseFloat(preampMatch[1])));
  }

  // Case 1: GraphicEQ: 25 -1.2; 40 0.5; ...
  const graphicMatch = content.match(/GraphicEQ:\s*(.+)/i);
  if (graphicMatch) {
    const pairs: { hz: number; db: number }[] = [];
    for (const part of graphicMatch[1].split(';')) {
      const m = part.trim().match(/^(\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)$/);
      if (m) pairs.push({ hz: parseFloat(m[1]), db: parseFloat(m[2]) });
    }
    if (pairs.length > 0) {
      const bands = EQ_FREQUENCIES.map((targetHz) => {
        // Log-frequency linear interpolation
        const logT = Math.log10(targetHz);
        let below = pairs[0];
        let above = pairs[pairs.length - 1];
        for (const p of pairs) {
          if (p.hz <= targetHz) below = p;
          if (p.hz >= targetHz) {
            above = p;
            break;
          }
        }
        if (below.hz === above.hz) return clampDb(below.db);
        const ratio = (logT - Math.log10(below.hz)) / (Math.log10(above.hz) - Math.log10(below.hz));
        return clampDb(below.db + ratio * (above.db - below.db));
      });
      return { preampDb: round1(preampDb), bands };
    }
  }

  // Case 2: Filter N: ON PK Fc 105 Hz Gain -3.2 dB Q 0.70
  const filters: { fc: number; gain: number; q: number }[] = [];
  const lineRegex = /Filter\s+\d+:\s+ON\s+(?:PK|LSC|HSC|LS|HS)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB(?:\s+Q\s+(\d+(?:\.\d+)?))?/gi;
  let match: RegExpExecArray | null;
  while ((match = lineRegex.exec(content)) !== null) {
    filters.push({
      fc: parseFloat(match[1]),
      gain: parseFloat(match[2]),
      q: match[3] ? parseFloat(match[3]) : 1.0,
    });
  }

  const bands = EQ_FREQUENCIES.map((targetHz) => {
    let total = 0;
    for (const flt of filters) {
      const octDist = Math.abs(Math.log2(targetHz / flt.fc));
      const bw = 1.4 / Math.max(0.3, flt.q);
      const contrib = flt.gain * Math.exp(-Math.pow(octDist / bw, 2));
      total += contrib;
    }
    return clampDb(total);
  });

  return { preampDb: round1(preampDb), bands };
}

function clampDb(v: number): number {
  return round1(Math.max(-12, Math.min(12, v)));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
