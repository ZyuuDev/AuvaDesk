import React, { useEffect, useRef, useState } from 'react';
import type { Song, StageLyricStyle } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';

type StudioTab = 'poster' | 'dual' | 'card' | 'video';
type AspectPreset = '9:16' | '4:5' | '1:1' | '16:9';
type PosterStyle = 'editorial' | 'vinyl' | 'bold' | 'minimal';
type CardTemplate = 'sorot' | 'kutipan' | 'selotip' | 'pemutar';
type CardPalette = 'sampul' | 'neon' | 'permen' | 'api' | 'es' | 'mono' | 'custom';

interface VideoFxState {
  film: boolean;
  vhs: boolean;
  rgbSplit: boolean;
  glow: boolean;
  lightLeak: boolean;
  dust: boolean;
  beatZoom: boolean;
}

const ASPECT_DIMS: Record<AspectPreset, [number, number]> = {
  '9:16': [720, 1280],
  '4:5': [800, 1000],
  '1:1': [900, 900],
  '16:9': [1280, 720],
};

const CARD_PALETTES: Record<Exclude<CardPalette, 'sampul' | 'custom'>, { bg: string; bg2: string; ink: string; accent: string }> = {
  neon: { bg: '#0c081a', bg2: '#1f1042', ink: '#f6f2ff', accent: '#c084fc' },
  permen: { bg: '#261426', bg2: '#4f1d45', ink: '#fff5fb', accent: '#f472b6' },
  api: { bg: '#1e0d09', bg2: '#4a1b0e', ink: '#fff6ed', accent: '#fb923c' },
  es: { bg: '#091926', bg2: '#10354f', ink: '#f0faff', accent: '#38bdf8' },
  mono: { bg: '#0c0c0e', bg2: '#1b1b20', ink: '#f4f4f6', accent: '#e4e4e7' },
};

const STUDIO_FONTS = [
  { id: 'Plus Jakarta Sans', label: 'Modern (Jakarta)' },
  { id: 'Georgia', label: 'Editorial (Georgia)' },
  { id: 'Bahnschrift', label: 'Condensed (Bahnschrift)' },
  { id: 'Impact', label: 'Poster (Impact)' },
  { id: 'Segoe Print', label: 'Handwritten (Segoe Print)' },
  { id: 'Consolas', label: 'Mono (Consolas)' },
];

