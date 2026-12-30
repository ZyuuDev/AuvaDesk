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
    setVolumePct,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    islandOpen,
    toggleDesktopIsland,
    miniPlayerOpen,
    toggleMiniPlayer,
    retryStream,
    openArtist,
    openSongMenu,
  } = useApp();

  const isId = settings.language === 'id';
  const isLiked = currentSong ? likedSet.has(currentSong.id) : false;
  const maxDur = duration > 0 ? duration : currentSong?.durationSec ?? 0;
  const pct = maxDur > 0 ? Math.min(100, (currentTime / maxDur) * 100) : 0;
  const volPct = muted ? 0 : volume;
  const isLyricsOpen = rightPanel === 'lyrics' || rightPanel === 'chords' || rightPanel === 'versions';

  return (
    <footer
      className="floating-player-pill liquid-glass"
      aria-label="Music Player"
      onContextMenu={(e) => {
        if (currentSong) openSongMenu(currentSong, e);
      }}
    >
      {/* Left: Rounded cover + Title + Artist + Heart directly beside title */}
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
            <div className="player-cover player-cover-empty">
              <IconNote size={18} />
            </div>
          )}
        </button>

        <div className="player-meta">
          <div className="player-title">{currentSong ? currentSong.title : copy.player.noTrack}</div>
          <button
            type="button"
            className="player-artist player-artist-btn"
            onClick={() => currentSong && openArtist({ name: currentSong.artistNames.split(',')[0].trim(), thumbnailUrl: currentSong.thumbnailUrl })}
            disabled={!currentSong}
          >
            {isLoadingStream
              ? copy.player.loadingStream
              : streamError
                ? streamError
                : currentSong
                  ? currentSong.artistNames
                  : copy.player.selectTrack}
          </button>
        </div>

        {streamError && currentSong && (
          <button type="button" className="btn-secondary" style={{ minHeight: 26, padding: '0 10px', fontSize: 11.5 }} onClick={retryStream}>
            {copy.player.retry}
          </button>
        )}

        {currentSong && (
          <button
            type="button"
            className={`player-icon-btn${isLiked ? ' liked' : ''}`}
            onClick={() => toggleLike(currentSong)}
            title={isLiked ? copy.player.unlike : copy.player.like}
            aria-label={isLiked ? copy.player.unlike : copy.player.like}
          >
            <IconHeart size={16} filled={isLiked} />
          </button>
        )}
      </div>

      {/* Center: Clean 5 white icons + sleek thumb-less white bar */}
      <div className="player-center">
        <div className="transport-row">
          <button
            type="button"
            className={`player-icon-btn${shuffle ? ' is-on' : ''}`}
            onClick={toggleShuffle}
            title={copy.player.shuffle}
            aria-label={copy.player.shuffle}
          >
            <IconShuffle size={15} />
          </button>
          <button type="button" className="player-icon-btn" onClick={playPrev} disabled={!currentSong} aria-label="Previous track">
            <IconPrev size={18} />
          </button>
          <button
            type="button"
            className="play-disc"
            onClick={togglePlay}
            disabled={!currentSong || isLoadingStream}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <IconPause size={24} /> : <IconPlay size={24} />}
          </button>
          <button type="button" className="player-icon-btn" onClick={playNext} disabled={!currentSong} aria-label="Next track">
            <IconNext size={18} />
          </button>
          <button
            type="button"
            className={`player-icon-btn${repeat !== 'off' ? ' is-on' : ''}`}
            onClick={cycleRepeat}
            title={`${copy.player.repeat}: ${repeat}`}
            aria-label={`${copy.player.repeat}: ${repeat}`}
          >
            <IconRepeat size={15} one={repeat === 'one'} />
          </button>
        </div>

        <div className="seek-row">
          <span className="time-code">{formatTime(currentTime)}</span>
          <div className="bar-slider-wrap">
            <div className="bar-slider-track">
              <div className="bar-slider-fill" style={{ width: `${pct}%` }} />
            </div>
            <input
              type="range"
              className="bar-slider-input"
              min={0}
              max={maxDur || 100}
              step={0.5}
              value={Math.min(currentTime, maxDur || 100)}
              disabled={!currentSong || maxDur <= 0}
              onChange={(e) => seekTo(parseFloat(e.target.value))}
              aria-label="Playback progress"
            />
          </div>
          <span className="time-code" style={{ textAlign: 'right' }}>
            {formatTime(maxDur)}
          </span>
        </div>
      </div>

      {/* Right: Lirik, Antrean, Suara, Volume bar, Pemutar Mini, Dynamic Island, Mode Panggung */}
      <div className="player-right">
        <button
          type="button"
          className={`player-icon-btn${isLyricsOpen ? ' is-pill-on' : ''}`}
          onClick={() => setRightPanel(isLyricsOpen ? 'closed' : 'lyrics')}
          title={`${copy.player.lyrics} (L)`}
          aria-label={copy.player.lyrics}
        >
          <IconLyrics size={16} />
        </button>
        <button
          type="button"
          className={`player-icon-btn${rightPanel === 'queue' ? ' is-pill-on' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'queue' ? 'closed' : 'queue')}
          title={`${copy.player.queue} (Q)`}
          aria-label={copy.player.queue}
        >
          <IconQueue size={16} />
        </button>
        <button
          type="button"
          className={`player-icon-btn${activeTab === 'eq' ? ' is-pill-on' : ''}`}
          onClick={() => setActiveTab(activeTab === 'eq' ? 'home' : 'eq')}
          title={isId ? 'Suara' : 'Sound'}
          aria-label={isId ? 'Suara' : 'Sound'}
        >
          <IconWave size={16} />
        </button>

        <div className="volume-wrap">
          <button
            type="button"
            className="player-icon-btn"
            onClick={toggleMute}
            title={muted ? (isId ? 'Nyalakan suara' : 'Unmute') : (isId ? 'Bisukan' : 'Mute')}
            aria-label="Toggle mute"
          >
            <IconVolume size={16} muted={muted || volume === 0} />
          </button>
          <div className="bar-slider-wrap volume-bar-wrap">
            <div className="bar-slider-track">
              <div className="bar-slider-fill" style={{ width: `${volPct}%` }} />
            </div>
            <input
              type="range"
              className="bar-slider-input"
              min={0}
              max={100}
              value={volPct}
              onChange={(e) => setVolumePct(Number(e.target.value))}
              aria-label="Volume"
            />
          </div>
        </div>

        <button
          type="button"
          className={`player-icon-btn${miniPlayerOpen ? ' is-pill-on' : ''}`}
          onClick={toggleMiniPlayer}
          title={isId ? 'Pemutar mini' : 'Mini player'}
          aria-label={isId ? 'Pemutar mini' : 'Mini player'}
        >
          <IconMini size={16} />
        </button>
        <button
          type="button"
          className={`player-icon-btn${islandOpen ? ' is-pill-on' : ''}`}
          onClick={toggleDesktopIsland}
          title="Dynamic Island (Ctrl+Alt+I)"
          aria-label="Dynamic Island"
        >
          <IconIsland size={16} />
        </button>
        <button
          type="button"
          className="player-icon-btn"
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
