import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '@shared/types';
import { djEngine, trimAudioStreamToWavBase64, type AutoDjTransition, type DjFxId } from '../audio/djEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import { IconDownload, IconNote, IconPause, IconPlay, IconPrev } from '../components/Icons';
import { VideoLyricStudioPanel } from '../components/VideoLyricStudioPanel';

type StudioModeTab = 'single' | 'dual' | 'video' | 'trimmer';

interface FxPadSpec {
  key: string;
  id: DjFxId;
  name: string;
  sub: string;
  color: string;
  fillPct: number;
}

const HARDWARE_FX_PADS: FxPadSpec[] = [
  { key: 'Q', id: 'echo', name: 'Echo', sub: '3/4', color: '#3b95d2', fillPct: 68 },
  { key: 'W', id: 'echo', name: 'Echo out', sub: '1/2', color: '#58b4e8', fillPct: 54 },
  { key: 'E', id: 'reverb', name: 'Reverb', sub: '5 dtk', color: '#60a5fa', fillPct: 62 },
  { key: 'R', id: 'phaser', name: 'Flanger', sub: '4', color: '#c084fc', fillPct: 58 },
  { key: 'T', id: 'phaser', name: 'Phaser', sub: '2', color: '#a78bfa', fillPct: 48 },
  { key: 'Y', id: 'gate', name: 'Stutter', sub: '1/4', color: '#f59e0b', fillPct: 55 },
  { key: 'A', id: 'gate', name: 'Gate', sub: '1/4', color: '#fb923c', fillPct: 60 },
  { key: 'S', id: 'lpf', name: 'Tape stop', sub: '1', color: '#f87171', fillPct: 46 },
  { key: 'D', id: 'hpf', name: 'Reverse', sub: '1', color: '#ef4444', fillPct: 42 },
  { key: 'F', id: 'bass_boost', name: 'Half-time', sub: '4', color: '#fbbf24', fillPct: 50 },
  { key: 'G', id: 'vocal_boost', name: 'Radio', sub: 'Normal', color: '#6ee7b7', fillPct: 52 },
  { key: 'H', id: 'high_boost', name: 'Bitcrush', sub: '11 kHz', color: '#4ade80', fillPct: 64 },
];