const VIDEO_LYRIC_STYLES: Array<{ id: StageLyricStyle; idName: string; enName: string }> = [
  { id: 'stack3d', idName: 'Tumpuk 3D', enName: '3D Stack' },
  { id: 'tunnel3d', idName: 'Lorong 3D', enName: '3D Tunnel' },
  { id: 'wheel3d', idName: 'Roda 3D', enName: '3D Wheel' },
  { id: 'line', idName: 'Baris', enName: 'Line' },
  { id: 'block', idName: 'Blok', enName: 'Block' },
  { id: 'word', idName: 'Kata', enName: 'Word' },
  { id: 'cinema', idName: 'Bioskop', enName: 'Cinema' },
  { id: 'card', idName: 'Kartu', enName: 'Card' },
  { id: 'typewriter', idName: 'Ketik', enName: 'Typewriter' },
];

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function StudioView() {
  const { settings, currentSong, allSongs, likedSongs, lyrics, showToast, setActiveTab } = useApp();
  const isId = settings.language === 'id';

  const [tab, setTab] = useState<StudioTab>('poster');
  const [aspect, setAspect] = useState<AspectPreset>('4:5');
  const [posterStyle, setPosterStyle] = useState<PosterStyle>('editorial');
  const [posterFont, setPosterFont] = useState<string>('Plus Jakarta Sans');
  const [quote, setQuote] = useState('');
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);

  // Dual Song Split Card (Sisi A & Sisi B)
  const poolSongs = allSongs.length > 0 ? allSongs : likedSongs;
  const [songBId, setSongBId] = useState<string>('');
  const [dualLabelA, setDualLabelA] = useState('SISI A');
  const [dualLabelB, setDualLabelB] = useState('SISI B');
  const [dualLayout, setDualLayout] = useState<'vertical' | 'diagonal'>('vertical');

  // Song Card state (4 templates, 6 palettes + custom HEX, 6 fonts, up to 8 lines)
  const [selectedLines, setSelectedLines] = useState<number[]>([0, 1, 2]);
  const [cardTemplate, setCardTemplate] = useState<CardTemplate>('sorot');
  const [cardPalette, setCardPalette] = useState<CardPalette>('sampul');
  const [customCardHex, setCustomCardHex] = useState('#1d3557');
  const [cardFont, setCardFont] = useState('Plus Jakarta Sans');
  const [showWatermark, setShowWatermark] = useState(true);

  // Video Maker Pro state
  const [recording, setRecording] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [recProgress, setRecProgress] = useState(0);
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'webm'>('mp4');
  const [videoDurationSec, setVideoDurationSec] = useState<6 | 15 | 30 | 60>(15);
  const [videoLyricStyle, setVideoLyricStyle] = useState<StageLyricStyle>('stack3d');
  const [videoLogo, setVideoLogo] = useState(true);
  const [videoFadeOut, setVideoFadeOut] = useState(true);
  const [videoFx, setVideoFx] = useState<VideoFxState>({
    film: true,
    vhs: false,
    rgbSplit: false,
    glow: true,
    lightLeak: false,
    dust: true,
    beatZoom: true,
  });

  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRafRef = useRef<number | null>(null);

  const songB: Song | null =
    poolSongs.find((s) => s.id === songBId) || poolSongs.find((s) => s.id !== currentSong?.id) || currentSong || null;

  const lyricLineTexts =
    lyrics?.synced && lyrics.synced.length > 0
      ? lyrics.synced.map((l) => l.text).filter((t) => t && t !== '♪')
      : (lyrics?.plain ?? '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

  useEffect(() => {
    if (!quote && lyricLineTexts.length > 0) {
      setQuote(lyricLineTexts.slice(0, 2).join(' '));
    }
  }, [currentSong?.id, lyricLineTexts.length]);

  // 1. Render Poster Canvas
  useEffect(() => {
    if (tab !== 'poster' || !posterCanvasRef.current) return;
    let cancelled = false;
    (async () => {
      const canvas = posterCanvasRef.current!;
      const [w, h] = ASPECT_DIMS[aspect];
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';

      ctx.fillStyle = posterStyle === 'minimal' ? '#08080a' : posterStyle === 'editorial' ? '#f5f1ea' : '#111115';
      ctx.fillRect(0, 0, w, h);

      if (posterStyle !== 'editorial') {
        const grad = ctx.createRadialGradient(w * 0.3, h * 0.28, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
        grad.addColorStop(0, `rgba(${glowRgb}, 0.42)`);
        grad.addColorStop(1, 'rgba(10, 10, 14, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      const artSrc = customPhoto || currentSong?.thumbnailUrl;
      const img = artSrc ? await loadImage(artSrc) : null;
      if (cancelled) return;

      const isLightBg = posterStyle === 'editorial';
      const ink = isLightBg ? '#16161a' : '#f4f4f6';
      const muted = isLightBg ? '#57534e' : '#b2b2be';

      const pad = Math.round(Math.min(w, h) * 0.08);
      const artSize = Math.round(Math.min(w - pad * 2, h * (aspect === '16:9' ? 0.62 : 0.46)));
      const artX = aspect === '16:9' ? pad : Math.round((w - artSize) / 2);
      const artY = aspect === '16:9' ? Math.round((h - artSize) / 2) : pad + 36;

      ctx.fillStyle = muted;
      ctx.font = '600 18px "Red Hat Mono", monospace';
      ctx.fillText('AUVADESK · STUDIO', pad, pad + 6);
      if (currentSong?.durationSec) {
        const durTxt = formatTime(currentSong.durationSec);
        ctx.fillText(durTxt, w - pad - ctx.measureText(durTxt).width, pad + 6);
      }

      if (posterStyle === 'vinyl') {
        ctx.save();
        ctx.fillStyle = '#19191f';
        ctx.beginPath();
        ctx.arc(artX + artSize * 0.78, artY + artSize / 2, artSize * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 2;
        for (const r of [0.4, 0.33, 0.26]) {
          ctx.beginPath();
          ctx.arc(artX + artSize * 0.78, artY + artSize / 2, artSize * r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(artX + artSize * 0.78, artY + artSize / 2, artSize * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const drawArtX = posterStyle === 'vinyl' ? Math.max(pad, artX - artSize * 0.14) : artX;
      ctx.save();
      drawRoundedRect(ctx, drawArtX, artY, artSize, artSize, 26);
      ctx.clip();
      if (img) ctx.drawImage(img, drawArtX, artY, artSize, artSize);
      else {
        ctx.fillStyle = accent;
        ctx.fillRect(drawArtX, artY, artSize, artSize);
      }
      ctx.restore();

      const textX = aspect === '16:9' ? artX + artSize + 44 : pad;
      const textW = aspect === '16:9' ? w - textX - pad : w - pad * 2;
      let cursorY = aspect === '16:9' ? artY + 46 : artY + artSize + 54;

      const title = currentSong?.title || 'Pilih lagu untuk membuat poster';
      const artist = currentSong?.artistNames || 'AuvaDesk Studio';

      ctx.fillStyle = ink;
      const titleSize = posterStyle === 'bold' ? 54 : 42;
      ctx.font = `800 ${titleSize}px "${posterFont}", "Plus Jakarta Sans", sans-serif`;
      for (const tl of wrapCanvasText(ctx, title, textW).slice(0, 2)) {
        ctx.fillText(tl, textX, cursorY);
        cursorY += titleSize * 1.12;
      }

      ctx.fillStyle = accent;
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(artist, textX, cursorY + 8);
      cursorY += 54;

      if (quote.trim()) {
        ctx.fillStyle = muted;
        ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
        for (const ql of wrapCanvasText(ctx, `"${quote.trim()}"`, textW).slice(0, 4)) {
          ctx.fillText(ql, textX, cursorY);
          cursorY += 32;
        }
      }

      const barY = h - pad;
      ctx.fillStyle = isLightBg ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
      drawRoundedRect(ctx, pad, barY - 6, w - pad * 2, 6, 3);
      ctx.fill();
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, pad, barY - 6, (w - pad * 2) * 0.42, 6, 3);
      ctx.fill();
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, aspect, posterStyle, posterFont, quote, customPhoto, currentSong]);

  // 2. Render Dua Lagu Split Card (Sisi A & Sisi B)
  useEffect(() => {
    if (tab !== 'dual' || !dualCanvasRef.current) return;
    let cancelled = false;
    (async () => {
      const canvas = dualCanvasRef.current!;
      const w = 960;
      const h = 1200;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const imgA = currentSong?.thumbnailUrl ? await loadImage(currentSong.thumbnailUrl) : null;
      const imgB = songB?.thumbnailUrl ? await loadImage(songB.thumbnailUrl) : null;
      if (cancelled) return;

      // Top / Side A background
      ctx.fillStyle = '#111116';
      ctx.fillRect(0, 0, w, h);

      const gA = ctx.createLinearGradient(0, 0, w, h * 0.5);
      gA.addColorStop(0, '#1e1624');
      gA.addColorStop(1, '#0d0d12');
      ctx.fillStyle = gA;
      ctx.fillRect(0, 0, w, h / 2);

      // Bottom / Side B background
      ctx.save();
      if (dualLayout === 'diagonal') {
        ctx.beginPath();
        ctx.moveTo(0, h * 0.56);
        ctx.lineTo(w, h * 0.44);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.clip();
      } else {
        ctx.beginPath();
        ctx.rect(0, h / 2, w, h / 2);
        ctx.clip();
      }
      const gB = ctx.createLinearGradient(0, h / 2, w, h);
      gB.addColorStop(0, '#10212b');
      gB.addColorStop(1, '#090b10');
      ctx.fillStyle = gB;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // Divider line
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (dualLayout === 'diagonal') {
        ctx.moveTo(0, h * 0.56);
        ctx.lineTo(w, h * 0.44);
      } else {
        ctx.moveTo(56, h / 2);
        ctx.lineTo(w - 56, h / 2);
      }
      ctx.stroke();

      const drawHalf = (
        song: Song | null,
        img: HTMLImageElement | null,
        label: string,
        yBase: number,
        badgeColor: string
      ) => {
        const pad = 64;
        const art = 310;
        ctx.save();
        drawRoundedRect(ctx, pad, yBase, art, art, 24);
        ctx.clip();
        if (img) ctx.drawImage(img, pad, yBase, art, art);
        else {
          ctx.fillStyle = badgeColor;
          ctx.fillRect(pad, yBase, art, art);
        }
        ctx.restore();

        const tx = pad + art + 42;
        const tw = w - tx - pad;
        ctx.fillStyle = badgeColor;
        ctx.font = '700 22px "Red Hat Mono", monospace';
        ctx.fillText(label.toUpperCase(), tx, yBase + 42);

        ctx.fillStyle = '#ffffff';
        ctx.font = `800 42px "${posterFont}", "Plus Jakarta Sans", sans-serif`;
        let cy = yBase + 106;
        for (const tl of wrapCanvasText(ctx, song?.title || 'Pilih Lagu', tw).slice(0, 2)) {
          ctx.fillText(tl, tx, cy);
          cy += 48;
        }
        ctx.fillStyle = 'rgba(244,244,246,0.74)';
        ctx.font = '500 25px "Plus Jakarta Sans", sans-serif';
        ctx.fillText((song?.artistNames || 'AuvaDesk').slice(0, 32), tx, cy + 16);

        if (song?.durationSec) {
          ctx.fillStyle = 'rgba(244,244,246,0.5)';
          ctx.font = '500 18px "Red Hat Mono", monospace';
          ctx.fillText(formatTime(song.durationSec), tx, yBase + art - 14);
        }
      };

      drawHalf(currentSong, imgA, dualLabelA, 125, accent);
      drawHalf(songB, imgB, dualLabelB, h / 2 + 130, '#38bdf8');

      // Header + Footer
      ctx.fillStyle = 'rgba(255,255,255,0.56)';
      ctx.font = '600 18px "Red Hat Mono", monospace';
      ctx.fillText('AUVADESK · DUA LAGU', 64, 58);
      ctx.fillText('SIDE A / SIDE B', w - 240, h - 38);
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, currentSong, songB, dualLabelA, dualLabelB, dualLayout, posterFont]);

  // 3. Render Song Card (4 Templates x 6 Palettes + HEX x 6 Fonts x up to 8 lines)
  useEffect(() => {
    if (tab !== 'card' || !cardCanvasRef.current) return;
    let cancelled = false;
    (async () => {
      const canvas = cardCanvasRef.current!;
      const w = 880;
      const picked = selectedLines.map((i) => lyricLineTexts[i]).filter(Boolean);
      const displayLines = picked.length > 0 ? picked : [quote || currentSong?.title || 'Pilih baris lirik untuk kartu lagu'];

      const h = Math.max(520, 290 + displayLines.length * 60 + (cardTemplate === 'pemutar' ? 76 : 0));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accentCss = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';

      let bg1 = `rgb(${glowRgb})`;
      let bg2 = '#0f0f14';
      let ink = '#ffffff';
      let subInk = 'rgba(255,255,255,0.76)';
      let accent = accentCss;

      if (cardPalette === 'custom') {
        bg1 = customCardHex;
        bg2 = '#0b0b10';
      } else if (cardPalette !== 'sampul') {
        const pal = CARD_PALETTES[cardPalette];
        bg1 = pal.bg;
        bg2 = pal.bg2;
        ink = pal.ink;
        accent = pal.accent;
      }

      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, bg1);
      grad.addColorStop(1, bg2);
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, 0, 0, w, h, 36);
      ctx.fill();

      if (cardPalette === 'sampul') {
        ctx.fillStyle = 'rgba(8, 8, 12, 0.36)';
        drawRoundedRect(ctx, 0, 0, w, h, 36);
        ctx.fill();
      }

      const img = currentSong?.thumbnailUrl ? await loadImage(currentSong.thumbnailUrl) : null;
      if (cancelled) return;

      const pad = 52;

      // Template-specific decorations
      if (cardTemplate === 'selotip') {
        // Masking tape strips at top corners
        ctx.save();
        ctx.fillStyle = 'rgba(255,245,214,0.28)';
        ctx.translate(pad + 42, 16);
        ctx.rotate(-0.18);
        ctx.fillRect(-52, -14, 118, 30);
        ctx.restore();
        ctx.save();
        ctx.fillStyle = 'rgba(255,245,214,0.28)';
        ctx.translate(w - pad - 42, 18);
        ctx.rotate(0.16);
        ctx.fillRect(-62, -14, 118, 30);
        ctx.restore();
      } else if (cardTemplate === 'kutipan') {
        ctx.fillStyle = `${accent}44`;
        ctx.font = '800 130px Georgia, serif';
        ctx.fillText('"', pad - 8, 178);
      }

      // Header cover + title
      ctx.save();
      drawRoundedRect(ctx, pad, pad, 78, 78, 16);
      ctx.clip();
      if (img) ctx.drawImage(img, pad, pad, 78, 78);
      else {
        ctx.fillStyle = accent;
        ctx.fillRect(pad, pad, 78, 78);
      }
      ctx.restore();

      ctx.fillStyle = ink;
      ctx.font = `700 26px "${cardFont}", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText((currentSong?.title || 'AuvaDesk').slice(0, 34), pad + 98, pad + 34);
      ctx.fillStyle = subInk;
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText((currentSong?.artistNames || 'Kartu Lirik').slice(0, 42), pad + 98, pad + 64);

      // Lyric lines
      let y = pad + 154;
      ctx.font = `700 33px "${cardFont}", "Plus Jakarta Sans", sans-serif`;
      for (let idx = 0; idx < displayLines.length; idx++) {
        const wrapped = wrapCanvasText(ctx, displayLines[idx], w - pad * 2 - 20);
        for (const wl of wrapped) {
          if (cardTemplate === 'sorot') {
            const tw = ctx.measureText(wl).width;
            ctx.fillStyle = `${accent}40`;
            drawRoundedRect(ctx, pad - 10, y - 34, tw + 20, 44, 10);
            ctx.fill();
          }
          ctx.fillStyle = ink;
          ctx.fillText(wl, pad, y);
          y += 46;
        }
        y += 8;
      }

      // Pemutar (Player bar mockup footer)
      if (cardTemplate === 'pemutar') {
        const py = h - 98;
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        drawRoundedRect(ctx, pad, py, w - pad * 2, 7, 4);
        ctx.fill();
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, pad, py, (w - pad * 2) * 0.48, 7, 4);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(w / 2, py + 42, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = bg2;
        ctx.fillRect(w / 2 - 7, py + 33, 5, 18);
        ctx.fillRect(w / 2 + 2, py + 33, 5, 18);
      }

      if (showWatermark) {
        ctx.fillStyle = subInk;
        ctx.font = '600 15px "Red Hat Mono", monospace';
        ctx.fillText('AUVADESK', pad, h - 28);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, selectedLines, cardTemplate, cardPalette, customCardHex, cardFont, showWatermark, currentSong, quote, lyricLineTexts.length]);

  // Draw one frame of the Video Lirik Pro canvas (shared by live preview and MediaRecorder export)
  const renderVideoFrame = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    img: HTMLImageElement | null,
    lines: string[],
    accent: string,
    glowRgb: string
  ) => {
    const beatPulse = videoFx.beatZoom ? 1 + 0.032 * Math.pow(Math.abs(Math.sin(t * Math.PI * 16)), 4) : 1;

    ctx.save();
    ctx.fillStyle = '#0a0a0e';
    ctx.fillRect(0, 0, w, h);

    if (videoFx.beatZoom) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(beatPulse, beatPulse);
      ctx.translate(-w / 2, -h / 2);
    }

    // Cover Glow
    if (videoFx.glow) {
      const gx = w * (0.35 + 0.3 * Math.sin(t * Math.PI * 2));
      const gy = h * (0.28 + 0.14 * Math.cos(t * Math.PI * 2));
      const grad = ctx.createRadialGradient(gx, gy, 30, w / 2, h / 2, 620);
      grad.addColorStop(0, `rgba(${glowRgb}, 0.56)`);
      grad.addColorStop(1, 'rgba(10, 10, 14, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Light leak warm sweep
    if (videoFx.lightLeak) {
      const lx = w * (0.1 + 0.8 * ((t * 1.4) % 1));
      const lg = ctx.createRadialGradient(lx, h * 0.15, 10, lx, h * 0.15, 340);
      lg.addColorStop(0, 'rgba(255, 132, 66, 0.42)');
      lg.addColorStop(0.5, 'rgba(244, 63, 94, 0.16)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, w, h);
    }

    // Artwork
    const artSz = 290;
    const ax = (w - artSz) / 2;
    const ay = 86;
    ctx.save();
    drawRoundedRect(ctx, ax, ay, artSz, artSz, 24);
    ctx.clip();
    if (img) ctx.drawImage(img, ax, ay, artSz, artSz);
    else {
      ctx.fillStyle = accent;
      ctx.fillRect(ax, ay, artSz, artSz);
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f4f6';
    ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText((currentSong?.title || 'AuvaDesk').slice(0, 32), w / 2, ay + artSz + 46);
    ctx.fillStyle = accent;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText((currentSong?.artistNames || 'Video Lirik').slice(0, 38), w / 2, ay + artSz + 76);

    // Lyric style rendering (9 modes)
    const activeLineIdx = Math.min(lines.length - 1, Math.floor(t * lines.length));
    const subT = (t * lines.length) % 1;
    const baseLy = ay + artSz + 150;

    const drawStyledText = (txt: string, x: number, y: number, font: string, color: string) => {
      ctx.font = font;
      if (videoFx.rgbSplit) {
        ctx.fillStyle = 'rgba(255,40,90,0.65)';
        ctx.fillText(txt, x - 3, y);
        ctx.fillStyle = 'rgba(40,220,255,0.65)';
        ctx.fillText(txt, x + 3, y);
      }
      ctx.fillStyle = color;
      ctx.fillText(txt, x, y);
    };

    if (videoLyricStyle === 'typewriter') {
      const full = lines[activeLineIdx] || '';
      const slice = full.slice(0, Math.max(1, Math.ceil(full.length * Math.min(1, subT * 1.3))));
      drawStyledText(slice + '_', w / 2, baseLy + 40, '700 26px "Consolas", monospace', '#ffffff');
    } else if (videoLyricStyle === 'word') {
      const words = (lines[activeLineIdx] || '').split(/\s+/).filter(Boolean);
      const wi = Math.min(words.length - 1, Math.floor(subT * words.length));
      drawStyledText((words[wi] || '').toUpperCase(), w / 2, baseLy + 50, '900 44px "Plus Jakarta Sans", sans-serif', accent);
      drawStyledText(lines[activeLineIdx] || '', w / 2, baseLy + 100, '500 18px "Plus Jakarta Sans", sans-serif', 'rgba(255,255,255,0.6)');
    } else if (videoLyricStyle === 'cinema') {
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      drawRoundedRect(ctx, 36, baseLy + 12, w - 72, 86, 14);
      ctx.fill();
      drawStyledText((lines[activeLineIdx] || '').slice(0, 40), w / 2, baseLy + 64, '600 23px "Georgia", serif', '#fffdf5');
    } else if (videoLyricStyle === 'card') {
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      drawRoundedRect(ctx, 44, baseLy - 10, w - 88, 130, 18);
      ctx.fill();
      drawStyledText((lines[activeLineIdx] || '').slice(0, 36), w / 2, baseLy + 48, '700 25px "Plus Jakarta Sans", sans-serif', '#ffffff');
      if (lines[activeLineIdx + 1]) {
        drawStyledText(lines[activeLineIdx + 1].slice(0, 38), w / 2, baseLy + 90, '500 18px "Plus Jakarta Sans", sans-serif', 'rgba(255,255,255,0.52)');
      }
    } else {
      // stack3d / tunnel3d / wheel3d / line / block
      for (let off = -1; off <= 2; off++) {
        const idx = activeLineIdx + off;
        if (idx < 0 || idx >= lines.length) continue;
        const isAct = off === 0;
        const scale = videoLyricStyle === 'tunnel3d' ? (isAct ? 1.12 : 0.78) : isAct ? 1 : 0.85;
        const yPos = baseLy + (off + 1) * (videoLyricStyle === 'block' ? 38 : 48);
        const alpha = isAct ? 1 : Math.max(0.24, 0.52 - Math.abs(off) * 0.14);
        ctx.save();
        ctx.translate(w / 2, yPos);
        ctx.scale(scale, scale);
        drawStyledText(
          lines[idx].slice(0, 38),
          0,
          0,
          `${isAct ? '700 25px' : '500 20px'} "Plus Jakarta Sans", sans-serif`,
          `rgba(255,255,255,${alpha})`
        );
        ctx.restore();
      }
    }

    // Spectrum bars
    ctx.textAlign = 'left';
    for (let b = 0; b < 24; b++) {
      const amp = 10 + 26 * Math.abs(Math.sin(t * 20 + b * 0.65));
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.78;
      drawRoundedRect(ctx, 76 + b * 19, h - 108 - amp, 10, amp, 5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Progress bar
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    drawRoundedRect(ctx, 64, h - 68, w - 128, 6, 3);
    ctx.fill();
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, 64, h - 68, (w - 128) * t, 6, 3);
    ctx.fill();

    if (videoLogo) {
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.font = '600 13px "Red Hat Mono", monospace';
      ctx.fillText('AUVADESK · VIDEO LIRIK', 64, h - 34);
    }

    ctx.restore();

    // Post-process overlays: Dust, VHS scanlines, Film borders, Fade out
    if (videoFx.dust) {
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      for (let d = 0; d < 18; d++) {
        const dx = ((d * 97 + t * 180) % w);
        const dy = ((d * 149 + Math.sin(t * 5 + d) * 35 + h) % h);
        ctx.beginPath();
        ctx.arc(dx, dy, (d % 3) + 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (videoFx.vhs) {
      ctx.fillStyle = 'rgba(255,255,255,0.055)';
      for (let y = 0; y < h; y += 6) {
        ctx.fillRect(0, y, w, 2);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, ((t * 900) % h), w, 18);
    }
    if (videoFx.film) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, w, 22);
      ctx.fillRect(0, h - 22, w, 22);
    }
    if (videoFadeOut && t > 0.88) {
      const fadeAlpha = Math.min(1, (t - 0.88) / 0.12);
      ctx.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }
  };

  // Live Video Preview Loop
  useEffect(() => {
    if (tab !== 'video' || !videoCanvasRef.current) return;
    let cancelled = false;
    (async () => {
      const canvas = videoCanvasRef.current!;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';
      const img = currentSong?.thumbnailUrl ? await loadImage(currentSong.thumbnailUrl) : null;
      if (cancelled) return;
      const lines = lyricLineTexts.length > 0 ? lyricLineTexts.slice(0, 8) : [currentSong?.title || 'AuvaDesk', currentSong?.artistNames || ''];

      if (!previewPlaying) {
        renderVideoFrame(ctx, 600, 900, 0.25, img, lines, accent, glowRgb);
        return;
      }

      const start = performance.now();
      const loopMs = videoDurationSec * 1000;
      const tick = (now: number) => {
        if (cancelled) return;
        const t = ((now - start) % loopMs) / loopMs;
        renderVideoFrame(ctx, 600, 900, t, img, lines, accent, glowRgb);
        previewRafRef.current = requestAnimationFrame(tick);
      };
      previewRafRef.current = requestAnimationFrame(tick);
    })();
    return () => {
      cancelled = true;
      if (previewRafRef.current) cancelAnimationFrame(previewRafRef.current);
    };
  }, [tab, previewPlaying, videoLyricStyle, videoFx, videoLogo, videoFadeOut, videoDurationSec, currentSong, lyricLineTexts.length]);

  const exportCanvasPng = async (canvas: HTMLCanvasElement | null, baseName: string) => {
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const b64 = dataUrl.split(',')[1];
    const res = await window.auva.saveExportFile({
      defaultName: `${baseName}.png`,
      dataBase64: b64,
      kind: 'png',
    });
    if (res.ok) showToast(isId ? `Tersimpan di ${res.path}` : `Saved to ${res.path}`);
    else if (res.error) showToast(res.error);
  };

  const copyCanvasToClipboard = async (canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast(isId ? 'Gambar disalin ke clipboard.' : 'Image copied to clipboard.');
      } catch {
        showToast(isId ? 'Gunakan tombol Simpan PNG.' : 'Use Save PNG instead.');
      }
    });
  };

  const handleRecordVideo = async () => {
    const canvas = videoCanvasRef.current;
    if (!canvas || recording) return;
    setPreviewPlaying(false);
    setRecording(true);
    setRecProgress(0);

    try {
      const w = 600;
      const h = 900;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';
      const img = currentSong?.thumbnailUrl ? await loadImage(currentSong.thumbnailUrl) : null;
      const lines = lyricLineTexts.length > 0 ? lyricLineTexts.slice(0, 10) : [currentSong?.title || 'AuvaDesk', currentSong?.artistNames || ''];

      const stream = canvas.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const totalMs = videoDurationSec * 1000;
      const start = performance.now();
      recorder.start();

      await new Promise<void>((resolve) => {
        const renderLoop = (now: number) => {
          const elapsed = now - start;
          const t = Math.min(1, elapsed / totalMs);
          setRecProgress(Math.round(t * 100));
          renderVideoFrame(ctx, w, h, t, img, lines, accent, glowRgb);
          if (elapsed < totalMs) {
            requestAnimationFrame(renderLoop);
          } else {
            recorder.onstop = () => resolve();
            recorder.stop();
          }
        };
        requestAnimationFrame(renderLoop);
      });

      const blob = new Blob(chunks, { type: mime });
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const base64 = btoa(bin);
      const safeTitle = (currentSong?.title || 'auvadesk-video').replace(/[^a-zA-Z0-9_-]/g, '_');

      const saved = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-Video-${safeTitle}.${videoFormat}`,
        dataBase64: base64,
        kind: videoFormat,
      });
      if (saved.ok) showToast(isId ? `Video tersimpan di ${saved.path}` : `Video saved to ${saved.path}`);
      else if (saved.error) showToast(saved.error);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat video lagu.');
    } finally {
      setRecording(false);
    }
  };

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{isId ? 'Studio Poster, Kartu & Video' : 'Poster, Card & Video Studio'}</h1>
          <p className="page-subtitle">
            {isId
              ? 'Buat poster satu lagu, kartu dua lagu (Sisi A & B), kartu lirik 4 template, hingga video lirik dengan 7 efek visual.'
              : 'Create single-song posters, two-song split cards (Side A & B), 4-template lyric cards, and lyric videos with 7 live effects.'}
          </p>
        </div>
        <div className="tab-bar" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'poster'} className={`tab-btn${tab === 'poster' ? ' active' : ''}`} onClick={() => setTab('poster')}>
            {isId ? 'Satu Lagu' : 'Single Poster'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'dual'} className={`tab-btn${tab === 'dual' ? ' active' : ''}`} onClick={() => setTab('dual')}>
            {isId ? 'Dua Lagu' : 'Two Songs'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'card'} className={`tab-btn${tab === 'card' ? ' active' : ''}`} onClick={() => setTab('card')}>
            {isId ? 'Kartu Lirik' : 'Lyric Card'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'video'} className={`tab-btn${tab === 'video' ? ' active' : ''}`} onClick={() => setTab('video')}>
            {isId ? 'Video Lirik' : 'Lyric Video'}
          </button>
        </div>
      </div>

      {!currentSong && (
        <div className="banner-warn">
          <span>
            {isId
              ? 'Putar satu lagu terlebih dahulu agar sampul, judul, artis, dan liriknya otomatis masuk ke Studio.'
              : 'Play a song first to automatically load its artwork, title, artist, and lyrics into the Studio.'}
          </span>
          <button type="button" className="btn-secondary" style={{ minHeight: 30 }} onClick={() => setActiveTab('search')}>
            {isId ? 'Cari lagu' : 'Find song'}
          </button>
        </div>
      )}

      {/* 1. SATU LAGU / POSTER MAKER */}
      {tab === 'poster' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-recessed)' }}>
            <canvas ref={posterCanvasRef} style={{ maxWidth: '100%', maxHeight: 540, borderRadius: 14, boxShadow: 'var(--shadow-float)' }} />
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 className="section-title">{isId ? 'Pengaturan Poster' : 'Poster Controls'}</h2>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Rasio ukuran' : 'Aspect ratio'}</div>
              <div className="preset-chips">
                {(['9:16', '4:5', '1:1', '16:9'] as AspectPreset[]).map((a) => (
                  <button key={a} type="button" className={`preset-chip${aspect === a ? ' active' : ''}`} onClick={() => setAspect(a)}>
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Gaya poster' : 'Poster style'}</div>
              <div className="preset-chips">
                {(
                  [
                    ['editorial', 'Editorial'],
                    ['vinyl', 'Vinyl Sleeve'],
                    ['bold', 'Bold Display'],
                    ['minimal', 'Pure Black'],
                  ] as Array<[PosterStyle, string]>
                ).map(([st, lbl]) => (
                  <button key={st} type="button" className={`preset-chip${posterStyle === st ? ' active' : ''}`} onClick={() => setPosterStyle(st)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Font judul' : 'Title font'}</div>
              <select className="select-input" style={{ width: '100%' }} value={posterFont} onChange={(e) => setPosterFont(e.target.value)}>
                {STUDIO_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Kutipan lirik' : 'Lyric quote'}</div>
              <textarea
                className="text-input"
                rows={3}
                style={{ width: '100%', padding: 10, resize: 'vertical' }}
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder={isId ? 'Tulis potongan lirik favorit...' : 'Type your favorite lyric line...'}
              />
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Foto kustom (opsional)' : 'Custom photo (optional)'}</div>
              <div className="form-row">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setCustomPhoto(String(reader.result));
                    reader.readAsDataURL(file);
                  }}
                />
                {customPhoto && (
                  <button type="button" className="btn-ghost" onClick={() => setCustomPhoto(null)}>
                    {isId ? 'Pakai sampul lagu' : 'Use album cover'}
                  </button>
                )}
              </div>
            </div>

            <div className="form-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  exportCanvasPng(
                    posterCanvasRef.current,
                    `AuvaDesk-Poster-${(currentSong?.title || 'design').replace(/[^a-zA-Z0-9_-]/g, '_')}`
                  )
                }
              >
                {isId ? 'Simpan PNG' : 'Save PNG'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => copyCanvasToClipboard(posterCanvasRef.current)}>
                {isId ? 'Salin Gambar' : 'Copy Image'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 2. DUA LAGU (SISI A & SISI B SPLIT CARD) */}
      {tab === 'dual' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-recessed)' }}>
            <canvas ref={dualCanvasRef} style={{ maxWidth: '100%', maxHeight: 540, borderRadius: 14, boxShadow: 'var(--shadow-float)' }} />
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Kartu Dua Lagu (Sisi A & Sisi B)' : 'Two-Song Split Card (Side A & B)'}</h2>
            <p className="setting-desc">
              {isId
                ? 'Sandingkan dua lagu favorit atau pasangan kaset Sisi A & Sisi B dalam satu kartu elegan.'
                : 'Pair two favorite songs as Side A and Side B in one shareable split card.'}
            </p>
            <div>
              <div className="setting-label" style={{ marginBottom: 4 }}>{isId ? 'Sisi A (Lagu aktif)' : 'Side A (Active song)'}</div>
              <input className="text-input" style={{ width: '100%' }} value={dualLabelA} onChange={(e) => setDualLabelA(e.target.value)} />
            </div>
            <div>
              <div className="setting-label" style={{ marginBottom: 4 }}>{isId ? 'Pilih lagu untuk Sisi B' : 'Pick Side B song'}</div>
              <select className="select-input" style={{ width: '100%' }} value={songB?.id || ''} onChange={(e) => setSongBId(e.target.value)}>
                {poolSongs.slice(0, 60).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} - {s.artistNames}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="setting-label" style={{ marginBottom: 4 }}>{isId ? 'Label Sisi B' : 'Side B label'}</div>
              <input className="text-input" style={{ width: '100%' }} value={dualLabelB} onChange={(e) => setDualLabelB(e.target.value)} />
            </div>
            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Potongan layout' : 'Split layout'}</div>
              <div className="preset-chips">
                <button type="button" className={`preset-chip${dualLayout === 'vertical' ? ' active' : ''}`} onClick={() => setDualLayout('vertical')}>
                  {isId ? 'Lurus (Atas / Bawah)' : 'Straight Split'}
                </button>
                <button type="button" className={`preset-chip${dualLayout === 'diagonal' ? ' active' : ''}`} onClick={() => setDualLayout('diagonal')}>
                  {isId ? 'Diagonal' : 'Diagonal Cut'}
                </button>
              </div>
            </div>
            <div className="form-row">
              <button type="button" className="btn-primary" onClick={() => exportCanvasPng(dualCanvasRef.current, 'AuvaDesk-DuaLagu')}>
                {isId ? 'Simpan PNG' : 'Save PNG'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => copyCanvasToClipboard(dualCanvasRef.current)}>
                {isId ? 'Salin Gambar' : 'Copy Image'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 3. KARTU LIRIK (4 Templates, 6 Palettes + HEX, 6 Fonts, max 8 lines) */}
      {tab === 'card' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-recessed)' }}>
            <canvas ref={cardCanvasRef} style={{ maxWidth: '100%', maxHeight: 540, borderRadius: 18, boxShadow: 'var(--shadow-float)' }} />
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Kartu Lirik (Pilih maks 8 baris)' : 'Lyric Card (Up to 8 lines)'}</h2>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Template kartu' : 'Card template'}</div>
              <div className="preset-chips">
                {(
                  [
                    ['sorot', 'Sorot'],
                    ['kutipan', 'Kutipan'],
                    ['selotip', 'Selotip'],
                    ['pemutar', 'Pemutar'],
                  ] as Array<[CardTemplate, string]>
                ).map(([tpl, lbl]) => (
                  <button key={tpl} type="button" className={`preset-chip${cardTemplate === tpl ? ' active' : ''}`} onClick={() => setCardTemplate(tpl)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Palet warna' : 'Color palette'}</div>
              <div className="preset-chips">
                {(
                  [
                    ['sampul', 'Sampul'],
                    ['neon', 'Neon'],
                    ['permen', 'Permen'],
                    ['api', 'Api'],
                    ['es', 'Es'],
                    ['mono', 'Mono'],
                    ['custom', 'HEX'],
                  ] as Array<[CardPalette, string]>
                ).map(([pal, lbl]) => (
                  <button key={pal} type="button" className={`preset-chip${cardPalette === pal ? ' active' : ''}`} onClick={() => setCardPalette(pal)}>
                    {lbl}
                  </button>
                ))}
                {cardPalette === 'custom' && (
                  <input type="color" value={customCardHex} onChange={(e) => setCustomCardHex(e.target.value)} aria-label="Custom card color" />
                )}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Font lirik' : 'Lyric font'}</div>
              <select className="select-input" style={{ width: '100%' }} value={cardFont} onChange={(e) => setCardFont(e.target.value)}>
                {STUDIO_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={showWatermark} onChange={(e) => setShowWatermark(e.target.checked)} />
              <span>{isId ? 'Tampilkan label AuvaDesk' : 'Show AuvaDesk watermark'}</span>
            </label>

            <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {lyricLineTexts.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                  {isId ? 'Lirik belum dimuat untuk lagu ini.' : 'No lyrics loaded for this song yet.'}
                </p>
              ) : (
                lyricLineTexts.slice(0, 40).map((line, i) => {
                  const sel = selectedLines.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`preset-chip${sel ? ' active' : ''}`}
                      style={{ textAlign: 'left', padding: '7px 10px' }}
                      onClick={() =>
                        setSelectedLines((prev) =>
                          prev.includes(i) ? prev.filter((x) => x !== i) : prev.length < 8 ? [...prev, i].sort((a, b) => a - b) : prev
                        )
                      }
                    >
                      {line}
                    </button>
                  );
                })
              )}
            </div>

            <div className="form-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  exportCanvasPng(
                    cardCanvasRef.current,
                    `AuvaDesk-Card-${(currentSong?.title || 'lyric').replace(/[^a-zA-Z0-9_-]/g, '_')}`
                  )
                }
              >
                {isId ? 'Simpan PNG' : 'Save PNG'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => copyCanvasToClipboard(cardCanvasRef.current)}>
                {isId ? 'Salin Gambar' : 'Copy Image'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 4. VIDEO LIRIK PRO (9 Styles + 7 Live Canvas Effects + 6s/15s/30s/60s) */}
      {tab === 'video' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, background: 'var(--bg-recessed)' }}>
            <canvas
              ref={videoCanvasRef}
              width={600}
              height={900}
              style={{ width: 280, height: 420, borderRadius: 18, background: '#0c0c10', border: '1px solid var(--border)' }}
            />
            <div className="form-row">
              <button type="button" className="btn-secondary" disabled={recording} onClick={() => setPreviewPlaying((p) => !p)}>
                {previewPlaying ? (isId ? 'Jeda Pratinjau' : 'Pause Preview') : isId ? 'Putar Pratinjau' : 'Play Preview'}
              </button>
              {recording && (
                <span className="tanya-meta-chip">
                  {isId ? `Merender: ${recProgress}%` : `Rendering: ${recProgress}%`}
                </span>
              )}
            </div>
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Video Lirik Pro (9:16)' : 'Lyric Video Pro (9:16)'}</h2>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Durasi klip' : 'Clip length'}</div>
              <div className="preset-chips">
                {([6, 15, 30, 60] as const).map((sec) => (
                  <button key={sec} type="button" className={`preset-chip${videoDurationSec === sec ? ' active' : ''}`} onClick={() => setVideoDurationSec(sec)}>
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Gaya lirik video (9 gaya)' : 'Lyric animation style'}</div>
              <div className="preset-chips">
                {VIDEO_LYRIC_STYLES.map((st) => (
                  <button key={st.id} type="button" className={`preset-chip${videoLyricStyle === st.id ? ' active' : ''}`} onClick={() => setVideoLyricStyle(st.id)}>
                    {isId ? st.idName : st.enName}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Efek visual langsung (7 efek)' : 'Live canvas effects'}</div>
              <div className="preset-chips">
                {(
                  [
                    ['film', 'Film'],
                    ['vhs', 'VHS'],
                    ['rgbSplit', 'RGB Split'],
                    ['glow', isId ? 'Cahaya' : 'Glow'],
                    ['lightLeak', 'Light Leak'],
                    ['dust', isId ? 'Debu' : 'Dust'],
                    ['beatZoom', 'Zoom Beat'],
                  ] as Array<[keyof VideoFxState, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`preset-chip${videoFx[k] ? ' active' : ''}`}
                    onClick={() => setVideoFx((prev) => ({ ...prev, [k]: !prev[k] }))}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row" style={{ fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={videoLogo} onChange={(e) => setVideoLogo(e.target.checked)} />
                <span>Logo AuvaDesk</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={videoFadeOut} onChange={(e) => setVideoFadeOut(e.target.checked)} />
                <span>Fade Out</span>
              </label>
            </div>

            <div>
              <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Format keluaran' : 'Output format'}</div>
              <div className="preset-chips">
                <button type="button" className={`preset-chip${videoFormat === 'mp4' ? ' active' : ''}`} onClick={() => setVideoFormat('mp4')}>
                  MP4 (H.264)
                </button>
                <button type="button" className={`preset-chip${videoFormat === 'webm' ? ' active' : ''}`} onClick={() => setVideoFormat('webm')}>
                  WebM (VP9)
                </button>
              </div>
            </div>

            <button type="button" className="btn-primary" disabled={recording} onClick={handleRecordVideo}>
              {recording
                ? isId
                  ? `Merender (${recProgress}%)...`
                  : `Rendering (${recProgress}%)...`
                : isId
                  ? `Render & Simpan Video (${videoDurationSec}s)`
                  : `Render & Save Video (${videoDurationSec}s)`}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
