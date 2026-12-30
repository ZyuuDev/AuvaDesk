import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '@shared/types';
import {
  djEngine,
  trimAudioStreamToWavBase64,
  type AutoDjTransition,
  type DjFxId,
  type SamplerPadId,
} from '../audio/djEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import { IconDownload, IconNote, IconPause, IconPlay, IconPrev, IconTrash } from '../components/Icons';
import { StudioKnobCanvas, StudioTurntableCanvas } from '../components/CanvasVisuals';
import { VideoLyricStudioPanel } from '../components/VideoLyricStudioPanel';

type StudioModeTab = 'single' | 'dual' | 'saved' | 'video' | 'trimmer';

interface FxPadSpec {
  key: string;
  id: DjFxId;
  name: string;
  sub: string;
  color: string;
  fillPct: number;
}

interface SavedMixItem {
  id: string;
  name: string;
  createdAt: number;
  durationLabel: string;
  dataBase64: string;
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

const SAMPLER_PADS: Array<{ id: SamplerPadId; label: string; color: string }> = [
  { id: 'airhorn', label: 'Airhorn', color: '#ef4444' },
  { id: 'siren', label: 'Sirene', color: '#f97316' },
  { id: 'riser', label: 'Riser', color: '#eab308' },
  { id: 'impact', label: 'Impact', color: '#ec4899' },
  { id: 'kick', label: 'Kick', color: '#3b95d2' },
  { id: 'snare', label: 'Snare', color: '#60a5fa' },
  { id: 'clap', label: 'Clap', color: '#a78bfa' },
  { id: 'hihat', label: 'Hi-hat', color: '#4ade80' },
  { id: 'rim', label: 'Rim', color: '#fbbf24' },
  { id: 'laser', label: 'Laser', color: '#22d3ee' },
];

const SAVED_MIX_STORAGE_KEY = 'auvadesk_saved_mixes_meta_v1';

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
  const [bpmB, setBpmB] = useState(124);
  const [loopBeats, setLoopBeats] = useState(4);
  const [loopActive, setLoopActive] = useState(false);
  const [slipRollOn, setSlipRollOn] = useState(false);
  const [hotCuesA, setHotCuesA] = useState<Array<number | null>>([null, null, null, null]);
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
  const [automixEnabled, setAutomixEnabled] = useState(false);
  const [automixCursor, setAutomixCursor] = useState(0);
  const [transitionBusy, setTransitionBusy] = useState(false);

  // Interactive filter automation curve (16 control points across track, -1=LPF .. +1=HPF)
  const [filterCurve, setFilterCurve] = useState<number[]>(() => Array(16).fill(0));
  const filterDrawingRef = useRef(false);

  const [activePads, setActivePads] = useState<Set<string>>(new Set());
  const [fxEvents, setFxEvents] = useState<Array<{ key: string; name: string; color: string; pct: number }>>([]);
  const [undoStack, setUndoStack] = useState<Array<typeof fxEvents>>([]);
  const [redoStack, setRedoStack] = useState<Array<typeof fxEvents>>([]);
  const [recordingMix, setRecordingMix] = useState(false);
  const [recStartedAt, setRecStartedAt] = useState(0);

