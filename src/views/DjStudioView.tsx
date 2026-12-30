import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Song, StemMode } from '@shared/types';
import {
  djEngine,
  trimAudioStreamToWavBase64,
  type AutoDjTransition,
  type DjFxId,
} from '../audio/djEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import { IconPause, IconPlay } from '../components/Icons';

interface DeckUiState {
  song: Song | null;
  loading: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  rate: number;
  keyLock: boolean;
  bpm: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  stem: StemMode;
  hotCues: Array<number | null>;
  loopStart: number | null;
  loopEnd: number | null;
  loopBeats: number | null;
}

interface FxTimelineEvent {
  atMs: number;
  fx: DjFxId;
  active: boolean;
}

const INITIAL_DECK: DeckUiState = {
  song: null,
  loading: false,
  playing: false,
  currentTime: 0,
  duration: 0,
  rate: 1.0,
  keyLock: true,
  bpm: 120,
  lowDb: 0,
  midDb: 0,
  highDb: 0,
  stem: 'full',
  hotCues: [null, null, null, null],
  loopStart: null,
  loopEnd: null,
  loopBeats: null,
};

const DJ_FX_PADS: Array<{ id: DjFxId; idName: string; enName: string }> = [
  { id: 'hpf', idName: 'High Pass', enName: 'High Pass' },
  { id: 'lpf', idName: 'Low Pass', enName: 'Low Pass' },
  { id: 'echo', idName: 'Echo', enName: 'Echo' },
  { id: 'reverb', idName: 'Gema', enName: 'Reverb' },
  { id: 'phaser', idName: 'Pusar', enName: 'Phaser' },
  { id: 'gate', idName: 'Cacah', enName: 'Gate Chop' },
  { id: 'riser', idName: 'Naik', enName: 'Riser' },
  { id: 'high_boost', idName: 'Tinggi', enName: 'High +' },
  { id: 'mid_boost', idName: 'Tengah', enName: 'Mid +' },
  { id: 'bass_boost', idName: 'Bass', enName: 'Bass +' },
  { id: 'vocal_boost', idName: 'Vokal', enName: 'Vocal +' },
];

const AUTO_DJ_TRANSITIONS: Array<{ id: AutoDjTransition; idName: string; enName: string }> = [
  { id: 'auto', idName: 'Otomatis', enName: 'Auto' },
  { id: 'smooth', idName: 'Halus', enName: 'Smooth' },
  { id: 'sweep', idName: 'Sapu', enName: 'Filter Sweep' },
  { id: 'echo', idName: 'Echo', enName: 'Echo Out' },
  { id: 'roll', idName: 'Gulung', enName: 'Beat Roll' },
  { id: 'brake', idName: 'Rem', enName: 'Vinyl Brake' },
  { id: 'cut', idName: 'Potong', enName: 'Hard Cut' },
];

