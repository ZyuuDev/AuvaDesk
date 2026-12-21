import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';

type StudioTab = 'poster' | 'card' | 'video';
type AspectPreset = '9:16' | '4:5' | '1:1' | '16:9';
type PosterStyle = 'editorial' | 'vinyl' | 'bold' | 'minimal';
type CardFinish = 'cover' | 'black' | 'paper' | 'slate';

const ASPECT_DIMS: Record<AspectPreset, [number, number]> = {
  '9:16': [720, 1280],
  '4:5': [800, 1000],
  '1:1': [900, 900],
  '16:9': [1280, 720],
};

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
  const { settings, currentSong, lyrics, showToast, setActiveTab } = useApp();
  const isId = settings.language === 'id';

  const [tab, setTab] = useState<StudioTab>('poster');
  const [aspect, setAspect] = useState<AspectPreset>('4:5');
  const [posterStyle, setPosterStyle] = useState<PosterStyle>('editorial');
  const [posterFont, setPosterFont] = useState<string>('Bricolage Grotesque');
  const [quote, setQuote] = useState('');
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);

  // Song Card state
  const [selectedLines, setSelectedLines] = useState<number[]>([0, 1, 2]);
  const [cardFinish, setCardFinish] = useState<CardFinish>('cover');
  const [showWatermark, setShowWatermark] = useState(true);

  // Video Maker state
  const [recording, setRecording] = useState(false);
  const [recProgress, setRecProgress] = useState(0);
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'webm'>('mp4');

  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  // Render Poster Canvas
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

      // Background
      if (posterStyle === 'minimal') {
        ctx.fillStyle = '#08080a';
      } else if (posterStyle === 'editorial') {
        ctx.fillStyle = '#f5f1ea';
      } else {
        ctx.fillStyle = '#111115';
      }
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

      // Top metadata strip
      ctx.fillStyle = muted;
      ctx.font = `600 18px "Red Hat Mono", monospace`;
      ctx.fillText('AUVADESK · STUDIO', pad, pad + 6);
      if (currentSong?.durationSec) {
        const durTxt = formatTime(currentSong.durationSec);
        ctx.fillText(durTxt, w - pad - ctx.measureText(durTxt).width, pad + 6);
      }

      // Artwork frame
      if (posterStyle === 'vinyl') {
        // Draw vinyl disc peeking from right of sleeve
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
      if (img) {
        ctx.drawImage(img, drawArtX, artY, artSize, artSize);
      } else {
        ctx.fillStyle = accent;
        ctx.fillRect(drawArtX, artY, artSize, artSize);
      }
      ctx.restore();

      // Text region
      const textX = aspect === '16:9' ? artX + artSize + 44 : pad;
      const textW = aspect === '16:9' ? w - textX - pad : w - pad * 2;
      let cursorY = aspect === '16:9' ? artY + 46 : artY + artSize + 54;

      const title = currentSong?.title || 'Pilih lagu untuk membuat poster';
      const artist = currentSong?.artistNames || 'AuvaDesk Studio';

      ctx.fillStyle = ink;
      const titleSize = posterStyle === 'bold' ? 54 : 42;
      ctx.font = `800 ${titleSize}px "${posterFont}", "Plus Jakarta Sans", sans-serif`;
      const titleLines = wrapCanvasText(ctx, title, textW).slice(0, 2);
      for (const tl of titleLines) {
        ctx.fillText(tl, textX, cursorY);
        cursorY += titleSize * 1.12;
      }

      ctx.fillStyle = accent;
      ctx.font = `600 24px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(artist, textX, cursorY + 8);
      cursorY += 54;

      if (quote.trim()) {
        ctx.fillStyle = muted;
        ctx.font = `500 22px "Plus Jakarta Sans", sans-serif`;
        const qLines = wrapCanvasText(ctx, `"${quote.trim()}"`, textW).slice(0, 4);
        for (const ql of qLines) {
          ctx.fillText(ql, textX, cursorY);
          cursorY += 32;
        }
      }

      // Bottom acoustic bar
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

  // Render Song Card (Lyric Tile) Canvas
  useEffect(() => {
    if (tab !== 'card' || !cardCanvasRef.current) return;
    let cancelled = false;
    (async () => {
      const canvas = cardCanvasRef.current!;
      const w = 840;
      const picked = selectedLines
        .map((i) => lyricLineTexts[i])
        .filter(Boolean);
      const displayLines = picked.length > 0 ? picked : [quote || currentSong?.title || 'Pilih baris lirik untuk kartu lagu'];

      const h = Math.max(460, 260 + displayLines.length * 64);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
      const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';

      const bgMap: Record<CardFinish, string> = {
        cover: `rgb(${glowRgb})`,
        black: '#08080a',
        paper: '#f5f1ea',
        slate: '#1c2029',
      };
      ctx.fillStyle = bgMap[cardFinish];
      drawRoundedRect(ctx, 0, 0, w, h, 36);
      ctx.fill();

      if (cardFinish === 'cover') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        drawRoundedRect(ctx, 0, 0, w, h, 36);
        ctx.fill();
      }

      const isPaper = cardFinish === 'paper';
      const ink = isPaper ? '#18181b' : '#ffffff';
      const subInk = isPaper ? '#57534e' : 'rgba(255,255,255,0.78)';

      const img = currentSong?.thumbnailUrl ? await loadImage(currentSong.thumbnailUrl) : null;
      if (cancelled) return;

      const pad = 48;
      // Cover + song header
      ctx.save();
      drawRoundedRect(ctx, pad, pad, 76, 76, 16);
      ctx.clip();
      if (img) ctx.drawImage(img, pad, pad, 76, 76);
      else {
        ctx.fillStyle = accent;
        ctx.fillRect(pad, pad, 76, 76);
      }
      ctx.restore();

      ctx.fillStyle = ink;
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(currentSong?.title || 'AuvaDesk', pad + 96, pad + 34);
      ctx.fillStyle = subInk;
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(currentSong?.artistNames || 'Kartu Lirik', pad + 96, pad + 64);

      // Lyric quote lines
      let y = pad + 148;
      ctx.fillStyle = ink;
      ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
      for (const line of displayLines) {
        const wrapped = wrapCanvasText(ctx, line, w - pad * 2);
        for (const wl of wrapped) {
          ctx.fillText(wl, pad, y);
          y += 46;
        }
        y += 10;
      }

      if (showWatermark) {
        ctx.fillStyle = subInk;
        ctx.font = '600 16px "Red Hat Mono", monospace';
        ctx.fillText('AUVADESK', pad, h - 32);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, selectedLines, cardFinish, showWatermark, currentSong, quote, lyricLineTexts.length]);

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

  const copyCardToClipboard = async () => {
    const canvas = cardCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast(isId ? 'Kartu lirik disalin ke clipboard.' : 'Song card copied to clipboard.');
      } catch {
        showToast(isId ? 'Gunakan tombol Simpan PNG.' : 'Use Save PNG instead.');
      }
    });
  };

  // Real animated Canvas -> MediaRecorder Song Video Exporter
  const handleRecordVideo = async () => {
    const canvas = videoCanvasRef.current;
    if (!canvas || recording) return;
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
      const lines = lyricLineTexts.length > 0 ? lyricLineTexts.slice(0, 6) : [currentSong?.title || 'AuvaDesk', currentSong?.artistNames || ''];

      const stream = canvas.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const totalMs = 6000;
      const start = performance.now();
      recorder.start();

      await new Promise<void>((resolve) => {
        const renderFrame = (now: number) => {
          const elapsed = now - start;
          const t = Math.min(1, elapsed / totalMs);
          setRecProgress(Math.round(t * 100));

          ctx.fillStyle = '#0c0c10';
          ctx.fillRect(0, 0, w, h);

          const gx = w * (0.35 + 0.3 * Math.sin(t * Math.PI * 2));
          const gy = h * (0.28 + 0.12 * Math.cos(t * Math.PI * 2));
          const grad = ctx.createRadialGradient(gx, gy, 30, w / 2, h / 2, 620);
          grad.addColorStop(0, `rgba(${glowRgb}, 0.48)`);
          grad.addColorStop(1, 'rgba(10, 10, 14, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          // Artwork
          const artSz = 310;
          const ax = (w - artSz) / 2;
          const ay = 92;
          ctx.save();
          drawRoundedRect(ctx, ax, ay, artSz, artSz, 26);
          ctx.clip();
          if (img) ctx.drawImage(img, ax, ay, artSz, artSz);
          else {
            ctx.fillStyle = accent;
            ctx.fillRect(ax, ay, artSz, artSz);
          }
          ctx.restore();

          ctx.fillStyle = '#f4f4f6';
          ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText((currentSong?.title || 'AuvaDesk').slice(0, 32), w / 2, ay + artSz + 52);

          ctx.fillStyle = accent;
          ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
          ctx.fillText((currentSong?.artistNames || 'Video Lagu').slice(0, 36), w / 2, ay + artSz + 84);

          // Animated lyric highlight
          const activeLineIdx = Math.min(lines.length - 1, Math.floor(t * lines.length));
          let ly = ay + artSz + 150;
          for (let i = Math.max(0, activeLineIdx - 1); i < Math.min(lines.length, activeLineIdx + 3); i++) {
            const isAct = i === activeLineIdx;
            ctx.fillStyle = isAct ? '#ffffff' : 'rgba(255,255,255,0.38)';
            ctx.font = `${isAct ? '700 26px' : '500 21px'} "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(lines[i].slice(0, 38), w / 2, ly);
            ly += 44;
          }

          // Animated acoustic waveform bars
          ctx.textAlign = 'left';
          const barCount = 24;
          for (let b = 0; b < barCount; b++) {
            const amp = 10 + 26 * Math.abs(Math.sin(t * 14 + b * 0.65));
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.75;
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

          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.font = '600 13px "Red Hat Mono", monospace';
          ctx.fillText('AUVADESK · VIDEO LAGU', 64, h - 34);

          if (elapsed < totalMs) {
            requestAnimationFrame(renderFrame);
          } else {
            recorder.onstop = () => resolve();
            recorder.stop();
          }
        };
        requestAnimationFrame(renderFrame);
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
          <h1 className="display-title">{isId ? 'Studio Poster, Kartu & Video' : 'Poster, Song Card & Video Studio'}</h1>
          <p className="page-subtitle">
            {isId
              ? 'Buat poster musik, kartu lirik untuk dibagikan, dan klip video lirik langsung dari lagu yang diputar.'
              : 'Design music posters, shareable lyric cards, and animated lyric video clips from your active song.'}
          </p>
        </div>
        <div className="tab-bar" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'poster'} className={`tab-btn${tab === 'poster' ? ' active' : ''}`} onClick={() => setTab('poster')}>
            {isId ? 'Buat Poster' : 'Poster Maker'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'card'} className={`tab-btn${tab === 'card' ? ' active' : ''}`} onClick={() => setTab('card')}>
            {isId ? 'Kartu Lagu' : 'Song Card'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'video'} className={`tab-btn${tab === 'video' ? ' active' : ''}`} onClick={() => setTab('video')}>
            {isId ? 'Video Lagu' : 'Song Video'}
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

      {/* POSTER MAKER */}
      {tab === 'poster' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-recessed)' }}>
            <canvas
              ref={posterCanvasRef}
              style={{ maxWidth: '100%', maxHeight: 540, borderRadius: 14, boxShadow: 'var(--shadow-float)' }}
            />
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
                <option value="Bricolage Grotesque">Bricolage Grotesque</option>
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Fraunces">Fraunces</option>
                <option value="Manrope">Manrope</option>
                <option value="Sora">Sora</option>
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
              {isId ? 'Simpan Poster (PNG)' : 'Export Poster (PNG)'}
            </button>
          </section>
        </div>
      )}

      {/* SONG CARD / LYRIC TILE */}
      {tab === 'card' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-recessed)' }}>
            <canvas ref={cardCanvasRef} style={{ maxWidth: '100%', maxHeight: 520, borderRadius: 18, boxShadow: 'var(--shadow-float)' }} />
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Pilih Baris Lirik' : 'Select Lyric Lines'}</h2>
            <div className="preset-chips">
              {(
                [
                  ['cover', isId ? 'Warna Sampul' : 'Cover Tint'],
                  ['black', 'Pure Black'],
                  ['paper', isId ? 'Kertas Hangat' : 'Warm Paper'],
                  ['slate', 'Deep Slate'],
                ] as Array<[CardFinish, string]>
              ).map(([f, lbl]) => (
                <button key={f} type="button" className={`preset-chip${cardFinish === f ? ' active' : ''}`} onClick={() => setCardFinish(f)}>
                  {lbl}
                </button>
              ))}
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={showWatermark} onChange={(e) => setShowWatermark(e.target.checked)} />
              <span>{isId ? 'Tampilkan label AuvaDesk' : 'Show AuvaDesk label'}</span>
            </label>

            <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {lyricLineTexts.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                  {isId ? 'Lirik belum dimuat untuk lagu ini.' : 'No lyrics loaded for this song yet.'}
                </p>
              ) : (
                lyricLineTexts.slice(0, 30).map((line, i) => {
                  const sel = selectedLines.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`preset-chip${sel ? ' active' : ''}`}
                      style={{ textAlign: 'left', padding: '8px 10px' }}
                      onClick={() =>
                        setSelectedLines((prev) =>
                          prev.includes(i) ? prev.filter((x) => x !== i) : prev.length < 5 ? [...prev, i].sort((a, b) => a - b) : prev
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
              <button type="button" className="btn-secondary" onClick={copyCardToClipboard}>
                {isId ? 'Salin Gambar' : 'Copy Image'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SONG VIDEO MAKER */}
      {tab === 'video' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, background: 'var(--bg-recessed)' }}>
            <canvas
              ref={videoCanvasRef}
              width={600}
              height={900}
              style={{ width: 270, height: 405, borderRadius: 18, background: '#0c0c10', border: '1px solid var(--border)' }}
            />
            {recording && (
              <div className="tanya-meta-chip">
                {isId ? `Merender klip video: ${recProgress}%` : `Rendering video clip: ${recProgress}%`}
              </div>
            )}
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Pembuat Video Lagu (9:16)' : 'Song Video Maker (9:16)'}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>
              {isId
                ? 'Merender klip vertikal 6 detik dengan animasi cahaya sampul, sorotan lirik, dan batang spektrum lalu menyimpannya ke MP4 (lewat FFmpeg) atau WebM.'
                : 'Renders a 6-second vertical 9:16 clip with animated cover glow, lyric highlights, and acoustic bars, exporting to MP4 (via FFmpeg) or WebM.'}
            </p>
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
            <div>
              <button type="button" className="btn-primary" disabled={recording} onClick={handleRecordVideo}>
                {recording
                  ? isId
                    ? `Merender (${recProgress}%)...`
                    : `Rendering (${recProgress}%)...`
                  : isId
                    ? 'Buat & Simpan Video Lagu'
                    : 'Render & Save Song Video'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