  // Saved mixes (Mix tersimpan)
  const [savedMixes, setSavedMixes] = useState<SavedMixItem[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_MIX_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [playingMixId, setPlayingMixId] = useState<string | null>(null);
  const mixAudioRef = useRef<HTMLAudioElement | null>(null);

  // Trimmer state
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(30);
  const [trimMode, setTrimMode] = useState<'full' | 'vocal' | 'music' | 'mute_middle'>('full');
  const [trimBusy, setTrimBusy] = useState(false);

  const laneWaveRef = useRef<HTMLCanvasElement | null>(null);
  const filterCurveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dualWaveRef = useRef<HTMLCanvasElement | null>(null);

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
    const t = window.setTimeout(() => setShowIntro(false), 900);
    return () => window.clearTimeout(t);
  }, []);

  const persistMixMeta = (list: SavedMixItem[]) => {
    setSavedMixes(list);
    try {
      // Persist metadata + small clips safely without exceeding quota
      const safe = list.slice(0, 8).map((m) => (m.dataBase64.length > 2_000_000 ? { ...m, dataBase64: '' } : m));
      localStorage.setItem(SAVED_MIX_STORAGE_KEY, JSON.stringify(safe));
    } catch {}
  };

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
      } else if (mood?.bpm) {
        setBpmB(mood.bpm);
      }
    } catch {}
  };

  useEffect(() => {
    const seed = currentSong || songPool[0];
    if (seed && !djEngine.getDeck('A').audio.src) {
      loadDeck('A', seed);
    }
    const seedB = songPool.find((s) => s.id !== seed?.id);
    if (seedB && !djEngine.getDeck('B').audio.src) {
      loadDeck('B', seedB);
    }
  }, [currentSong?.id]);

  // Animate DAW Waveform Lane + Filter Curve Lane + Dual Deck Waveform + Automix Queue watcher
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const a = djEngine.getDeck('A').audio;
      const b = djEngine.getDeck('B').audio;
      const curA = a.currentTime || 0;
      setDeckTime(curA);
      if (Number.isFinite(a.duration) && a.duration > 0) setDeckDur(a.duration);
      setDeckPlaying(!a.paused);
      setDeckBPlaying(!b.paused);

      // Apply filter curve automation during Deck A playback
      if (!a.paused && deckDur > 0 && filterCurve.some((v) => Math.abs(v) > 0.08)) {
        const idx = Math.min(filterCurve.length - 1, Math.floor((curA / deckDur) * filterCurve.length));
        djEngine.setFilterCurveValue(filterCurve[idx]);
      }

      // Auto-trigger Automix Queue transition when active deck has <= 7s left
      if (automixEnabled && !transitionBusy) {
        const activeIsA = crossfade <= 0.5;
        const activeEl = activeIsA ? a : b;
        if (!activeEl.paused && Number.isFinite(activeEl.duration) && activeEl.duration > 15) {
          const remain = activeEl.duration - activeEl.currentTime;
          if (remain <= 6.5 && remain > 0.5) {
            triggerAutoTransitionNow();
          }
        }
      }

      // Single-deck DAW waveform canvas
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
          const progRatio = deckDur > 0 ? Math.min(1, curA / deckDur) : 0;
          for (let i = 0; i < bars; i++) {
            const amp = !a.paused ? Math.max(0.14, bins[i % bins.length] / 255) : 0.16 + 0.24 * Math.abs(Math.sin(i * 0.42));
            const bh = amp * (h - 16);
            ctx.fillStyle = i / bars <= progRatio ? '#eff1f5' : 'rgba(255,255,255,0.22)';
            ctx.fillRect(i * bw + 1, (h - bh) / 2, Math.max(2, bw - 2), bh);
          }
          // Hot Cue markers on waveform
          hotCuesA.forEach((cue, ci) => {
            if (cue != null && deckDur > 0) {
              const cx = (cue / deckDur) * w;
              ctx.fillStyle = ['#ef4444', '#f59e0b', '#22c55e', '#3b95d2'][ci];
              ctx.fillRect(cx, 0, 2.5, h);
            }
          });
          ctx.fillStyle = '#3b95d2';
          ctx.fillRect(progRatio * w, 0, 2, h);
        }
      }

      // Filter automation curve canvas (Lane 2)
      const fCanvas = filterCurveCanvasRef.current;
      if (fCanvas) {
        const fctx = fCanvas.getContext('2d');
        if (fctx) {
          const w = fCanvas.width;
          const h = fCanvas.height;
          fctx.clearRect(0, 0, w, h);
          fctx.strokeStyle = 'rgba(255,255,255,0.12)';
          fctx.beginPath();
          fctx.moveTo(0, h / 2);
          fctx.lineTo(w, h / 2);
          fctx.stroke();

          fctx.strokeStyle = '#3b95d2';
          fctx.lineWidth = 2.5;
          fctx.beginPath();
          filterCurve.forEach((val, idx) => {
            const px = (idx / (filterCurve.length - 1)) * w;
            const py = h * 0.5 - val * (h * 0.42);
            if (idx === 0) fctx.moveTo(px, py);
            else fctx.lineTo(px, py);
          });
          fctx.stroke();

          filterCurve.forEach((val, idx) => {
            const px = (idx / (filterCurve.length - 1)) * w;
            const py = h * 0.5 - val * (h * 0.42);
            fctx.fillStyle = Math.abs(val) > 0.08 ? '#74c0f5' : 'rgba(255,255,255,0.35)';
            fctx.beginPath();
            fctx.arc(px, py, 4, 0, Math.PI * 2);
            fctx.fill();
          });
        }
      }

      // Dual-deck stacked waveform (Deck A coral top, Deck B blue bottom)
      const dCanvas = dualWaveRef.current;
      if (dCanvas) {
        const dctx = dCanvas.getContext('2d');
        if (dctx) {
          const w = dCanvas.width;
          const h = dCanvas.height;
          dctx.clearRect(0, 0, w, h);
          const binsA = djEngine.getDeckWaveform('A');
          const binsB = djEngine.getDeckWaveform('B');
          const bars = 64;
          const bw = w / bars;
          for (let i = 0; i < bars; i++) {
            const aAmp = !a.paused ? Math.max(0.12, binsA[i] / 255) : 0.14 + 0.14 * Math.abs(Math.sin(i * 0.35));
            const bAmp = !b.paused ? Math.max(0.12, binsB[i] / 255) : 0.14 + 0.14 * Math.abs(Math.cos(i * 0.41));
            const ah = aAmp * (h * 0.44);
            const bh = bAmp * (h * 0.44);
            dctx.fillStyle = 'rgba(250, 84, 65, 0.85)';
            dctx.fillRect(i * bw + 1, h * 0.48 - ah, Math.max(2, bw - 2), ah);
            dctx.fillStyle = 'rgba(59, 149, 210, 0.85)';
            dctx.fillRect(i * bw + 1, h * 0.52, Math.max(2, bw - 2), bh);
          }
          dctx.fillStyle = 'rgba(255,255,255,0.2)';
          dctx.fillRect(0, h * 0.5, w, 1);
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [deckDur, filterCurve, hotCuesA, automixEnabled, transitionBusy, crossfade]);

  const updateFilterCurveAtPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const idx = Math.min(filterCurve.length - 1, Math.round(rx * (filterCurve.length - 1)));
    const val = Number(((0.5 - ry) * 2).toFixed(2));
    setFilterCurve((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
    djEngine.setFilterCurveValue(val);
  };

  const syncFxToEngine = (padKeys: Set<string>, fVal = filterKnob) => {
    const fxIds = new Set<DjFxId>();
    HARDWARE_FX_PADS.forEach((p) => {
      if (padKeys.has(p.key)) fxIds.add(p.id);
    });
    if (fVal > 18) fxIds.add('hpf');
    if (fVal < -18) fxIds.add('lpf');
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

  const triggerAutoTransitionNow = () => {
    if (transitionBusy) return;
    const from: 'A' | 'B' = crossfade <= 0.5 ? 'A' : 'B';
    const to: 'A' | 'B' = from === 'A' ? 'B' : 'A';
    setTransitionBusy(true);
    djEngine.runAutoTransition(
      from,
      to,
      autoTransition,
      4200,
      (val) => setCrossfade(val),
      () => {
        setTransitionBusy(false);
        if (automixEnabled && songPool.length > 2) {
          const nextIdx = (automixCursor + 1) % songPool.length;
          setAutomixCursor(nextIdx);
          loadDeck(from, songPool[nextIdx]);
        }
      },
    );
    showToast(`Transisi Auto DJ (${autoTransition}) ke Deck ${to}.`);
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
      setRecStartedAt(Date.now());
      showToast(isId ? 'Merekam sesi Studio...' : 'Recording Studio mix...');
    } else {
      setRecordingMix(false);
      const b64 = djEngine.stopRecordingAndExportWav();
      if (!b64) {
        showToast(isId ? 'Belum ada audio terekam.' : 'No audio captured.');
        return;
      }
      const durSec = Math.max(1, Math.round((Date.now() - recStartedAt) / 1000));
      const mixItem: SavedMixItem = {
        id: `mix_${Date.now()}`,
        name: `Mix ${deckSong?.title?.slice(0, 20) || 'Studio'} ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
        createdAt: Date.now(),
        durationLabel: formatTime(durSec),
        dataBase64: b64,
      };
      persistMixMeta([mixItem, ...savedMixes]);

      const saved = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-Studio-${Date.now()}.wav`,
        dataBase64: b64,
        kind: 'wav',
      });
      if (saved.ok) showToast(isId ? `Mix tersimpan: ${saved.path}` : `Mix saved: ${saved.path}`);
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

  return (
    <div className="studio-fullscreen">
      {/* Procedural Spinning Vinyl Intro (pure Canvas platter, ZERO SVG!) */}
      {showIntro && (
        <div className="studio-vinyl-intro" aria-hidden="true">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
            <StudioTurntableCanvas playing rate={1.3} deckLabel="A" size={240} coverUrl={deckSong?.thumbnailUrl} />
            <div style={{ color: '#ffffff', fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em' }}>
              AuvaDesk Studio
            </div>
          </div>
        </div>
      )}

      {/* TOP HARDWARE STUDIO BAR */}
      <header className="studio-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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

          <div style={{ display: 'flex', gap: 4, marginLeft: 4 }}>
            {(
              [
                ['single', isId ? 'Satu lagu' : 'Single track'],
                ['dual', isId ? 'Dua lagu' : 'Dual deck'],
                ['saved', isId ? `Mix tersimpan (${savedMixes.length})` : `Saved mixes (${savedMixes.length})`],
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

      {/* TAB 1: SATU LAGU HARDWARE TURNTABLE + INTERACTIVE DAW LANES + 12-PAD FX + SAMPLER + KNOBS */}
      {modeTab === 'single' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', gap: 14, flexWrap: 'wrap' }}>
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

            {/* Hot Cues 1-4 + Slip Roll */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {[0, 1, 2, 3].map((slot) => {
                const cueTime = hotCuesA[slot];
                const col = ['#ef4444', '#f59e0b', '#22c55e', '#3b95d2'][slot];
                return (
                  <button
                    key={slot}
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 28,
                      padding: '0 9px',
                      fontSize: 11.5,
                      borderRadius: 8,
                      borderColor: cueTime != null ? col : undefined,
                      background: cueTime != null ? `${col}30` : undefined,
                    }}
                    onClick={() => {
                      if (cueTime == null) {
                        djEngine.setHotCue('A', slot);
                        setHotCuesA(djEngine.getHotCues('A'));
                        showToast(`Hot Cue ${slot + 1} diset di ${formatTime(deckTime)}`);
                      } else {
                        djEngine.jumpHotCue('A', slot);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      djEngine.clearHotCue('A', slot);
                      setHotCuesA(djEngine.getHotCues('A'));
                    }}
                    title="Klik: set/lompat Hot Cue · Klik kanan: hapus"
                  >
                    Cue {slot + 1}{cueTime != null ? ` · ${formatTime(cueTime)}` : ''}
                  </button>
                );
              })}

              <button
                type="button"
                className="btn-secondary"
                style={{
                  minHeight: 28,
                  padding: '0 10px',
                  fontSize: 11.5,
                  borderRadius: 8,
                  background: slipRollOn ? '#fa5441' : undefined,
                  color: slipRollOn ? '#ffffff' : undefined,
                }}
                onPointerDown={() => {
                  setSlipRollOn(true);
                  djEngine.triggerSlipRoll('A', bpm, 0.5, true);
                }}
                onPointerUp={() => {
                  setSlipRollOn(false);
                  djEngine.triggerSlipRoll('A', bpm, 0.5, false);
                }}
                onPointerLeave={() => {
                  if (slipRollOn) {
                    setSlipRollOn(false);
                    djEngine.triggerSlipRoll('A', bpm, 0.5, false);
                  }
                }}
              >
                Slip Roll
              </button>
            </div>

            <select
              className="select-input"
              style={{ maxWidth: 280, borderRadius: 10 }}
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

          {/* 3-LANE DAW TIMELINE (Lagu / Interactive Filter Curve / Efek) */}
          <div className="studio-daw-lanes">
            <div className="studio-lane">
              <div className="studio-lane-label">Lagu</div>
              <div style={{ position: 'relative', padding: '6px 14px' }}>
                <canvas
                  ref={laneWaveRef}
                  width={1200}
                  height={96}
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
                <div style={{ fontSize: 10.5, color: '#6f7580', marginTop: 2 }}>High pass ↑</div>
                <div style={{ fontSize: 10.5, color: '#6f7580', marginTop: 4 }}>Low pass ↓</div>
                <button
                  type="button"
                  style={{ fontSize: 10, color: '#74c0f5', marginTop: 4, textAlign: 'left' }}
                  onClick={() => {
                    setFilterCurve(Array(16).fill(0));
                    djEngine.setFilterCurveValue(0);
                  }}
                >
                  Reset kurva
                </button>
              </div>
              <div style={{ position: 'relative', padding: '4px 14px' }}>
                <canvas
                  ref={filterCurveCanvasRef}
                  width={1200}
                  height={72}
                  style={{ width: '100%', height: '100%', cursor: 'crosshair', touchAction: 'none' }}
                  onPointerDown={(e) => {
                    filterDrawingRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateFilterCurveAtPointer(e);
                  }}
                  onPointerMove={(e) => {
                    if (filterDrawingRef.current) updateFilterCurveAtPointer(e);
                  }}
                  onPointerUp={() => { filterDrawingRef.current = false; }}
                  onPointerCancel={() => { filterDrawingRef.current = false; }}
                  title="Tarik mouse untuk menggambar kurva High pass / Low pass"
                />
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

          {/* 3 HARDWARE MODULES ALONG BOTTOM (Canvas Turntable | 12-Pad FX + 10-Sound Sampler | Canvas Rotary Knobs) */}
          <div className="studio-hardware-deck">
            {/* LEFT MODULE: Procedural Canvas Turntable Platter + Tonearm (a/y1) */}
            <div className="studio-hw-module" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', width: 88 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 32,
                      borderRadius: 10,
                      background: loopActive ? '#ffffff' : '#23262b',
                      color: loopActive ? '#111316' : '#eff1f5',
                    }}
                    onClick={() => setLoopActive((l) => !l)}
                  >
                    Loop {loopBeats}
                  </button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: 0, borderRadius: 8 }} onClick={() => setLoopBeats((b) => Math.max(1, b / 2))}>-</button>
                    <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: 0, borderRadius: 8 }} onClick={() => setLoopBeats((b) => Math.min(16, b * 2))}>+</button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className="circle-glass-btn"
                    style={{ width: 42, height: 42, background: '#131416', borderColor: 'rgba(255,255,255,0.16)' }}
                    onClick={() => { djEngine.getDeck('A').audio.currentTime = 0; }}
                    title="Rewind"
                  >
                    <IconPrev size={16} />
                  </button>
                  <button
                    type="button"
                    className="circle-glass-btn"
                    style={{
                      width: 56,
                      height: 56,
                      background: deckPlaying ? '#ffffff' : '#131416',
                      color: deckPlaying ? '#111316' : '#ffffff',
                      borderColor: 'rgba(255,255,255,0.2)',
                    }}
                    onClick={() => togglePlayDeck('A')}
                    aria-label={deckPlaying ? 'Pause Deck' : 'Play Deck'}
                  >
                    {deckPlaying ? <IconPause size={21} /> : <IconPlay size={21} />}
                  </button>
                </div>
              </div>

              <StudioTurntableCanvas
                playing={deckPlaying}
                rate={tempoRate}
                coverUrl={deckSong?.thumbnailUrl}
                deckLabel="A"
                accentColor="#fa5441"
                size={196}
                onJog={(deltaSec) => {
                  const a = djEngine.getDeck('A').audio;
                  a.currentTime = Math.max(0, Math.min(deckDur || 999, (a.currentTime || 0) + deltaSec));
                }}
              />
            </div>

            {/* CENTER MODULE: 12-PAD FX MATRIX + 10-SOUND LIVE SAMPLER */}
            <div className="studio-hw-module" style={{ gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <strong style={{ fontSize: 15 }}>Efek &amp; Sampler</strong>
                  <span style={{ fontSize: 12, color: '#898f96' }}>
                    {isId ? 'Q-Y / A-H untuk FX live' : 'Q-Y / A-H for live FX'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: '0 10px', borderRadius: 9, fontSize: 12 }} onClick={() => setModeTab('dual')}>
                    Automix
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 30,
                      padding: '0 10px',
                      borderRadius: 9,
                      fontSize: 12,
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
                        <div style={{ fontWeight: 700, fontSize: 12.5, color: '#ffffff' }}>{pad.name}</div>
                        <div style={{ fontSize: 11, color: '#898f96' }}>{pad.sub}</div>
                        <div className="studio-fx-meter">
                          <div className="studio-fx-meter-fill" style={{ width: `${on ? 100 : pad.fillPct}%` }} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 10-Sound Live Web Audio Synth Sampler Strip */}
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {SAMPLER_PADS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className="btn-secondary"
                    style={{
                      minHeight: 26,
                      padding: '0 9px',
                      fontSize: 11,
                      borderRadius: 7,
                      borderColor: `${sp.color}66`,
                    }}
                    onClick={() => djEngine.triggerSample(sp.id)}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* RIGHT MODULE: Procedural 22-flute Canvas Rotary Knobs (a/y1) + Key Lock + Tempo */}
            <div className="studio-hw-module" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <StudioKnobCanvas
                label="Filter"
                value={filterKnob}
                min={-100}
                max={100}
                defaultValue={0}
                accent="#3b95d2"
                size={84}
                onChange={(v) => {
                  setFilterKnob(v);
                  djEngine.setFilterCurveValue(v / 100);
                }}
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <StudioKnobCanvas label="High" value={highDb} min={-12} max={12} accent="#eff1f5" size={50} onChange={(v) => { setHighDb(v); djEngine.setDeckEq('A', 'high', v); }} />
                <StudioKnobCanvas label="Mid" value={midDb} min={-12} max={12} accent="#eff1f5" size={50} onChange={(v) => { setMidDb(v); djEngine.setDeckEq('A', 'mid', v); }} />
                <StudioKnobCanvas label="Low" value={lowDb} min={-12} max={12} accent="#fa5441" size={50} onChange={(v) => { setLowDb(v); djEngine.setDeckEq('A', 'low', v); }} />
                <StudioKnobCanvas label="Gain" value={gainDb} min={-12} max={12} accent="#58d68d" size={50} onChange={setGainDb} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', height: '100%', width: 72 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{
                    minHeight: 28,
                    padding: '0 8px',
                    fontSize: 11,
                    borderRadius: 8,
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
                  style={{ height: 110 }}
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

      {/* TAB 2: DUA LAGU (DUAL WAVEFORM + 2 TURNTABLE CANVASES + BPM SYNC + 7-TYPE AUTOMIX QUEUE!) */}
      {modeTab === 'dual' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Dual Stacked Live Waveform Canvas */}
          <div className="studio-hw-module" style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
              <span style={{ color: '#fa5441', fontWeight: 700 }}>DECK A · {bpm} BPM · {deckSong?.title || '-'}</span>
              <span style={{ color: '#3b95d2', fontWeight: 700 }}>DECK B · {bpmB} BPM · {deckBSong?.title || '-'}</span>
            </div>
            <canvas ref={dualWaveRef} width={1100} height={84} style={{ width: '100%', height: 84, display: 'block' }} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 290px 1fr', gap: 16, alignItems: 'start' }}>
            {/* DECK A */}
            <div className="studio-hw-module" style={{ gap: 12, alignItems: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                <strong style={{ color: '#fa5441' }}>DECK A ({bpm} BPM)</strong>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 11.5 }}
                  onClick={() => {
                    const ratio = djEngine.syncBpm(bpmB, bpm, 'A');
                    setTempoRate(ratio);
                    showToast(`Samakan tempo Deck A ke ${bpmB} BPM (${ratio.toFixed(2)}x)`);
                  }}
                >
                  Samakan tempo
                </button>
              </div>
              <StudioTurntableCanvas playing={deckPlaying} rate={tempoRate} coverUrl={deckSong?.thumbnailUrl} deckLabel="A" accentColor="#fa5441" size={172} />
              <select className="select-input" style={{ width: '100%' }} value={deckSong?.id || ''} onChange={(e) => { const s = songPool.find((x) => x.id === e.target.value); if (s) loadDeck('A', s); }}>
                {songPool.map((s) => <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>)}
              </select>
              <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => togglePlayDeck('A')}>
                {deckPlaying ? 'Pause Deck A' : 'Play Deck A'}
              </button>
            </div>

            {/* CENTER MIXER + AUTOMIX QUEUE */}
            <div className="studio-hw-module" style={{ gap: 12, alignItems: 'stretch' }}>
              <strong style={{ textAlign: 'center', color: '#74c0f5' }}>AUTOMIX · CROSSFADER</strong>
              <select className="select-input" value={autoTransition} onChange={(e) => setAutoTransition(e.target.value as AutoDjTransition)}>
                <option value="auto">Otomatis</option>
                <option value="smooth">Halus</option>
                <option value="sweep">Sapu (Filter sweep)</option>
                <option value="echo">Echo out</option>
                <option value="roll">Gulung (Beat roll)</option>
                <option value="brake">Rem (Vinyl brake)</option>
                <option value="cut">Potong (Hard cut)</option>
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
              <button type="button" className="btn-primary" disabled={transitionBusy} onClick={triggerAutoTransitionNow}>
                {transitionBusy ? 'Transisi berjalan...' : 'Jalankan Transisi Sekarang'}
              </button>
              <button
                type="button"
                className={`btn-secondary${automixEnabled ? ' active' : ''}`}
                onClick={() => {
                  setAutomixEnabled((v) => !v);
                  showToast(!automixEnabled ? 'Antrean Automix aktif (otomatis mix di akhir lagu).' : 'Antrean Automix dimatikan.');
                }}
              >
                {automixEnabled ? 'Automix Antrean: NYALA' : 'Aktifkan Automix Antrean'}
              </button>
              <div style={{ fontSize: 11.5, color: '#898f96', textAlign: 'center' }}>
                Antrean berikutnya: {songPool[(automixCursor + 1) % Math.max(1, songPool.length)]?.title || '-'}
              </div>
            </div>

            {/* DECK B */}
            <div className="studio-hw-module" style={{ gap: 12, alignItems: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                <strong style={{ color: '#3b95d2' }}>DECK B ({bpmB} BPM)</strong>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 11.5 }}
                  onClick={() => {
                    const ratio = djEngine.syncBpm(bpm, bpmB, 'B');
                    showToast(`Samakan tempo Deck B ke ${bpm} BPM (${ratio.toFixed(2)}x)`);
                  }}
                >
                  Samakan tempo
                </button>
              </div>
              <StudioTurntableCanvas playing={deckBPlaying} rate={1} coverUrl={deckBSong?.thumbnailUrl} deckLabel="B" accentColor="#3b95d2" size={172} />
              <select className="select-input" style={{ width: '100%' }} value={deckBSong?.id || ''} onChange={(e) => { const s = songPool.find((x) => x.id === e.target.value); if (s) loadDeck('B', s); }}>
                <option value="">-- Pilih lagu Deck B --</option>
                {songPool.map((s) => <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>)}
              </select>
              <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => togglePlayDeck('B')}>
                {deckBPlaying ? 'Pause Deck B' : 'Play Deck B'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MIX TERSIMPAN (Replay, Rename, Export .WAV, Delete) */}
      {modeTab === 'saved' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 28, maxWidth: 820, margin: '0 auto', width: '100%' }}>
          <div className="studio-hw-module" style={{ gap: 14 }}>
            <h2 className="section-title">{isId ? 'Mix tersimpan' : 'Saved mixes'}</h2>
            <p className="setting-desc">
              {isId ? 'Rekaman mix dari sesi AuvaDesk Studio yang siap diputar ulang atau diekspor ke .WAV.' : 'Recorded Studio sessions ready to replay or export.'}
            </p>
            {savedMixes.length === 0 ? (
              <div className="state-box">
                <p className="state-body">Belum ada mix tersimpan. Tekan tombol "Rekam" atau "Simpan file" saat bermain di Studio.</p>
              </div>
            ) : (
              savedMixes.map((m) => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 14, background: 'rgba(255,255,255,0.05)' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <input
                      type="text"
                      className="search-input"
                      style={{ fontWeight: 700, fontSize: 14, width: '100%' }}
                      value={m.name}
                      onChange={(e) => {
                        const renamed = savedMixes.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x));
                        persistMixMeta(renamed);
                      }}
                    />
                    <div className="setting-desc">
                      {new Date(m.createdAt).toLocaleString('id-ID')} · Durasi {m.durationLabel}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {m.dataBase64 && (
                      <>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => {
                            if (playingMixId === m.id) {
                              mixAudioRef.current?.pause();
                              setPlayingMixId(null);
                            } else {
                              if (!mixAudioRef.current) mixAudioRef.current = new Audio();
                              mixAudioRef.current.src = `data:audio/wav;base64,${m.dataBase64}`;
                              mixAudioRef.current.onended = () => setPlayingMixId(null);
                              mixAudioRef.current.play().catch(() => {});
                              setPlayingMixId(m.id);
                            }
                          }}
                        >
                          {playingMixId === m.id ? <IconPause size={14} /> : <IconPlay size={14} />}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            const saved = await window.auva.saveExportFile({
                              defaultName: `${m.name.replace(/[^\w\s-]/g, '')}.wav`,
                              dataBase64: m.dataBase64,
                              kind: 'wav',
                            });
                            if (saved.ok) showToast(`Diekspor: ${saved.path}`);
                          }}
                        >
                          <IconDownload size={14} /> .WAV
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => persistMixMeta(savedMixes.filter((x) => x.id !== m.id))}
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: VIDEO LIRIK */}
      {modeTab === 'video' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 36px' }}>
          <VideoLyricStudioPanel />
        </div>
      )}

      {/* TAB 5: POTONG AUDIO (.WAV 16-BIT PCM) */}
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
