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
  IconRefresh,
  IconTanya,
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
  if (!diag) {
    return (
      <div
        style={{
          padding: '8px 10px',
          borderRadius: 8,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          fontFamily: 'var(--font-mono)',
          fontSize: 12,
        }}
      >
        {name}
      </div>
    );
  }
  const base = diag.baseFret ?? 1;
  const frets = leftHanded ? [...diag.frets].reverse() : diag.frets;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: compact ? '4px 6px' : '6px 8px',
        borderRadius: 10,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        width: compact ? 68 : 78,
        flexShrink: 0,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: compact ? 11.5 : 12.5, color: 'var(--accent-text)', marginBottom: 3 }}>
        {name}
      </div>
      <svg width={compact ? 54 : 62} height={compact ? 60 : 68} viewBox="0 0 62 68" aria-label={`Guitar diagram ${name}`}>
        {base === 1 ? (
          <rect x="8" y="12" width="46" height="3" fill="var(--ink)" />
        ) : (
          <text x="1" y="23" fontSize="9" fill="var(--ink-muted)" fontFamily="monospace">
            {base}f
          </text>
        )}
        {[0, 1, 2, 3, 4].map((r) => (
          <line key={r} x1="8" y1={14 + r * 12} x2="54" y2={14 + r * 12} stroke="var(--border-strong)" strokeWidth="1" />
        ))}
        {[0, 1, 2, 3, 4, 5].map((s) => (
          <line key={s} x1={8 + s * 9.2} y1="14" x2={8 + s * 9.2} y2="62" stroke="var(--ink-subtle)" strokeWidth="1" />
        ))}
        {frets.map((fret, s) => {
          const cx = 8 + s * 9.2;
          if (fret === -1) {
            return (
              <text key={s} x={cx} y="9" textAnchor="middle" fontSize="9" fill="var(--ink-muted)">
                x
              </text>
            );
          }
          if (fret === 0) {
            return <circle key={s} cx={cx} cy="6" r="2.8" fill="none" stroke="var(--ink-muted)" strokeWidth="1.2" />;
          }
          const rel = fret - base + 1;
          if (rel < 1 || rel > 4) return null;
          return <circle key={s} cx={cx} cy={8 + rel * 12} r="3.8" fill="var(--accent)" />;
        })}
      </svg>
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
  const activeNotes = new Set(getChordMidiNotes(name));
  const keyW = compact ? 13 : 17;
  const width = WHITE_SEMITONES.length * keyW;
  const height = compact ? 52 : 66;
  const blackH = Math.round(height * 0.6);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: compact ? '5px 7px' : '8px 10px',
        borderRadius: 10,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontWeight: 700, fontSize: compact ? 11.5 : 13, color: 'var(--accent-text)' }}>{name}</span>
        <span style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
          {instrument === 'pianika' ? 'Pianika' : 'Piano'}
        </span>
      </div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={`${instrument} chord ${name}`}>
        {WHITE_SEMITONES.map((semi, idx) => {
          const on = activeNotes.has(semi);
          const x = idx * keyW;
          return (
            <g key={semi}>
              <rect
                x={x + 0.5}
                y={0.5}
                width={keyW - 1}
                height={height - 1}
                rx={2}
                fill={on ? 'var(--accent)' : '#f2f2f5'}
                stroke="#22222a"
                strokeWidth={0.8}
              />
              {!compact && (
                <text
                  x={x + keyW / 2}
                  y={height - 5}
                  textAnchor="middle"
                  fontSize={labelMode === 'solfege' ? 6.5 : 8}
                  fontWeight={on ? 800 : 500}
                  fill={on ? '#111114' : '#555562'}
                >
                  {formatPianoKeyLabel(semi, labelMode)}
                </text>
              )}
            </g>
          );
        })}
        {BLACK_KEYS.map((bk) => {
          const on = activeNotes.has(bk.semi);
          const x = bk.xIdx * keyW;
          return (
            <rect
              key={bk.semi}
              x={x}
              y={0.5}
              width={keyW * 0.62}
              height={blackH}
              rx={1.5}
              fill={on ? 'var(--accent)' : '#18181f'}
              stroke="#09090c"
              strokeWidth={0.7}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function RightDrawer() {
  const {
    rightPanel,
    setRightPanel,
    settings,
    updateSettings,
    copy,
    currentSong,
    currentSongMood,
    streamInfo,
    chorusMarks,
    currentTime,
    seekTo,
    jumpToReff,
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
    queue,
    queueIndex,
    radioLoading,
    playSong,
    moveQueueItem,
    removeFromQueue,
    clearQueue,
    lastTanya,
    askAndRunTanya,
    setActiveTab,
    setSettingsSection,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [tanyaInput, setTanyaInput] = useState('');
  const [tanyaBusy, setTanyaBusy] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const activeChordRef = useRef<HTMLButtonElement | null>(null);

  // Lyrics search, multi-version picker & line selection (up to 8 lines)
  const [lyricSearch, setLyricSearch] = useState('');
  const [showLyricSearch, setShowLyricSearch] = useState(false);
  const [showVariants, setShowVariants] = useState(false);
  const [variantQuery, setVariantQuery] = useState('');
  const [variants, setVariants] = useState<LyricsRecord[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);
  const [selectLinesMode, setSelectLinesMode] = useState(false);
  const [selectedLines, setSelectedLines] = useState<number[]>([]);

  // Versi Lain ("Other Versions") state
  const [otherVersions, setOtherVersions] = useState<Song[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const loadedVersionsForRef = useRef<string | null>(null);

  // Chord Viewer state
  const [chordText, setChordText] = useState('');
  const [hasCustomSheet, setHasCustomSheet] = useState(false);
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(0);
  const [editingChords, setEditingChords] = useState(false);

  const chordInstrument: ChordInstrument = settings.chordInstrument ?? 'guitar';
  const chordLeftHanded = Boolean(settings.chordLeftHanded);
  const chordSimplify: ChordSimplifyMode = settings.chordSimplifyMode ?? 'original';
  const chordKeyLabels: ChordKeyLabelMode = settings.chordKeyLabels ?? 'numbers';

  useEffect(() => {
    setSelectedLines([]);
    setSelectLinesMode(false);
    setShowVariants(false);
    setVariants([]);
  }, [currentSong?.id]);

  // Load "Versi Lain" (Acoustic / Live / Cover / Remix) when opening Versi tab
  useEffect(() => {
    if (rightPanel !== 'versions' || !currentSong) return;
    if (loadedVersionsForRef.current === currentSong.id && otherVersions.length > 0) return;
    loadedVersionsForRef.current = currentSong.id;
    setVersionsLoading(true);
    window.auva
      .getSongVersions(currentSong)
      .then(setOtherVersions)
      .catch(() => setOtherVersions([]))
      .finally(() => setVersionsLoading(false));
  }, [rightPanel, currentSong?.id]);

  useEffect(() => {
    if (!currentSong || rightPanel !== 'chords') return;
    let cancelled = false;
    (async () => {
      const saved = await window.auva.getChordSheet(currentSong.id);
      if (cancelled) return;
      if (saved) {
        setChordText(saved.content);
        setTranspose(saved.transpose || 0);
        setCapo(saved.capo || 0);
        setHasCustomSheet(true);
      } else {
        setHasCustomSheet(false);
        setTranspose(0);
        setCapo(0);
        if (!chordAnalysis && streamInfo?.url && !analyzingChords) {
          const analyzed = await runChordAnalysis(false);
          if (!cancelled && analyzed) {
            setChordText(buildAnalyzedChordSheet(currentSong.title, currentSong.artistNames, analyzed, lyrics?.synced ?? []));
          }
        } else if (chordAnalysis) {
          setChordText(buildAnalyzedChordSheet(currentSong.title, currentSong.artistNames, chordAnalysis, lyrics?.synced ?? []));
        }
      }
      setEditingChords(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentSong?.id, rightPanel, streamInfo?.url]);

  useEffect(() => {
    if (currentSong && chordAnalysis && !hasCustomSheet) {
      setChordText(buildAnalyzedChordSheet(currentSong.title, currentSong.artistNames, chordAnalysis, lyrics?.synced ?? []));
    }
  }, [chordAnalysis, currentSong, hasCustomSheet, lyrics?.synced]);

  const syncedLines = lyrics?.synced ?? [];
  const shiftedMs = currentTime * 1000 + (lyrics?.timingShiftMs ?? 0);
  let activeIndex = -1;
  for (let i = 0; i < syncedLines.length; i++) {
    if (shiftedMs >= syncedLines[i].timeMs) activeIndex = i;
    else break;
  }

  const nextLine = activeIndex >= 0 ? syncedLines[activeIndex + 1] : syncedLines[0];
  const prevLineTime = activeIndex >= 0 ? syncedLines[activeIndex].timeMs : 0;
  const gapToNextMs = nextLine ? nextLine.timeMs - shiftedMs : 0;
  const totalGapMs = nextLine ? nextLine.timeMs - prevLineTime : 0;
  const showInstrumentalDots =
    settings.lyricsDotsInPauses &&
    syncedLines.length > 0 &&
    ((activeIndex === -1 && nextLine && nextLine.timeMs >= 4000 && shiftedMs > 500) ||
      (activeIndex >= 0 && totalGapMs >= 6500 && gapToNextMs >= 2000 && shiftedMs - prevLineTime >= 3200));

  const curMs = currentTime * 1000;
  const chordShift = transpose - capo;
  const segments = chordAnalysis?.segments ?? [];
  let activeSegIdx = -1;
  for (let i = 0; i < segments.length; i++) {
    if (curMs >= segments[i].startMs && curMs <= segments[i].endMs + 400) {
      activeSegIdx = i;
      break;
    }
    if (curMs >= segments[i].startMs) activeSegIdx = i;
  }

  const formatChordName = (raw: string) => {
    const t = transposeChord(raw, chordShift);
    return simplifyChord(t, chordSimplify, chordAnalysis?.keyLabel);
  };

  const activeChordDisplay = activeSegIdx >= 0 ? formatChordName(segments[activeSegIdx].chord) : null;
  const nextChordDisplay = activeSegIdx >= 0 && activeSegIdx + 1 < segments.length ? formatChordName(segments[activeSegIdx + 1].chord) : null;

  useEffect(() => {
    if (rightPanel === 'lyrics' && settings.lyricsFollowSung && activeLineRef.current && !showLyricSearch) {
      activeLineRef.current.scrollIntoView({ behavior: settings.smoothMotion ? 'smooth' : 'auto', block: 'center' });
    }
  }, [activeIndex, rightPanel, settings.lyricsFollowSung, settings.smoothMotion, showLyricSearch]);

  useEffect(() => {
    if (rightPanel === 'chords' && activeChordRef.current) {
      activeChordRef.current.scrollIntoView({ behavior: settings.smoothMotion ? 'smooth' : 'auto', block: 'nearest', inline: 'center' });
    }
  }, [activeSegIdx, rightPanel, settings.smoothMotion]);

  if (rightPanel === 'closed') return null;

  const handleTanyaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tanyaInput.trim()) return;
    setTanyaBusy(true);
    try {
      await askAndRunTanya(tanyaInput.trim());
    } finally {
      setTanyaBusy(false);
    }
  };

  const handleSearchVariants = async (customQ?: string) => {
    if (!currentSong) return;
    setShowVariants(true);
    setVariantsLoading(true);
    try {
      const list = await window.auva.searchLyricsVariants(currentSong, customQ);
      setVariants(list);
    } finally {
      setVariantsLoading(false);
    }
  };

  const toggleSelectLine = (idx: number) => {
    setSelectedLines((prev) => {
      if (prev.includes(idx)) return prev.filter((x) => x !== idx);
      if (prev.length >= 8) {
        showToast(isId ? 'Maksimal 8 baris lirik.' : 'Maximum 8 lyric lines.');
        return prev;
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const quickPrompts = isId
    ? ['Putar lagu galau', 'Ke reff', 'Buka chord', 'Timer tidur 30 menit', 'Buat playlist santai', 'Nyalakan hitam pekat']
    : ['Play sad mix', 'Jump to chorus', 'Open chords', 'Sleep timer 30 minutes', 'Make a calm playlist', 'Turn on pure black'];

  const transposedSheet = transposeChordSheet(chordText, chordShift);
  const uniqueChords =
    segments.length > 0 && !hasCustomSheet
      ? Array.from(new Set(segments.map((s) => formatChordName(s.chord))))
      : extractUniqueChords(transposedSheet).map((c) => simplifyChord(c, chordSimplify, chordAnalysis?.keyLabel));

  const renderChordDiagram = (name: string, compact = false) =>
    chordInstrument === 'guitar' ? (
      <GuitarChordSvg key={name} name={name} compact={compact} leftHanded={chordLeftHanded} />
    ) : (
      <PianoChordSvg
        key={name}
        name={name}
        compact={compact}
        labelMode={chordKeyLabels}
        instrument={chordInstrument}
      />
    );

  return (
    <aside className="right-drawer" aria-label="Studio panel">
      <div className="drawer-header">
        <div className="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'lyrics'}
            className={`tab-btn${rightPanel === 'lyrics' ? ' active' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setRightPanel('lyrics')}
          >
            {copy.player.lyrics}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'chords'}
            className={`tab-btn${rightPanel === 'chords' ? ' active' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setRightPanel('chords')}
          >
            Chord
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'versions'}
            className={`tab-btn${rightPanel === 'versions' ? ' active' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setRightPanel('versions')}
          >
            {isId ? 'Versi' : 'Versions'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'queue'}
            className={`tab-btn${rightPanel === 'queue' ? ' active' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setRightPanel('queue')}
          >
            {copy.player.queue} ({queue.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'tanya'}
            className={`tab-btn${rightPanel === 'tanya' ? ' active' : ''}`}
            style={{ padding: '6px 8px', fontSize: 11.5 }}
            onClick={() => setRightPanel('tanya')}
          >
            Tanya
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={() => setRightPanel('closed')} aria-label="Close panel">
          <IconClose size={16} />
        </button>
      </div>

      {/* ---- LYRICS 2.0 TAB (10 Providers, Version Picker, Search-in-Lyrics, Select 8 Lines, Per-Kata) ---- */}
      {rightPanel === 'lyrics' && (
        <div className="drawer-body">
          {!currentSong ? (
            <div className="state-box">
              <p className="state-title">{copy.player.noTrack}</p>
              <p className="state-body">{copy.player.selectTrack}</p>
            </div>
          ) : lyricsLoading ? (
            <div className="state-box">
              <p className="state-body">{copy.lyrics.loading}</p>
              <div className="skeleton-line" style={{ width: '80%' }} />
              <div className="skeleton-line" style={{ width: '65%' }} />
              <div className="skeleton-line" style={{ width: '72%' }} />
            </div>
          ) : !lyrics ? (
            <div className="state-box">
              <p className="state-title">{copy.lyrics.empty}</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn-secondary" onClick={() => refreshLyrics(currentSong, 'LrcLib')}>
                  <IconRefresh size={14} /> {copy.lyrics.retry}
                </button>
                <button type="button" className="btn-primary" onClick={() => handleSearchVariants()}>
                  {isId ? 'Cari Semua Sumber' : 'Search All Providers'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Top Controls: Source + Sync Shift */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                <select
                  className="select-input"
                  style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                  value={lyrics.source}
                  aria-label={copy.lyrics.source}
                  onChange={(e) => refreshLyrics(currentSong, e.target.value)}
                >
                  {(lyrics.availableSources ?? ['BetterLyrics', 'LrcLib', 'lrc.red', 'BiniLyrics', 'Unison', 'Paxsenix', 'KuGou', 'File']).map((src) => (
                    <option key={src} value={src}>
                      {copy.lyrics.source}: {src}
                    </option>
                  ))}
                </select>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, fontSize: 11.5 }} onClick={() => adjustLyricsShift(-250)}>
                    -0.25s
                  </button>
                  <span className="tanya-meta-chip">
                    {lyrics.timingShiftMs >= 0 ? '+' : ''}
                    {(lyrics.timingShiftMs / 1000).toFixed(2)}s
                  </span>
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, fontSize: 11.5 }} onClick={() => adjustLyricsShift(250)}>
                    +0.25s
                  </button>
                </div>
              </div>

              {/* Action Pills: Translate, Versi Lirik, Cari di Lirik, Pilih Baris, Ke Reff */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={runLyricsTranslation}
                  disabled={translating}
                >
                  {translating ? copy.lyrics.translating : `${copy.lyrics.translate} (${settings.translationTargetLang.toUpperCase()})`}
                </button>
                <button
                  type="button"
                  className={showVariants ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={() => (showVariants ? setShowVariants(false) : handleSearchVariants())}
                >
                  {isId ? 'Versi lirik' : 'Versions'}
                </button>
                <button
                  type="button"
                  className={showLyricSearch ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={() => setShowLyricSearch((v) => !v)}
                >
                  {isId ? 'Cari' : 'Find'}
                </button>
                <button
                  type="button"
                  className={selectLinesMode ? 'btn-primary' : 'btn-secondary'}
                  style={{ minHeight: 30, fontSize: 11.5, padding: '0 10px' }}
                  onClick={() => {
                    setSelectLinesMode((v) => !v);
                    setSelectedLines([]);
                  }}
                >
                  {isId ? 'Pilih baris' : 'Select'}
                </button>
                {chorusMarks.length > 0 && (
                  <button type="button" className="reff-pill-btn" onClick={jumpToReff}>
                    {isId ? 'Ke Reff' : 'Chorus'}
                  </button>
                )}
              </div>

              {/* Search inside lyrics bar */}
              {showLyricSearch && (
                <div className="form-row">
                  <input
                    type="search"
                    className="text-input"
                    value={lyricSearch}
                    onChange={(e) => setLyricSearch(e.target.value)}
                    placeholder={isId ? 'Cari kata di lirik ini...' : 'Find word in lyrics...'}
                  />
                </div>
              )}

              {/* Multi-provider Lyrics Version Switcher + Manual Query */}
              {showVariants && (
                <div className="panel-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <form
                    className="form-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSearchVariants(variantQuery);
                    }}
                  >
                    <input
                      type="text"
                      className="text-input"
                      style={{ fontSize: 12 }}
                      value={variantQuery}
                      onChange={(e) => setVariantQuery(e.target.value)}
                      placeholder={isId ? 'Cari judul - artis lain...' : 'Search alternate title - artist...'}
                    />
                    <button type="submit" className="btn-primary" style={{ minHeight: 32, fontSize: 11.5 }} disabled={variantsLoading}>
                      {isId ? 'Cari' : 'Go'}
                    </button>
                  </form>
                  {variantsLoading ? (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{isId ? 'Mencari di semua sumber...' : 'Querying all sources...'}</div>
                  ) : variants.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{isId ? 'Tidak ada versi lain ditemukan.' : 'No alternate versions found.'}</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {variants.map((v, idx) => (
                        <button
                          key={`${v.source}_${idx}`}
                          type="button"
                          className="btn-secondary"
                          style={{ justifyContent: 'space-between', minHeight: 32, fontSize: 12 }}
                          onClick={() => {
                            setLyricsDirect(v);
                            setShowVariants(false);
                            showToast(isId ? `Memakai lirik dari ${v.source}` : `Switched lyrics to ${v.source}`);
                          }}
                        >
                          <span>{v.source}</span>
                          <span className="tanya-meta-chip">
                            {v.hasWordTiming ? (isId ? 'Per kata' : 'Word-sync') : v.synced.length > 0 ? (isId ? 'Per baris' : 'Synced') : 'Teks'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Selected Lines Actions Bar (max 8 lines -> Copy or Card) */}
              {selectLinesMode && (
                <div className="panel-card" style={{ padding: '8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {selectedLines.length} / 8 {isId ? 'baris dipilih' : 'lines selected'}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      disabled={selectedLines.length === 0}
                      onClick={() => {
                        const txt = selectedLines.map((idx) => syncedLines[idx]?.text || '').filter(Boolean).join('\n');
                        navigator.clipboard?.writeText(txt);
                        showToast(isId ? `${selectedLines.length} baris lirik disalin.` : `${selectedLines.length} lines copied.`);
                      }}
                    >
                      {isId ? 'Salin' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      disabled={selectedLines.length === 0}
                      onClick={() => setActiveTab('studio')}
                    >
                      {isId ? 'Buat Gambar' : 'Make Card'}
                    </button>
                  </div>
                </div>
              )}

              {showInstrumentalDots && (
                <div className="instrumental-dots" aria-label="Instrumental pause">
                  <span />
                  <span />
                  <span />
                </div>
              )}

              {syncedLines.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: `${Math.max(6, settings.lyricsLineGap - 8)}px`, paddingBottom: 32 }}>
                  {syncedLines.map((line, i) => {
                    const q = lyricSearch.trim().toLowerCase();
                    if (q && !line.text.toLowerCase().includes(q)) return null;
                    const isActive = i === activeIndex;
                    const isSel = selectedLines.includes(i);
                    const rom = romanizedLines[i];
                    const tr = translatedLines[i];
                    const replaceWithTr = settings.translationDisplayMode === 'replace' && Boolean(tr);
                    const showMain = replaceWithTr ? tr! : settings.romanizeMode === 'instead' && rom ? rom : line.text;
                    const showSubRom = !replaceWithTr && settings.romanizeMode === 'under' && rom ? rom : '';
                    return (
                      <button
                        key={`${line.timeMs}_${i}`}
                        ref={isActive ? activeLineRef : null}
                        type="button"
                        className={`lyric-line-btn${isActive ? ' active' : settings.lyricsSoftOthers ? ' soft' : ''}`}
                        style={{
                          fontSize: `${Math.max(14, settings.lyricsFontSize - 3)}px`,
                          textAlign: settings.lyricsAlign === 'center' ? 'center' : line.isDuetAlt ? 'right' : 'left',
                          outline: isSel ? '2px solid var(--accent)' : undefined,
                          background: isSel ? 'var(--accent-soft)' : undefined,
                        }}
                        onClick={() => {
                          if (selectLinesMode) toggleSelectLine(i);
                          else seekTo(Math.max(0, (line.timeMs - lyrics.timingShiftMs) / 1000));
                        }}
                      >
                        {line.words && line.words.length > 1 && isActive && !replaceWithTr ? (
                          <span>
                            {line.words.map((w, wi) => (
                              <span
                                key={wi}
                                style={{
                                  color: shiftedMs >= w.timeMs ? 'var(--accent-text)' : 'var(--ink-muted)',
                                  transition: 'color 0.12s ease',
                                }}
                              >
                                {w.text}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span>{showMain}</span>
                        )}
                        {showSubRom && <span className="lyric-roman">{showSubRom}</span>}
                        {tr && !replaceWithTr && <span className="lyric-trans">{tr}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.75, color: 'var(--ink)', fontSize: 15 }}>
                  {(lyrics.plain ?? '').split('\n').map((l, i) => (
                    <div key={i} style={{ marginBottom: 8 }}>
                      <div>{settings.romanizeMode === 'instead' && romanizedLines[i] ? romanizedLines[i] : l}</div>
                      {settings.romanizeMode === 'under' && romanizedLines[i] && <div className="lyric-roman">{romanizedLines[i]}</div>}
                      {translatedLines[i] && <div className="lyric-trans">{translatedLines[i]}</div>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ---- MULTI-INSTRUMENT CHORD VIEWER TAB (Guitar + Lefty + Piano + Pianika Not Angka + Simplify) ---- */}
      {rightPanel === 'chords' && (
        <div className="drawer-body">
          {!currentSong ? (
            <div className="state-box">
              <p className="state-title">{copy.player.noTrack}</p>
              <p className="state-body">{copy.player.selectTrack}</p>
            </div>
          ) : (
            <>
              {/* Instrument & Simplify Selector */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="preset-chips">
                  {(['guitar', 'piano', 'pianika'] as ChordInstrument[]).map((inst) => (
                    <button
                      key={inst}
                      type="button"
                      className={`preset-chip${chordInstrument === inst ? ' active' : ''}`}
                      onClick={() => updateSettings({ chordInstrument: inst })}
                    >
                      {inst === 'guitar' ? (isId ? 'Gitar' : 'Guitar') : inst === 'piano' ? 'Piano' : 'Pianika'}
                    </button>
                  ))}
                </div>
                {chordInstrument === 'guitar' ? (
                  <button
                    type="button"
                    className={`preset-chip${chordLeftHanded ? ' active' : ''}`}
                    onClick={() => updateSettings({ chordLeftHanded: !chordLeftHanded })}
                  >
                    {isId ? 'Kidal' : 'Left-handed'}
                  </button>
                ) : (
                  <div className="preset-chips">
                    {(['numbers', 'solfege', 'letters'] as ChordKeyLabelMode[]).map((lm) => (
                      <button
                        key={lm}
                        type="button"
                        className={`preset-chip${chordKeyLabels === lm ? ' active' : ''}`}
                        onClick={() => updateSettings({ chordKeyLabels: lm })}
                      >
                        {lm === 'numbers' ? '1 2 3' : lm === 'solfege' ? 'Do Re Mi' : 'C D E'}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Simplification Mode (Asli / Mudah / Kunci C) + Audio Analyze */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="preset-chips">
                  {([
                    { id: 'original', label: isId ? 'Asli' : 'Original' },
                    { id: 'easy', label: isId ? 'Mudah' : 'Easy' },
                    { id: 'key_c', label: isId ? 'Kunci C' : 'Key of C' },
                  ] as Array<{ id: ChordSimplifyMode; label: string }>).map((sm) => (
                    <button
                      key={sm.id}
                      type="button"
                      className={`preset-chip${chordSimplify === sm.id ? ' active' : ''}`}
                      onClick={() => updateSettings({ chordSimplifyMode: sm.id })}
                    >
                      {sm.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 11.5, padding: '0 10px' }}
                  disabled={analyzingChords || !streamInfo?.url}
                  onClick={() => runChordAnalysis(true)}
                >
                  <IconWave size={13} />
                  {analyzingChords ? (isId ? 'Menganalisis...' : 'Analyzing...') : isId ? 'Analisis Audio' : 'Analyze'}
                </button>
              </div>

              {/* Key + BPM + Transpose & Capo */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {chordAnalysis && (
                    <span className="tanya-meta-chip">
                      {transposeChord(chordAnalysis.keyLabel.split(' ')[0], chordShift)} · {chordAnalysis.bpm} BPM
                    </span>
                  )}
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, padding: '0 6px' }} onClick={() => setTranspose((t) => Math.max(-6, t - 1))}>
                    -1
                  </button>
                  <span className="tanya-meta-chip">{transpose >= 0 ? `+${transpose}` : transpose}</span>
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, padding: '0 6px' }} onClick={() => setTranspose((t) => Math.min(6, t + 1))}>
                    +1
                  </button>
                </div>
                <select
                  className="select-input"
                  style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                  value={capo}
                  onChange={(e) => setCapo(parseInt(e.target.value, 10))}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
                    <option key={c} value={c}>
                      {c === 0 ? 'Capo Off' : `Capo ${c}`}
                    </option>
                  ))}
                </select>
              </div>

              {analyzingChords && !chordAnalysis && (
                <div className="panel-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    {isId ? 'Mendeteksi chromagram, nada dasar, dan progresi chord dari audio...' : 'Detecting chromagram, key, and chord progression...'}
                  </div>
                  <div className="skeleton-line" style={{ width: '75%' }} />
                </div>
              )}

              {activeChordDisplay && (
                <div className="chord-live-spotlight" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{isId ? 'Chord sekarang' : 'Now playing'}</span>
                    <div className="chord-live-big">{activeChordDisplay}</div>
                    {nextChordDisplay && (
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {isId ? 'Berikutnya' : 'Next'}: <strong style={{ color: 'var(--ink)' }}>{nextChordDisplay}</strong>
                      </span>
                    )}
                  </div>
                  {renderChordDiagram(activeChordDisplay, false)}
                </div>
              )}

              {segments.length > 0 && !editingChords && (
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    {isId ? 'Timeline Chord Sinkron (klik untuk lompat)' : 'Synced Chord Timeline (click to seek)'}
                  </div>
                  <div className="chord-timeline-strip">
                    {segments.map((seg, idx) => {
                      const label = formatChordName(seg.chord);
                      const isActive = idx === activeSegIdx;
                      return (
                        <button
                          key={`${seg.startMs}_${idx}`}
                          ref={isActive ? activeChordRef : null}
                          type="button"
                          className={`chord-seg-pill${isActive ? ' active' : ''}`}
                          onClick={() => seekTo(seg.startMs / 1000)}
                          title={`${label} · ${formatTime(seg.startMs / 1000)}`}
                        >
                          <span className="chord-seg-name">{label}</span>
                          <span className="chord-seg-time">{formatTime(seg.startMs / 1000)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {uniqueChords.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {uniqueChords.slice(0, 6).map((c) => renderChordDiagram(c, true))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{isId ? 'Lembar Chord' : 'Chord Sheet'}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 12 }}
                  onClick={async () => {
                    if (editingChords) {
                      await window.auva.saveChordSheet({
                        songId: currentSong.id,
                        keyLabel: chordAnalysis?.keyLabel || uniqueChords[0] || 'C',
                        capo,
                        transpose,
                        content: chordText,
                        updatedAt: Date.now(),
                      });
                      setHasCustomSheet(true);
                      setEditingChords(false);
                      showToast(isId ? 'Chord disimpan ke Pustaka.' : 'Chords saved.');
                    } else {
                      setEditingChords(true);
                    }
                  }}
                >
                  {editingChords ? (isId ? 'Simpan' : 'Save') : 'Edit'}
                </button>
              </div>

              {editingChords ? (
                <textarea
                  className="text-input"
                  rows={12}
                  style={{ width: '100%', padding: 10, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
                  value={chordText}
                  onChange={(e) => setChordText(e.target.value)}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5, lineHeight: 1.65 }}>
                  {transposedSheet.split('\n').map((row, idx) => (
                    <div key={idx}>
                      {row.split(/(\[[A-G][#b]?[^\]]*\])/g).map((seg, j) =>
                        seg.startsWith('[') && seg.endsWith(']') ? (
                          <span
                            key={j}
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 700,
                              color: 'var(--accent-text)',
                              background: 'var(--accent-soft)',
                              padding: '1px 5px',
                              borderRadius: 5,
                              marginRight: 4,
                            }}
                          >
                            {simplifyChord(seg.slice(1, -1), chordSimplify, chordAnalysis?.keyLabel)}
                          </span>
                        ) : (
                          <span key={j}>{seg}</span>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ---- VERSI LAIN TAB (Acoustic, Live, Cover, Slowed, Remix) ---- */}
      {rightPanel === 'versions' && (
        <div className="drawer-body">
          {!currentSong ? (
            <div className="state-box">
              <p className="state-title">{copy.player.noTrack}</p>
            </div>
          ) : versionsLoading ? (
            <div className="state-box">
              <p className="state-body">{isId ? 'Mencari versi akustik, live, cover, dan remix...' : 'Searching acoustic, live, cover, and remix versions...'}</p>
              <div className="skeleton-line" style={{ width: '80%' }} />
              <div className="skeleton-line" style={{ width: '65%' }} />
            </div>
          ) : otherVersions.length === 0 ? (
            <div className="state-box">
              <p className="state-body">{isId ? 'Tidak ada versi lain ditemukan.' : 'No other versions found.'}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {isId ? `Versi lain dari "${currentSong.title}"` : `Other versions of "${currentSong.title}"`}
              </div>
              {otherVersions.map((v) => (
                <div key={v.id} className="track-row" style={{ padding: '6px 8px' }}>
                  <div className="track-thumb-wrap" style={{ width: 40, height: 40 }}>
                    {v.thumbnailUrl && <img className="track-thumb" src={v.thumbnailUrl} alt="" />}
                  </div>
                  <div
                    className="track-info"
                    role="button"
                    tabIndex={0}
                    onClick={() => playSong(v, [v, ...otherVersions.filter((x) => x.id !== v.id)])}
                    onKeyDown={(e) => e.key === 'Enter' && playSong(v, otherVersions)}
                  >
                    <div className="track-title">{v.title}</div>
                    <div className="track-artist">{v.artistNames}</div>
                  </div>
                  {v.durationSec && <span className="time-code">{formatTime(v.durationSec)}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---- QUEUE TAB ---- */}
      {rightPanel === 'queue' && (
        <div className="drawer-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{copy.queue.upNext}</span>
              {radioLoading && <span className="tanya-meta-chip">Radio...</span>}
            </div>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <button
                type="button"
                className={`icon-btn${settings.queueLocked ? ' active' : ''}`}
                onClick={() => updateSettings({ queueLocked: !settings.queueLocked })}
                title={isId ? (settings.queueLocked ? 'Buka kunci antrean' : 'Kunci antrean') : settings.queueLocked ? 'Unlock queue' : 'Lock queue'}
                aria-label="Lock queue"
              >
                <IconLock size={14} locked={settings.queueLocked} />
              </button>
              {queue.length > 1 && (
                <button type="button" className="btn-ghost" onClick={clearQueue}>
                  {copy.queue.clear}
                </button>
              )}
            </div>
          </div>
          {queue.length === 0 ? (
            <div className="state-box">
              <p className="state-body">{copy.queue.empty}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {queue.map((song, idx) => {
                const isCur = idx === queueIndex;
                return (
                  <div key={`${song.id}_${idx}`} className={`track-row${isCur ? ' playing' : ''}`} style={{ padding: '6px 8px' }}>
                    <div className="track-thumb-wrap" style={{ width: 38, height: 38 }}>
                      {song.thumbnailUrl && <img className="track-thumb" src={song.thumbnailUrl} alt="" />}
                    </div>
                    <div
                      className="track-info"
                      role="button"
                      tabIndex={0}
                      onClick={() => playSong(song, queue)}
                      onKeyDown={(e) => e.key === 'Enter' && playSong(song, queue)}
                    >
                      <div className="track-title">{song.title}</div>
                      <div className="track-artist">{song.artistNames}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        disabled={idx === 0}
                        onClick={() => moveQueueItem(idx, idx - 1)}
                        aria-label="Move up"
                      >
                        <IconArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        disabled={idx === queue.length - 1}
                        onClick={() => moveQueueItem(idx, idx + 1)}
                        aria-label="Move down"
                      >
                        <IconArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={() => removeFromQueue(idx)}
                        aria-label={copy.queue.remove}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---- TANYA AUVA LOCAL ONNX DRAWER ---- */}
      {rightPanel === 'tanya' && (
        <div className="drawer-body">
          <div className="tanya-card" style={{ padding: 14 }}>
            <div className="tanya-title-row">
              <IconTanya size={16} />
              <span>{copy.search.tanyaBannerTitle}</span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-muted)' }}>{copy.search.tanyaBannerSub}</p>
            <form onSubmit={handleTanyaSubmit} className="form-row">
              <input
                type="text"
                className="text-input"
                style={{ minWidth: 0 }}
                value={tanyaInput}
                onChange={(e) => setTanyaInput(e.target.value)}
                placeholder={isId ? 'Tanya atau suruh sesuatu...' : 'Ask or command something...'}
              />
              <button type="submit" className="btn-primary" disabled={tanyaBusy || !tanyaInput.trim()}>
                {copy.search.tanyaExecute}
              </button>
            </form>
            <div className="preset-chips">
              {quickPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="preset-chip"
                  onClick={() => {
                    setTanyaInput(p);
                    askAndRunTanya(p);
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {lastTanya && (
            <div className="panel-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span className="tanya-meta-chip">{lastTanya.intent}</span>
                <span className="tanya-meta-chip">
                  {(lastTanya.confidence * 100).toFixed(1)}% · {lastTanya.inferenceMs} ms
                </span>
              </div>
              <p className="tanya-reply">{isId ? lastTanya.replyId : lastTanya.replyEn}</p>

              {lastTanya.problemMatch && (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong>{isId ? lastTanya.problemMatch.titleId : lastTanya.problemMatch.titleEn}</strong>
                  <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                    {(isId ? lastTanya.problemMatch.checksId : lastTanya.problemMatch.checksEn).map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {lastTanya.featureMatches.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {lastTanya.featureMatches.slice(0, 4).map((fm) => (
                    <button
                      key={fm.id}
                      type="button"
                      className="btn-secondary"
                      style={{ justifyContent: 'space-between', minHeight: 34, fontSize: 12 }}
                      onClick={() => {
                        if (fm.id === 'screen.equalizer') setActiveTab('eq');
                        else if (fm.id === 'screen.stats' || fm.id === 'screen.recap') setActiveTab('you');
                        else if (fm.id === 'player.poster' || fm.id === 'player.song_tile' || fm.id === 'player.share_video') setActiveTab('studio');
                        else {
                          setSettingsSection(fm.page ?? 'general');
                          setActiveTab('settings');
                        }
                      }}
                    >
                      <span>{isId ? fm.titleId : fm.titleEn}</span>
                      <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{isId ? fm.pathId : fm.pathEn}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
