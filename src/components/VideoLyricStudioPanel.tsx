import React, { useEffect, useRef, useState } from 'react';
import type { StageLyricStyle } from '@shared/types';
import { audioDsp } from '../audio/dspEngine';
import { useApp } from '../context/AppContext';
import { IconDownload, IconPlay } from './Icons';

const VIDEO_FX = ['Film', 'VHS', 'RGB split', 'Cahaya', 'Light leak', 'Debu', 'Zoom beat'] as const;
const PALETTES: Record<string, [string, string, string]> = {
  Sampul: ['#13242b', '#090d11', '#ffffff'],
  Neon: ['#16092e', '#090514', '#38bdf8'],
  Permen: ['#2e1028', '#140812', '#f9a8d4'],
  Api: ['#2e1209', '#140705', '#fb923c'],
  Es: ['#0b1e2e', '#060c14', '#7dd3fc'],
  Mono: ['#141518', '#08090b', '#f4f4f6'],
};
const LYRIC_STYLES: Array<[StageLyricStyle, string]> = [
  ['stack3d', 'Tumpuk 3D'],
  ['tunnel3d', 'Lorong 3D'],
  ['wheel3d', 'Roda 3D'],
  ['line', 'Baris'],
  ['block', 'Blok'],
  ['word', 'Kata'],
  ['cinema', 'Bioskop'],
  ['card', 'Kartu'],
  ['typewriter', 'Ketik'],
];

