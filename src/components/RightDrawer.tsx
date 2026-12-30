import React, { useEffect, useRef, useState } from 'react';
import {
  extractUniqueChords,
  formatPianoKeyLabel,
  getChordMidiNotes,
  lookupDiagram,
  simplifyChord,
  transposeChord,
  transposeChordSheet,
} from '@shared/chords';
import type { ChordInstrument, ChordKeyLabelMode, ChordSimplifyMode, LyricsRecord, Song } from '@shared/types';
import { buildAnalyzedChordSheet } from '../audio/audioAnalyzer';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconArrowDown,
  IconArrowUp,
  IconClose,
  IconLock,
  IconMore,
  IconRefresh,
  IconSearch,
  IconTimer,
  IconTrash,
  IconWave,
} from './Icons';

export function GuitarChordSvg({
  name,
  compact = false,
  leftHanded = false,
}: {
  name: string;
  compact?: boolean;
  leftHanded?: boolean;
}) {
  const diag = lookupDiagram(name);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = compact ? 54 : 62;
  const h = compact ? 60 : 68;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !diag) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr * (w / 62), 0, 0, dpr * (h / 68), 0, 0);
    ctx.clearRect(0, 0, 62, 68);

    const base = diag.baseFret ?? 1;
    const frets = leftHanded ? [...diag.frets].reverse() : diag.frets;
    const isLight = document.documentElement.dataset.theme === 'light';
    const ink = isLight ? '#15181b' : '#eff1f5';
    const muted = isLight ? 'rgba(21,24,27,0.55)' : 'rgba(239,241,245,0.58)';
    const grid = isLight ? 'rgba(21,24,27,0.28)' : 'rgba(239,241,245,0.28)';

    if (base === 1) {
      ctx.fillStyle = ink;
      ctx.fillRect(8, 12, 46, 3);
    } else {
      ctx.fillStyle = muted;
      ctx.font = '600 9px monospace';
      ctx.fillText(`${base}f`, 1, 23);
    }

    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let r = 0; r < 5; r++) {
      ctx.beginPath();
      ctx.moveTo(8, 14 + r * 12);
      ctx.lineTo(54, 14 + r * 12);
      ctx.stroke();
    }
    for (let s = 0; s < 6; s++) {
      ctx.beginPath();
      ctx.moveTo(8 + s * 9.2, 14);
      ctx.lineTo(8 + s * 9.2, 62);
      ctx.stroke();
    }

    frets.forEach((fret, s) => {
      const cx = 8 + s * 9.2;
      if (fret === -1) {
        ctx.fillStyle = muted;
        ctx.font = '700 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('x', cx, 9.5);
      } else if (fret === 0) {
        ctx.strokeStyle = muted;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, 6, 2.8, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const rel = fret - base + 1;
        if (rel >= 1 && rel <= 4) {
          ctx.fillStyle = isLight ? '#006ea5' : '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, 8 + rel * 12, 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }, [diag, leftHanded, w, h]);

  if (!diag) {
    return (
      <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.08)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
        {name}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: compact ? '5px 7px' : '7px 9px', borderRadius: 12, background: 'rgba(255,255,255,0.08)', width: compact ? 68 : 78, flexShrink: 0 }}>
      <div style={{ fontWeight: 700, fontSize: compact ? 11.5 : 12.5, color: 'var(--accent-text)', marginBottom: 3 }}>{name}</div>
      <canvas ref={canvasRef} style={{ width: w, height: h, display: 'block' }} aria-label={`Guitar diagram ${name}`} />
    </div>
  );
}

const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
const BLACK_KEYS: Array<{ semi: number; xIdx: number }> = [
  { semi: 1, xIdx: 0.68 },
  { semi: 3, xIdx: 1.72 },
  { semi: 6, xIdx: 3.68 },
  { semi: 8, xIdx: 4.7 },
  { semi: 10, xIdx: 5.74 },
  { semi: 13, xIdx: 7.68 },
  { semi: 15, xIdx: 8.72 },
  { semi: 18, xIdx: 10.68 },
  { semi: 20, xIdx: 11.7 },
  { semi: 22, xIdx: 12.74 },
];

export function PianoChordSvg({
  name,
  labelMode = 'numbers',
  instrument = 'piano',
  compact = false,
}: {
  name: string;
  labelMode?: ChordKeyLabelMode;
  instrument?: 'piano' | 'pianika';
  compact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keyW = compact ? 13 : 17;
  const width = WHITE_SEMITONES.length * keyW;
  const height = compact ? 52 : 66;
  const blackH = Math.round(height * 0.6);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const activeNotes = new Set(getChordMidiNotes(name));
    WHITE_SEMITONES.forEach((semi, idx) => {
      const on = activeNotes.has(semi);
      const x = idx * keyW;
      ctx.fillStyle = on ? '#74c0f5' : '#f2f2f5';
      ctx.strokeStyle = '#22222a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(x + 0.5, 0.5, keyW - 1, height - 1, 2);
      ctx.fill();
      ctx.stroke();
      if (!compact) {
        ctx.fillStyle = on ? '#0e1114' : '#555562';
        ctx.font = `${on ? 800 : 500} ${labelMode === 'solfege' ? 6.5 : 8}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(formatPianoKeyLabel(semi, labelMode), x + keyW / 2, height - 5);
      }
    });

    BLACK_KEYS.forEach((bk) => {
      const on = activeNotes.has(bk.semi);
      const x = bk.xIdx * keyW;
      ctx.fillStyle = on ? '#74c0f5' : '#18181f';
      ctx.strokeStyle = '#09090c';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.roundRect(x, 0.5, keyW * 0.62, blackH, 1.5);
      ctx.fill();
      ctx.stroke();
    });
  }, [name, labelMode, compact, keyW, width, height, blackH]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: compact ? '5px 7px' : '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.08)', flexShrink: 0 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontWeight: 700, fontSize: compact ? 11.5 : 13, color: 'var(--accent-text)' }}>{name}</span>
        <span style={{ fontSize: 10, color: 'var(--ink-muted)' }}>{instrument === 'pianika' ? 'Pianika' : 'Piano'}</span>
      </div>
      <canvas ref={canvasRef} style={{ width, height, display: 'block' }} aria-label={`${instrument} chord ${name}`} />
    </div>
  );
}

const LYRICS_SOURCES = ['BetterLyrics', 'lrc.red', 'BiniLyrics', 'LyricsPlus', 'Unison', 'LrcLib', 'Paxsenix', 'KuGou', 'File'];

export function RightDrawer() {
  const {
    rightPanel,
    setRightPanel,
    settings,
    updateSettings,
    currentSong,
    chorusMarks,
    currentTime,
    seekTo,
    jumpToReff,
    queue,
    queueIndex,
    playSong,
    moveQueueItem,
    removeFromQueue,
    clearQueue,
    lyrics,
    lyricsLoading,
    romanizedLines,
    translatedLines,
    translating,
    refreshLyrics,
    setLyricsDirect,
    adjustLyricsShift,
    runLyricsTranslation,
    chordAnalysis,
    analyzingChords,
    runChordAnalysis,
    setSleepModalOpen,
    setLyricCardModal,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showFindInLyrics, setShowFindInLyrics] = useState(false);
  const [lyricFindQ, setLyricFindQ] = useState('');
  const [selectQuoteMode, setSelectQuoteMode] = useState(false);
  const [selectedLineIdxs, setSelectedLineIdxs] = useState<number[]>([]);
  const [showVariants, setShowVariants] = useState(false);
  const [variants, setVariants] = useState<LyricsRecord[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);

  // Versions state
  const [versions, setVersions] = useState<Song[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  // Chord state
  const [chordContent, setChordContent] = useState('');
  const [transposeSteps, setTransposeSteps] = useState(0);
  const [capoFret, setCapoFret] = useState(0);
  const [editingChord, setEditingChord] = useState(false);
  const [instrument, setInstrument] = useState<ChordInstrument>(settings.chordInstrument || 'guitar');
  const [leftHanded, setLeftHanded] = useState(Boolean(settings.chordLeftHanded));
  const [simplifyMode, setSimplifyMode] = useState<ChordSimplifyMode>(settings.chordSimplifyMode || 'original');
  const [keyLabels, setKeyLabels] = useState<ChordKeyLabelMode>(settings.chordKeyLabels || 'numbers');
  const [chordAutoScroll, setChordAutoScroll] = useState(false);
  const chordBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (rightPanel !== 'chords' || !chordAutoScroll) return;
    const speed = Math.max(0.2, Math.min(3, settings.chordScrollSpeed ?? 1));
    const timer = window.setInterval(() => {
      if (chordBodyRef.current) {
        chordBodyRef.current.scrollTop += speed * 1.4;
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [rightPanel, chordAutoScroll, settings.chordScrollSpeed]);

  useEffect(() => {
    setMenuOpen(false);
    setSelectQuoteMode(false);
    setSelectedLineIdxs([]);
    setShowVariants(false);
  }, [currentSong?.id, rightPanel]);

  useEffect(() => {
    if (rightPanel === 'versions' && currentSong) {
      setVersionsLoading(true);
      window.auva.getSongVersions(currentSong).then((list) => {
        setVersions(list);
        setVersionsLoading(false);
      }).catch(() => setVersionsLoading(false));
    }
  }, [rightPanel, currentSong?.id]);

  useEffect(() => {
    if (rightPanel !== 'chords' || !currentSong) return;
    window.auva.getChordSheet(currentSong.id).then((saved) => {
      if (saved) {
        setChordContent(saved.content);
        setTransposeSteps(saved.transpose ?? 0);
        setCapoFret(saved.capo ?? 0);
      } else if (chordAnalysis) {
        setChordContent(buildAnalyzedChordSheet(currentSong.title, currentSong.artistNames, chordAnalysis, lyrics?.synced ?? []));
      } else {
        setChordContent('');
      }
    });
  }, [rightPanel, currentSong?.id, chordAnalysis]);

  const shiftMs = lyrics?.timingShiftMs ?? 0;
  const nowMs = currentTime * 1000 + shiftMs;
  let activeIdx = -1;
  if (lyrics?.synced && lyrics.synced.length > 0) {
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeMs <= nowMs) activeIdx = i;
      else break;
    }
  }

  useEffect(() => {
    if (rightPanel === 'lyrics' && settings.lyricsFollowSung && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: settings.smoothMotion ? 'smooth' : 'auto', block: 'center' });
    }
  }, [activeIdx, rightPanel, settings.lyricsFollowSung, settings.smoothMotion]);

  if (rightPanel === 'closed') return null;

  const panelTitle =
    rightPanel === 'lyrics'
      ? (isId ? 'Lirik' : 'Lyrics')
      : rightPanel === 'queue'
        ? (isId ? 'Antrean' : 'Queue')
        : rightPanel === 'chords'
          ? 'Chord'
          : (isId ? 'Versi lain' : 'Other versions');

  const toggleQuoteLine = (idx: number) => {
    setSelectedLineIdxs((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : prev.length < 8 ? [...prev, idx].sort((a, b) => a - b) : prev
    );
  };

  const openCardFromSelection = () => {
    if (!currentSong || selectedLineIdxs.length === 0) return;
    const rawLines = lyrics?.synced.length
      ? lyrics.synced.map((l) => l.text)
      : (lyrics?.plain || '').split('\n').filter(Boolean);
    const picked = selectedLineIdxs.map((i) => rawLines[i]).filter(Boolean);
    setLyricCardModal({ song: currentSong, lines: picked });
    setSelectQuoteMode(false);
    setSelectedLineIdxs([]);
  };

  const loadVariants = async () => {
    if (!currentSong) return;
    setShowVariants(true);
    setVariantsLoading(true);
    setMenuOpen(false);
    try {
      const list = await window.auva.searchLyricsVariants(currentSong);
      setVariants(list);
    } finally {
      setVariantsLoading(false);
    }
  };

  // Current live chord
  const nowSecMs = currentTime * 1000;
  const activeChordSeg =
    chordAnalysis?.segments.find((seg) => nowSecMs >= seg.startMs && nowSecMs < seg.endMs) ??
    chordAnalysis?.segments[0] ??
    null;
  const effectiveShift = transposeSteps - capoFret;
  const displayLiveChord = activeChordSeg
    ? simplifyChord(transposeChord(activeChordSeg.chord, effectiveShift), simplifyMode)
    : null;
  const transposedSheet = transposeChordSheet(chordContent, effectiveShift);
  const sheetChords = extractUniqueChords(transposedSheet).map((c) => simplifyChord(c, simplifyMode));

  const remainingQueue = Math.max(0, queue.length - queueIndex - 1);

  return (
    <aside className="right-drawer" aria-label={panelTitle}>
      {/* ULTRA-CLEAN MINIMAL HEADER MATCHING ref_13_lyrics_real.png: Title + 🔍 + ••• + × */}
      <div className="drawer-header">
        <h2 className="drawer-title">{panelTitle}</h2>
        <div className="drawer-header-actions">
          {rightPanel === 'lyrics' && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowFindInLyrics((v) => !v)}
              title={isId ? 'Cari di lirik' : 'Find in lyrics'}
              aria-label="Cari di lirik"
            >
              <IconSearch size={17} />
            </button>
          )}
          {rightPanel === 'queue' && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSleepModalOpen(true)}
              title={isId ? 'Timer tidur' : 'Sleep timer'}
              aria-label="Timer tidur"
            >
              <IconTimer size={17} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMenuOpen((v) => !v)}
            title={isId ? 'Lainnya' : 'More'}
            aria-label="More options"
          >
            <IconMore size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setRightPanel('closed')}
            title={isId ? 'Tutup' : 'Close'}
            aria-label="Close panel"
          >
            <IconClose size={18} />
          </button>
        </div>
      </div>

      {/* CLEAN GLASS MORE-OPTIONS POPOVER (holds provider, offset, translate, chord/version/queue switch, select lines!) */}
      {menuOpen && (
        <div className="drawer-menu-popover">
          <div className="tab-bar" style={{ width: '100%', justifyContent: 'space-between' }}>
            {(
              [
                ['lyrics', 'Lirik'],
                ['chords', 'Chord'],
                ['versions', 'Versi'],
                ['queue', 'Antrean'],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                className={`tab-btn${rightPanel === m ? ' active' : ''}`}
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => {
                  setRightPanel(m);
                  setMenuOpen(false);
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {rightPanel === 'lyrics' && currentSong && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>Sumber lirik</span>
                <select
                  className="text-input"
                  style={{ height: 34, fontSize: 12.5 }}
                  value={lyrics?.source || 'BetterLyrics'}
                  onChange={(e) => {
                    refreshLyrics(currentSong, e.target.value);
                    setMenuOpen(false);
                  }}
                >
                  {LYRICS_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Waktu</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="preset-chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => adjustLyricsShift(-250)}>-0,25 dtk</button>
                  <button type="button" className="preset-chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => adjustLyricsShift(-shiftMs)}>
                    {(shiftMs / 1000).toFixed(2)}s
                  </button>
                  <button type="button" className="preset-chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => adjustLyricsShift(250)}>+0,25 dtk</button>
                </div>
              </div>

              <div className="context-menu-sep" />

              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  runLyricsTranslation();
                  setMenuOpen(false);
                }}
              >
                {translating ? 'Menerjemahkan...' : `Terjemahkan (${settings.translationTargetLang.toUpperCase()})`}
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  setSelectQuoteMode((v) => !v);
                  setSelectedLineIdxs([]);
                  setMenuOpen(false);
                }}
              >
                {selectQuoteMode ? 'Batal pilih baris' : 'Pilih baris -> Gambar lirik'}
              </button>
              <button type="button" className="context-menu-item" onClick={loadVariants}>
                Ganti versi lirik
              </button>
              {chorusMarks.length > 0 && (
                <button
                  type="button"
                  className="context-menu-item"
                  onClick={() => {
                    jumpToReff();
                    setMenuOpen(false);
                  }}
                >
                  Ke Reff
                </button>
              )}
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  setSleepModalOpen(true);
                  setMenuOpen(false);
                }}
              >
                Timer tidur
              </button>
            </>
          )}

          {rightPanel === 'queue' && (
            <>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  updateSettings({ queueLocked: !settings.queueLocked });
                  setMenuOpen(false);
                }}
              >
                <IconLock size={14} locked={settings.queueLocked} /> {settings.queueLocked ? 'Buka kunci antrean' : 'Kunci antrean'}
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  updateSettings({ autoplay: !settings.autoplay });
                  setMenuOpen(false);
                }}
              >
                Lanjut otomatis: {settings.autoplay ? 'Nyala' : 'Mati'}
              </button>
              <button
                type="button"
                className="context-menu-item"
                style={{ color: 'var(--danger)' }}
                onClick={() => {
                  clearQueue();
                  setMenuOpen(false);
                }}
              >
                <IconTrash size={14} /> Kosongkan antrean
              </button>
            </>
          )}
        </div>
      )}

      {/* BODY */}
      <div className="drawer-body" ref={chordBodyRef}>
        {/* 1. LIRIK VIEW (exact ref_13_lyrics_real.png: instant big bold synced lyrics!) */}
        {rightPanel === 'lyrics' && (
          <>
            {showFindInLyrics && (
              <div className="search-bar-wrap" style={{ marginBottom: 4 }}>
                <IconSearch size={14} />
                <input
                  type="text"
                  className="search-input"
                  autoFocus
                  value={lyricFindQ}
                  onChange={(e) => setLyricFindQ(e.target.value)}
                  placeholder={isId ? 'Cari kata di lirik...' : 'Search lyrics...'}
                />
                {lyricFindQ && (
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setLyricFindQ('')}>
                    <IconClose size={13} />
                  </button>
                )}
              </div>
            )}

            {selectQuoteMode && (
              <div className="banner-warn" style={{ padding: '10px 12px', fontSize: 12.5 }}>
                <span>{selectedLineIdxs.length}/8 baris dipilih</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-primary" style={{ minHeight: 30, padding: '0 12px', fontSize: 12 }} disabled={selectedLineIdxs.length === 0} onClick={openCardFromSelection}>
                    Gambar lirik
                  </button>
                  <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} onClick={() => setSelectQuoteMode(false)}>
                    Batal
                  </button>
                </div>
              </div>
            )}

            {showVariants && (
              <div className="panel-card" style={{ padding: 14, gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}>Versi lirik</strong>
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setShowVariants(false)}>
                    <IconClose size={13} />
                  </button>
                </div>
                {variantsLoading ? (
                  <div className="setting-desc">Mencari versi lirik...</div>
                ) : variants.length === 0 ? (
                  <div className="setting-desc">Tidak ada versi lain ditemukan.</div>
                ) : (
                  variants.map((v, i) => (
                    <button
                      key={i}
                      type="button"
                      className="context-menu-item"
                      onClick={() => {
                        setLyricsDirect(v);
                        setShowVariants(false);
                        showToast(`Lirik dari ${v.source}`);
                      }}
                    >
                      <span>{v.source} ({v.synced.length > 0 ? `${v.synced.length} baris tersinkron` : 'teks'})</span>
                    </button>
                  ))
                )}
              </div>
            )}

            {!currentSong ? (
              <div className="state-box" style={{ background: 'transparent', border: 'none' }}>
                <p className="state-body">{isId ? 'Putar lagu untuk melihat lirik.' : 'Play a song to view lyrics.'}</p>
              </div>
            ) : lyricsLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12 }}>
                <div className="skeleton-line" style={{ width: '82%', height: 20 }} />
                <div className="skeleton-line" style={{ width: '68%', height: 20 }} />
                <div className="skeleton-line" style={{ width: '90%', height: 20 }} />
                <div className="skeleton-line" style={{ width: '60%', height: 20 }} />
              </div>
            ) : lyrics?.synced && lyrics.synced.length > 0 ? (
              <div
                className="lyrics-stack"
                style={{
                  gap: `${settings.lyricsLineGap ?? 18}px`,
                  textAlign: settings.lyricsAlign === 'center' ? 'center' : 'left',
                  alignItems: settings.lyricsAlign === 'center' ? 'center' : 'stretch',
                }}
              >
                {lyrics.synced.map((line, i) => {
                  const isMatch = lyricFindQ.trim() && line.text.toLowerCase().includes(lyricFindQ.trim().toLowerCase());
                  if (lyricFindQ.trim() && !isMatch) return null;
                  const isActive = i === activeIdx;
                  const isPast = activeIdx >= 0 && i < activeIdx;
                  const isSelected = selectedLineIdxs.includes(i);
                  const rom = settings.romanizeMode !== 'off' ? romanizedLines[i] : '';
                  const tr = translatedLines[i] || '';
                  const replaceWithTr = settings.translationDisplayMode === 'replace' && Boolean(tr);
                  const mainLine = replaceWithTr
                    ? tr
                    : settings.romanizeMode === 'instead' && rom
                      ? rom
                      : line.text;
                  const baseFont = settings.lyricsFontSize ?? 21;
                  return (
                    <button
                      key={`${line.timeMs}-${i}`}
                      ref={isActive ? activeLineRef : null}
                      type="button"
                      className={`lyric-line${isActive ? ' active' : isPast ? ' past' : ''}${isSelected ? ' selected-quote' : ''}`}
                      style={{
                        fontSize: `${isActive ? baseFont + 2 : baseFont}px`,
                        textAlign: settings.lyricsAlign === 'center' ? 'center' : 'left',
                      }}
                      onClick={() => (selectQuoteMode ? toggleQuoteLine(i) : seekTo(Math.max(0, (line.timeMs - shiftMs) / 1000)))}
                    >
                      <span>{mainLine}</span>
                      {!replaceWithTr && settings.romanizeMode === 'under' && rom && rom !== line.text && <span className="lyric-roman">{rom}</span>}
                      {!replaceWithTr && tr && <span className="lyric-trans">{tr}</span>}
                    </button>
                  );
                })}
                <div style={{ fontSize: 11.5, color: 'var(--ink-subtle)', marginTop: 12 }}>
                  Lirik dari {lyrics.source}.
                </div>
              </div>
            ) : lyrics?.plain ? (
              <div
                className="lyrics-stack"
                style={{
                  gap: `${settings.lyricsLineGap ?? 18}px`,
                  textAlign: settings.lyricsAlign === 'center' ? 'center' : 'left',
                }}
              >
                {lyrics.plain.split('\n').map((ln, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`lyric-line${selectedLineIdxs.includes(i) ? ' selected-quote' : ''}`}
                    style={{
                      color: 'var(--ink)',
                      opacity: 0.88,
                      fontSize: `${settings.lyricsFontSize ?? 21}px`,
                      textAlign: settings.lyricsAlign === 'center' ? 'center' : 'left',
                    }}
                    onClick={() => selectQuoteMode && toggleQuoteLine(i)}
                  >
                    {settings.translationDisplayMode === 'replace' && translatedLines[i] ? translatedLines[i] : ln || ' '}
                  </button>
                ))}
              </div>
            ) : (
              <div className="state-box" style={{ background: 'transparent', border: 'none' }}>
                <p className="state-body">{isId ? 'Belum ada lirik untuk lagu ini.' : 'No lyrics found for this song.'}</p>
                <button type="button" className="btn-secondary" onClick={() => refreshLyrics(currentSong)}>
                  <IconRefresh size={14} /> {isId ? 'Cari lagi' : 'Try again'}
                </button>
              </div>
            )}
          </>
        )}

        {/* 2. ANTREAN VIEW */}
        {rightPanel === 'queue' && (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              {remainingQueue} {isId ? 'lagu lagi' : 'more songs'}
            </div>
            {queue.length === 0 ? (
              <div className="state-box" style={{ background: 'transparent', border: 'none' }}>
                <p className="state-body">{isId ? 'Antrean masih kosong.' : 'Queue is empty.'}</p>
              </div>
            ) : (
              <div className="track-list">
                {queue.map((s, idx) => (
                  <div
                    key={`${s.id}-${idx}`}
                    className={`track-row${idx === queueIndex ? ' playing' : ''}`}
                    style={{ gridTemplateColumns: 'auto 1fr auto', padding: '7px 8px' }}
                  >
                    <div className="track-thumb-wrap" style={{ width: 38, height: 38 }}>
                      {s.thumbnailUrl && <img className="track-thumb" src={s.thumbnailUrl} alt="" />}
                    </div>
                    <div className="track-info" onClick={() => playSong(s, queue)}>
                      <div className="track-title" style={{ fontSize: 13.5 }}>{s.title}</div>
                      <div className="track-artist" style={{ fontSize: 12 }}>{s.artistNames}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 2 }}>
                      <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} disabled={idx === 0} onClick={() => moveQueueItem(idx, idx - 1)}><IconArrowUp size={13} /></button>
                      <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} disabled={idx === queue.length - 1} onClick={() => moveQueueItem(idx, idx + 1)}><IconArrowDown size={13} /></button>
                      <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => removeFromQueue(idx)}><IconClose size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* 3. CHORD MULTI-INSTRUMEN (Gitar, Kidal, Piano, Pianika 1-2-3 / Do-Re-Mi) */}
        {rightPanel === 'chords' && (
          <>
            {!currentSong ? (
              <p className="state-body">{isId ? 'Putar lagu untuk mendeteksi chord.' : 'Play a song to detect chords.'}</p>
            ) : (
              <>
                <div className="chord-live-spotlight">
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {chordAnalysis ? `Kunci ${chordAnalysis.keyLabel} · ${chordAnalysis.bpm} BPM` : 'Dideteksi otomatis'}
                    </div>
                    <div className="chord-live-big">{displayLiveChord || '-'}</div>
                  </div>
                  {displayLiveChord &&
                    (instrument === 'guitar' ? (
                      <GuitarChordSvg name={displayLiveChord} compact leftHanded={leftHanded} />
                    ) : (
                      <PianoChordSvg name={displayLiveChord} instrument={instrument} labelMode={keyLabels} compact />
                    ))}
                </div>

                <div className="preset-chips">
                  {(['guitar', 'piano', 'pianika'] as ChordInstrument[]).map((inst) => (
                    <button
                      key={inst}
                      type="button"
                      className={`preset-chip${instrument === inst ? ' active' : ''}`}
                      onClick={() => {
                        setInstrument(inst);
                        updateSettings({ chordInstrument: inst });
                      }}
                    >
                      {inst === 'guitar' ? 'Gitar' : inst === 'piano' ? 'Piano' : 'Pianika'}
                    </button>
                  ))}
                  {instrument === 'guitar' ? (
                    <button
                      type="button"
                      className={`preset-chip${leftHanded ? ' active' : ''}`}
                      onClick={() => {
                        setLeftHanded((v) => !v);
                        updateSettings({ chordLeftHanded: !leftHanded });
                      }}
                    >
                      {leftHanded ? 'Tangan kiri' : 'Tangan kanan'}
                    </button>
                  ) : (
                    (['numbers', 'solfege', 'letters'] as ChordKeyLabelMode[]).map((lm) => (
                      <button
                        key={lm}
                        type="button"
                        className={`preset-chip${keyLabels === lm ? ' active' : ''}`}
                        onClick={() => {
                          setKeyLabels(lm);
                          updateSettings({ chordKeyLabels: lm });
                        }}
                      >
                        {lm === 'numbers' ? '1 2 3' : lm === 'solfege' ? 'Do Re Mi' : 'C D E'}
                      </button>
                    ))
                  )}
                </div>

                <div className="preset-chips">
                  {(
                    [
                      ['original', 'Asli'],
                      ['easy', 'Mudah'],
                      ['key_c', 'Kunci C'],
                    ] as Array<[ChordSimplifyMode, string]>
                  ).map(([m, lbl]) => (
                    <button key={m} type="button" className={`preset-chip${simplifyMode === m ? ' active' : ''}`} onClick={() => setSimplifyMode(m)}>
                      {lbl}
                    </button>
                  ))}
                  <button type="button" className="preset-chip" onClick={() => setCapoFret((c) => (c + 1) % 8)}>
                    {capoFret === 0 ? 'Tanpa capo' : `Capo ${capoFret}`}
                  </button>
                  <button type="button" className="preset-chip" onClick={() => runChordAnalysis(true)} disabled={analyzingChords}>
                    <IconWave size={12} /> {analyzingChords ? 'Menganalisis...' : 'Deteksi ulang'}
                  </button>
                </div>

                {chordAnalysis && chordAnalysis.segments.length > 0 && (
                  <div className="chord-timeline-strip">
                    {chordAnalysis.segments.slice(0, 32).map((seg, idx) => {
                      const active = nowSecMs >= seg.startMs && nowSecMs < seg.endMs;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`chord-seg-pill${active ? ' active' : ''}`}
                          onClick={() => seekTo(seg.startMs / 1000)}
                        >
                          <span className="chord-seg-name">{simplifyChord(transposeChord(seg.chord, effectiveShift), simplifyMode)}</span>
                          <span className="chord-seg-time">{formatTime(seg.startMs / 1000)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {sheetChords.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6 }}>
                    {sheetChords.slice(0, 10).map((c) =>
                      instrument === 'guitar' ? (
                        <GuitarChordSvg key={c} name={c} leftHanded={leftHanded} />
                      ) : (
                        <PianoChordSvg key={c} name={c} instrument={instrument} labelMode={keyLabels} />
                      )
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Transpose: {transposeSteps > 0 ? `+${transposeSteps}` : transposeSteps}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        const next = Math.max(-6, transposeSteps - 1);
                        setTransposeSteps(next);
                        if (settings.chordSyncPitch) {
                          updateSettings({ eq: { ...settings.eq, enabled: true, pitchSemitones: next } });
                        }
                      }}
                    >-</button>
                    <button
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        const next = Math.min(6, transposeSteps + 1);
                        setTransposeSteps(next);
                        if (settings.chordSyncPitch) {
                          updateSettings({ eq: { ...settings.eq, enabled: true, pitchSemitones: next } });
                        }
                      }}
                    >+</button>
                    <button type="button" className="preset-chip" onClick={() => setEditingChord((v) => !v)}>
                      {editingChord ? 'Tutup editor' : 'Edit'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`preset-chip${settings.chordSyncPitch ? ' active' : ''}`}
                    onClick={() => {
                      const nextSync = !settings.chordSyncPitch;
                      updateSettings({
                        chordSyncPitch: nextSync,
                        eq: nextSync
                          ? { ...settings.eq, enabled: transposeSteps !== 0 || settings.eq.enabled, pitchSemitones: transposeSteps }
                          : { ...settings.eq, pitchSemitones: 0 },
                      });
                    }}
                  >
                    {isId ? 'Samakan nada lagu' : 'Sync song pitch'}
                  </button>
                  <button
                    type="button"
                    className={`preset-chip${chordAutoScroll ? ' active' : ''}`}
                    onClick={() => setChordAutoScroll((v) => !v)}
                  >
                    {chordAutoScroll ? (isId ? 'Gulir otomatis: Nyala' : 'Auto-scroll: On') : (isId ? 'Gulir otomatis' : 'Auto-scroll')}
                  </button>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    <span>{(settings.chordScrollSpeed ?? 1).toFixed(1)}x</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.5}
                      step={0.1}
                      value={settings.chordScrollSpeed ?? 1}
                      onChange={(e) => updateSettings({ chordScrollSpeed: parseFloat(e.target.value) })}
                      style={{ width: 68 }}
                      aria-label="Kecepatan gulir chord"
                    />
                  </div>
                </div>

                {editingChord ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <textarea
                      className="text-input"
                      style={{ height: 180, borderRadius: 14, padding: 12, fontFamily: 'var(--font-mono)', fontSize: 12 }}
                      value={chordContent}
                      onChange={(e) => setChordContent(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ minHeight: 36 }}
                      onClick={async () => {
                        await window.auva.saveChordSheet({
                          songId: currentSong.id,
                          keyLabel: chordAnalysis?.keyLabel || 'C',
                          content: chordContent,
                          transpose: transposeSteps,
                          capo: capoFret,
                          updatedAt: Date.now(),
                        });
                        setEditingChord(false);
                        showToast('Chord tersimpan.');
                      }}
                    >
                      Simpan chord
                    </button>
                  </div>
                ) : (
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                    {transposedSheet || 'Tekan "Deteksi ulang" untuk membaca chord dari audio lagu ini.'}
                  </pre>
                )}
              </>
            )}
          </>
        )}

        {/* 4. VERSI LAIN VIEW (Acoustic / Live / Cover / Remaster) */}
        {rightPanel === 'versions' && (
          <>
            {versionsLoading ? (
              <p className="state-body">Mencari versi lain (akustik, live, cover)...</p>
            ) : versions.length === 0 ? (
              <p className="state-body">Belum ada versi lain ditemukan untuk lagu ini.</p>
            ) : (
              <div className="track-list">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="track-row"
                    style={{ gridTemplateColumns: 'auto 1fr auto', padding: '8px' }}
                    onClick={() => playSong(v)}
                  >
                    <div className="track-thumb-wrap" style={{ width: 40, height: 40 }}>
                      {v.thumbnailUrl && <img className="track-thumb" src={v.thumbnailUrl} alt="" />}
                    </div>
                    <div className="track-info">
                      <div className="track-title" style={{ fontSize: 13.5 }}>{v.title}</div>
                      <div className="track-artist" style={{ fontSize: 12 }}>{v.artistNames}</div>
                    </div>
                    <span className="track-dur">{v.durationSec != null ? formatTime(v.durationSec) : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
