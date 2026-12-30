import React from 'react';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconExpand,
  IconHeart,
  IconIsland,
  IconLyrics,
  IconMini,
  IconNext,
  IconNote,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconShuffle,
  IconVolume,
  IconWave,
} from './Icons';

export function PlayerBar() {
  const {
    settings,
    copy,
    currentSong,
    chorusMarks,
    isPlaying,
    isLoadingStream,
    streamError,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    activeTab,
    setActiveTab,
    rightPanel,
    setRightPanel,
    setOverlay,
    likedSet,
    toggleLike,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    jumpToReff,
    setVolumePct,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    islandOpen,
    toggleDesktopIsland,
    miniPlayerOpen,
    toggleMiniPlayer,
    retryStream,
  } = useApp();

  const isId = settings.language === 'id';
  const isLiked = currentSong ? likedSet.has(currentSong.id) : false;
  const maxDur = duration > 0 ? duration : currentSong?.durationSec ?? 0;
  const pct = maxDur > 0 ? Math.min(100, (currentTime / maxDur) * 100) : 0;

  return (
    <footer className="floating-player-pill" aria-label="Music Player">
      {/* Left: Cover + Title + Artist + Heart */}
      <div className="player-left">
        <button
          type="button"
          className="player-cover-btn"
          onClick={() => currentSong && setOverlay('stage')}
          disabled={!currentSong}
          title={isId ? 'Mode Panggung (P)' : 'Stage Mode (P)'}
          aria-label={isId ? 'Mode Panggung' : 'Stage Mode'}
        >
          {currentSong?.thumbnailUrl ? (
            <img className="player-cover" src={currentSong.thumbnailUrl} alt="" />
          ) : (
            <div className="player-cover" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)' }}>
              <IconNote size={20} />
            </div>
          )}
        </button>

        <div className="player-meta">
          <div className="player-title">{currentSong ? currentSong.title : copy.player.noTrack}</div>
          <div className="player-artist">
            {isLoadingStream
              ? copy.player.loadingStream
              : streamError
                ? streamError
                : currentSong
                  ? currentSong.artistNames
                  : copy.player.selectTrack}
          </div>
        </div>

        {streamError && currentSong && (
          <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={retryStream}>
            {copy.player.retry}
          </button>
        )}

        {currentSong && (
          <button
            type="button"
            className={`icon-btn${isLiked ? ' active' : ''}`}
            onClick={() => toggleLike(currentSong)}
            title={isLiked ? copy.player.unlike : copy.player.like}
            aria-label={isLiked ? copy.player.unlike : copy.player.like}
          >
            <IconHeart size={16} filled={isLiked} />
          </button>
        )}
      </div>

      {/* Center: Clean White Transport + Sleek 4px White Progress Bar */}
      <div className="player-center">
        <div className="transport-row">
          <button
            type="button"
            className={`icon-btn${shuffle ? ' active' : ''}`}
            onClick={toggleShuffle}
            title={copy.player.shuffle}
            aria-label={copy.player.shuffle}
          >
            <IconShuffle size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={playPrev} disabled={!currentSong} aria-label="Previous track">
            <IconPrev size={17} />
          </button>
          <button
            type="button"
            className="play-disc"
            onClick={togglePlay}
            disabled={!currentSong || isLoadingStream}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
          </button>
          <button type="button" className="icon-btn" onClick={playNext} disabled={!currentSong} aria-label="Next track">
            <IconNext size={17} />
          </button>
          <button
            type="button"
            className={`icon-btn${repeat !== 'off' ? ' active' : ''}`}
            onClick={cycleRepeat}
            title={`${copy.player.repeat}: ${repeat}`}
            aria-label={`${copy.player.repeat}: ${repeat}`}
          >
            <IconRepeat size={15} one={repeat === 'one'} />
          </button>
          {settings.chorusMarks && chorusMarks.length > 0 && maxDur > 0 && (
            <button type="button" className="reff-pill-btn" onClick={jumpToReff} title={isId ? 'Ke Reff' : 'Jump to Chorus'}>
              Reff
            </button>
          )}
        </div>

        <div className="seek-row">
          <span className="time-code">{formatTime(currentTime)}</span>
          <div className="seek-track-wrap">
            <input
              type="range"
              className="seek-range"
              min={0}
              max={maxDur || 100}
              step={0.5}
              value={Math.min(currentTime, maxDur || 100)}
              disabled={!currentSong || maxDur <= 0}
              onChange={(e) => seekTo(parseFloat(e.target.value))}
              style={{
                background: `linear-gradient(90deg, #ffffff ${pct}%, rgba(255,255,255,0.22) ${pct}%)`,
              }}
              aria-label="Playback progress"
            />
            {settings.chorusMarks &&
              maxDur > 0 &&
              chorusMarks.map((ratio, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="chorus-dot"
                  style={{ left: `${ratio * 100}%` }}
                  onClick={() => seekTo(ratio * maxDur)}
                  title={`Reff #${idx + 1}`}
                />
              ))}
          </div>
          <span className="time-code" style={{ textAlign: 'right' }}>
            {formatTime(maxDur)}
          </span>
        </div>
      </div>

      {/* Right: Lirik, Antrean, Suara, Volume Slider, Pemutar Mini, Dynamic Island, Mode Panggung */}
      <div className="player-right">
        <button
          type="button"
          className={`icon-btn${rightPanel === 'lyrics' || rightPanel === 'chords' || rightPanel === 'versions' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'lyrics' ? 'closed' : 'lyrics')}
          title={`${copy.player.lyrics} (L)`}
          aria-label={copy.player.lyrics}
        >
          <IconLyrics size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn${rightPanel === 'queue' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'queue' ? 'closed' : 'queue')}
          title={`${copy.player.queue} (Q)`}
          aria-label={copy.player.queue}
        >
          <IconQueue size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn${activeTab === 'eq' ? ' active' : ''}`}
          onClick={() => setActiveTab(activeTab === 'eq' ? 'home' : 'eq')}
          title={isId ? 'Suara & Efek' : 'Sound & FX'}
          aria-label={isId ? 'Suara' : 'Sound'}
        >
          <IconWave size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleMute}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          <IconVolume size={16} muted={muted || volume === 0} />
        </button>
        <input
          type="range"
          className="vol-range"
          min={0}
          max={100}
          value={muted ? 0 : volume}
          onChange={(e) => setVolumePct(parseInt(e.target.value, 10))}
          style={{
            background: `linear-gradient(90deg, #ffffff ${muted ? 0 : volume}%, rgba(255,255,255,0.22) ${muted ? 0 : volume}%)`,
          }}
          aria-label="Volume"
        />
        <button
          type="button"
          className={`icon-btn${miniPlayerOpen ? ' active' : ''}`}
          onClick={toggleMiniPlayer}
          title={isId ? 'Pemutar Mini (Ctrl+Alt+M)' : 'Floating Mini Player'}
          aria-label={isId ? 'Pemutar Mini' : 'Mini Player'}
        >
          <IconMini size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn${islandOpen ? ' active' : ''}`}
          onClick={toggleDesktopIsland}
          title="Dynamic Island (Ctrl+Alt+I)"
          aria-label="Dynamic Island"
        >
          <IconIsland size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => currentSong && setOverlay('stage')}
          disabled={!currentSong}
          title={isId ? 'Mode Panggung (P)' : 'Stage Mode (P)'}
          aria-label={isId ? 'Mode Panggung' : 'Stage Mode'}
        >
          <IconExpand size={15} />
        </button>
      </div>
    </footer>
  );
}
