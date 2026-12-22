import React, { useEffect, useRef, useState } from 'react';
import {
  extractUniqueChords,
  lookupDiagram,
  transposeChord,
  transposeChordSheet,
} from '@shared/chords';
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

export function GuitarChordSvg({ name, compact = false }: { name: string; compact?: boolean }) {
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
      <div style={{ fontWeight: 700, fontSize: compact ? 11.5 : 12.5, color: 'var(--accent-text)', marginBottom: 3 }}>{name}</div>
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
        {diag.frets.map((fret, s) => {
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
    currentTime,
    seekTo,
    lyrics,
    lyricsLoading,
    romanizedLines,
    translatedLines,
    translating,
    refreshLyrics,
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

  // Chord Viewer state (real audio analysis + optional user edit)
  const [chordText, setChordText] = useState('');
  const [hasCustomSheet, setHasCustomSheet] = useState(false);
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(0);
  const [editingChords, setEditingChords] = useState(false);

  // Auto-load saved user chord sheet or trigger real audio chord analysis when opening Chords panel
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

  // Keep editable sheet synced with freshly analyzed chords when user hasn't saved custom text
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

  // Detect instrumental pause (Auvalys lys_dots)
  const nextLine = activeIndex >= 0 ? syncedLines[activeIndex + 1] : syncedLines[0];
  const prevLineTime = activeIndex >= 0 ? syncedLines[activeIndex].timeMs : 0;
  const gapToNextMs = nextLine ? nextLine.timeMs - shiftedMs : 0;
  const totalGapMs = nextLine ? nextLine.timeMs - prevLineTime : 0;
  const showInstrumentalDots =
    settings.lyricsDotsInPauses &&
    syncedLines.length > 0 &&
    ((activeIndex === -1 && nextLine && nextLine.timeMs >= 4000 && shiftedMs > 500) ||
      (activeIndex >= 0 && totalGapMs >= 6500 && gapToNextMs >= 2000 && shiftedMs - prevLineTime >= 3200));

  // Real-time active chord segment matching playback time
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
  const activeChordRaw = activeSegIdx >= 0 ? segments[activeSegIdx].chord : null;
  const nextChordRaw = activeSegIdx >= 0 && activeSegIdx + 1 < segments.length ? segments[activeSegIdx + 1].chord : null;
  const activeChordDisplay = activeChordRaw ? transposeChord(activeChordRaw, chordShift) : null;
  const nextChordDisplay = nextChordRaw ? transposeChord(nextChordRaw, chordShift) : null;

  useEffect(() => {
    if (rightPanel === 'lyrics' && settings.lyricsFollowSung && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: settings.smoothMotion ? 'smooth' : 'auto', block: 'center' });
    }
  }, [activeIndex, rightPanel, settings.lyricsFollowSung, settings.smoothMotion]);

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

  const quickPrompts = isId
    ? ['Putar lagu galau', 'Ke reff', 'Buka chord', 'Timer tidur 30 menit', 'Buat playlist santai', 'Nyalakan hitam pekat']
    : ['Play sad mix', 'Jump to chorus', 'Open chords', 'Sleep timer 30 minutes', 'Make a calm playlist', 'Turn on pure black'];

  const transposedSheet = transposeChordSheet(chordText, chordShift);
  const uniqueChords =
    segments.length > 0 && !hasCustomSheet
      ? Array.from(new Set(segments.map((s) => transposeChord(s.chord, chordShift))))
      : extractUniqueChords(transposedSheet);

  return (
    <aside className="right-drawer" aria-label="Studio panel">
      <div className="drawer-header">
        <div className="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'lyrics'}
            className={`tab-btn${rightPanel === 'lyrics' ? ' active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setRightPanel('lyrics')}
          >
            {copy.player.lyrics}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'chords'}
            className={`tab-btn${rightPanel === 'chords' ? ' active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setRightPanel('chords')}
          >
            Chord
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'queue'}
            className={`tab-btn${rightPanel === 'queue' ? ' active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setRightPanel('queue')}
          >
            {copy.player.queue} ({queue.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightPanel === 'tanya'}
            className={`tab-btn${rightPanel === 'tanya' ? ' active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setRightPanel('tanya')}
          >
            Tanya
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={() => setRightPanel('closed')} aria-label="Close panel">
          <IconClose size={16} />
        </button>
      </div>

      {/* ---- LYRICS TAB (Multi-Provider Switcher + Instrumental Pause Dots + Cached/Auto Translate) ---- */}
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
              <button type="button" className="btn-secondary" onClick={() => refreshLyrics(currentSong, 'LRCLIB')}>
                <IconRefresh size={14} /> {copy.lyrics.retry}
              </button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                <select
                  className="select-input"
                  style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                  value={lyrics.source}
                  aria-label={copy.lyrics.source}
                  onChange={(e) => refreshLyrics(currentSong, e.target.value)}
                >
                  {(lyrics.availableSources ?? ['LRCLIB', 'BetterLyrics', 'Paxsenix', 'LrcRed', 'Kugou', 'YouTube Music']).map((src) => (
                    <option key={src} value={src}>
                      {copy.lyrics.source}: {src}
                    </option>
                  ))}
                </select>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <button type="button" className="btn-ghost" style={{ minHeight: 28, fontSize: 12 }} onClick={() => adjustLyricsShift(-250)}>
                    -0.25s
                  </button>
                  <span className="tanya-meta-chip">
                    {lyrics.timingShiftMs >= 0 ? '+' : ''}
                    {(lyrics.timingShiftMs / 1000).toFixed(2)}s
                  </span>
                  <button type="button" className="btn-ghost" style={{ minHeight: 28, fontSize: 12 }} onClick={() => adjustLyricsShift(250)}>
                    +0.25s
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, minHeight: 32, fontSize: 12 }}
                  onClick={runLyricsTranslation}
                  disabled={translating}
                >
                  {translating ? copy.lyrics.translating : `${copy.lyrics.translate} (${settings.translationTargetLang.toUpperCase()})`}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 32, fontSize: 12 }}
                  onClick={() => setActiveTab('studio')}
                >
                  {isId ? 'Kartu' : 'Card'}
                </button>
              </div>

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
                    const isActive = i === activeIndex;
                    const rom = romanizedLines[i];
                    const tr = translatedLines[i];
                    const showMain = settings.romanizeMode === 'instead' && rom ? rom : line.text;
                    const showSubRom = settings.romanizeMode === 'under' && rom ? rom : '';
                    return (
                      <button
                        key={`${line.timeMs}_${i}`}
                        ref={isActive ? activeLineRef : null}
                        type="button"
                        className={`lyric-line-btn${isActive ? ' active' : settings.lyricsSoftOthers ? ' soft' : ''}`}
                        style={{
                          fontSize: `${Math.max(14, settings.lyricsFontSize - 3)}px`,
                          textAlign: line.isDuetAlt ? 'right' : 'left',
                        }}
                        onClick={() => seekTo(Math.max(0, (line.timeMs - lyrics.timingShiftMs) / 1000))}
                      >
                        <span>{showMain}</span>
                        {showSubRom && <span className="lyric-roman">{showSubRom}</span>}
                        {tr && <span className="lyric-trans">{tr}</span>}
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

      {/* ---- REAL AUDIO CHORD VIEWER TAB (AuvalysChord parity) ---- */}
      {rightPanel === 'chords' && (
        <div className="drawer-body">
          {!currentSong ? (
            <div className="state-box">
              <p className="state-title">{copy.player.noTrack}</p>
              <p className="state-body">{copy.player.selectTrack}</p>
            </div>
          ) : (
            <>
              {/* Key + BPM + Audio Analyze Trigger */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {chordAnalysis ? (
                    <>
                      <span className="tanya-meta-chip">
                        Key: {transposeChord(chordAnalysis.keyLabel.split(' ')[0], chordShift)}{' '}
                        {chordAnalysis.keyLabel.split(' ')[1] || ''}
                      </span>
                      <span className="tanya-meta-chip">{chordAnalysis.bpm} BPM</span>
                    </>
                  ) : currentSongMood ? (
                    <span className="tanya-meta-chip">{currentSongMood.bpm} BPM</span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 11.5, padding: '0 10px' }}
                  disabled={analyzingChords || !streamInfo?.url}
                  onClick={() => runChordAnalysis(true)}
                >
                  <IconWave size={13} />
                  {analyzingChords
                    ? isId
                      ? 'Menganalisis...'
                      : 'Analyzing...'
                    : chordAnalysis
                      ? isId
                        ? 'Analisis Ulang'
                        : 'Re-analyze'
                      : isId
                        ? 'Analisis Audio'
                        : 'Analyze Audio'}
                </button>
              </div>

              {/* Transpose & Capo Controls */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Transpose</span>
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, padding: '0 7px' }} onClick={() => setTranspose((t) => Math.max(-6, t - 1))}>
                    -1
                  </button>
                  <span className="tanya-meta-chip">{transpose >= 0 ? `+${transpose}` : transpose}</span>
                  <button type="button" className="btn-ghost" style={{ minHeight: 26, padding: '0 7px' }} onClick={() => setTranspose((t) => Math.min(6, t + 1))}>
                    +1
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Capo</span>
                  <select
                    className="select-input"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                    value={capo}
                    onChange={(e) => setCapo(parseInt(e.target.value, 10))}
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
                      <option key={c} value={c}>
                        {c === 0 ? 'Off' : `Fret ${c}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live Active Chord Spotlight */}
              {analyzingChords && !chordAnalysis && (
                <div className="panel-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    {isId ? 'Mendeteksi chromagram, nada dasar, dan progresi chord dari audio...' : 'Detecting chromagram, key, and chord progression from audio...'}
                  </div>
                  <div className="skeleton-line" style={{ width: '75%' }} />
                  <div className="skeleton-line" style={{ width: '55%' }} />
                </div>
              )}

              {activeChordDisplay && (
                <div className="chord-live-spotlight">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {isId ? 'Chord sekarang' : 'Now playing'}
                    </span>
                    <div className="chord-live-big">{activeChordDisplay}</div>
                    {nextChordDisplay && (
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {isId ? 'Berikutnya' : 'Next'}: <strong style={{ color: 'var(--ink)' }}>{nextChordDisplay}</strong>
                      </span>
                    )}
                  </div>
                  <GuitarChordSvg name={activeChordDisplay} />
                </div>
              )}

              {/* Clickable Synced Chord Timeline */}
              {segments.length > 0 && !editingChords && (
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 6 }}>
                    {isId ? 'Timeline Chord Sinkron (klik untuk lompat)' : 'Synced Chord Timeline (click to seek)'}
                  </div>
                  <div className="chord-timeline-strip">
                    {segments.map((seg, idx) => {
                      const label = transposeChord(seg.chord, chordShift);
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

              {/* Guitar Fretboard Diagrams */}
              {uniqueChords.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {uniqueChords.slice(0, 8).map((c) => (
                    <GuitarChordSvg key={c} name={c} compact />
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {isId ? 'Lembar Chord (Hasil Analisis / Edit)' : 'Chord Sheet (Analyzed / Editable)'}
                </span>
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
                  rows={14}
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
                            {seg.slice(1, -1)}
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

      {/* ---- QUEUE TAB (Auvalys QueueStore: Lock, Smart Radio status, Reorder Up/Down) ---- */}
      {rightPanel === 'queue' && (
        <div className="drawer-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{copy.queue.upNext}</span>
              {radioLoading && <span className="tanya-meta-chip">{isId ? 'Radio...' : 'Radio...'}</span>}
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
                        title={isId ? 'Naikkan urutan' : 'Move up'}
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
                        title={isId ? 'Turunkan urutan' : 'Move down'}
                        aria-label="Move down"
                      >
                        <IconArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={() => removeFromQueue(idx)}
                        title={copy.queue.remove}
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
              <p className="tanya-reply">
                {isId ? lastTanya.replyId : lastTanya.replyEn}
              </p>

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
                        else if (fm.id === 'screen.live' || fm.id === 'screen.temu' || fm.id === 'screen.tebak') setActiveTab('social');
                        else if (fm.id === 'screen.rilis') setActiveTab('rilis');
                        else if (fm.id === 'player.chord') setRightPanel('chords');
                        else {
                          setSettingsSection(
                            fm.page?.includes('look')
                              ? 'look'
                              : fm.page?.includes('sound')
                                ? 'sound'
                                : fm.page?.includes('lyric')
                                  ? 'lyrics'
                                  : fm.page?.includes('data')
                                    ? 'data'
                                    : 'general'
                          );
                          setActiveTab('settings');
                        }
                      }}
                    >
                      <span>{isId ? fm.titleId : fm.titleEn}</span>
                      <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{fm.page || 'Menu'}</span>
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