export function DjStudioView() {
  const {
    settings,
    currentSong,
    likedSongs,
    allSongs,
    queue,
    isPlaying,
    togglePlay,
    setActiveTab,
    studioInitialTab,
    showToast,
  } = useApp();
  const isId = settings.language === 'id';

  const [modeTab, setModeTab] = useState<StudioModeTab>(studioInitialTab || 'single');
  const [showIntro, setShowIntro] = useState(true);

  const [deckSong, setDeckSong] = useState<Song | null>(currentSong);
  const [deckBSong, setDeckBSong] = useState<Song | null>(null);
  const [deckPlaying, setDeckPlaying] = useState(false);
  const [deckBPlaying, setDeckBPlaying] = useState(false);
  const [deckTime, setDeckTime] = useState(0);
  const [deckDur, setDeckDur] = useState(currentSong?.durationSec || 0);
  const [bpm, setBpm] = useState(120);
  const [loopBeats, setLoopBeats] = useState(4);
  const [loopActive, setLoopActive] = useState(false);
  const [keyLock, setKeyLock] = useState(true);
  const [pitchSemi, setPitchSemi] = useState(0);
  const [tempoRate, setTempoRate] = useState(1.0);
  const [filterKnob, setFilterKnob] = useState(0); // -100 LPF .. 0 .. +100 HPF
  const [highDb, setHighDb] = useState(0);
  const [midDb, setMidDb] = useState(0);
  const [lowDb, setLowDb] = useState(0);
  const [gainDb, setGainDb] = useState(0);
  const [crossfade, setCrossfade] = useState(0.5);
  const [autoTransition, setAutoTransition] = useState<AutoDjTransition>('smooth');

  const [activePads, setActivePads] = useState<Set<string>>(new Set());
  const [fxEvents, setFxEvents] = useState<Array<{ key: string; name: string; color: string; pct: number }>>([]);
  const [undoStack, setUndoStack] = useState<Array<typeof fxEvents>>([]);
  const [redoStack, setRedoStack] = useState<Array<typeof fxEvents>>([]);
  const [recordingMix, setRecordingMix] = useState(false);

  // Trimmer state
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(30);
  const [trimMode, setTrimMode] = useState<'full' | 'vocal' | 'music' | 'mute_middle'>('full');
  const [trimBusy, setTrimBusy] = useState(false);

  const laneWaveRef = useRef<HTMLCanvasElement | null>(null);

  const songPool = useMemo(() => {
    const map = new Map<string, Song>();
    const add = (s: Song | null) => {
      if (s && s.id && !map.has(s.id)) map.set(s.id, s);
    };
    add(currentSong);
    queue.forEach(add);
    likedSongs.forEach(add);
    allSongs.forEach(add);
    return Array.from(map.values()).slice(0, 80);
  }, [currentSong, queue, likedSongs, allSongs]);

  useEffect(() => {
    const t = window.setTimeout(() => setShowIntro(false), 1250);
    return () => window.clearTimeout(t);
  }, []);

  // Load current song onto Deck A automatically when Studio opens
  const loadDeck = async (which: 'A' | 'B', song: Song) => {
    if (which === 'A') setDeckSong(song);
    else setDeckBSong(song);
    try {
      const info = await window.auva.resolveStream(song.id, settings.audioQuality);
      if (info.error || !info.url) return;
      const deck = djEngine.getDeck(which);
      deck.audio.src = info.url;
      deck.audio.load();
      const mood = await window.auva.getSongMood(song.id).catch(() => null);
      if (which === 'A') {
        setDeckDur(info.durationSec ?? song.durationSec ?? 0);
        if (mood?.bpm) setBpm(mood.bpm);
      }
    } catch {}
  };

  useEffect(() => {
    const seed = currentSong || songPool[0];
    if (seed && !djEngine.getDeck('A').audio.src) {
      loadDeck('A', seed);
    }
  }, [currentSong?.id]);

  // Animate DAW Waveform Lane + sync playback time
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const a = djEngine.getDeck('A').audio;
      const b = djEngine.getDeck('B').audio;
      setDeckTime(a.currentTime || 0);
      if (Number.isFinite(a.duration) && a.duration > 0) setDeckDur(a.duration);
      setDeckPlaying(!a.paused);
      setDeckBPlaying(!b.paused);

      const canvas = laneWaveRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const bins = djEngine.getDeckWaveform('A');
          const bars = 96;
          const bw = w / bars;
          const progRatio = deckDur > 0 ? Math.min(1, (a.currentTime || 0) / deckDur) : 0;
          for (let i = 0; i < bars; i++) {
            const amp = !a.paused ? Math.max(0.14, bins[i % bins.length] / 255) : 0.16 + 0.24 * Math.abs(Math.sin(i * 0.42));
            const bh = amp * (h - 16);
            ctx.fillStyle = i / bars <= progRatio ? '#eff1f5' : 'rgba(255,255,255,0.22)';
            ctx.fillRect(i * bw + 1, (h - bh) / 2, Math.max(2, bw - 2), bh);
          }
          // Playhead vertical line
          ctx.fillStyle = '#3b95d2';
          ctx.fillRect(progRatio * w, 0, 2, h);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [deckDur]);

  const syncFxToEngine = (padKeys: Set<string>) => {
    const fxIds = new Set<DjFxId>();
    HARDWARE_FX_PADS.forEach((p) => {
      if (padKeys.has(p.key)) fxIds.add(p.id);
    });
    if (filterKnob > 18) fxIds.add('hpf');
    if (filterKnob < -18) fxIds.add('lpf');
    djEngine.applyFxSet(fxIds);
  };

  const togglePad = (pad: FxPadSpec) => {
    setActivePads((prev) => {
      const next = new Set(prev);
      const turningOn = !next.has(pad.key);
      if (turningOn) next.add(pad.key);
      else next.delete(pad.key);
      syncFxToEngine(next);
      if (turningOn) {
        setUndoStack((u) => [...u.slice(-15), fxEvents]);
        setRedoStack([]);
        const pct = deckDur > 0 ? Math.min(95, (deckTime / deckDur) * 100) : Math.min(90, fxEvents.length * 10 + 8);
        setFxEvents((ev) => [...ev, { key: pad.key, name: pad.name, color: pad.color, pct }]);
      }
      return next;
    });
  };

  // Keyboard shortcuts Q..Y / A..H for 12 hardware FX pads + Ctrl+Z/Y undo/redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length > 0) {
        e.preventDefault();
        const prev = undoStack[undoStack.length - 1];
        setRedoStack((r) => [...r, fxEvents]);
        setFxEvents(prev);
        setUndoStack((u) => u.slice(0, -1));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && redoStack.length > 0) {
        e.preventDefault();
        const next = redoStack[redoStack.length - 1];
        setUndoStack((u) => [...u, fxEvents]);
        setFxEvents(next);
        setRedoStack((r) => r.slice(0, -1));
        return;
      }
      const k = e.key.toUpperCase();
      const pad = HARDWARE_FX_PADS.find((p) => p.key === k);
      if (pad && !e.repeat) togglePad(pad);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack, redoStack, fxEvents, deckTime, deckDur]);

  const togglePlayDeck = async (which: 'A' | 'B') => {
    if (isPlaying) togglePlay().catch(() => {});
    await djEngine.resume();
    const deck = djEngine.getDeck(which);
    if (!deck.audio.src) {
      if (songPool[0]) await loadDeck(which, songPool[0]);
      else return;
    }
    if (deck.audio.paused) await deck.audio.play().catch(() => {});
    else deck.audio.pause();
  };

  const applyTempo = (rate: number) => {
    const r = Math.max(0.5, Math.min(1.8, rate));
    setTempoRate(r);
    const a = djEngine.getDeck('A').audio;
    a.playbackRate = r;
    (a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = keyLock;
  };

  const toggleRecordWav = async () => {
    if (!recordingMix) {
      await djEngine.resume();
      djEngine.startRecording();
      setRecordingMix(true);
      showToast(isId ? 'Merekam sesi Studio...' : 'Recording Studio mix...');
    } else {
      setRecordingMix(false);
      const b64 = djEngine.stopRecordingAndExportWav();
      if (!b64) {
        showToast(isId ? 'Belum ada audio terekam.' : 'No audio captured.');
        return;
      }
      const saved = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-Studio-${Date.now()}.wav`,
        dataBase64: b64,
        kind: 'wav',
      });
      if (saved.ok) showToast(isId ? `Tersimpan: ${saved.path}` : `Saved: ${saved.path}`);
    }
  };

  const handleTrimWav = async () => {
    if (!deckSong) return;
    setTrimBusy(true);
    try {
      const info = await window.auva.resolveStream(deckSong.id, settings.audioQuality);
      if (info.error || !info.url) {
        showToast(info.error || 'Stream tidak tersedia.');
        return;
      }
      const res = await trimAudioStreamToWavBase64({
        url: info.url,
        startSec: trimStart,
        endSec: trimEnd,
        mode: trimMode,
        fadeInSec: 2,
        fadeOutSec: 3,
      });
      if (!res.ok || !res.base64) {
        showToast(res.error || 'Gagal memotong audio.');
        return;
      }
      const saved = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-Clip-${deckSong.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.wav`,
        dataBase64: res.base64,
        kind: 'wav',
      });
      if (saved.ok) showToast(isId ? `Klip .WAV disimpan: ${saved.path}` : `Clip saved: ${saved.path}`);
    } finally {
      setTrimBusy(false);
    }
  };

  const Knob = ({
    label,
    value,
    min,
    max,
    large,
    onChange,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    large?: boolean;
    onChange: (v: number) => void;
  }) => {
    const norm = (value - min) / (max - min);
    const deg = -135 + norm * 270;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className={`rotary-knob${large ? ' large' : ''}`}
          style={{ transform: `rotate(${deg}deg)` }}
          onWheel={(e) => {
            e.preventDefault();
            const step = (max - min) / 20;
            onChange(Math.max(min, Math.min(max, Math.round(value + (e.deltaY < 0 ? step : -step)))));
          }}
          onClick={() => onChange(0)}
          title={`${label}: ${value} (gulir mouse untuk putar, klik untuk reset)`}
          aria-label={label}
        >
          <span className="rotary-knob-pointer" />
        </button>
        <span style={{ fontSize: 11.5, color: '#acb1b8', fontWeight: 600 }}>{label}</span>
      </div>
    );
  };

  return (
    <div className="studio-fullscreen">
      {/* Photorealistic Spinning Vinyl Intro Animation (matches ref_05_dj.png!) */}
      {showIntro && (
        <div className="studio-vinyl-intro" aria-hidden="true">
          <div className="vinyl-disc-giant">
            <svg width="46" height="46" viewBox="0 0 32 32" fill="none">
              <path d="M6 21a10 10 0 1 1 20 0" stroke="#111316" strokeWidth="2.8" strokeLinecap="round" />
              <rect x="10.2" y="15" width="2.6" height="9" rx="1.3" fill="#111316" />
              <rect x="14.7" y="11" width="2.6" height="13" rx="1.3" fill="#111316" />
              <rect x="19.2" y="14" width="2.6" height="10" rx="1.3" fill="#111316" />
            </svg>
            <div style={{ color: '#111316', fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em' }}>
              AuvaDesk Studio
            </div>
          </div>
        </div>
      )}

      {/* TOP HARDWARE STUDIO BAR (matches ref_07_pengaturan.png!) */}
      <header className="studio-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 32, padding: '0 10px', borderRadius: 9 }}
            onClick={() => {
              djEngine.stopAll();
              setActiveTab('home');
            }}
            aria-label="Exit Studio"
          >
            &lsaquo;
          </button>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: 15, letterSpacing: '-0.02em' }}>
            AuvaDesk Studio
          </strong>

          <div style={{ display: 'flex', gap: 4, marginLeft: 6 }}>
            {(
              [
                ['single', isId ? 'Satu lagu' : 'Single track'],
                ['dual', isId ? 'Dua lagu' : 'Dual deck'],
                ['video', isId ? 'Video lirik' : 'Lyric video'],
                ['trimmer', isId ? 'Potong .WAV' : 'Trim .WAV'],
              ] as Array<[StudioModeTab, string]>
            ).map(([t, lbl]) => (
              <button
                key={t}
                type="button"
                className="btn-ghost"
                style={{
                  minHeight: 32,
                  borderRadius: 9,
                  background: modeTab === t ? '#23262b' : 'transparent',
                  color: modeTab === t ? '#ffffff' : '#898f96',
                }}
                onClick={() => setModeTab(t)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Center Beat Indicator + BPM Stepper */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {[0, 1, 2, 3].map((b) => (
              <span
                key={b}
                style={{
                  width: 10,
                  height: 4,
                  borderRadius: 99,
                  background: deckPlaying && Math.floor(deckTime * (bpm / 60)) % 4 === b ? '#ffffff' : 'rgba(255,255,255,0.2)',
                }}
              />
            ))}
          </div>
          <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: '0 9px', borderRadius: 8 }} onClick={() => setBpm((x) => Math.max(60, x - 2))}>
            -
          </button>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 700 }}>{Math.round(bpm * tempoRate)} BPM</span>
          <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: '0 9px', borderRadius: 8 }} onClick={() => setBpm((x) => Math.min(200, x + 2))}>
            +
          </button>
        </div>

        {/* Right: Undo/Redo + Simpan File (.WAV) + Window Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 30, padding: '0 10px', borderRadius: 8 }}
            disabled={undoStack.length === 0}
            onClick={() => {
              const prev = undoStack[undoStack.length - 1];
              setRedoStack((r) => [...r, fxEvents]);
              setFxEvents(prev);
              setUndoStack((u) => u.slice(0, -1));
            }}
            title="Undo (Ctrl+Z)"
          >
            &#8630;
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 30, padding: '0 10px', borderRadius: 8 }}
            disabled={redoStack.length === 0}
            onClick={() => {
              const next = redoStack[redoStack.length - 1];
              setUndoStack((u) => [...u, fxEvents]);
              setFxEvents(next);
              setRedoStack((r) => r.slice(0, -1));
            }}
            title="Redo (Ctrl+Y)"
          >
            &#8631;
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 32, padding: '0 12px', borderRadius: 9 }}
            onClick={toggleRecordWav}
          >
            <IconDownload size={14} /> {recordingMix ? (isId ? 'Stop & Simpan .WAV' : 'Stop & Save') : isId ? 'Simpan file' : 'Save file'}
          </button>
          <div className="window-controls">
            <button type="button" className="win-btn" onClick={() => window.auva?.windowControl('minimize')}>&minus;</button>
            <button type="button" className="win-btn" onClick={() => window.auva?.windowControl('maximize')}>&#9633;</button>
            <button type="button" className="win-btn close" onClick={() => window.auva?.windowControl('close')}>&times;</button>
          </div>
        </div>
      </header>

      {/* TAB 1: SATU LAGU HARDWARE TURNTABLE + DAW TIMELINE + 12-PAD FX + KNOBS */}
      {modeTab === 'single' && (
        <>
          {/* Track Strip */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {deckSong?.thumbnailUrl ? (
                <img src={deckSong.thumbnailUrl} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover' }} />
              ) : (
                <div style={{ width: 38, height: 38, borderRadius: 8, background: '#1e2024', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <IconNote size={18} />
                </div>
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{deckSong?.title || 'Pilih lagu untuk Studio'}</div>
                <div style={{ fontSize: 12, color: '#898f96' }}>
                  {deckSong?.artistNames || 'AuvaDesk'} · {formatTime(deckTime)} / {formatTime(deckDur)}
                </div>
              </div>
            </div>
            <select
              className="select-input"
              style={{ maxWidth: 320, borderRadius: 10 }}
              value={deckSong?.id || ''}
              onChange={(e) => {
                const found = songPool.find((s) => s.id === e.target.value);
                if (found) loadDeck('A', found);
              }}
            >
              {songPool.map((s) => (
                <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>
              ))}
            </select>
          </div>

          {/* 3-LANE DAW TIMELINE (Lagu / Filter / Efek) */}
          <div className="studio-daw-lanes">
            <div className="studio-lane">
              <div className="studio-lane-label">Lagu</div>
              <div style={{ position: 'relative', padding: '8px 14px' }}>
                <canvas
                  ref={laneWaveRef}
                  width={1200}
                  height={110}
                  style={{ width: '100%', height: '100%', cursor: 'pointer' }}
                  onClick={(e) => {
                    if (!deckDur) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    djEngine.getDeck('A').audio.currentTime = ((e.clientX - rect.left) / rect.width) * deckDur;
                  }}
                />
              </div>
            </div>
            <div className="studio-lane">
              <div className="studio-lane-label">
                <div>Filter</div>
                <div style={{ fontSize: 10.5, color: '#6f7580', marginTop: 4 }}>High pass</div>
                <div style={{ fontSize: 10.5, color: '#6f7580', marginTop: 8 }}>Low pass</div>
              </div>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', padding: '0 14px' }}>
                <div style={{ width: '100%', height: 2, background: filterKnob !== 0 ? '#3b95d2' : 'rgba(255,255,255,0.08)' }} />
              </div>
            </div>
            <div className="studio-lane">
              <div className="studio-lane-label">Efek</div>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, padding: '0 14px', overflow: 'hidden' }}>
                {fxEvents.slice(-14).map((ev, i) => (
                  <span
                    key={i}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 7,
                      fontSize: 11.5,
                      fontWeight: 700,
                      background: `${ev.color}30`,
                      border: `1px solid ${ev.color}`,
                      color: '#ffffff',
                    }}
                  >
                    {ev.key}: {ev.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 3 HARDWARE MODULES ALONG BOTTOM (Turntable | 12-Pad FX Matrix | Rotary Knobs + Tempo Fader) */}
          <div className="studio-hardware-deck">
            {/* LEFT MODULE: Realistic Spinning Vinyl Turntable Platter */}
            <div className="studio-hw-module" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', width: 92 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 34,
                      borderRadius: 10,
                      background: loopActive ? '#ffffff' : '#23262b',
                      color: loopActive ? '#111316' : '#eff1f5',
                    }}
                    onClick={() => setLoopActive((l) => !l)}
                  >
                    Loop {loopBeats}
                  </button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: 0, borderRadius: 8 }} onClick={() => setLoopBeats((b) => Math.max(1, b / 2))}>-</button>
                    <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: 0, borderRadius: 8 }} onClick={() => setLoopBeats((b) => Math.min(16, b * 2))}>+</button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="circle-glass-btn"
                    style={{ width: 46, height: 46, background: '#131416', borderColor: 'rgba(255,255,255,0.16)' }}
                    onClick={() => { djEngine.getDeck('A').audio.currentTime = 0; }}
                    title="Rewind"
                  >
                    <IconPrev size={18} />
                  </button>
                  <button
                    type="button"
                    className="circle-glass-btn"
                    style={{
                      width: 60,
                      height: 60,
                      background: deckPlaying ? '#ffffff' : '#131416',
                      color: deckPlaying ? '#111316' : '#ffffff',
                      borderColor: 'rgba(255,255,255,0.2)',
                    }}
                    onClick={() => togglePlayDeck('A')}
                    aria-label={deckPlaying ? 'Pause Deck' : 'Play Deck'}
                  >
                    {deckPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
                  </button>
                </div>
              </div>

              <div className={`vinyl-platter${deckPlaying ? ' spinning' : ''}`}>
                <div style={{ width: 82, height: 82, borderRadius: '50%', overflow: 'hidden', border: '3px solid #121316', background: '#23262b' }}>
                  {deckSong?.thumbnailUrl && <img src={deckSong.thumbnailUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </div>
              </div>
            </div>

            {/* CENTER MODULE: 12-PAD 2x6 KEYBOARD FX MATRIX (Q..Y / A..H) */}
            <div className="studio-hw-module" style={{ gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <strong style={{ fontSize: 15 }}>Efek</strong>
                  <span style={{ fontSize: 12, color: '#898f96' }}>
                    {isId ? 'Klik atau tekan Q-Y / A-H untuk memakai efek' : 'Click or press Q-Y / A-H for live FX'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 32, padding: '0 12px', borderRadius: 10 }}
                    onClick={() => setModeTab('dual')}
                  >
                    Auto DJ
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 32,
                      padding: '0 12px',
                      borderRadius: 10,
                      background: recordingMix ? '#fa5441' : undefined,
                      color: recordingMix ? '#ffffff' : undefined,
                    }}
                    onClick={toggleRecordWav}
                  >
                    ● {recordingMix ? 'Stop' : isId ? 'Rekam' : 'Rec'}
                  </button>
                </div>
              </div>

              <div className="studio-fx-matrix">
                {HARDWARE_FX_PADS.map((pad) => {
                  const on = activePads.has(pad.key);
                  return (
                    <button
                      key={pad.key}
                      type="button"
                      className={`studio-fx-pad dj-pad-btn${on ? ' active' : ''}`}
                      style={{ '--pad-color': pad.color } as React.CSSProperties}
                      onClick={() => togglePad(pad)}
                    >
                      <span className="studio-fx-key">{pad.key}</span>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13, color: '#ffffff' }}>{pad.name}</div>
                        <div style={{ fontSize: 11.5, color: '#898f96' }}>{pad.sub}</div>
                        <div className="studio-fx-meter">
                          <div className="studio-fx-meter-fill" style={{ width: `${on ? 100 : pad.fillPct}%` }} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIGHT MODULE: Brushed-Metal Rotary Knobs (Filter, High, Mid, Low, Gain) + Key Lock + Tempo Fader */}
            <div className="studio-hw-module" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Knob
                label="Filter"
                value={filterKnob}
                min={-100}
                max={100}
                large
                onChange={(v) => {
                  setFilterKnob(v);
                  syncFxToEngine(activePads);
                }}
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <Knob label="High" value={highDb} min={-12} max={12} onChange={(v) => { setHighDb(v); djEngine.setDeckEq('A', 'high', v); }} />
                <Knob label="Mid" value={midDb} min={-12} max={12} onChange={(v) => { setMidDb(v); djEngine.setDeckEq('A', 'mid', v); }} />
                <Knob label="Low" value={lowDb} min={-12} max={12} onChange={(v) => { setLowDb(v); djEngine.setDeckEq('A', 'low', v); }} />
                <Knob label="Gain" value={gainDb} min={-12} max={12} onChange={setGainDb} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', height: '100%', width: 76 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{
                    minHeight: 30,
                    padding: '0 8px',
                    fontSize: 11.5,
                    borderRadius: 9,
                    background: keyLock ? '#ffffff' : '#23262b',
                    color: keyLock ? '#111316' : '#eff1f5',
                  }}
                  onClick={() => setKeyLock((k) => !k)}
                >
                  Key lock
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" className="btn-secondary" style={{ minHeight: 24, padding: '0 6px', borderRadius: 6 }} onClick={() => setPitchSemi((p) => Math.max(-6, p - 1))}>-</button>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700 }}>{pitchSemi}</span>
                  <button type="button" className="btn-secondary" style={{ minHeight: 24, padding: '0 6px', borderRadius: 6 }} onClick={() => setPitchSemi((p) => Math.min(6, p + 1))}>+</button>
                </div>
                <input
                  type="range"
                  className="eq-vertical"
                  style={{ height: 118 }}
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  value={tempoRate}
                  onChange={(e) => applyTempo(parseFloat(e.target.value))}
                  aria-label="Tempo Fader"
                />
                <span style={{ fontSize: 11, color: '#acb1b8' }}>Tempo</span>
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: DUA LAGU (DUAL DECK CROSSFADER + AUTO DJ 7 TRANSITIONS) */}
      {modeTab === 'dual' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'grid', gridTemplateColumns: '1fr 240px 1fr', gap: 18, alignItems: 'start' }}>
          <div className="studio-hw-module" style={{ gap: 14 }}>
            <strong style={{ color: '#fa5441' }}>DECK A</strong>
            <select className="select-input" value={deckSong?.id || ''} onChange={(e) => { const s = songPool.find((x) => x.id === e.target.value); if (s) loadDeck('A', s); }}>
              {songPool.map((s) => <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>)}
            </select>
            <button type="button" className="btn-primary" onClick={() => togglePlayDeck('A')}>
              {deckPlaying ? 'Pause Deck A' : 'Play Deck A'}
            </button>
          </div>

          <div className="studio-hw-module" style={{ gap: 14, alignItems: 'stretch' }}>
            <strong style={{ textAlign: 'center', color: '#74c0f5' }}>AUTO DJ · CROSSFADER</strong>
            <select className="select-input" value={autoTransition} onChange={(e) => setAutoTransition(e.target.value as AutoDjTransition)}>
              <option value="auto">Otomatis</option>
              <option value="smooth">Halus</option>
              <option value="sweep">Sapu</option>
              <option value="echo">Echo</option>
              <option value="roll">Gulung</option>
              <option value="brake">Rem</option>
              <option value="cut">Potong</option>
            </select>
            <input
              type="range"
              className="seek-range"
              min={0}
              max={1}
              step={0.01}
              value={crossfade}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setCrossfade(v);
                djEngine.setCrossfader(v);
              }}
            />
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const target = crossfade < 0.5 ? 1 : 0;
                setCrossfade(target);
                djEngine.setCrossfader(target);
                showToast(`Transisi Auto DJ (${autoTransition}) ke Deck ${target === 1 ? 'B' : 'A'}.`);
              }}
            >
              Jalankan Auto DJ
            </button>
          </div>

          <div className="studio-hw-module" style={{ gap: 14 }}>
            <strong style={{ color: '#3b95d2' }}>DECK B</strong>
            <select className="select-input" value={deckBSong?.id || ''} onChange={(e) => { const s = songPool.find((x) => x.id === e.target.value); if (s) loadDeck('B', s); }}>
              <option value="">-- Pilih lagu Deck B --</option>
              {songPool.map((s) => <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>)}
            </select>
            <button type="button" className="btn-primary" onClick={() => togglePlayDeck('B')}>
              {deckBPlaying ? 'Pause Deck B' : 'Play Deck B'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: VIDEO LIRIK */}
      {modeTab === 'video' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 36px' }}>
          <VideoLyricStudioPanel />
        </div>
      )}

      {/* TAB 4: POTONG AUDIO (.WAV 16-BIT PCM) */}
      {modeTab === 'trimmer' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 32, maxWidth: 720, margin: '0 auto', width: '100%' }}>
          <div className="studio-hw-module" style={{ gap: 16 }}>
            <h2 className="section-title">{isId ? 'Pemotong Audio (.WAV 16-bit PCM)' : 'Audio Clip Trimmer (.WAV)'}</h2>
            <select className="select-input" value={deckSong?.id || ''} onChange={(e) => { const s = songPool.find((x) => x.id === e.target.value); if (s) loadDeck('A', s); }}>
              {songPool.map((s) => <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>)}
            </select>
            <div className="form-row">
              <label style={{ flex: 1 }}>Mulai (detik)<input type="number" className="text-input" style={{ width: '100%', marginTop: 4 }} value={trimStart} onChange={(e) => setTrimStart(Math.max(0, parseInt(e.target.value, 10) || 0))} /></label>
              <label style={{ flex: 1 }}>Selesai (detik)<input type="number" className="text-input" style={{ width: '100%', marginTop: 4 }} value={trimEnd} onChange={(e) => setTrimEnd(Math.max(trimStart + 1, parseInt(e.target.value, 10) || 30))} /></label>
            </div>
            <div className="preset-chips">
              {(['full', 'vocal', 'music', 'mute_middle'] as const).map((m) => (
                <button key={m} type="button" className={`preset-chip${trimMode === m ? ' active' : ''}`} onClick={() => setTrimMode(m)}>
                  {m === 'full' ? 'Utuh' : m === 'vocal' ? 'Vokal' : m === 'music' ? 'Musik saja' : 'Bisu tengah'}
                </button>
              ))}
            </div>
            <button type="button" className="btn-primary" disabled={trimBusy || !deckSong} onClick={handleTrimWav}>
              {trimBusy ? 'Mengodekan .WAV...' : 'Ekspor Potongan (.WAV)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
