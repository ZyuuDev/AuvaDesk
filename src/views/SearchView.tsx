import React, { useEffect, useState } from 'react';
import type { SearchResult, ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconClose, IconNote, IconPlay, IconSearch } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

type SearchFilter = 'all' | 'songs' | 'albums' | 'artists' | 'playlists' | 'videos';

export function SearchView() {
  const {
    settings,
    recentSearches,
    refreshLibrary,
    playSong,
    playSongWithRadio,
    pendingSearchQuery,
    setPendingSearchQuery,
    openArtist,
    openAlbum,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [openCol, setOpenCol] = useState<{ title: string; songs: Song[] } | null>(null);

  const executeSearch = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q) return;
    setQuery(q);
    setOpenCol(null);
    setSearching(true);
    try {
      const sr = await window.auva.searchMusic(q);
      setResult(sr);
      refreshLibrary();
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (pendingSearchQuery) {
      const q = pendingSearchQuery;
      setPendingSearchQuery('');
      executeSearch(q);
    }
  }, [pendingSearchQuery]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const id = window.setTimeout(async () => {
      const list = await window.auva.getSearchSuggestions(q);
      setSuggestions(list);
    }, 240);
    return () => window.clearTimeout(id);
  }, [query]);

  const openShelfItem = async (item: ShelfItem) => {
    if (item.kind === 'artist') {
      openArtist({ name: item.title, id: item.browseId, thumbnailUrl: item.thumbnailUrl });
      return;
    }
    if (!item.browseId) return;
    try {
      const col = await window.auva.getCollectionTracks(item.browseId);
      if (item.kind === 'album') {
        openAlbum({
          title: col.title || item.title,
          artist: item.subtitle,
          id: item.browseId,
          thumbnailUrl: col.thumbnailUrl || item.thumbnailUrl,
          songs: col.songs,
        });
      } else {
        setOpenCol({ title: col.title || item.title, songs: col.songs });
      }
    } catch {
      showToast(isId ? 'Gagal memuat koleksi.' : 'Failed to open collection.');
    }
  };

  const topArtist = result?.artists?.[0] ?? null;
  const topSong = result?.songs?.[0] ?? null;
  const videoSongs = (result?.songs ?? []).filter((s) => s.isVideo || /video|mv|official|live/i.test(s.title));

  const showSongs = (filter === 'all' || filter === 'songs') && (result?.songs.length ?? 0) > 0;
  const showVideos = filter === 'videos' && (result?.songs.length ?? 0) > 0;
  const showAlbums = (filter === 'all' || filter === 'albums') && (result?.albums.length ?? 0) > 0;
  const showArtists = (filter === 'all' || filter === 'artists') && (result?.artists.length ?? 0) > 0;
  const showPlaylists = (filter === 'all' || filter === 'playlists') && (result?.playlists.length ?? 0) > 0;

  return (
    <div className="page-stack">
      {/* GIANT BORDERLESS SEARCH INPUT + CLEAN '×' ONLY (exact ref_02_cari.png!) */}
      <form
        className="search-giant-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          executeSearch(query);
        }}
      >
        <input
          type="text"
          className="search-giant-input"
          autoFocus
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isId ? 'Cari lagu, artis, atau lirik' : 'Search songs, artists, or lyrics'}
          aria-label="Cari"
        />
        {query && (
          <button
            type="button"
            className="btn-circle-glass"
            onClick={() => {
              setQuery('');
              setResult(null);
              setSuggestions([]);
            }}
            aria-label="Hapus teks"
          >
            <IconClose size={18} />
          </button>
        )}
      </form>

      {/* EXACT 6-ITEM FROSTED SEGMENTED FILTER PILL (Semua | Lagu | Album | Artis | Playlist | Video) */}
      <div className="tab-bar liquid-glass" role="tablist" style={{ alignSelf: 'flex-start' }}>
        {(
          [
            ['all', isId ? 'Semua' : 'All'],
            ['songs', isId ? 'Lagu' : 'Songs'],
            ['albums', 'Album'],
            ['artists', isId ? 'Artis' : 'Artists'],
            ['playlists', 'Playlist'],
            ['videos', 'Video'],
          ] as Array<[SearchFilter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={`tab-btn${filter === id ? ' active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* AUTOCOMPLETE SUGGESTION PILLS */}
      {suggestions.length > 0 && (
        <div className="preset-chips">
          {suggestions.slice(0, 6).map((s) => (
            <button
              key={s}
              type="button"
              className="preset-chip"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
              onClick={() => executeSearch(s)}
            >
              <IconSearch size={13} /> {s}
            </button>
          ))}
        </div>
      )}

      {/* INLINE OPENED PLAYLIST */}
      {openCol && (
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{openCol.title}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {openCol.songs[0] && (
                <button type="button" className="btn-primary" style={{ minHeight: 36 }} onClick={() => playSong(openCol.songs[0], openCol.songs)}>
                  <IconPlay size={14} /> {isId ? 'Putar' : 'Play'}
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={() => setOpenCol(null)}>
                {isId ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
          <div className="track-list">
            {openCol.songs.map((s, idx) => (
              <TrackRow key={s.id} song={s} index={idx} queueContext={openCol.songs} midText={s.albumTitle} />
            ))}
          </div>
        </div>
      )}

      {/* RECENT SEARCHES */}
      {!result && !searching && recentSearches.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Pencarian terakhir' : 'Recent searches'}</h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                await window.auva.clearSearchHistory();
                await refreshLibrary();
              }}
            >
              {isId ? 'Hapus riwayat' : 'Clear'}
            </button>
          </div>
          <div className="preset-chips">
            {recentSearches.map((q) => (
              <button key={q} type="button" className="preset-chip" onClick={() => executeSearch(q)}>
                <IconSearch size={12} /> {q}
              </button>
            ))}
          </div>
        </section>
      )}

      {searching && (
        <div className="state-box">
          <p className="state-body">{isId ? 'Mencari di YouTube Music...' : 'Searching YouTube Music...'}</p>
        </div>
      )}

      {/* ALL VIEW: TOP RESULT SQUARE CARD + 5 CLEAN SONG ROWS (exact ref_02_cari.png!) */}
      {!searching && result && filter === 'all' && (topArtist || topSong) && (
        <section className="search-hero-split">
          {topArtist ? (
            <div
              className="top-result-card"
              onClick={() => openArtist({ name: topArtist.title, id: topArtist.browseId, thumbnailUrl: topArtist.thumbnailUrl })}
              role="button"
              tabIndex={0}
            >
              {topArtist.thumbnailUrl ? (
                <img src={topArtist.thumbnailUrl} alt="" />
              ) : (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <IconNote size={48} />
                </div>
              )}
              <div className="top-result-overlay">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#ffffff', lineHeight: 1.08 }}>
                    {topArtist.title}
                  </div>
                  <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.78)', marginTop: 4 }}>
                    {topArtist.subtitle || (isId ? 'Artis' : 'Artist')}
                  </div>
                </div>
                <button
                  type="button"
                  className="spine-play-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (topSong) playSongWithRadio(topSong);
                  }}
                  aria-label="Play top result"
                >
                  <IconPlay size={18} />
                </button>
              </div>
            </div>
          ) : topSong ? (
            <div className="top-result-card" onClick={() => playSongWithRadio(topSong)} role="button" tabIndex={0}>
              {topSong.thumbnailUrl && <img src={topSong.thumbnailUrl} alt="" />}
              <div className="top-result-overlay">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: '#ffffff' }}>{topSong.title}</div>
                  <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.78)' }}>{topSong.artistNames}</div>
                </div>
                <span className="spine-play-btn">
                  <IconPlay size={18} />
                </span>
              </div>
            </div>
          ) : null}

          <div className="track-list">
            {result.songs.slice(0, 5).map((s) => (
              <TrackRow key={s.id} song={s} midText={s.albumTitle || ''} />
            ))}
          </div>
        </section>
      )}

      {/* SONGS ONLY TAB */}
      {!searching && filter === 'songs' && showSongs && result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="section-title">{isId ? 'Lagu' : 'Songs'}</h2>
          <div className="track-list">
            {result.songs.map((s) => (
              <TrackRow key={s.id} song={s} midText={s.albumTitle || ''} />
            ))}
          </div>
        </section>
      )}

      {/* VIDEO TAB */}
      {!searching && showVideos && result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="section-title">Video</h2>
          <div className="track-list">
            {(videoSongs.length > 0 ? videoSongs : result.songs).map((s) => (
              <TrackRow key={s.id} song={s} midText="Video" />
            ))}
          </div>
        </section>
      )}

      {/* CIRCULAR ARTISTS ROW (ref_02_cari.png) */}
      {!searching && showArtists && result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="section-title">{isId ? 'Artis' : 'Artists'}</h2>
          <div className="artist-circle-row">
            {result.artists.map((ar) => (
              <button
                key={ar.id}
                type="button"
                className="artist-circle-card"
                onClick={() => openArtist({ name: ar.title, id: ar.browseId, thumbnailUrl: ar.thumbnailUrl })}
              >
                {ar.thumbnailUrl ? (
                  <img className="artist-circle-img" src={ar.thumbnailUrl} alt="" loading="lazy" />
                ) : (
                  <div className="artist-circle-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44, fontWeight: 800, background: '#7c2d96', color: '#ffffff' }}>
                    {ar.title[0]?.toUpperCase() || 'A'}
                  </div>
                )}
                <div style={{ width: '100%' }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ar.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ar.subtitle || 'Artis'}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ALBUMS */}
      {!searching && showAlbums && result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">Album</h2>
          <div className="shelf-scroll">
            {result.albums.map((al) => (
              <button key={al.id} type="button" className="media-card" onClick={() => openShelfItem(al)}>
                {al.thumbnailUrl ? <img className="media-card-art" src={al.thumbnailUrl} alt="" loading="lazy" /> : <div className="media-card-art" />}
                <div className="media-card-title">{al.title}</div>
                <div className="media-card-sub">{al.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* PLAYLISTS */}
      {!searching && showPlaylists && result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">Playlist</h2>
          <div className="shelf-scroll">
            {result.playlists.map((pl) => (
              <button key={pl.id} type="button" className="media-card" onClick={() => openShelfItem(pl)}>
                {pl.thumbnailUrl ? <img className="media-card-art" src={pl.thumbnailUrl} alt="" loading="lazy" /> : <div className="media-card-art" />}
                <div className="media-card-title">{pl.title}</div>
                <div className="media-card-sub">{pl.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
