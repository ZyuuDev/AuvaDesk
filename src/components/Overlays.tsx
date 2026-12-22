import React, { useEffect, useState } from 'react';
import { transposeChord } from '@shared/chords';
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
  IconShuffle,
  IconTimer,
} from './Icons';
import { GuitarChordSvg } from './RightDrawer';

export function StageOverlays() {
  const {
    overlay,
    setOverlay,
    settings,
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

  useEffect(() => {
    if (overlay !== 'ambient' && overlay !== 'night') return;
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

  return (
    <>
      {/* 1. Expanded Now Playing Stage (Auvalys Desktop Atmospheric Stage) */}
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
              {chordAnalysis?.keyLabel && (
                <span className="tanya-meta-chip">{chordAnalysis.keyLabel}</span>
              )}
              {settings.chorusMarks && chorusMarks.length > 0 && (
                <button type="button" className="reff-pill-btn" onClick={jumpToReff}>
                  {isId ? 'Lompat ke Reff' : 'Jump to Chorus'}
                </button>
              )}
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

      {/* 2. Mode Ambient (AmbientActivity desktop adaptation) */}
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

      {/* 3. Layar Malam / Night Screen (NightActivity OLED dim clock) */}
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

      {/* 4. Kilas Balik / Look Back Recap Card Modal (Real SQLite data only) */}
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
                showToast(`Disimpan ke playlist baru.`);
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
                    showToast(`Ditambahkan ke "${pl.title}"`);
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
