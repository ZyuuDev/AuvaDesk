import React, { useEffect, useState } from 'react';
import type { SearchResult, ShelfItem, Song, TanyaResult } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconClose, IconNote, IconPlay, IconSearch, IconTanya } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

type SearchFilter = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

export function SearchView() {
  const {
    settings,
    copy,
    recentSearches,
    refreshLibrary,
    playSong,
    playSongWithRadio,
    askAndRunTanya,
    pendingSearchQuery,
    setPendingSearchQuery,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [tanyaPreview, setTanyaPreview] = useState<TanyaResult | null>(null);
  const [openCol, setOpenCol] = useState<{ title: string; songs: Song[] } | null>(null);

  const executeSearch = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q) return;
    setQuery(q);
    setFilter('all');
    setOpenCol(null);
    setSearching(true);
    try {
      const [sr, tanyaRes] = await Promise.all([
        window.auva.searchMusic(q),
        settings.tanyaInSearch ? window.auva.askTanya(q, settings.language) : Promise.resolve(null),
      ]);
      setResult(sr);
      setTanyaPreview(tanyaRes);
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
    if (!item.browseId) return;
    try {
      const col = await window.auva.getCollectionTracks(item.browseId);
      setOpenCol({ title: col.title || item.title, songs: col.songs });
    } catch {
      showToast(isId ? 'Gagal memuat koleksi.' : 'Failed to open collection.');
    }
  };

  const exactSongMatch =
    Boolean(result?.songs?.length) &&
    result!.songs.some((s) => s.title.trim().toLowerCase() === query.trim().toLowerCase());

  const showTanyaCard =
    tanyaPreview &&
    tanyaPreview.intent !== 'UNKNOWN' &&
    tanyaPreview.confidence >= 0.45 &&
    !(exactSongMatch && (tanyaPreview.intent === 'CONTROL' || tanyaPreview.intent === 'FIND_BY_LYRICS'));

  const topArtist = result?.artists?.[0] ?? null;
  const topSong = result?.songs?.[0] ?? null;

  const showSongs = (filter === 'all' || filter === 'songs') && (result?.songs.length ?? 0) > 0;
  const showAlbums = (filter === 'all' || filter === 'albums') && (result?.albums.length ?? 0) > 0;
  const showArtists = (filter === 'all' || filter === 'artists') && (result?.artists.length ?? 0) > 0;
  const showPlaylists = (filter === 'all' || filter === 'playlists') && (result?.playlists.length ?? 0) > 0;

  return (
    <div className="stage-inner" style={{ gap: 20 }}>
      {/* GIANT BORDERLESS SEARCH HEADER (exact ref_02_cari.png!) */}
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
          placeholder={isId ? 'Cari lagu, artis, atau lirik...' : 'Search songs, artists, or lyrics...'}
          aria-label={copy.nav.search}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {query.trim() && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => askAndRunTanya(query.trim()).then(setTanyaPreview)}
              title="Tanya Auva"
            >
              <IconTanya size={15} /> Tanya
            </button>
          )}
          {query && (
            <button
              type="button"
              className="circle-glass-btn"
              onClick={() => {
                setQuery('');
                setResult(null);
                setSuggestions([]);
                setTanyaPreview(null);
              }}
              aria-label="Clear search"
            >
              <IconClose size={18} />
            </button>
          )}
        </div>
      </form>

      {/* FLOATING FROSTED SEGMENTED FILTER PILLS (ref_02_cari.png) */}
      <div className="tab-bar" role="tablist" style={{ alignSelf: 'flex-start' }}>
        {(
          [
            ['all', isId ? 'Semua' : 'All'],
            ['songs', isId ? 'Lagu' : 'Songs'],
            ['albums', 'Album'],
            ['artists', isId ? 'Artis' : 'Artists'],
            ['playlists', 'Playlist'],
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

      {/* AUTOCOMPLETE SUGGESTION PILLS (ref_02_cari.png) */}
      {suggestions.length > 0 && (
        <div className="mood-strip">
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

      {/* TANYA AUVA ONNX ANSWER CARD */}
      {showTanyaCard && tanyaPreview && (
        <div className="tanya-card">
          <div className="tanya-head">
            <div className="tanya-title-row">
              <IconTanya size={17} />
              <span>{copy.search.tanyaBannerTitle}</span>
            </div>
            <span className="tanya-meta-chip">
              {tanyaPreview.intent} · {(tanyaPreview.confidence * 100).toFixed(0)}%
            </span>
          </div>
          <p className="tanya-reply">{isId ? tanyaPreview.replyId : tanyaPreview.replyEn}</p>
          {tanyaPreview.action.type !== 'none' && (
            <div>
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => askAndRunTanya(tanyaPreview.query)}>
                {copy.search.tanyaExecute}
              </button>
            </div>
          )}
        </div>
      )}

      {/* INLINE OPENED COLLECTION */}
      {openCol && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{openCol.title}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {openCol.songs[0] && (
                <button type="button" className="btn-primary" style={{ minHeight: 36 }} onClick={() => playSong(openCol.songs[0], openCol.songs)}>
                  <IconPlay size={14} /> {copy.home.playAll}
                </button>
              )}
              <button type="button" className="btn-ghost" onClick={() => setOpenCol(null)}>
                {copy.you.recapClose}
              </button>
            </div>
          </div>
          {openCol.songs.map((s) => (
            <TrackRow key={s.id} song={s} queueContext={openCol.songs} />
          ))}
        </div>
      )}

      {/* RECENT SEARCHES */}
      {!result && !searching && recentSearches.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">{copy.search.recentSearches}</h2>
            <button
              type="button"
              className="btn-ghost"
              onClick={async () => {
                await window.auva.clearSearchHistory();
                await refreshLibrary();
              }}
            >
              {copy.search.clearSearches}
            </button>
          </div>
          <div className="mood-strip">
            {recentSearches.map((q) => (
              <button key={q} type="button" className="mood-chip" onClick={() => executeSearch(q)}>
                {q}
              </button>
            ))}
          </div>
        </section>
      )}

      {searching && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ color: 'var(--ink-muted)', fontSize: 13 }}>{copy.search.searching}</div>
          <div className="skeleton-line" style={{ width: '55%' }} />
          <div className="skeleton-line" style={{ width: '80%' }} />
        </div>
      )}

      {result?.error && (
        <div className="banner-error">
          <span>{result.error}</span>
          <button type="button" className="btn-secondary" style={{ minHeight: 30, marginLeft: 12 }} onClick={() => executeSearch(query)}>
            {copy.player.retry}
          </button>
        </div>
      )}

      {/* HERO SPLIT RESULT: Top Result Square Card (left) + Top Songs List (right) (ref_02_cari.png!) */}
      {result && !searching && !result.error && (
        <>
          {filter === 'all' && (topArtist || topSong) && (
            <section className="search-hero-split">
              <div
                className="top-result-card"
                role="button"
                tabIndex={0}
                onClick={() => (topArtist ? openShelfItem(topArtist) : topSong && playSongWithRadio(topSong))}
              >
                {(topArtist?.thumbnailUrl || topSong?.thumbnailUrl) ? (
                  <img src={topArtist?.thumbnailUrl || topSong?.thumbnailUrl || ''} alt="" />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <IconNote size={48} />
                  </div>
                )}
                <div className="top-result-overlay">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#ffffff', lineHeight: 1.1 }}>
                      {topArtist ? topArtist.title : topSong?.title}
                    </div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 4 }}>
                      {topArtist ? `${isId ? 'Artis' : 'Artist'} · ${topArtist.subtitle}` : topSong?.artistNames}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="circle-white-play"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (topSong) playSongWithRadio(topSong);
                      else if (topArtist) openShelfItem(topArtist);
                    }}
                    aria-label="Play top result"
                  >
                    <IconPlay size={20} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {result.songs.slice(0, 5).map((song) => (
                  <TrackRow key={song.id} song={song} />
                ))}
              </div>
            </section>
          )}

          {filter !== 'all' && showSongs && (
            <section>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {result.songs.map((song) => (
                  <TrackRow key={song.id} song={song} />
                ))}
              </div>
            </section>
          )}

          {/* CIRCULAR ARTISTS SHELF (ref_02_cari.png!) */}
          {showArtists && (
            <section>
              <div className="section-header">
                <h2 className="section-title">{copy.search.artists}</h2>
              </div>
              <div style={{ display: 'flex', gap: 22, overflowX: 'auto', paddingBottom: 10 }}>
                {result.artists.map((ar) => (
                  <button key={ar.id} type="button" className="artist-circle-card" onClick={() => openShelfItem(ar)}>
                    {ar.thumbnailUrl ? (
                      <img className="artist-circle-img" src={ar.thumbnailUrl} alt="" />
                    ) : (
                      <div className="artist-circle-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 42, fontWeight: 800 }}>
                        {ar.title[0]?.toUpperCase() || 'A'}
                      </div>
                    )}
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>{ar.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{ar.subtitle || (isId ? 'Artis' : 'Artist')}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section>
              <div className="section-header">
                <h2 className="section-title">{copy.search.albums}</h2>
              </div>
              <div className="shelf-scroll">
                {result.albums.map((a) => (
                  <button key={a.id} type="button" className="media-card" onClick={() => openShelfItem(a)}>
                    {a.thumbnailUrl ? <img className="media-card-art" src={a.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                    <div className="media-card-title">{a.title}</div>
                    <div className="media-card-sub">{a.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {showPlaylists && (
            <section>
              <div className="section-header">
                <h2 className="section-title">{copy.search.playlists}</h2>
              </div>
              <div className="shelf-scroll">
                {result.playlists.map((pl) => (
                  <button key={pl.id} type="button" className="media-card" onClick={() => openShelfItem(pl)}>
                    {pl.thumbnailUrl ? <img className="media-card-art" src={pl.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                    <div className="media-card-title">{pl.title}</div>
                    <div className="media-card-sub">{pl.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