export function VideoLyricStudioPanel() {
  const { currentSong, duration, lyrics, seekTo, isPlaying, togglePlay, showToast } = useApp();
  const [style, setStyle] = useState<StageLyricStyle>('stack3d');
  const [palette, setPalette] = useState<string>('Sampul');
  const [fx, setFx] = useState<string>('Cahaya');
  const [ratio, setRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [clipSec, setClipSec] = useState<15 | 30 | 60>(30);
  const [startSec, setStartSec] = useState(0);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [showLogo, setShowLogo] = useState(true);
  const [recording, setRecording] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const maxStart = Math.max(0, Math.floor((duration || currentSong?.durationSec || 180) - clipSec));

  useEffect(() => {
    let raf = 0;
    const dims = ratio === '9:16' ? [360, 640] : ratio === '1:1' ? [480, 480] : [640, 360];
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = dims[0];
    canvas.height = dims[1];
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lines =
      lyrics?.synced && lyrics.synced.length > 0
        ? lyrics.synced.map((l) => l.text)
        : currentSong
          ? [currentSong.title, currentSong.artistNames, 'AuvaDesk Studio Video Lirik']
          : ['Pilih lagu untuk membuat video lirik'];

    const render = (t: number) => {
      const [w, h] = dims;
      const [c1, c2, ink] = PALETTES[palette] || PALETTES.Sampul;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      if (fx === 'Light leak' || fx === 'Cahaya') {
        const rg = ctx.createRadialGradient(w * (0.3 + 0.4 * Math.sin(t / 1800)), h * 0.25, 10, w * 0.5, h * 0.5, w * 0.75);
        rg.addColorStop(0, 'rgba(116,192,245,0.28)');
        rg.addColorStop(1, 'transparent');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }

      if (fx === 'VHS') {
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
      }

      const idx = Math.floor((t / 2400) % lines.length);
      const activeText = lines[idx] || '';
      const nextText = lines[(idx + 1) % lines.length] || '';

      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      const scale = fx === 'Zoom beat' ? 1 + Math.abs(Math.sin(t / 450)) * 0.06 : 1;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(scale, scale);

      if (fx === 'RGB split') {
        ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,60,90,0.6)';
        ctx.fillText(activeText.slice(0, 32), -2, 0);
        ctx.fillStyle = 'rgba(60,220,255,0.6)';
        ctx.fillText(activeText.slice(0, 32), 2, 0);
      }

      ctx.fillStyle = ink;
      ctx.font = style === 'cinema' ? 'italic 700 22px Georgia, serif' : style === 'typewriter' ? '700 19px Consolas, monospace' : '800 23px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(activeText.slice(0, 32), 0, 0);
      ctx.globalAlpha = 0.45;
      ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(nextText.slice(0, 36), 0, 34);
      ctx.restore();

      if (showLogo) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(currentSong ? `${currentSong.title} · AuvaDesk` : 'AuvaDesk Studio', w / 2, h - 24);
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [currentSong, lyrics, style, palette, fx, ratio, showLogo]);

  const exportWebm = async () => {
    const canvas = canvasRef.current;
    if (!canvas || recording) return;
    setRecording(true);
    try {
      if (includeAudio && currentSong) {
        seekTo(startSec);
        if (!isPlaying) await togglePlay().catch(() => {});
      }
      const videoStream = canvas.captureStream(30);
      const audioStream = includeAudio ? audioDsp.getOutputMediaStream() : null;
      const combinedTracks = [
        ...videoStream.getVideoTracks(),
        ...(audioStream ? audioStream.getAudioTracks() : []),
      ];
      const stream = new MediaStream(combinedTracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => ev.data.size > 0 && chunks.push(ev.data);
      rec.start();
      await new Promise((r) => setTimeout(r, Math.min(8000, clipSec * 250)));
      rec.stop();
      await new Promise((r) => (rec.onstop = r));
      const blob = new Blob(chunks, { type: 'video/webm' });
      const arr = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
      const res = await window.auva.saveExportFile({
        defaultName: `${(currentSong?.title || 'auvadesk-video').replace(/[^\w\s-]/g, '')}.webm`,
        dataBase64: btoa(bin),
        kind: 'webm',
      });
      if (res.ok) showToast(`Video lirik tersimpan${includeAudio ? ' (dengan suara)' : ''}: ${res.path}`);
    } finally {
      setRecording(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 420px) 1fr', gap: 24, alignItems: 'start', maxWidth: 1120, margin: '0 auto' }}>
      <div className="studio-hw-module" style={{ alignItems: 'center', gap: 14 }}>
        <canvas ref={canvasRef} style={{ maxHeight: 500, maxWidth: '100%', borderRadius: 16, border: '1px solid rgba(255,255,255,0.12)' }} />
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              const c = canvasRef.current;
              if (!c) return;
              const res = await window.auva.saveExportFile({
                defaultName: `${(currentSong?.title || 'poster').replace(/[^\w\s-]/g, '')}.png`,
                dataBase64: c.toDataURL('image/png').split(',')[1],
                kind: 'png',
              });
              if (res.ok) showToast('Poster tersimpan.');
            }}
          >
            <IconDownload size={14} /> Simpan PNG
          </button>
          <button type="button" className="btn-primary" style={{ minHeight: 38 }} disabled={recording} onClick={exportWebm}>
            <IconPlay size={14} /> {recording ? 'Merender video...' : 'Ekspor Video (.WebM)'}
          </button>
        </div>
      </div>

      <div className="studio-hw-module" style={{ gap: 18 }}>
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#acb1b8', marginBottom: 8 }}>Gaya lirik (9 gaya)</div>
          <div className="preset-chips">
            {LYRIC_STYLES.map(([id, lbl]) => (
              <button key={id} type="button" className={`preset-chip${style === id ? ' active' : ''}`} onClick={() => setStyle(id)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#acb1b8', marginBottom: 8 }}>Efek video (7 efek)</div>
          <div className="preset-chips">
            {VIDEO_FX.map((f) => (
              <button key={f} type="button" className={`preset-chip${fx === f ? ' active' : ''}`} onClick={() => setFx(f)}>
                {f}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#acb1b8', marginBottom: 8 }}>Palet warna</div>
          <div className="preset-chips">
            {Object.keys(PALETTES).map((p) => (
              <button key={p} type="button" className={`preset-chip${palette === p ? ' active' : ''}`} onClick={() => setPalette(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#acb1b8', marginBottom: 6 }}>Format</div>
            <div className="tab-bar">
              {(['9:16', '1:1', '16:9'] as const).map((r) => (
                <button key={r} type="button" className={`tab-btn${ratio === r ? ' active' : ''}`} onClick={() => setRatio(r)}>
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#acb1b8', marginBottom: 6 }}>Durasi klip</div>
            <div className="tab-bar">
              {([15, 30, 60] as const).map((s) => (
                <button key={s} type="button" className={`tab-btn${clipSec === s ? ' active' : ''}`} onClick={() => setClipSec(s)}>
                  {s} dtk
                </button>
              ))}
            </div>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', marginTop: 18 }}>
            <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />
            Tampilkan judul &amp; logo
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', marginTop: 18 }}>
            <input type="checkbox" checked={includeAudio} onChange={(e) => setIncludeAudio(e.target.checked)} />
            Sertakan suara
          </label>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#acb1b8', marginBottom: 6 }}>
            <span style={{ fontWeight: 700 }}>Mulai klip dari detik</span>
            <span>{Math.floor(startSec / 60)}:{String(startSec % 60).padStart(2, '0')}</span>
          </div>
          <input
            type="range"
            className="seek-range"
            min={0}
            max={Math.max(10, maxStart)}
            value={Math.min(startSec, Math.max(10, maxStart))}
            onChange={(e) => {
              const s = parseInt(e.target.value, 10);
              setStartSec(s);
              if (currentSong) seekTo(s);
            }}
          />
        </div>
      </div>
    </div>
  );
}
