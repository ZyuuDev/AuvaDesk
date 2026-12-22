import React, { useEffect, useState } from 'react';
import type { SearchResult, ShelfItem, Song, TanyaResult } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconNote, IconPlay, IconSearch, IconTanya } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

type SearchFilter = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

export function SearchView() {
  const {
    settings,
    copy,
    recentSearches,
    refreshLibrary,
    playSong,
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
    setSuggestions([]);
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
    }, 260);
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

  const showSongs = (filter === 'all' || filter === 'songs') && (result?.songs.length ?? 0) > 0;
  const showAlbums = (filter === 'all' || filter === 'albums') && (result?.albums.length ?? 0) > 0;
  const showArtists = (filter === 'all' || filter === 'artists') && (result?.artists.length ?? 0) > 0;
  const showPlaylists = (filter === 'all' || filter === 'playlists') && (result?.playlists.length ?? 0) > 0;

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.nav.search}</h1>
          <p className="page-subtitle">{copy.search.tanyaPromptHint}</p>
        </div>
      </div>

      {/* Unified Search + Tanya Bar */}
      <form
        className="search-bar-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          executeSearch(query);
        }}
      >
        <IconSearch size={18} />
        <input
          type="search"
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={copy.search.placeholder}
          aria-label={copy.nav.search}
        />
        <button
          type="button"
          className="btn-secondary"
          disabled={!query.trim()}
          onClick={() => query.trim() && askAndRunTanya(query.trim()).then(setTanyaPreview)}
        >
          <IconTanya size={15} /> {copy.search.askTanyaBtn}
        </button>
        <button type="submit" className="btn-primary" disabled={!query.trim() || searching}>
          {copy.nav.search}
        </button>
      </form>

      {/* Live Suggestions */}
      {suggestions.length > 0 && !searching && (
        <div className="mood-strip">
          {suggestions.map((s) => (
            <button key={s} type="button" className="preset-chip" onClick={() => executeSearch(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Tanya Auva Local ONNX Answer Card */}
      {showTanyaCard && tanyaPreview && (
        <div className="tanya-card">
          <div className="tanya-head">
            <div className="tanya-title-row">
              <IconTanya size={17} />
              <span>{copy.search.tanyaBannerTitle}</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <span className="tanya-meta-chip">{tanyaPreview.intent}</span>
              <span className="tanya-meta-chip">
                {copy.search.tanyaConfidence} {(tanyaPreview.confidence * 100).toFixed(0)}% · {tanyaPreview.inferenceMs} ms
              </span>
            </div>
          </div>
          <p className="tanya-reply">
            {isId ? tanyaPreview.replyId : tanyaPreview.replyEn}
          </p>
          {tanyaPreview.action.type !== 'none' && (
            <div>
              <button type="button" className="btn-primary" onClick={() => askAndRunTanya(tanyaPreview.query)}>
                {copy.search.tanyaExecute}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Open collection inline */}
      {openCol && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{openCol.title}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {openCol.songs[0] && (
                <button type="button" className="btn-primary" onClick={() => playSong(openCol.songs[0], openCol.songs)}>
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

      {/* Recent Searches */}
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

      {/* Searching state */}
      {searching && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ color: 'var(--ink-muted)', fontSize: 13 }}>{copy.search.searching}</div>
          <div className="skeleton-line" style={{ width: '60%' }} />
          <div className="skeleton-line" style={{ width: '85%' }} />
          <div className="skeleton-line" style={{ width: '70%' }} />
        </div>
      )}

      {/* Error state */}
      {result?.error && (
        <div className="banner-error">
          <span>{result.error}</span>
          <button type="button" className="btn-secondary" style={{ minHeight: 30 }} onClick={() => executeSearch(query)}>
            {copy.player.retry}
          </button>
        </div>
      )}

      {/* Search Results with Auvalys Category Filter Tabs */}
      {result && !searching && !result.error && (
        <>
          {result.songs.length === 0 && result.albums.length === 0 && result.artists.length === 0 && result.playlists.length === 0 ? (
            <div className="state-box">
              <p className="state-title">{copy.search.noResults}</p>
            </div>
          ) : (
            <>
              <div className="tab-bar" role="tablist" style={{ alignSelf: 'flex-start' }}>
                {(
                  [
                    ['all', isId ? 'Semua' : 'All'],
                    ['songs', `${copy.search.songs} (${result.songs.length})`],
                    ['albums', `${copy.search.albums} (${result.albums.length})`],
                    ['artists', `${copy.search.artists} (${result.artists.length})`],
                    ['playlists', `${copy.search.playlists} (${result.playlists.length})`],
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

              {showSongs && (
                <section>
                  <div className="section-header">
                    <h2 className="section-title">
                      {copy.search.songs} ({result.songs.length})
                    </h2>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {isId ? 'Klik lagu untuk memutar + Radio Pintar (bebas nyasar ke DJ)' : 'Click a track to play with mood-matched Smart Radio'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {/* Intentionally omit queueContext so clicking a song triggers Smart Radio instead of queuing raw search results! */}
                    {result.songs.map((song) => (
                      <TrackRow key={song.id} song={song} />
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
                        {a.thumbnailUrl ? (
                          <img className="media-card-art" src={a.thumbnailUrl} alt="" />
                        ) : (
                          <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <IconNote size={26} />
                          </div>
                        )}
                        <div className="media-card-title">{a.title}</div>
                        <div className="media-card-sub">{a.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {showArtists && (
                <section>
                  <div className="section-header">
                    <h2 className="section-title">{copy.search.artists}</h2>
                  </div>
                  <div className="shelf-scroll">
                    {result.artists.map((ar) => (
                      <button key={ar.id} type="button" className="media-card" onClick={() => openShelfItem(ar)}>
                        {ar.thumbnailUrl ? (
                          <img className="media-card-art" style={{ borderRadius: '50%' }} src={ar.thumbnailUrl} alt="" />
                        ) : (
                          <div className="media-card-art" style={{ borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <IconNote size={26} />
                          </div>
                        )}
                        <div className="media-card-title">{ar.title}</div>
                        <div className="media-card-sub">{ar.subtitle}</div>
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
                        {pl.thumbnailUrl ? (
                          <img className="media-card-art" src={pl.thumbnailUrl} alt="" />
                        ) : (
                          <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <IconNote size={26} />
                          </div>
                        )}
                        <div className="media-card-title">{pl.title}</div>
                        <div className="media-card-sub">{pl.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