export function DjStudioView() {
  const { settings, currentSong, likedSongs, allSongs, queue, isPlaying, togglePlay, showToast } = useApp();
  const isId = settings.language === 'id';

  const [subTab, setSubTab] = useState<'mixer' | 'trimmer'>('mixer');
  const [deckA, setDeckA] = useState<DeckUiState>(INITIAL_DECK);
  const [deckB, setDeckB] = useState<DeckUiState>(INITIAL_DECK);
  const [crossfade, setCrossfade] = useState(0.5);
  const [activeFx, setActiveFx] = useState<Set<DjFxId>>(new Set());
  const [autoTransition, setAutoTransition] = useState<AutoDjTransition>('smooth');
  const [autoMixing, setAutoMixing] = useState(false);
  const [recordingMix, setRecordingMix] = useState(false);

  // FX Timeline Undo/Redo History
  const [fxHistory, setFxHistory] = useState<FxTimelineEvent[]>([]);
  const [fxUndoStack, setFxUndoStack] = useState<FxTimelineEvent[][]>([]);
  const [fxRedoStack, setFxRedoStack] = useState<FxTimelineEvent[][]>([]);

  // Audio Trimmer State
  const [trimSongId, setTrimSongId] = useState<string>(currentSong?.id || '');
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(30);
  const [trimMode, setTrimMode] = useState<'full' | 'vocal' | 'music' | 'mute_middle'>('full');
  const [trimFadeIn, setTrimFadeIn] = useState(true);
  const [trimFadeOut, setTrimFadeOut] = useState(true);
  const [trimBusy, setTrimBusy] = useState(false);

  const waveARef = useRef<HTMLCanvasElement | null>(null);
  const waveBRef = useRef<HTMLCanvasElement | null>(null);
  const deckARef = useRef(deckA);
  deckARef.current = deckA;
  const deckBRef = useRef(deckB);
  deckBRef.current = deckB;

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
    if (!trimSongId && songPool[0]) setTrimSongId(songPool[0].id);
  }, [songPool, trimSongId]);

  // Waveform animation & loop monitor
  useEffect(() => {
    let raf = 0;
    const drawWave = (canvas: HTMLCanvasElement | null, which: 'A' | 'B', state: DeckUiState) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0d0d12';
      ctx.fillRect(0, 0, w, h);

      const bins = djEngine.getDeckWaveform(which);
      const accent = which === 'A' ? '#d97736' : '#38bdf8';

      // Draw progress bar & loop region
      if (state.duration > 0) {
        const progX = (state.currentTime / state.duration) * w;
        ctx.fillStyle = `${accent}26`;
        ctx.fillRect(0, 0, progX, h);

        if (state.loopStart !== null && state.loopEnd !== null) {
          const lx = (state.loopStart / state.duration) * w;
          const lw = ((state.loopEnd - state.loopStart) / state.duration) * w;
          ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
          ctx.fillRect(lx, 0, lw, h);
        }

        // Hot cues markers
        state.hotCues.forEach((cue, i) => {
          if (cue === null) return;
          const cx = (cue / state.duration) * w;
          ctx.fillStyle = ['#f59e0b', '#ec4899', '#22c55e', '#8b5cf6'][i];
          ctx.fillRect(cx, 0, 2, h);
        });
      }

      // Live bars
      const count = 48;
      const bw = w / count;
      for (let i = 0; i < count; i++) {
        const v = state.playing ? bins[i % bins.length] / 255 : 0.14 + 0.18 * Math.abs(Math.sin(i * 0.55));
        const bh = Math.max(4, v * (h - 14));
        ctx.fillStyle = accent;
        ctx.globalAlpha = state.playing ? 0.9 : 0.45;
        ctx.fillRect(i * bw + 1, (h - bh) / 2, Math.max(2, bw - 2), bh);
      }
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      const a = djEngine.getDeck('A').audio;
      const b = djEngine.getDeck('B').audio;

      // Enforce active beat loops
      if (deckARef.current.loopStart !== null && deckARef.current.loopEnd !== null && a.currentTime >= deckARef.current.loopEnd) {
        a.currentTime = deckARef.current.loopStart;
      }
      if (deckBRef.current.loopStart !== null && deckBRef.current.loopEnd !== null && b.currentTime >= deckBRef.current.loopEnd) {
        b.currentTime = deckBRef.current.loopStart;
      }

      setDeckA((prev) =>
        Math.abs(prev.currentTime - (a.currentTime || 0)) > 0.15 || prev.playing !== !a.paused
          ? { ...prev, currentTime: a.currentTime || 0, duration: Number.isFinite(a.duration) ? a.duration : prev.duration, playing: !a.paused }
          : prev
      );
      setDeckB((prev) =>
        Math.abs(prev.currentTime - (b.currentTime || 0)) > 0.15 || prev.playing !== !b.paused
          ? { ...prev, currentTime: b.currentTime || 0, duration: Number.isFinite(b.duration) ? b.duration : prev.duration, playing: !b.paused }
          : prev
      );

      drawWave(waveARef.current, 'A', deckARef.current);
      drawWave(waveBRef.current, 'B', deckBRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Keyboard Ctrl+Z / Ctrl+Y for FX timeline
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && fxUndoStack.length > 0) {
        e.preventDefault();
        const prev = fxUndoStack[fxUndoStack.length - 1];
        setFxRedoStack((r) => [...r, fxHistory]);
        setFxHistory(prev);
        setFxUndoStack((u) => u.slice(0, -1));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && fxRedoStack.length > 0) {
        e.preventDefault();
        const next = fxRedoStack[fxRedoStack.length - 1];
        setFxUndoStack((u) => [...u, fxHistory]);
        setFxHistory(next);
        setFxRedoStack((r) => r.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fxHistory, fxUndoStack, fxRedoStack]);

  const loadSongToDeck = async (which: 'A' | 'B', song: Song) => {
    const setter = which === 'A' ? setDeckA : setDeckB;
    setter((prev) => ({ ...prev, song, loading: true, hotCues: [null, null, null, null], loopStart: null, loopEnd: null, loopBeats: null }));
    try {
      const info = await window.auva.resolveStream(song.id, settings.audioQuality);
      if (info.error || !info.url) {
        showToast(info.error || 'Gagal memuat lagu ke Deck.');
        setter((prev) => ({ ...prev, loading: false }));
        return;
      }
      const deck = djEngine.getDeck(which);
      deck.audio.src = info.url;
      deck.audio.load();
      deck.audio.playbackRate = 1.0;
      const mood = await window.auva.getSongMood(song.id).catch(() => null);
      setter((prev) => ({
        ...prev,
        loading: false,
        duration: info.durationSec ?? song.durationSec ?? 0,
        bpm: mood?.bpm ?? 120,
        rate: 1.0,
      }));
      showToast(isId ? `Deck ${which} siap: ${song.title}` : `Deck ${which} loaded: ${song.title}`);
    } catch {
      setter((prev) => ({ ...prev, loading: false }));
    }
  };

  const toggleDeckPlay = async (which: 'A' | 'B') => {
    if (isPlaying) togglePlay().catch(() => {});
    await djEngine.resume();
    const deck = djEngine.getDeck(which);
    if (!deck.audio.src) {
      showToast(isId ? `Pilih lagu untuk Deck ${which} dulu.` : `Load a song onto Deck ${which} first.`);
      return;
    }
    if (deck.audio.paused) {
      await deck.audio.play().catch(() => {});
    } else {
      deck.audio.pause();
    }
  };

  const setDeckRate = (which: 'A' | 'B', rate: number) => {
    const clamped = Math.max(0.5, Math.min(1.8, rate));
    const deck = djEngine.getDeck(which);
    const state = which === 'A' ? deckA : deckB;
    deck.audio.playbackRate = clamped;
    (deck.audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = state.keyLock;
    (which === 'A' ? setDeckA : setDeckB)((p) => ({ ...p, rate: clamped }));
  };

  const syncBpm = (target: 'A' | 'B') => {
    const src = target === 'A' ? deckB : deckA;
    const dst = target === 'A' ? deckA : deckB;
    const effSrcBpm = src.bpm * src.rate;
    const neededRate = effSrcBpm / Math.max(60, dst.bpm);
    setDeckRate(target, neededRate);
    showToast(isId ? `BPM Deck ${target} diselaraskan ke ${Math.round(effSrcBpm)} BPM.` : `Deck ${target} synced to ${Math.round(effSrcBpm)} BPM.`);
  };

  const triggerBrake = (which: 'A' | 'B') => {
    const deck = djEngine.getDeck(which);
    let r = deck.audio.playbackRate;
    const step = window.setInterval(() => {
      r = Math.max(0.08, r - 0.14);
      deck.audio.playbackRate = r;
      if (r <= 0.1) {
        window.clearInterval(step);
        deck.audio.pause();
        deck.audio.playbackRate = 1;
        (which === 'A' ? setDeckA : setDeckB)((p) => ({ ...p, rate: 1 }));
      }
    }, 55);
  };

  const toggleBeatLoop = (which: 'A' | 'B', beats: number | null) => {
    const state = which === 'A' ? deckA : deckB;
    const setter = which === 'A' ? setDeckA : setDeckB;
    if (beats === null) {
      setter((p) => ({ ...p, loopStart: null, loopEnd: null, loopBeats: null }));
      return;
    }
    const secPerBeat = 60 / Math.max(60, state.bpm * state.rate);
    const start = state.currentTime;
    const end = Math.min(state.duration || start + 8, start + secPerBeat * beats);
    setter((p) => ({ ...p, loopStart: start, loopEnd: end, loopBeats: beats }));
  };

  const toggleFxPad = (fx: DjFxId) => {
    setActiveFx((prev) => {
      const next = new Set(prev);
      const turningOn = !next.has(fx);
      if (turningOn) next.add(fx);
      else next.delete(fx);
      djEngine.applyFxSet(next);
      setFxUndoStack((u) => [...u.slice(-15), fxHistory]);
      setFxRedoStack([]);
      setFxHistory((h) => [...h, { atMs: Date.now(), fx, active: turningOn }]);
      return next;
    });
  };

  const runAutoDjMix = async () => {
    if (autoMixing) return;
    await djEngine.resume();
    const targetVal = crossfade < 0.5 ? 1 : 0;
    const targetDeck: 'A' | 'B' = targetVal === 1 ? 'B' : 'A';
    const srcDeck: 'A' | 'B' = targetVal === 1 ? 'A' : 'B';

    const dstAudio = djEngine.getDeck(targetDeck).audio;
    if (!dstAudio.src) {
      showToast(isId ? `Muat lagu ke Deck ${targetDeck} dulu untuk Auto DJ.` : `Load a track onto Deck ${targetDeck} first.`);
      return;
    }
    setAutoMixing(true);
    if (dstAudio.paused) await dstAudio.play().catch(() => {});

    if (autoTransition === 'cut') {
      setCrossfade(targetVal);
      djEngine.setCrossfader(targetVal);
      setAutoMixing(false);
      return;
    }

    if (autoTransition === 'sweep') djEngine.applyFxSet(new Set(['hpf']));
    if (autoTransition === 'echo') djEngine.applyFxSet(new Set(['echo']));
    if (autoTransition === 'roll') toggleBeatLoop(srcDeck, 0.5);
    if (autoTransition === 'brake') triggerBrake(srcDeck);

    const startVal = crossfade;
    const durationMs = autoTransition === 'brake' ? 1200 : 3200;
    const startTs = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const cur = startVal + (targetVal - startVal) * t;
      setCrossfade(cur);
      djEngine.setCrossfader(cur);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        djEngine.applyFxSet(activeFx);
        toggleBeatLoop(srcDeck, null);
        setAutoMixing(false);
        showToast(isId ? `Transisi Auto DJ (${autoTransition}) selesai ke Deck ${targetDeck}.` : `Auto DJ transition complete.`);
      }
    };
    requestAnimationFrame(step);
  };

  const toggleRecordMix = async () => {
    if (!recordingMix) {
      await djEngine.resume();
      djEngine.startRecording();
      setRecordingMix(true);
      showToast(isId ? 'Merekam live mix DJ...' : 'Recording DJ live mix...');
    } else {
      setRecordingMix(false);
      const wavB64 = djEngine.stopRecordingAndExportWav();
      if (!wavB64) {
        showToast(isId ? 'Tidak ada audio terekam.' : 'No audio recorded.');
        return;
      }
      const res = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-DJMix-${Date.now()}.wav`,
        dataBase64: wavB64,
        kind: 'wav',
      });
      if (res.ok) showToast(isId ? `Mix DJ (.WAV) disimpan di ${res.path}` : `DJ Mix saved to ${res.path}`);
    }
  };

  const handleTrimExport = async () => {
    const song = songPool.find((s) => s.id === trimSongId);
    if (!song) return;
    setTrimBusy(true);
    try {
      const info = await window.auva.resolveStream(song.id, settings.audioQuality);
      if (info.error || !info.url) {
        showToast(info.error || 'Stream audio tidak tersedia.');
        return;
      }
      const res = await trimAudioStreamToWavBase64({
        url: info.url,
        startSec: trimStart,
        endSec: trimEnd,
        mode: trimMode,
        fadeInSec: trimFadeIn ? 2 : 0,
        fadeOutSec: trimFadeOut ? 3 : 0,
      });
      if (!res.ok || !res.base64) {
        showToast(res.error || 'Gagal memotong audio.');
        return;
      }
      const safe = song.title.replace(/[^a-zA-Z0-9_-]/g, '_');
      const saved = await window.auva.saveExportFile({
        defaultName: `AuvaDesk-Clip-${safe}.wav`,
        dataBase64: res.base64,
        kind: 'wav',
      });
      if (saved.ok) showToast(isId ? `Potongan audio (.WAV) disimpan: ${saved.path}` : `Trimmed clip saved: ${saved.path}`);
    } finally {
      setTrimBusy(false);
    }
  };

  const renderDeck = (which: 'A' | 'B', state: DeckUiState, waveRef: React.RefObject<HTMLCanvasElement | null>) => {
    const setter = which === 'A' ? setDeckA : setDeckB;
    const tone = which === 'A' ? '#d97736' : '#38bdf8';
    return (
      <div className="dj-deck-card" style={{ borderTop: `3px solid ${tone}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong style={{ color: tone, fontFamily: 'var(--font-mono)' }}>DECK {which}</strong>
          <span className="tanya-meta-chip">{Math.round(state.bpm * state.rate)} BPM · {state.rate.toFixed(2)}x</span>
        </div>

        <select
          className="select-input"
          style={{ width: '100%' }}
          value={state.song?.id || ''}
          onChange={(e) => {
            const found = songPool.find((s) => s.id === e.target.value);
            if (found) loadSongToDeck(which, found);
          }}
        >
          <option value="">{isId ? `-- Pilih lagu untuk Deck ${which} --` : `-- Pick track for Deck ${which} --`}</option>
          {songPool.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} - {s.artistNames}
            </option>
          ))}
        </select>

        {/* Live Waveform Canvas (click to seek) */}
        <canvas
          ref={waveRef}
          width={380}
          height={72}
          className="dj-waveform-canvas"
          onClick={(e) => {
            if (!state.duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            djEngine.getDeck(which).audio.currentTime = ratio * state.duration;
          }}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
          <span>{formatTime(state.currentTime)}</span>
          <span>{state.loading ? (isId ? 'Memuat...' : 'Loading...') : state.song?.title || (isId ? 'Kosong' : 'Empty')}</span>
          <span>{formatTime(state.duration)}</span>
        </div>

        {/* Transport & Sync */}
        <div className="form-row" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn-primary" style={{ minHeight: 34 }} onClick={() => toggleDeckPlay(which)}>
              {state.playing ? <IconPause size={15} /> : <IconPlay size={15} />}
              {state.playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 34, padding: '0 10px' }}
              onClick={() => {
                const a = djEngine.getDeck(which).audio;
                a.currentTime = state.hotCues[0] ?? 0;
              }}
            >
              CUE
            </button>
            <button type="button" className="btn-secondary" style={{ minHeight: 34, padding: '0 10px' }} onClick={() => triggerBrake(which)}>
              {isId ? 'Rem' : 'Brake'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn-secondary" style={{ minHeight: 32, padding: '0 10px' }} onClick={() => syncBpm(which)}>
              SYNC
            </button>
            <button
              type="button"
              className={`preset-chip${state.keyLock ? ' active' : ''}`}
              onClick={() => setter((p) => ({ ...p, keyLock: !p.keyLock }))}
            >
              KeyLock
            </button>
          </div>
        </div>

        {/* Tempo / Pitch Slider */}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span style={{ minWidth: 54 }}>Tempo</span>
          <input
            type="range"
            min={0.7}
            max={1.4}
            step={0.01}
            value={state.rate}
            onChange={(e) => setDeckRate(which, parseFloat(e.target.value))}
            style={{ flex: 1, accentColor: tone }}
          />
          <button type="button" className="btn-ghost" style={{ minHeight: 24, fontSize: 11 }} onClick={() => setDeckRate(which, 1)}>
            1.0x
          </button>
        </label>

        {/* 4 Hot Cues */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {state.hotCues.map((cue, idx) => (
            <button
              key={idx}
              type="button"
              className={`preset-chip${cue !== null ? ' active' : ''}`}
              onClick={() => {
                if (cue === null) {
                  setter((p) => {
                    const next = [...p.hotCues];
                    next[idx] = p.currentTime;
                    return { ...p, hotCues: next };
                  });
                } else {
                  djEngine.getDeck(which).audio.currentTime = cue;
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setter((p) => {
                  const next = [...p.hotCues];
                  next[idx] = null;
                  return { ...p, hotCues: next };
                });
              }}
              title={isId ? 'Klik kiri set/lompat, klik kanan hapus' : 'Click to set/jump, right-click to clear'}
            >
              Cue {idx + 1} {cue !== null ? formatTime(cue) : ''}
            </button>
          ))}
        </div>

        {/* Beat Loop Controls */}
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginRight: 4 }}>Loop:</span>
          {[0.5, 1, 2, 4, 8, 16].map((b) => (
            <button
              key={b}
              type="button"
              className={`preset-chip${state.loopBeats === b ? ' active' : ''}`}
              style={{ padding: '4px 7px', fontSize: 11.5 }}
              onClick={() => toggleBeatLoop(which, state.loopBeats === b ? null : b)}
            >
              {b === 0.5 ? '1/2' : b}
            </button>
          ))}
          {state.loopBeats !== null && (
            <button type="button" className="btn-ghost" style={{ minHeight: 24, fontSize: 11 }} onClick={() => toggleBeatLoop(which, null)}>
              Exit
            </button>
          )}
        </div>

        {/* Stem Isolation & 3-Band EQ */}
        <div className="preset-chips">
          {(
            [
              ['full', isId ? 'Utuh' : 'Full'],
              ['vocal', isId ? 'Vokal' : 'Vocals'],
              ['music', isId ? 'Musik' : 'Inst'],
              ['no_bass', isId ? 'Tanpa bass' : 'No bass'],
            ] as Array<[StemMode, string]>
          ).map(([sm, lbl]) => (
            <button
              key={sm}
              type="button"
              className={`preset-chip${state.stem === sm ? ' active' : ''}`}
              style={{ padding: '4px 8px', fontSize: 11.5 }}
              onClick={() => {
                setter((p) => ({ ...p, stem: sm }));
                djEngine.setDeckStem(which, sm);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 11.5 }}>
          {(
            [
              ['low', 'Low', state.lowDb],
              ['mid', 'Mid', state.midDb],
              ['high', 'High', state.highDb],
            ] as Array<['low' | 'mid' | 'high', string, number]>
          ).map(([band, lbl, val]) => (
            <label key={band} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>{lbl}: {val > 0 ? `+${val}` : val}dB</span>
              <input
                type="range"
                min={-18}
                max={12}
                step={1}
                value={val}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  djEngine.setDeckEq(which, band, v);
                  setter((p) => ({ ...p, [`${band}Db`]: v }));
                }}
                style={{ width: '100%', accentColor: tone }}
              />
            </label>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{isId ? 'Meja DJ & Pemotong Audio' : 'DJ Table & Audio Trimmer'}</h1>
          <p className="page-subtitle">
            {isId
              ? 'Mixer dua deck (Sisi A & B), 11 efek FX langsung, Auto DJ 7 transisi, perekam mix .WAV, dan pemotong klip audio.'
              : 'Dual-deck DJ mixer (A & B), 11 live FX pads, 7-transition Auto DJ, .WAV mix recorder, and audio trimmer.'}
          </p>
        </div>
        <div className="tab-bar" role="tablist">
          <button type="button" role="tab" aria-selected={subTab === 'mixer'} className={`tab-btn${subTab === 'mixer' ? ' active' : ''}`} onClick={() => setSubTab('mixer')}>
            {isId ? 'Meja DJ (Dual Deck)' : 'DJ Table (Dual Deck)'}
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'trimmer'} className={`tab-btn${subTab === 'trimmer' ? ' active' : ''}`} onClick={() => setSubTab('trimmer')}>
            {isId ? 'Potong Audio (.WAV)' : 'Audio Trimmer (.WAV)'}
          </button>
        </div>
      </div>

      {subTab === 'mixer' && (
        <>
          <div className="dj-table-grid">
            {renderDeck('A', deckA, waveARef)}

            {/* Center Mixer & Auto DJ */}
            <div className="dj-mixer-col">
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.06em', color: 'var(--accent-text)' }}>AUTO DJ</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{isId ? '7 Gaya Transisi' : '7 Transition Styles'}</div>
              </div>

              <select
                className="select-input"
                value={autoTransition}
                onChange={(e) => setAutoTransition(e.target.value as AutoDjTransition)}
              >
                {AUTO_DJ_TRANSITIONS.map((tr) => (
                  <option key={tr.id} value={tr.id}>{isId ? tr.idName : tr.enName}</option>
                ))}
              </select>

              <button type="button" className="btn-primary" disabled={autoMixing} onClick={runAutoDjMix}>
                {autoMixing ? (isId ? 'Mencampur...' : 'Mixing...') : isId ? 'Jalankan Auto DJ' : 'Run Auto DJ'}
              </button>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontFamily: 'var(--font-mono)' }}>
                  <span style={{ color: '#d97736' }}>A</span>
                  <span>CROSSFADER</span>
                  <span style={{ color: '#38bdf8' }}>B</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={crossfade}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setCrossfade(v);
                    djEngine.setCrossfader(v);
                  }}
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                  aria-label="DJ Crossfader"
                />
              </div>

              <button
                type="button"
                className={recordingMix ? 'btn-primary' : 'btn-secondary'}
                style={recordingMix ? { background: '#e25563', color: '#fff' } : undefined}
                onClick={toggleRecordMix}
              >
                {recordingMix ? (isId ? 'Stop & Simpan .WAV' : 'Stop & Save .WAV') : isId ? 'Rekam Mix (.WAV)' : 'Record Mix (.WAV)'}
              </button>
            </div>

            {renderDeck('B', deckB, waveBRef)}
          </div>

          {/* 11 Live FX Pads + Timeline Undo/Redo */}
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="section-title">{isId ? '11 Pad Efek DJ Langsung' : '11 Live DJ FX Pads'}</h2>
                <p className="setting-desc">
                  {isId
                    ? `Aktifkan satu atau gabungan efek secara real-time. Riwayat timeline: ${fxHistory.length} aksi (Ctrl+Z Undo / Ctrl+Y Redo).`
                    : `Toggle live Web Audio FX pads. Timeline history: ${fxHistory.length} actions (Ctrl+Z Undo / Ctrl+Y Redo).`}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 30 }}
                  disabled={activeFx.size === 0}
                  onClick={() => {
                    setActiveFx(new Set());
                    djEngine.applyFxSet(new Set());
                  }}
                >
                  {isId ? 'Matikan Semua FX' : 'Clear All FX'}
                </button>
              </div>
            </div>
            <div className="dj-fx-grid">
              {DJ_FX_PADS.map((pad) => (
                <button
                  key={pad.id}
                  type="button"
                  className={`dj-pad-btn${activeFx.has(pad.id) ? ' active' : ''}`}
                  onClick={() => toggleFxPad(pad.id)}
                >
                  {isId ? pad.idName : pad.enName}
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {/* TAB 2: AUDIO TRIMMER -> .WAV EXPORT */}
      {subTab === 'trimmer' && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 className="section-title">{isId ? 'Pemotong & Ekspor Klip Audio (.WAV 16-bit PCM)' : 'Audio Clip Trimmer (.WAV 16-bit PCM)'}</h2>
          <p className="setting-desc">
            {isId
              ? 'Potong bagian favorit lagu (misalnya bagian Reff untuk nada dering atau klip konten), pilih mode utuh/vokal/musik, tambahkan Fade In/Out, lalu ekspor langsung ke file .WAV.'
              : 'Trim any segment of a song, optionally isolate vocals or instrumental, apply Fade In/Out, and export directly to lossless 16-bit PCM .WAV.'}
          </p>

          <div>
            <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Pilih lagu sumber' : 'Select source song'}</div>
            <select
              className="select-input"
              style={{ width: '100%' }}
              value={trimSongId}
              onChange={(e) => {
                setTrimSongId(e.target.value);
                const s = songPool.find((x) => x.id === e.target.value);
                if (s?.durationSec) {
                  setTrimStart(0);
                  setTrimEnd(Math.min(30, s.durationSec));
                }
              }}
            >
              {songPool.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} - {s.artistNames} ({formatTime(s.durationSec)})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <span>{isId ? 'Mulai (detik)' : 'Start (sec)'}: <strong>{formatTime(trimStart)}</strong></span>
              <input
                type="number"
                className="text-input"
                min={0}
                max={600}
                value={trimStart}
                onChange={(e) => setTrimStart(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <span>{isId ? 'Selesai (detik)' : 'End (sec)'}: <strong>{formatTime(trimEnd)}</strong></span>
              <input
                type="number"
                className="text-input"
                min={1}
                max={600}
                value={trimEnd}
                onChange={(e) => setTrimEnd(Math.max(trimStart + 1, parseInt(e.target.value, 10) || trimStart + 15))}
              />
            </label>
          </div>

          <div>
            <div className="setting-label" style={{ marginBottom: 6 }}>{isId ? 'Mode pemrosesan audio' : 'Audio processing mode'}</div>
            <div className="preset-chips">
              {(
                [
                  ['full', isId ? 'Utuh (Potong saja)' : 'Full (Trim only)'],
                  ['vocal', isId ? 'Vokal saja' : 'Vocals focus'],
                  ['music', isId ? 'Musik saja (Karaoke)' : 'Instrumental'],
                  ['mute_middle', isId ? 'Bisu bagian tengah' : 'Mute middle'],
                ] as Array<[typeof trimMode, string]>
              ).map(([m, lbl]) => (
                <button key={m} type="button" className={`preset-chip${trimMode === m ? ' active' : ''}`} onClick={() => setTrimMode(m)}>
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="form-row" style={{ fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={trimFadeIn} onChange={(e) => setTrimFadeIn(e.target.checked)} />
              <span>Fade In (2s)</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={trimFadeOut} onChange={(e) => setTrimFadeOut(e.target.checked)} />
              <span>Fade Out (3s)</span>
            </label>
          </div>

          <div>
            <button type="button" className="btn-primary" disabled={trimBusy || !trimSongId} onClick={handleTrimExport}>
              {trimBusy ? (isId ? 'Memproses & mengodekan .WAV...' : 'Processing .WAV...') : isId ? 'Ekspor Potongan (.WAV)' : 'Export Clip (.WAV)'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
