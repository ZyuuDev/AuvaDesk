import React from 'react';
import type { Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconHeart,
  IconMore,
  IconNote,
  IconPause,
  IconPlay,
} from './Icons';

interface TrackRowProps {
  song: Song;
  queueContext?: Song[];
  index?: number;
  midText?: string | null;
  trailingExtra?: React.ReactNode;
}

export function TrackRow({ song, queueContext, index, midText, trailingExtra }: TrackRowProps) {
  const {
    currentSong,
    isPlaying,
    playSong,
    togglePlay,
    likedSet,
    toggleLike,
    openSongMenu,
    openArtist,
    copy,
  } = useApp();

  const isCurrent = currentSong?.id === song.id;
  const isLiked = likedSet.has(song.id);
  const showIndex = typeof index === 'number';
  const showMid = midText !== undefined;

  const handlePlay = () => {
    if (isCurrent) togglePlay();
    else playSong(song, queueContext);
  };

  return (
    <div
      className={`track-row${showIndex ? ' has-index' : ''}${isCurrent ? ' playing' : ''}`}
      style={
        !showIndex && showMid
          ? { gridTemplateColumns: 'auto 1fr minmax(100px, 0.75fr) auto auto' }
          : undefined
      }
      onContextMenu={(e) => openSongMenu(song, e)}
    >
      {showIndex && (
        <span className="track-index">
          {isCurrent && isPlaying ? <IconPlay size={12} /> : index + 1}
        </span>
      )}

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
          <span
            onClick={(e) => {
              e.stopPropagation();
              openArtist({ name: song.artistNames.split(/[,&]/)[0].trim(), thumbnailUrl: song.thumbnailUrl });
            }}
            style={{ cursor: 'pointer' }}
          >
            {song.artistNames}
          </span>
        </div>
      </div>

      {(showIndex || showMid) && (
        <div className="track-mid-col">{midText ?? song.albumTitle ?? ''}</div>
      )}

      <div className={`track-hover-actions${isLiked ? ' has-liked' : ''}`}>
        {trailingExtra}
        <button
          type="button"
          className={`icon-btn${isLiked ? ' active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleLike(song);
          }}
          title={isLiked ? copy.player.unlike : copy.player.like}
          aria-label={isLiked ? copy.player.unlike : copy.player.like}
        >
          <IconHeart size={15} filled={isLiked} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={(e) => openSongMenu(song, e)}
          title="Lainnya"
          aria-label="More options"
        >
          <IconMore size={16} />
        </button>
      </div>

      <span className="track-dur">{song.durationSec != null ? formatTime(song.durationSec) : ''}</span>
    </div>
  );
}
