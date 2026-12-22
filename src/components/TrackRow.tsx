import React from 'react';
import type { Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconBan,
  IconCheck,
  IconDownload,
  IconHeart,
  IconNote,
  IconPause,
  IconPlay,
  IconPlayNext,
  IconPlus,
  IconQueue,
  IconRadio,
} from './Icons';

interface TrackRowProps {
  song: Song;
  queueContext?: Song[];
  trailingExtra?: React.ReactNode;
}

export function TrackRow({ song, queueContext, trailingExtra }: TrackRowProps) {
  const {
    settings,
    currentSong,
    isPlaying,
    playSong,
    togglePlay,
    likedSet,
    blockedSet,
    downloadedSet,
    downloadSong,
    toggleLike,
    toggleBlockSong,
    addToQueue,
    playNextInQueue,
    startRadioFor,
    setPlaylistPickerSong,
    copy,
  } = useApp();

  const isCurrent = currentSong?.id === song.id;
  const isLiked = likedSet.has(song.id);
  const isBlocked = blockedSet.has(song.id);
  const isDownloaded = downloadedSet.has(song.id);
  const isId = settings.language === 'id';

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      // When queueContext is omitted (Search, Quick Picks, Charts), playSong uses Auvalys Smart Radio!
      playSong(song, queueContext);
    }
  };

  return (
    <div className={`track-row${isCurrent ? ' playing' : ''}`}>
      <div className="track-thumb-wrap">
        {song.thumbnailUrl ? (
          <img className="track-thumb" src={song.thumbnailUrl} alt="" loading="lazy" />
        ) : (
          <div
            className="track-thumb"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)' }}
          >
            <IconNote size={18} />
          </div>
        )}
        <button
          type="button"
          className="track-play-overlay"
          onClick={handlePlay}
          aria-label={isCurrent && isPlaying ? 'Pause' : `Play ${song.title}`}
        >
          {isCurrent && isPlaying ? <IconPause size={16} /> : <IconPlay size={16} />}
        </button>
      </div>

      <div
        className="track-info"
        role="button"
        tabIndex={0}
        onClick={handlePlay}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePlay();
          }
        }}
      >
        <div className="track-title">{song.title}</div>
        <div className="track-artist">
          {song.artistNames}
          {song.albumTitle ? ` · ${song.albumTitle}` : ''}
        </div>
      </div>

      <div className="track-actions">
        <button
          type="button"
          className={`icon-btn${isLiked ? ' active' : ''}`}
          onClick={() => toggleLike(song)}
          title={isLiked ? copy.player.unlike : copy.player.like}
          aria-label={isLiked ? copy.player.unlike : copy.player.like}
        >
          <IconHeart size={15} filled={isLiked} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => playNextInQueue(song)}
          title={isId ? 'Putar berikutnya' : 'Play next'}
          aria-label={isId ? 'Putar berikutnya' : 'Play next'}
        >
          <IconPlayNext size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => addToQueue(song)}
          title={copy.player.addQueue}
          aria-label={copy.player.addQueue}
        >
          <IconQueue size={15} />
        </button>
        {song.source === 'ytmusic' && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => startRadioFor(song)}
            title={copy.player.startRadio}
            aria-label={copy.player.startRadio}
          >
            <IconRadio size={15} />
          </button>
        )}
        {song.source === 'ytmusic' && (
          <button
            type="button"
            className={`icon-btn${isDownloaded ? ' active' : ''}`}
            onClick={() => !isDownloaded && downloadSong(song)}
            title={isDownloaded ? 'Tersimpan offline' : 'Unduh offline'}
            aria-label={isDownloaded ? 'Saved offline' : 'Download offline'}
          >
            {isDownloaded ? <IconCheck size={15} /> : <IconDownload size={15} />}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={() => setPlaylistPickerSong(song)}
          title={copy.player.addToPlaylist}
          aria-label={copy.player.addToPlaylist}
        >
          <IconPlus size={15} />
        </button>
        {song.source === 'ytmusic' && (
          <button
            type="button"
            className={`icon-btn${isBlocked ? ' active' : ''}`}
            onClick={() => toggleBlockSong(song)}
            title={isId ? 'Blokir dari radio otomatis' : 'Block from smart radio'}
            aria-label={isId ? 'Blokir lagu' : 'Block song'}
          >
            <IconBan size={14} />
          </button>
        )}
        {trailingExtra}
        {song.durationSec != null && <span className="track-dur">{formatTime(song.durationSec)}</span>}
      </div>
    </div>
  );
}
