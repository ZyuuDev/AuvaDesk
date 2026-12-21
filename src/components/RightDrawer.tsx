import React, { useEffect, useRef, useState } from 'react';
import {
  buildTemplateChordSheet,
  extractUniqueChords,
  lookupDiagram,
  transposeChordSheet,
} from '@shared/chords';
import { useApp } from '../context/AppContext';
import { IconClose, IconRefresh, IconTanya, IconTrash } from './Icons';

function GuitarChordSvg({ name }: { name: string }) {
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
        padding: '6px 8px',
        borderRadius: 10,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        width: 78,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--accent-text)', marginBottom: 3 }}>{name}</div>
      <svg width="62" height="68" viewBox="0 0 62 68" aria-label={`Guitar diagram ${name}`}>
        {/* Nut or base fret */}
        {base === 1 ? (
          <rect x="8" y="12" width="46" height="3" fill="var(--ink)" />
        ) : (
          <text x="1" y="23" fontSize="9" fill="var(--ink-muted)" fontFamily="monospace">
            {base}f
          </text>
        )}
        {/* 5 fret lines */}
        {[0, 1, 2, 3, 4].map((r) => (
          <line key={r} x1="8" y1={14 + r * 12} x2="54" y2={14 + r * 12} stroke="var(--border-strong)" strokeWidth="1" />
        ))}
        {/* 6 strings */}
        {[0, 1, 2, 3, 4, 5].map((s) => (
          <line key={s} x1={8 + s * 9.2} y1="14" x2={8 + s * 9.2} y2="62" stroke="var(--ink-subtle)" strokeWidth="1" />
        ))}
        {/* Finger positions */}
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
    copy,
    currentSong,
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
    queue,
    queueIndex,
    playSong,
    removeFromQueue,
    clearQueue,
    lastTanya,
    askAndRunTanya,
    setActiveTab,
    setSettingsSection,
    showToast,
  } = useApp();

  const [tanyaInput, setTanyaInput] = useState('');
  const [tanyaBusy, setTanyaBusy] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  // Chord Viewer state
  const [chordText, setChordText] = useState('');
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(0);
  const [editingChords, setEditingChords] = useState(false);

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
      } else {
        const lyrLines =
          lyrics?.synced && lyrics.synced.length > 0
            ? lyrics.synced.map((l) => l.text)
            : (lyrics?.plain ?? '').split('\n').filter(Boolean);
        setChordText(buildTemplateChordSheet(currentSong.title, currentSong.artistNames, lyrLines));
        setTranspose(0);
        setCapo(0);
      }
      setEditingChords(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentSong?.id, rightPanel, lyrics]);

  const syncedLines = lyrics?.synced ?? [];
  const shiftedMs = currentTime * 1000 + (lyrics?.timingShiftMs ?? 0);
  let activeIndex = -1;
  for (let i = 0; i < syncedLines.length; i++) {
    if (shiftedMs >= syncedLines[i].timeMs) activeIndex = i;
    else break;
  }

  useEffect(() => {
    if (rightPanel === 'lyrics' && settings.lyricsFollowSung && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: settings.smoothMotion ? 'smooth' : 'auto', block: 'center' });
    }
  }, [activeIndex, rightPanel, settings.lyricsFollowSung, settings.smoothMotion]);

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

  const quickPrompts =
    settings.language === 'id'
      ? ['Putar lagu Tulus', 'Buka equalizer', 'Nyalakan hitam pekat', 'Buat poster', 'Main Tebak Lagu', 'Buka chord']
      : ['Play Tulus', 'Open equalizer', 'Turn on pure black', 'Open poster studio', 'Play Guess the Song', 'Open chords'];

  const transposedSheet = transposeChordSheet(chordText, transpose - capo);
  const uniqueChords = extractUniqueChords(transposedSheet);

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

      {/* ---- LYRICS TAB ---- */}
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
              <button type="button" className="btn-secondary" onClick={() => refreshLyrics(currentSong)}>
                <IconRefresh size={14} /> {copy.lyrics.retry}
              </button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="tanya-meta-chip">
                  {copy.lyrics.source}: {lyrics.source}
                </span>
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
                  {settings.language === 'id' ? 'Kartu' : 'Card'}
                </button>
              </div>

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

      {/* ---- CHORD VIEWER TAB ---- */}
      {rightPanel === 'chords' && (
        <div className="drawer-body">
          {!currentSong ? (
            <div className="state-box">
              <p className="state-title">{copy.player.noTrack}</p>
              <p className="state-body">{copy.player.selectTrack}</p>
            </div>
          ) : (
            <>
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

              {/* Guitar Fretboard Diagrams */}
              {uniqueChords.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {uniqueChords.slice(0, 8).map((c) => (
                    <GuitarChordSvg key={c} name={c} />
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {settings.language === 'id' ? 'Progresi Chord' : 'Chord Sheet'}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, fontSize: 12 }}
                  onClick={async () => {
                    if (editingChords) {
                      await window.auva.saveChordSheet({
                        songId: currentSong.id,
                        keyLabel: uniqueChords[0] || 'C',
                        capo,
                        transpose,
                        content: chordText,
                        updatedAt: Date.now(),
                      });
                      setEditingChords(false);
                      showToast(settings.language === 'id' ? 'Chord disimpan ke Pustaka.' : 'Chords saved.');
                    } else {
                      setEditingChords(true);
                    }
                  }}
                >
                  {editingChords ? (settings.language === 'id' ? 'Simpan' : 'Save') : 'Edit'}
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

      {/* ---- QUEUE TAB ---- */}
      {rightPanel === 'queue' && (
        <div className="drawer-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{copy.queue.upNext}</span>
            {queue.length > 1 && (
              <button type="button" className="btn-ghost" onClick={clearQueue}>
                {copy.queue.clear}
              </button>
            )}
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
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeFromQueue(idx)}
                      title={copy.queue.remove}
                      aria-label={copy.queue.remove}
                    >
                      <IconTrash size={14} />
                    </button>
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
                placeholder={settings.language === 'id' ? 'Tanya atau suruh sesuatu...' : 'Ask or command something...'}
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
                {settings.language === 'id' ? lastTanya.replyId : lastTanya.replyEn}
              </p>

              {lastTanya.problemMatch && (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong>{settings.language === 'id' ? lastTanya.problemMatch.titleId : lastTanya.problemMatch.titleEn}</strong>
                  <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                    {(settings.language === 'id' ? lastTanya.problemMatch.checksId : lastTanya.problemMatch.checksEn).map((c, idx) => (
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
                      <span>{settings.language === 'id' ? fm.titleId : fm.titleEn}</span>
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
