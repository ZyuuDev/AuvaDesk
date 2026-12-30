import React, { useEffect, useState } from 'react';
import { transposeChord } from '@shared/chords';
import type { LyricLine, StageConfig, StageLyricStyle } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatDurationSummary, formatTime } from '../utils/format';
import {
  IconClose,
  IconHeart,
  IconNext,
  IconNote,
  IconPause,
  IconPlay,
  IconPrev,
  IconRadio,
  IconRepeat,
  IconSettings,
  IconShuffle,
  IconTimer,
} from './Icons';
import { GuitarChordSvg } from './RightDrawer';
import { StageEdgeCanvas } from './CanvasVisuals';

const STAGE_STYLE_LABELS: Array<{ id: StageLyricStyle; idName: string; enName: string }> = [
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

const DEFAULT_STAGE_CONFIG: StageConfig = {
  lyricStyle: 'stack3d',
  showClock: true,
  showQueueLeft: false,
  showLyricsRight: true,
  edgeGlow: true,
  glowStrength: 0.72,
  darkenBg: 0.45,
  liquidGlass: true,
  followCursor: true,
  backdropMode: 'coverflow3d',
};

function StageLyricsRenderer({
  style,
  syncedLines,
  plainText,
  activeIdx,
  shiftedMs,
  romanizedLines,
  translatedLines,
  romanizeMode,
  onSeekLine,
  fontSize,
  emptyLabel,
}: {
  style: StageLyricStyle;
  syncedLines: LyricLine[];
  plainText: string | null;
  activeIdx: number;
  shiftedMs: number;
  romanizedLines: string[];
  translatedLines: string[];
  romanizeMode: 'off' | 'under' | 'instead';
  onSeekLine: (line: LyricLine) => void;
  fontSize: number;
  emptyLabel: string;
}) {
  if (syncedLines.length === 0) {
    return (
      <div className="state-box" style={{ background: 'rgba(20,20,26,0.52)', borderColor: 'rgba(255,255,255,0.12)' }}>
        <p className="state-body" style={{ whiteSpace: 'pre-wrap', color: 'rgba(244,244,246,0.78)' }}>
          {plainText || emptyLabel}
        </p>
      </div>
    );
  }

  const curIdx = Math.max(0, activeIdx);
  const curLine = syncedLines[curIdx];
  const nextLine = syncedLines[curIdx + 1];
  const lineStart = curLine?.timeMs ?? 0;
  const lineEnd = nextLine ? nextLine.timeMs : lineStart + 4500;
  const lineProgress = Math.max(0, Math.min(1, (shiftedMs - lineStart) / Math.max(400, lineEnd - lineStart)));

  const displayMain = (i: number) =>
    romanizeMode === 'instead' && romanizedLines[i] ? romanizedLines[i] : syncedLines[i]?.text || '';

  // 3D Styles: stack3d, tunnel3d, wheel3d
  if (style === 'stack3d' || style === 'tunnel3d' || style === 'wheel3d') {
    const windowIndices: number[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const idx = curIdx + offset;
      if (idx >= 0 && idx < syncedLines.length) windowIndices.push(idx);
    }
    return (
      <div className={`stage-3d-viewport stage-3d-${style}`}>
        {windowIndices.map((idx) => {
          const offset = idx - curIdx;
          const abs = Math.abs(offset);
          let transform = '';
          let opacity = Math.max(0.16, 1 - abs * 0.24);
          if (style === 'stack3d') {
            transform = `translateY(${offset * 66}px) translateZ(${-abs * 75}px) rotateX(${offset * -10}deg) scale(${1 - abs * 0.09})`;
          } else if (style === 'tunnel3d') {
            const z = offset === 0 ? 40 : offset < 0 ? 150 + abs * 60 : -abs * 140;
            opacity = offset < 0 ? Math.max(0.08, 0.32 - abs * 0.1) : Math.max(0.14, 1 - abs * 0.25);
            transform = `translateY(${offset * 52}px) translateZ(${z}px) scale(${offset === 0 ? 1.06 : Math.max(0.65, 1 - abs * 0.12)})`;
          } else {
            // wheel3d cylindrical barrel
            const deg = offset * 24;
            transform = `rotateX(${-deg}deg) translateZ(195px)`;
            opacity = Math.max(0.14, 1 - abs * 0.26);
          }
          return (
            <button
              key={`${syncedLines[idx].timeMs}_${idx}`}
              type="button"
              className={`stage-3d-line${offset === 0 ? ' active' : ''}`}
              style={{
                transform,
                opacity,
                fontSize: `${offset === 0 ? fontSize + 10 : fontSize + 1}px`,
              }}
              onClick={() => onSeekLine(syncedLines[idx])}
            >
              <span>{displayMain(idx)}</span>
              {offset === 0 && romanizeMode === 'under' && romanizedLines[idx] && (
                <span className="lyric-roman">{romanizedLines[idx]}</span>
              )}
              {offset === 0 && translatedLines[idx] && <span className="lyric-trans">{translatedLines[idx]}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  // Word-by-word kinetic spotlight
  if (style === 'word') {
    const words = curLine.words && curLine.words.length > 0
      ? curLine.words
      : displayMain(curIdx)
          .split(/\s+/)
          .filter(Boolean)
          .map((w, wi, arr) => ({
            timeMs: lineStart + ((lineEnd - lineStart) * wi) / Math.max(1, arr.length),
            text: w,
          }));
    let activeWordIdx = 0;
    for (let wi = 0; wi < words.length; wi++) {
      if (shiftedMs >= words[wi].timeMs) activeWordIdx = wi;
    }
    return (
      <div className="stage-word-view">
        <div className="stage-word-hero">
          {words.map((w, wi) => (
            <span
              key={wi}
              className={`stage-word-token${wi === activeWordIdx ? ' current' : wi < activeWordIdx ? ' sung' : ''}`}
            >
              {w.text}{' '}
            </span>
          ))}
        </div>
        {translatedLines[curIdx] && <div className="stage-sub-caption">{translatedLines[curIdx]}</div>}
        {nextLine && <div className="stage-next-preview">{nextLine.text}</div>}
      </div>
    );
  }

  // Cinema lower-third subtitle presentation
  if (style === 'cinema') {
    return (
      <div className="stage-cinema-view">
        <div className="stage-cinema-bar">
          <div className="stage-cinema-line" style={{ fontSize: `${fontSize + 9}px` }}>
            {displayMain(curIdx)}
          </div>
          {romanizeMode === 'under' && romanizedLines[curIdx] && (
            <div className="lyric-roman" style={{ fontSize: 15 }}>{romanizedLines[curIdx]}</div>
          )}
          {translatedLines[curIdx] && (
            <div className="stage-sub-caption" style={{ marginTop: 6 }}>{translatedLines[curIdx]}</div>
          )}
        </div>
        {nextLine && <div className="stage-next-preview" style={{ opacity: 0.55 }}>{nextLine.text}</div>}
      </div>
    );
  }

  // Typewriter character-by-character reveal
  if (style === 'typewriter') {
    const full = displayMain(curIdx);
    const chars = Math.max(1, Math.min(full.length, Math.ceil(full.length * Math.min(1, lineProgress * 1.25))));
    return (
      <div className="stage-typewriter-view">
        <div className="stage-typewriter-line" style={{ fontSize: `${fontSize + 8}px` }}>
          {full.slice(0, chars)}
          <span className="typewriter-caret" aria-hidden="true" />
        </div>
        {translatedLines[curIdx] && <div className="stage-sub-caption">{translatedLines[curIdx]}</div>}
        {nextLine && <div className="stage-next-preview">{nextLine.text}</div>}
      </div>
    );
  }

  // Card focused verse card
  if (style === 'card') {
    const slice = syncedLines.slice(Math.max(0, curIdx - 1), Math.min(syncedLines.length, curIdx + 3));
    const baseIdx = Math.max(0, curIdx - 1);
    return (
      <div className="stage-lyric-card-box">
        {slice.map((line, off) => {
          const i = baseIdx + off;
          const isAct = i === curIdx;
          return (
            <button
              key={`${line.timeMs}_${i}`}
              type="button"
              className={`lyric-line-btn${isAct ? ' active' : ' soft'}`}
              style={{ fontSize: `${isAct ? fontSize + 5 : fontSize - 1}px`, textAlign: 'center' }}
              onClick={() => onSeekLine(line)}
            >
              <span>{displayMain(i)}</span>
              {isAct && translatedLines[i] && <span className="lyric-trans">{translatedLines[i]}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  // Block or Line (standard scrollable synced list)
  const isBlock = style === 'block';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isBlock ? 6 : 16 }}>
      {syncedLines.map((line, i) => {
        const isAct = i === activeIdx;
        return (
          <button
            key={`${line.timeMs}_${i}`}
            type="button"
            className={`lyric-line-btn${isAct ? ' active' : ' soft'}`}
            style={{ fontSize: `${isAct ? fontSize + (isBlock ? 2 : 5) : fontSize}px` }}
            onClick={() => onSeekLine(line)}
          >
            <span>{displayMain(i)}</span>
            {romanizeMode === 'under' && romanizedLines[i] && <span className="lyric-roman">{romanizedLines[i]}</span>}
            {translatedLines[i] && <span className="lyric-trans">{translatedLines[i]}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function StageOverlays() {
  const {
    overlay,
    setOverlay,
    settings,
    updateSettings,
    copy,
    currentSong,
    currentSongMood,
    streamInfo,
    chorusMarks,
    chordAnalysis,
    analyzingChords,
    runChordAnalysis,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    queue,
    queueIndex,
    playSong,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    jumpToReff,
    toggleShuffle,
    cycleRepeat,
    startRadioFor,
    likedSet,
    toggleLike,
    lyrics,
    romanizedLines,
    translatedLines,
    sleepRemainingSec,
    stats,
    playlists,
    playlistPickerSong,
    setPlaylistPickerSong,
    refreshLibrary,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [clock, setClock] = useState(() => new Date());
  const [newPlName, setNewPlName] = useState('');
  const [expandedTab, setExpandedTab] = useState<'lyrics' | 'chords' | 'queue'>('lyrics');
  const [stageConfigOpen, setStageConfigOpen] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const stageCfg: StageConfig = { ...DEFAULT_STAGE_CONFIG, ...(settings.stageConfig ?? {}) };

  const patchStageCfg = (patch: Partial<StageConfig>) => {
    updateSettings({ stageConfig: { ...stageCfg, ...patch } });
  };

  useEffect(() => {
    if (overlay !== 'ambient' && overlay !== 'night' && overlay !== 'stage' && overlay !== 'screensaver') return;
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [overlay]);

  const syncedLines = lyrics?.synced ?? [];
  const shiftedMs = currentTime * 1000 + (lyrics?.timingShiftMs ?? 0);
  let activeIdx = -1;
  for (let i = 0; i < syncedLines.length; i++) {
    if (shiftedMs >= syncedLines[i].timeMs) activeIdx = i;
    else break;
  }

  const timeStr = `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
  const prevSong = queueIndex > 0 ? queue[queueIndex - 1] : null;
  const nextSong = queueIndex >= 0 && queueIndex < queue.length - 1 ? queue[queueIndex + 1] : null;

  return (
    <>
      {/* 0. MODE PANGGUNG (Fullscreen 3D Stage Mode - Shortcut P) */}
      {overlay === 'stage' && currentSong && (
        <div
          className={`overlay-full overlay-stage${stageCfg.liquidGlass ? ' stage-glass' : ''}${stageCfg.edgeGlow ? ' stage-edge-glow' : ''}`}
          role="dialog"
          aria-label={isId ? 'Mode Panggung' : 'Stage Mode'}
          style={{
            ['--stage-glow-alpha' as string]: String(stageCfg.glowStrength),
            ['--stage-darken' as string]: String(stageCfg.darkenBg),
          }}
          onMouseMove={(e) => {
            if (!stageCfg.followCursor) return;
            const nx = (e.clientX / window.innerWidth - 0.5) * 16;
            const ny = (e.clientY / window.innerHeight - 0.5) * -12;
            setTilt({ rx: ny, ry: nx });
          }}
        >
          {/* Dynamic Backdrop Layer (honors settings.movingCover) */}
          {stageCfg.backdropMode === 'aurora' ? (
            <div className="stage-aurora-bg" aria-hidden="true" />
          ) : (
            currentSong.thumbnailUrl && (
              <img
                className={`expanded-backdrop-blur${settings.movingCover !== false ? ' screensaver-drift' : ''}`}
                style={{ opacity: 0.34 }}
                src={currentSong.thumbnailUrl}
                alt=""
                aria-hidden="true"
              />
            )
          )}
          <div className="stage-darken-scrim" style={{ background: `rgba(6, 6, 10, ${stageCfg.darkenBg})` }} aria-hidden="true" />
          {stageCfg.edgeGlow && (
            <StageEdgeCanvas
              active={isPlaying}
              accentRgb={getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '59, 149, 210'}
            />
          )}

          {/* Top Bar */}
          <div className="stage-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="tanya-meta-chip" style={{ background: 'rgba(20,20,28,0.65)', color: '#f4f4f6' }}>
                {isId ? 'Mode Panggung' : 'Stage Mode'}
              </span>
              {stageCfg.showClock && (
                <span className="tanya-meta-chip" style={{ fontFamily: 'var(--font-mono)', background: 'rgba(20,20,28,0.65)', color: '#f4f4f6' }}>
                  {timeStr}
                </span>
              )}
              {settings.chorusMarks && chorusMarks.length > 0 && (
                <button type="button" className="reff-pill-btn" onClick={jumpToReff}>
                  {isId ? 'Ke Reff' : 'To Chorus'}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="preset-chips" style={{ gap: 4 }}>
                {STAGE_STYLE_LABELS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`preset-chip${stageCfg.lyricStyle === st.id ? ' active' : ''}`}
                    style={{ padding: '4px 8px', fontSize: 11.5 }}
                    onClick={() => patchStageCfg({ lyricStyle: st.id })}
                  >
                    {isId ? st.idName : st.enName}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`btn-secondary${stageConfigOpen ? ' active' : ''}`}
                style={{ minHeight: 32, padding: '0 10px' }}
                onClick={() => setStageConfigOpen((o) => !o)}
              >
                <IconSettings size={14} /> {isId ? 'Atur panggung' : 'Stage setup'}
              </button>
              <button type="button" className="btn-secondary" style={{ minHeight: 32, padding: '0 10px' }} onClick={() => setOverlay('none')}>
                <IconClose size={14} /> Esc
              </button>
            </div>
          </div>

          {/* Stage Config Popover */}
          {stageConfigOpen && (
            <div className="stage-config-popover">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5 }}>{isId ? 'Pengaturan Mode Panggung' : 'Stage Configuration'}</strong>
                <button type="button" className="icon-btn" onClick={() => setStageConfigOpen(false)} aria-label="Close">
                  <IconClose size={14} />
                </button>
              </div>
              <div>
                <div className="setting-label" style={{ fontSize: 12, marginBottom: 4 }}>{isId ? 'Latar belakang' : 'Backdrop'}</div>
                <div className="preset-chips">
                  {(
                    [
                      ['coverflow3d', 'CoverFlow 3D'],
                      ['aurora', 'Aurora'],
                      ['cover', isId ? 'Sampul Blur' : 'Blurred Cover'],
                    ] as Array<[StageConfig['backdropMode'], string]>
                  ).map(([m, lbl]) => (
                    <button key={m} type="button" className={`preset-chip${stageCfg.backdropMode === m ? ' active' : ''}`} onClick={() => patchStageCfg({ backdropMode: m })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12.5 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.showQueueLeft} onChange={(e) => patchStageCfg({ showQueueLeft: e.target.checked })} />
                  <span>{isId ? 'Antrean kiri' : 'Left queue'}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.showLyricsRight} onChange={(e) => patchStageCfg({ showLyricsRight: e.target.checked })} />
                  <span>{isId ? 'Panel lirik' : 'Lyrics panel'}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.edgeGlow} onChange={(e) => patchStageCfg({ edgeGlow: e.target.checked })} />
                  <span>{isId ? 'Cahaya tepi' : 'Edge glow'}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.liquidGlass} onChange={(e) => patchStageCfg({ liquidGlass: e.target.checked })} />
                  <span>Liquid Glass</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.followCursor} onChange={(e) => patchStageCfg({ followCursor: e.target.checked })} />
                  <span>{isId ? 'Ikuti kursor' : 'Follow cursor'}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={stageCfg.showClock} onChange={(e) => patchStageCfg({ showClock: e.target.checked })} />
                  <span>{isId ? 'Jam digital' : 'Digital clock'}</span>
                </label>
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>{isId ? 'Gelapkan latar' : 'Darken backdrop'}: {Math.round(stageCfg.darkenBg * 100)}%</span>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.05}
                  value={stageCfg.darkenBg}
                  onChange={(e) => patchStageCfg({ darkenBg: parseFloat(e.target.value) })}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>{isId ? 'Kekuatan cahaya tepi' : 'Edge glow intensity'}: {Math.round(stageCfg.glowStrength * 100)}%</span>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={stageCfg.glowStrength}
                  onChange={(e) => patchStageCfg({ glowStrength: parseFloat(e.target.value) })}
                />
              </label>
            </div>
          )}

          {/* Main 3-Column Stage Layout */}
          <div
            className="stage-body-grid"
            style={{
              gridTemplateColumns: `${stageCfg.showQueueLeft ? '260px ' : ''}minmax(320px, 1fr)${stageCfg.showLyricsRight ? ' minmax(380px, 1.25fr)' : ''}`,
            }}
          >
            {/* Optional Left Queue */}
            {stageCfg.showQueueLeft && (
              <div className="stage-side-panel">
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, color: '#f4f4f6' }}>
                  {copy.player.queue} ({queue.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
                  {queue.map((song, idx) => (
                    <button
                      key={`${song.id}_${idx}`}
                      type="button"
                      className={`track-row${idx === queueIndex ? ' playing' : ''}`}
                      style={{ textAlign: 'left', color: '#f4f4f6' }}
                      onClick={() => playSong(song, queue)}
                    >
                      <div className="track-thumb-wrap" style={{ width: 38, height: 38 }}>
                        {song.thumbnailUrl && <img className="track-thumb" src={song.thumbnailUrl} alt="" />}
                      </div>
                      <div className="track-info">
                        <div className="track-title" style={{ color: idx === queueIndex ? 'var(--accent-text)' : '#f4f4f6' }}>{song.title}</div>
                        <div className="track-artist">{song.artistNames}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Center Artwork (CoverFlow 3D or Solo) + Transport */}
            <div className="stage-center-col">
              <div className="stage-coverflow-wrap">
                {stageCfg.backdropMode === 'coverflow3d' && prevSong?.thumbnailUrl && (
                  <button
                    type="button"
                    className="coverflow-wing left"
                    onClick={playPrev}
                    title={prevSong.title}
                    aria-label={prevSong.title}
                  >
                    <img src={prevSong.thumbnailUrl} alt="" />
                  </button>
                )}

                <div
                  className="stage-hero-cover"
                  style={{
                    transform: stageCfg.followCursor
                      ? `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`
                      : undefined,
                  }}
                >
                  {currentSong.thumbnailUrl ? (
                    <img src={currentSong.thumbnailUrl} alt={currentSong.title} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <IconNote size={64} />
                    </div>
                  )}
                </div>

                {stageCfg.backdropMode === 'coverflow3d' && nextSong?.thumbnailUrl && (
                  <button
                    type="button"
                    className="coverflow-wing right"
                    onClick={playNext}
                    title={nextSong.title}
                    aria-label={nextSong.title}
                  >
                    <img src={nextSong.thumbnailUrl} alt="" />
                  </button>
                )}
              </div>

              <div style={{ textAlign: 'center', maxWidth: 460 }}>
                <h2 className="display-title" style={{ fontSize: 30, color: '#ffffff' }}>{currentSong.title}</h2>
                <p className="page-subtitle" style={{ fontSize: 15, color: 'rgba(244,244,246,0.75)' }}>{currentSong.artistNames}</p>
              </div>

              <div style={{ width: 'min(440px, 92%)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="seek-row">
                  <span className="time-code" style={{ color: 'rgba(244,244,246,0.75)' }}>{formatTime(currentTime)}</span>
                  <div className="seek-track-wrap">
                    <input
                      type="range"
                      className="seek-range"
                      min={0}
                      max={duration || currentSong.durationSec || 100}
                      step={0.5}
                      value={currentTime}
                      onChange={(e) => seekTo(parseFloat(e.target.value))}
                      aria-label="Seek stage player"
                    />
                  </div>
                  <span className="time-code" style={{ color: 'rgba(244,244,246,0.75)', textAlign: 'right' }}>
                    {formatTime(duration || currentSong.durationSec)}
                  </span>
                </div>
                <div className="transport-row" style={{ justifyContent: 'center', gap: 12 }}>
                  <button type="button" className={`icon-btn${shuffle ? ' active' : ''}`} style={{ color: '#f4f4f6' }} onClick={toggleShuffle} aria-label="Shuffle">
                    <IconShuffle size={18} />
                  </button>
                  <button type="button" className="icon-btn" style={{ color: '#f4f4f6' }} onClick={playPrev} aria-label="Previous">
                    <IconPrev size={22} />
                  </button>
                  <button type="button" className="play-disc" style={{ width: 54, height: 54 }} onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
                    {isPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
                  </button>
                  <button type="button" className="icon-btn" style={{ color: '#f4f4f6' }} onClick={playNext} aria-label="Next">
                    <IconNext size={22} />
                  </button>
                  <button type="button" className={`icon-btn${repeat !== 'off' ? ' active' : ''}`} style={{ color: '#f4f4f6' }} onClick={cycleRepeat} aria-label="Repeat">
                    <IconRepeat size={18} one={repeat === 'one'} />
                  </button>
                  <button type="button" className={`icon-btn${likedSet.has(currentSong.id) ? ' active' : ''}`} style={{ color: '#f4f4f6' }} onClick={() => toggleLike(currentSong)} aria-label="Like">
                    <IconHeart size={19} filled={likedSet.has(currentSong.id)} />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Kinetic / 3D Lyrics Viewport */}
            {stageCfg.showLyricsRight && (
              <div className="stage-lyrics-panel">
                <StageLyricsRenderer
                  style={stageCfg.lyricStyle}
                  syncedLines={syncedLines}
                  plainText={lyrics?.plain ?? null}
                  activeIdx={activeIdx}
                  shiftedMs={shiftedMs}
                  romanizedLines={romanizedLines}
                  translatedLines={translatedLines}
                  romanizeMode={settings.romanizeMode}
                  fontSize={settings.lyricsFontSize}
                  emptyLabel={copy.lyrics.empty}
                  onSeekLine={(line) => seekTo(Math.max(0, (line.timeMs - (lyrics?.timingShiftMs ?? 0)) / 1000))}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1. Expanded Now Playing Stage */}
      {overlay === 'expanded' && currentSong && (
        <div className="overlay-full overlay-expanded" role="dialog" aria-label={currentSong.title}>
          {currentSong.thumbnailUrl && (
            <img className="expanded-backdrop-blur" src={currentSong.thumbnailUrl} alt="" aria-hidden="true" />
          )}
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 28px', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="tanya-meta-chip">
                {streamInfo ? `${streamInfo.codec.toUpperCase()} · ${Math.round((streamInfo.bitrateBps || 0) / 1000)} kbps` : 'AuvaDesk'}
              </span>
              {(chordAnalysis?.bpm || currentSongMood?.bpm) && (
                <span className="tanya-meta-chip">{chordAnalysis?.bpm || currentSongMood?.bpm} BPM</span>
              )}
              {chordAnalysis?.keyLabel && <span className="tanya-meta-chip">{chordAnalysis.keyLabel}</span>}
              {settings.chorusMarks && chorusMarks.length > 0 && (
                <button type="button" className="reff-pill-btn" onClick={jumpToReff}>
                  {isId ? 'Lompat ke Reff' : 'Jump to Chorus'}
                </button>
              )}
              <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: '0 10px' }} onClick={() => setOverlay('stage')}>
                {isId ? 'Mode Panggung (P)' : 'Stage Mode (P)'}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="tab-bar" role="tablist">
                <button type="button" role="tab" aria-selected={expandedTab === 'lyrics'} className={`tab-btn${expandedTab === 'lyrics' ? ' active' : ''}`} onClick={() => setExpandedTab('lyrics')}>
                  {copy.player.lyrics}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={expandedTab === 'chords'}
                  className={`tab-btn${expandedTab === 'chords' ? ' active' : ''}`}
                  onClick={() => {
                    setExpandedTab('chords');
                    if (!chordAnalysis && !analyzingChords) runChordAnalysis(false);
                  }}
                >
                  Chord
                </button>
                <button type="button" role="tab" aria-selected={expandedTab === 'queue'} className={`tab-btn${expandedTab === 'queue' ? ' active' : ''}`} onClick={() => setExpandedTab('queue')}>
                  {copy.player.queue} ({queue.length})
                </button>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setOverlay('none')}>
                <IconClose size={15} /> {copy.player.collapse}
              </button>
            </div>
          </div>

          <div className="expanded-grid" style={{ position: 'relative', zIndex: 2 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
              {currentSong.thumbnailUrl ? (
                <img className="expanded-art" src={currentSong.thumbnailUrl} alt={currentSong.title} />
              ) : (
                <div className="expanded-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <IconNote size={56} />
                </div>
              )}
              <div style={{ textAlign: 'center', maxWidth: 420 }}>
                <h2 className="display-title" style={{ fontSize: 28 }}>{currentSong.title}</h2>
                <p className="page-subtitle" style={{ fontSize: 15 }}>{currentSong.artistNames}</p>
              </div>
              <div style={{ width: 'min(440px, 92%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="seek-row">
                  <span className="time-code">{formatTime(currentTime)}</span>
                  <div className="seek-track-wrap">
                    <input
                      type="range"
                      className="seek-range"
                      min={0}
                      max={duration || currentSong.durationSec || 100}
                      step={0.5}
                      value={currentTime}
                      onChange={(e) => seekTo(parseFloat(e.target.value))}
                      aria-label="Seek expanded player"
                    />
                    {settings.chorusMarks &&
                      (duration || currentSong.durationSec || 0) > 0 &&
                      chorusMarks.map((ratio, idx) => {
                        const d = duration || currentSong.durationSec || 1;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className="chorus-dot clickable"
                            style={{ left: `${ratio * 100}%` }}
                            onClick={() => seekTo(ratio * d)}
                            title={`${isId ? 'Reff' : 'Chorus'} #${idx + 1}`}
                          />
                        );
                      })}
                  </div>
                  <span className="time-code">{formatTime(duration || currentSong.durationSec)}</span>
                </div>
                <div className="transport-row" style={{ justifyContent: 'center', gap: 12 }}>
                  <button type="button" className={`icon-btn${shuffle ? ' active' : ''}`} onClick={toggleShuffle} aria-label="Shuffle">
                    <IconShuffle size={18} />
                  </button>
                  <button type="button" className="icon-btn" onClick={playPrev} aria-label="Previous">
                    <IconPrev size={22} />
                  </button>
                  <button type="button" className="play-disc" style={{ width: 54, height: 54 }} onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
                    {isPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
                  </button>
                  <button type="button" className="icon-btn" onClick={playNext} aria-label="Next">
                    <IconNext size={22} />
                  </button>
                  <button type="button" className={`icon-btn${repeat !== 'off' ? ' active' : ''}`} onClick={cycleRepeat} aria-label="Repeat">
                    <IconRepeat size={18} one={repeat === 'one'} />
                  </button>
                  <button type="button" className={`icon-btn${likedSet.has(currentSong.id) ? ' active' : ''}`} onClick={() => toggleLike(currentSong)} aria-label={copy.player.like}>
                    <IconHeart size={19} filled={likedSet.has(currentSong.id)} />
                  </button>
                  {currentSong.source === 'ytmusic' && (
                    <button type="button" className="icon-btn" onClick={() => startRadioFor(currentSong)} title={copy.player.startRadio} aria-label={copy.player.startRadio}>
                      <IconRadio size={18} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div style={{ height: '100%', maxHeight: '72vh', overflowY: 'auto', paddingRight: 16 }}>
              {expandedTab === 'lyrics' && (
                syncedLines.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: settings.lyricsLineGap }}>
                    {syncedLines.map((line, i) => (
                      <button
                        key={`${line.timeMs}_${i}`}
                        type="button"
                        className={`lyric-line-btn${i === activeIdx ? ' active' : settings.lyricsSoftOthers ? ' soft' : ''}`}
                        style={{ fontSize: `${settings.lyricsFontSize + 2}px` }}
                        onClick={() => seekTo(Math.max(0, (line.timeMs - (lyrics?.timingShiftMs ?? 0)) / 1000))}
                      >
                        <span>{settings.romanizeMode === 'instead' && romanizedLines[i] ? romanizedLines[i] : line.text}</span>
                        {settings.romanizeMode === 'under' && romanizedLines[i] && <span className="lyric-roman">{romanizedLines[i]}</span>}
                        {translatedLines[i] && <span className="lyric-trans">{translatedLines[i]}</span>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="state-box">
                    <p className="state-body" style={{ whiteSpace: 'pre-wrap' }}>{lyrics?.plain || copy.lyrics.empty}</p>
                  </div>
                )
              )}

              {expandedTab === 'chords' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {analyzingChords && !chordAnalysis ? (
                    <div className="state-box">
                      <p className="state-body">{isId ? 'Menganalisis audio untuk mendeteksi kunci & progresi chord...' : 'Analyzing audio for musical key & chord progression...'}</p>
                    </div>
                  ) : chordAnalysis && chordAnalysis.segments.length > 0 ? (
                    <>
                      {(() => {
                        const ms = currentTime * 1000;
                        const active = chordAnalysis.segments.find((s) => ms >= s.startMs && ms <= s.endMs + 300) ?? chordAnalysis.segments[0];
                        return (
                          <div className="chord-live-spotlight">
                            <div>
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{chordAnalysis.keyLabel} · {chordAnalysis.bpm} BPM</span>
                              <div className="chord-live-big" style={{ fontSize: 44 }}>{transposeChord(active.chord, 0)}</div>
                            </div>
                            <GuitarChordSvg name={active.chord} />
                          </div>
                        );
                      })()}
                      <div className="chord-timeline-strip" style={{ flexWrap: 'wrap' }}>
                        {chordAnalysis.segments.map((seg, idx) => {
                          const ms = currentTime * 1000;
                          const isAct = ms >= seg.startMs && ms <= seg.endMs + 250;
                          return (
                            <button
                              key={`${seg.startMs}_${idx}`}
                              type="button"
                              className={`chord-seg-pill${isAct ? ' active' : ''}`}
                              onClick={() => seekTo(seg.startMs / 1000)}
                            >
                              <span className="chord-seg-name">{seg.chord}</span>
                              <span className="chord-seg-time">{formatTime(seg.startMs / 1000)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="state-box">
                      <p className="state-body">{isId ? 'Belum ada analisis chord untuk lagu ini.' : 'No chord analysis yet.'}</p>
                      <button type="button" className="btn-primary" onClick={() => runChordAnalysis(true)}>
                        {isId ? 'Analisis Chord dari Audio' : 'Analyze Chords from Audio'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {expandedTab === 'queue' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {queue.map((song, idx) => (
                    <div key={`${song.id}_${idx}`} className={`track-row${idx === queueIndex ? ' playing' : ''}`}>
                      <div className="track-thumb-wrap" style={{ width: 40, height: 40 }}>
                        {song.thumbnailUrl && <img className="track-thumb" src={song.thumbnailUrl} alt="" />}
                      </div>
                      <div className="track-info" role="button" tabIndex={0} onClick={() => playSong(song, queue)}>
                        <div className="track-title">{song.title}</div>
                        <div className="track-artist">{song.artistNames}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Mode Ambient */}
      {overlay === 'ambient' && (
        <div className="overlay-full overlay-ambient" role="dialog" aria-label={copy.player.ambient}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 15, color: 'rgba(244,244,246,0.65)' }}>{timeStr}</div>
          {currentSong?.thumbnailUrl && (
            <img className="expanded-art" style={{ width: 240 }} src={currentSong.thumbnailUrl} alt="" />
          )}
          <div style={{ textAlign: 'center', maxWidth: 620 }}>
            <h2 className="display-title" style={{ color: '#f4f4f6' }}>{currentSong?.title || copy.player.noTrack}</h2>
            <p style={{ color: 'rgba(244,244,246,0.72)', margin: '6px 0 0' }}>{currentSong?.artistNames || ''}</p>
            {activeIdx >= 0 && syncedLines[activeIdx] && (
              <p style={{ fontSize: 22, fontWeight: 600, marginTop: 22, color: '#ffffff' }}>
                {syncedLines[activeIdx].text}
              </p>
            )}
          </div>
          <div className="transport-row">
            <button type="button" className="icon-btn" style={{ color: '#f4f4f6' }} onClick={playPrev} aria-label="Previous">
              <IconPrev size={20} />
            </button>
            <button type="button" className="play-disc" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
              {isPlaying ? <IconPause size={18} /> : <IconPlay size={18} />}
            </button>
            <button type="button" className="icon-btn" style={{ color: '#f4f4f6' }} onClick={playNext} aria-label="Next">
              <IconNext size={20} />
            </button>
          </div>
          <button type="button" className="btn-secondary" onClick={() => setOverlay('none')}>
            {copy.ambient.exitHint}
          </button>
        </div>
      )}

      {/* 2b. Layar Santai (Idle Screensaver with Clock + Live Lyric) */}
      {overlay === 'screensaver' && (
        <div
          className="overlay-full overlay-screensaver"
          role="dialog"
          aria-label={isId ? 'Layar Santai' : 'Idle Screensaver'}
          onClick={() => setOverlay('none')}
        >
          {currentSong?.thumbnailUrl && (
            <img className="expanded-backdrop-blur screensaver-drift" src={currentSong.thumbnailUrl} alt="" aria-hidden="true" />
          )}
          <div style={{ position: 'relative', zIndex: 2, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
            <div className="night-clock" style={{ color: '#f5f5f7', fontSize: 'clamp(72px, 14vw, 136px)' }}>{timeStr}</div>
            {activeIdx >= 0 && syncedLines[activeIdx] && (
              <div style={{ fontSize: 24, fontWeight: 600, maxWidth: 680, color: 'rgba(255,255,255,0.92)' }}>
                {syncedLines[activeIdx].text}
              </div>
            )}
            {currentSong && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, padding: '8px 16px', borderRadius: 999, background: 'rgba(20,20,28,0.62)', border: '1px solid rgba(255,255,255,0.12)' }}>
                {currentSong.thumbnailUrl && (
                  <img src={currentSong.thumbnailUrl} alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }} />
                )}
                <span style={{ fontSize: 13.5, color: '#f4f4f6' }}>
                  {currentSong.title} · {currentSong.artistNames}
                </span>
              </div>
            )}
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 12 }}>
              {isId ? 'Klik di mana saja atau tekan Esc untuk kembali' : 'Click anywhere or press Esc to return'}
            </div>
          </div>
        </div>
      )}

      {/* 3. Layar Malam / Night Screen (OLED dim clock) */}
      {overlay === 'night' && (
        <div className="overlay-full overlay-night" role="dialog" aria-label={copy.ambient.nightTitle}>
          <div className="night-clock">{timeStr}</div>
          <div style={{ fontSize: 15, color: '#a1a1aa' }}>
            {currentSong ? `${currentSong.title} · ${currentSong.artistNames}` : copy.player.noTrack}
          </div>
          {sleepRemainingSec !== null && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#71717a' }}>
              <IconTimer size={14} /> {copy.ambient.sleepRemaining} {formatTime(sleepRemainingSec)}
            </div>
          )}
          <div className="transport-row" style={{ marginTop: 12 }}>
            <button type="button" className="icon-btn" style={{ color: '#a1a1aa' }} onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
              {isPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setOverlay('none')}>
              {copy.ambient.exitHint}
            </button>
          </div>
        </div>
      )}

      {/* 4. Kilas Balik / Look Back Recap Card Modal */}
      {overlay === 'recap' && stats && (
        <div className="modal-backdrop" onClick={() => setOverlay('none')}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={copy.you.recapTitle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="display-title" style={{ fontSize: 24 }}>{copy.you.recapTitle}</h2>
              <button type="button" className="icon-btn" onClick={() => setOverlay('none')} aria-label={copy.you.recapClose}>
                <IconClose size={18} />
              </button>
            </div>
            <div className="panel-card" style={{ background: 'var(--bg-recessed)' }}>
              <div style={{ fontSize: 12, color: 'var(--accent-text)', fontWeight: 600 }}>
                {new Date().getFullYear()} · AuvaDesk
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 38, marginTop: 6 }}>
                {formatDurationSummary(stats.totalPlayedMs, settings.language)}
              </div>
              <div style={{ color: 'var(--ink-muted)', fontSize: 13.5, marginTop: 4 }}>
                {stats.totalPlays} {copy.you.plays} · {stats.uniqueSongs} {copy.library.songsUnit} · {stats.currentStreakDays} {copy.you.days} streak
              </div>
              {stats.topArtists[0] && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{copy.you.topArtists} #1</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, marginTop: 2 }}>{stats.topArtists[0].artist}</div>
                </div>
              )}
              {stats.topSongs[0] && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{copy.you.topSongs} #1</div>
                  <div style={{ fontWeight: 600, fontSize: 16, marginTop: 2 }}>
                    {stats.topSongs[0].song.title} · {stats.topSongs[0].song.artistNames}
                  </div>
                </div>
              )}
            </div>
            <div className="form-row">
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={async () => {
                  const canvas = document.createElement('canvas');
                  canvas.width = 1080;
                  canvas.height = 1350;
                  const ctx = canvas.getContext('2d');
                  if (!ctx) return;
                  const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '217, 119, 54';
                  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';

                  ctx.fillStyle = '#0e0e12';
                  ctx.fillRect(0, 0, 1080, 1350);
                  const grad = ctx.createRadialGradient(280, 260, 40, 540, 620, 960);
                  grad.addColorStop(0, `rgba(${glowRgb}, 0.42)`);
                  grad.addColorStop(1, 'rgba(14, 14, 18, 0)');
                  ctx.fillStyle = grad;
                  ctx.fillRect(0, 0, 1080, 1350);

                  ctx.fillStyle = accent;
                  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
                  ctx.fillText(`${new Date().getFullYear()} · AUVADESK KILAS BALIK`, 84, 132);

                  ctx.fillStyle = '#f5f5f7';
                  ctx.font = '800 96px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
                  ctx.fillText(formatDurationSummary(stats.totalPlayedMs, settings.language), 84, 280);

                  ctx.fillStyle = 'rgba(245,245,247,0.74)';
                  ctx.font = '500 32px "Plus Jakarta Sans", sans-serif';
                  ctx.fillText(
                    `${stats.totalPlays} ${copy.you.plays} · ${stats.uniqueSongs} ${copy.library.songsUnit} · ${stats.currentStreakDays} ${copy.you.days} streak`,
                    84,
                    346
                  );

                  let y = 470;
                  if (stats.topArtists[0]) {
                    ctx.fillStyle = 'rgba(245,245,247,0.58)';
                    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
                    ctx.fillText(`${copy.you.topArtists} #1`, 84, y);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '800 54px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
                    ctx.fillText(stats.topArtists[0].artist.slice(0, 28), 84, y + 66);
                    y += 170;
                  }

                  if (stats.topSongs[0]) {
                    ctx.fillStyle = 'rgba(245,245,247,0.58)';
                    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
                    ctx.fillText(`${copy.you.topSongs} #1`, 84, y);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
                    ctx.fillText(stats.topSongs[0].song.title.slice(0, 32), 84, y + 58);
                    ctx.fillStyle = 'rgba(245,245,247,0.72)';
                    ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
                    ctx.fillText(stats.topSongs[0].song.artistNames.slice(0, 42), 84, y + 106);
                  }

                  ctx.fillStyle = 'rgba(245,245,247,0.45)';
                  ctx.font = '500 24px "Red Hat Mono", monospace';
                  ctx.fillText('AuvaDesk Desktop · Local SQLite Listening History', 84, 1265);

                  const dataBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
                  const res = await window.auva.saveExportFile({
                    defaultName: `AuvaDesk-KilasBalik-${new Date().getFullYear()}.png`,
                    dataBase64,
                    kind: 'png',
                  });
                  if (res.ok) {
                    showToast(settings.language === 'id' ? 'Kartu Kilas Balik tersimpan!' : 'Recap card saved!');
                  }
                }}
              >
                {settings.language === 'id' ? 'Simpan Gambar (PNG)' : 'Save Image (PNG)'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setOverlay('none')}>
                {copy.you.recapClose}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Add-to-Playlist Modal */}
      {playlistPickerSong && (
        <div className="modal-backdrop" onClick={() => setPlaylistPickerSong(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={copy.player.addToPlaylist}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-title">{copy.player.addToPlaylist}</h3>
              <button type="button" className="icon-btn" onClick={() => setPlaylistPickerSong(null)} aria-label="Close">
                <IconClose size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
              {playlistPickerSong.title} · {playlistPickerSong.artistNames}
            </div>

            <form
              className="form-row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPlName.trim()) return;
                await window.auva.createPlaylist(newPlName.trim(), [playlistPickerSong]);
                setNewPlName('');
                await refreshLibrary();
                showToast(isId ? 'Disimpan ke playlist baru.' : 'Saved to new playlist.');
                setPlaylistPickerSong(null);
              }}
            >
              <input
                type="text"
                className="text-input"
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                placeholder={copy.library.playlistPlaceholder}
              />
              <button type="submit" className="btn-primary" disabled={!newPlName.trim()}>
                {copy.library.createPlaylist}
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'space-between' }}
                  onClick={async () => {
                    await window.auva.addSongToPlaylist(pl.id, playlistPickerSong);
                    await refreshLibrary();
                    showToast(isId ? `Ditambahkan ke "${pl.title}"` : `Added to "${pl.title}"`);
                    setPlaylistPickerSong(null);
                  }}
                >
                  <span>{pl.title}</span>
                  <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                    {pl.songCount} {copy.library.songsUnit}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
