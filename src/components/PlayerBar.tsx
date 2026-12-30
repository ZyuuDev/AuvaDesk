import React from 'react';
import { useApp } from '../context/AppContext';
import { formatBitrate, formatTime } from '../utils/format';
import {
  IconAmbient,
  IconChord,
  IconExpand,
  IconHeart,
  IconLayers,
  IconLyrics,
  IconMoon,
  IconNext,
  IconNote,
  IconPause,
  IconPlay,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconShuffle,
  IconStage,
  IconTimer,
  IconVolume,
} from './Icons';

const VIBE_LABELS_ID: Record<string, string> = {
  sad: 'Galau',
  calm: 'Tenang',
  religious: 'Religi',
  mid: 'Seimbang',
  energetic: 'Semangat',
  dj_remix: 'Remix/DJ',
  heavy: 'Keras',
};

const VIBE_LABELS_EN: Record<string, string> = {
  sad: 'Melancholy',
  calm: 'Calm',
  religious: 'Devotional',
  mid: 'Balanced',
  energetic: 'Upbeat',
  dj_remix: 'Remix/DJ',
  heavy: 'Heavy',
};

export function PlayerBar() {
  const {
    settings,
    copy,
    currentSong,
    currentSongMood,
    streamInfo,
    chorusMarks,
    chordAnalysis,
    isPlaying,
    isLoadingStream,
    streamError,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    radioLoading,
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
    sleepRemainingSec,
    sleepEndOfTrack,
    retryStream,
  } = useApp();

  const isId = settings.language === 'id';
  const isLiked = currentSong ? likedSet.has(currentSong.id) : false;
  const maxDur = duration > 0 ? duration : currentSong?.durationSec ?? 0;
  const liveBpm = chordAnalysis?.bpm ?? currentSongMood?.bpm ?? null;
  const vibeTag = currentSongMood?.styleTag
    ? (isId ? VIBE_LABELS_ID[currentSongMood.styleTag] : VIBE_LABELS_EN[currentSongMood.styleTag]) ?? currentSongMood.styleTag
    : null;

  return (
    <footer className={`player-bar${settings.miniPlayerMaterial === 'frosted' ? ' frosted' : ''}`}>
      {/* Left: Cover + Track Info + Live MoodBook/Codec Tag */}
      <div className="player-left">
        <button
          type="button"
          className="player-cover-btn"
          onClick={() => currentSong && setOverlay('expanded')}
          disabled={!currentSong}
          title={copy.player.expand}
          aria-label={copy.player.expand}
        >
          {currentSong?.thumbnailUrl ? (
            <img className="player-cover" src={currentSong.thumbnailUrl} alt="" />
          ) : (
            <div
              className="player-cover"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)' }}
            >
              <IconNote size={22} />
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
          {streamInfo && !streamError && (
            <div className="codec-tag">
              {streamInfo.codec.toUpperCase()}
              {streamInfo.bitrateBps ? ` · ${formatBitrate(streamInfo.bitrateBps)}` : ''}
              {liveBpm ? ` · ${liveBpm} BPM` : ''}
              {vibeTag ? ` · ${vibeTag}` : ''}
              {radioLoading ? (isId ? ' · Radio...' : ' · Radio...') : ''}
            </div>
          )}
        </div>

        {streamError && currentSong && (
          <button type="button" className="btn-secondary" style={{ minHeight: 30, padding: '0 10px' }} onClick={retryStream}>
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
            <IconHeart size={17} filled={isLiked} />
          </button>
        )}
      </div>

      {/* Center: Transport + Seekbar with Clickable Real Chorus/Reff Marks */}
      <div className="player-center">
        <div className="transport-row">
          <button
            type="button"
            className={`icon-btn${shuffle ? ' active' : ''}`}
            onClick={toggleShuffle}
            title={settings.smartShuffle ? (isId ? 'Smart Shuffle (jaga mood)' : 'Smart Shuffle (mood-aware)') : copy.player.shuffle}
            aria-label={copy.player.shuffle}
            aria-pressed={shuffle}
          >
            <IconShuffle size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={playPrev}
            disabled={!currentSong}
            aria-label="Previous track"
          >
            <IconPrev size={18} />
          </button>
          <button
            type="button"
            className="play-disc"
            onClick={togglePlay}
            disabled={!currentSong || isLoadingStream}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <IconPause size={18} /> : <IconPlay size={18} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={playNext}
            disabled={!currentSong}
            aria-label="Next track"
          >
            <IconNext size={18} />
          </button>
          <button
            type="button"
            className={`icon-btn${repeat !== 'off' ? ' active' : ''}`}
            onClick={cycleRepeat}
            title={`${copy.player.repeat}: ${repeat}`}
            aria-label={`${copy.player.repeat}: ${repeat}`}
          >
            <IconRepeat size={16} one={repeat === 'one'} />
          </button>
          {settings.chorusMarks && chorusMarks.length > 0 && maxDur > 0 && (
            <button
              type="button"
              className="reff-pill-btn"
              onClick={jumpToReff}
              title={isId ? 'Lompat ke bagian Reff' : 'Jump to Chorus'}
            >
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
              aria-label="Playback progress"
            />
            {settings.chorusMarks &&
              maxDur > 0 &&
              chorusMarks.map((ratio, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="chorus-dot clickable"
                  style={{ left: `${ratio * 100}%` }}
                  onClick={() => seekTo(ratio * maxDur)}
                  title={`${isId ? 'Reff' : 'Chorus'} #${idx + 1} (${formatTime(ratio * maxDur)})`}
                  aria-label={`Jump to chorus ${idx + 1}`}
                />
              ))}
          </div>
          <span className="time-code" style={{ textAlign: 'right' }}>
            {formatTime(maxDur)}
          </span>
        </div>
      </div>

      {/* Right: Volume + Modes + Drawer Triggers */}
      <div className="player-right">
        {(sleepRemainingSec !== null || sleepEndOfTrack) && (
          <span className="tanya-meta-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <IconTimer size={12} />
            {sleepEndOfTrack ? 'End' : formatTime(sleepRemainingSec)}
          </span>
        )}
        <button
          type="button"
          className={`icon-btn${rightPanel === 'lyrics' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'lyrics' ? 'closed' : 'lyrics')}
          title={`${copy.player.lyrics} (L)`}
          aria-label={copy.player.lyrics}
        >
          <IconLyrics size={17} />
        </button>
        <button
          type="button"
          className={`icon-btn${rightPanel === 'chords' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'chords' ? 'closed' : 'chords')}
          title="Chord & Key"
          aria-label="Chord"
        >
          <IconChord size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn${rightPanel === 'versions' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'versions' ? 'closed' : 'versions')}
          title={isId ? 'Versi Lain (Live / Cover / Akustik)' : 'Other Versions (Live / Cover / Acoustic)'}
          aria-label={isId ? 'Versi Lain' : 'Versions'}
        >
          <IconLayers size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn${rightPanel === 'queue' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'queue' ? 'closed' : 'queue')}
          title={`${copy.player.queue} (Q)`}
          aria-label={copy.player.queue}
        >
          <IconQueue size={17} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => currentSong && setOverlay('stage')}
          disabled={!currentSong}
          title={isId ? 'Mode Panggung (P)' : 'Stage Mode (P)'}
          aria-label={isId ? 'Mode Panggung' : 'Stage Mode'}
        >
          <IconStage size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setOverlay('ambient')}
          title={copy.player.ambient}
          aria-label={copy.player.ambient}
        >
          <IconAmbient size={17} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setOverlay('night')}
          title={copy.player.night}
          aria-label={copy.player.night}
        >
          <IconMoon size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleMute}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          <IconVolume size={17} muted={muted || volume === 0} />
        </button>
        <input
          type="range"
          className="vol-range"
          min={0}
          max={100}
          value={muted ? 0 : volume}
          onChange={(e) => setVolumePct(parseInt(e.target.value, 10))}
          aria-label="Volume"
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => currentSong && setOverlay('expanded')}
          disabled={!currentSong}
          title={copy.player.expand}
          aria-label={copy.player.expand}
        >
          <IconExpand size={16} />
        </button>
      </div>
    </footer>
  );
}
