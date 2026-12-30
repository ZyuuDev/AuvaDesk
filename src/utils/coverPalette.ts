export interface DynamicPalette {
  accentHex: string;
  accentDarkText: string;
  accentLightText: string;
  glowRgb: string;
  tintRgb: string;
  lightTintRgb: string;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export async function extractCoverPalette(imageUrl: string): Promise<DynamicPalette | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);

        let bestH = 200;
        let bestS = 48;
        let bestScore = -1;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 14 || l > 88 || s < 14) continue;
          const score = s * (1 - Math.abs(l - 50) / 52);
          if (score > bestScore) {
            bestScore = score;
            bestH = h;
            bestS = Math.min(72, Math.max(32, s));
          }
        }

        const [mr, mg, mb] = hslToRgb(bestH, bestS, 54);
        const [dr, dg, db] = hslToRgb(bestH, Math.min(78, bestS + 8), 72);
        const [lr, lg, lb] = hslToRgb(bestH, Math.min(74, bestS), 36);
        // Deep rich cover-tinted glass surface tone (matches ref teal/ocean/warm dark glass)
        const [tr, tg, tb] = hslToRgb(bestH, Math.min(54, Math.max(24, bestS * 0.72)), 14);
        const [ltr, ltg, ltb] = hslToRgb(bestH, Math.min(42, bestS * 0.55), 94);

        resolve({
          accentHex: toHex(mr, mg, mb),
          accentDarkText: toHex(dr, dg, db),
          accentLightText: toHex(lr, lg, lb),
          glowRgb: `${mr}, ${mg}, ${mb}`,
          tintRgb: `${tr}, ${tg}, ${tb}`,
          lightTintRgb: `${ltr}, ${ltg}, ${ltb}`,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
