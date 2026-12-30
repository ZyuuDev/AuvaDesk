import React, { useEffect, useMemo, useState } from 'react';
import type { Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconDownload,
  IconFolder,
  IconHeart,
  IconHistory,
  IconImport,
  IconMore,
  IconNote,
  IconPin,
  IconPlay,
  IconPlus,
  IconQueue,
  IconSearch,
  IconShuffle,
  IconSort,
  IconTrash,
} from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

interface LibraryViewProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
}

type LibFilter = 'all' | 'playlist' | 'album' | 'artist';
type SortKey = 'original' | 'title' | 'artist' | 'album' | 'short' | 'long';

export function LibraryView({ selectedPlaylistId, onSelectPlaylist }: LibraryViewProps) {
  const {
    settings,
    likedSongs,
    playlists,
    allSongs,
    refreshLibrary,
    playSong,
    addToQueue,
    playNextInQueue,
    toggleShuffle,
    downloadSong,
    showToast,
    setActiveTab,
    openArtist,
    openAlbum,
  } = useApp();

  const isId = settings.language === 'id';
  const [filter, setFilter] = useState<LibFilter>('all');
  const [openLikedDetail, setOpenLikedDetail] = useState(false);
  const [libSearch, setLibSearch] = useState('');
  const [playlistSongs, setPlaylistSongs] = useState<Song[]>([]);
  const [sortBy, setSortBy] = useState<SortKey>('original');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (selectedPlaylistId) {
      setOpenLikedDetail(false);
      window.auva.getPlaylistSongs(selectedPlaylistId).then(setPlaylistSongs);
    }
  }, [selectedPlaylistId, playlists]);

  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? null;

  const albums = useMemo(() => {
    const map = new Map<string, { title: string; artist: string; thumbnailUrl: string | null; songs: Song[] }>();
    for (const s of [...likedSongs, ...allSongs]) {
      if (!s.albumTitle) continue;
      const key = `${s.albumTitle}::${s.artistNames.split(',')[0].trim()}`;
      const existing = map.get(key);
      if (existing) {
        if (!existing.songs.some((x) => x.id === s.id)) existing.songs.push(s);
      } else {
        map.set(key, { title: s.albumTitle, artist: s.artistNames, thumbnailUrl: s.thumbnailUrl, songs: [s] });
      }
    }
    return Array.from(map.values());
  }, [likedSongs, allSongs]);

  const artists = useMemo(() => {
    const map = new Map<string, { name: string; thumbnailUrl: string | null; count: number }>();
    for (const s of [...likedSongs, ...allSongs]) {
      const name = s.artistNames.split(/[,&]/)[0].trim();
      if (!name) continue;
      const cur = map.get(name);
      if (cur) cur.count += 1;
      else map.set(name, { name, thumbnailUrl: s.thumbnailUrl, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [likedSongs, allSongs]);

  const sortSongs = (list: Song[]) => {
    const copy = [...list];
    if (sortBy === 'title') copy.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'artist') copy.sort((a, b) => a.artistNames.localeCompare(b.artistNames));
    else if (sortBy === 'album') copy.sort((a, b) => (a.albumTitle || '').localeCompare(b.albumTitle || ''));
    else if (sortBy === 'short') copy.sort((a, b) => (a.durationSec || 0) - (b.durationSec || 0));
    else if (sortBy === 'long') copy.sort((a, b) => (b.durationSec || 0) - (a.durationSec || 0));
    return copy;
  };

  const filterSongs = (list: Song[]) => {
    const q = libSearch.trim().toLowerCase();
    const res = q ? list.filter((s) => `${s.title} ${s.artistNames} ${s.albumTitle || ''}`.toLowerCase().includes(q)) : list;
    return sortSongs(res);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBulkAction = async (list: Song[], action: 'next' | 'queue' | 'copy') => {
    const picked = list.filter((s) => selectedIds.has(s.id));
    if (picked.length === 0) return;
    if (action === 'next') [...picked].reverse().forEach((s) => playNextInQueue(s));
    else if (action === 'queue') picked.forEach((s) => addToQueue(s));
    else {
      const fmt = settings.downloadCopyFormat || 'm4a';
      const res = await window.auva.saveAudioCopies(picked, fmt);
      if (res.ok) showToast(isId ? `Menyimpan ${res.saved} salinan .${fmt}` : `Saved ${res.saved} copies.`);
      else if (res.error) showToast(res.error);
    }
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  // FULL-BLEED PLAYLIST / LIKED SONGS DETAIL VIEW (exact ref_ui_full_01.png!)
  if (activePlaylist || openLikedDetail) {
    const isLikedDetail = !activePlaylist && openLikedDetail;
    const title = isLikedDetail ? (isId ? 'Lagu yang disukai' : 'Liked songs') : activePlaylist!.title;
    const songsList = filterSongs(isLikedDetail ? likedSongs : playlistSongs);

    return (
      <div className="page-stack">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ color: 'var(--accent-coral)', fontWeight: 700, fontSize: 13.5 }}>
            {isLikedDetail ? (isId ? 'Koleksi' : 'Collection') : 'Playlist'}
          </span>
          <h1 className="display-title" style={{ fontSize: 'clamp(46px, 5.4vw, 68px)' }}>{title}</h1>
          <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
            {songsList.length} {isId ? 'lagu' : 'songs'}
          </div>

          <div className="home-hero-actions" style={{ justifyContent: 'space-between', marginTop: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', position: 'relative' }}>
              <button
                type="button"
                className="btn-primary"
                disabled={songsList.length === 0}
                onClick={() => songsList[0] && playSong(songsList[0], songsList)}
              >
                <IconPlay size={16} /> {isId ? 'Putar' : 'Play'}
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => {
                  toggleShuffle();
                  if (songsList[0]) playSong(songsList[0], songsList);
                }}
                title="Acak"
              >
                <IconShuffle size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => songsList.slice(0, 20).forEach((s) => addToQueue(s))}
                title="Tambah ke antrean"
              >
                <IconQueue size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => songsList[0] && downloadSong(songsList[0])}
                title="Unduh"
              >
                <IconDownload size={17} />
              </button>
              {activePlaylist && (
                <button
                  type="button"
                  className={`btn-circle-glass${activePlaylist.pinned ? ' active' : ''}`}
                  onClick={async () => {
                    await window.auva.togglePinPlaylist(activePlaylist.id);
                    await refreshLibrary();
                  }}
                  title="Sematkan"
                >
                  <IconPin size={17} filled={activePlaylist.pinned} />
                </button>
              )}
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => setShowSortMenu((v) => !v)}
                title="Urutkan & lainnya"
              >
                <IconSort size={17} />
              </button>

              {showSortMenu && (
                <div className="drawer-menu-popover" style={{ top: 52, left: 220, right: 'auto' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', padding: '2px 8px' }}>Urutkan</div>
                  {(
                    [
                      ['original', 'Urutan asli'],
                      ['title', 'Judul'],
                      ['artist', 'Artis'],
                      ['album', 'Album'],
                      ['short', 'Paling pendek'],
                      ['long', 'Paling panjang'],
                    ] as Array<[SortKey, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className="context-menu-item"
                      style={sortBy === k ? { background: 'rgba(255,255,255,0.14)' } : undefined}
                      onClick={() => {
                        setSortBy(k);
                        setShowSortMenu(false);
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                  <div className="context-menu-sep" />
                  <button
                    type="button"
                    className="context-menu-item"
                    onClick={() => {
                      setSelectMode((m) => !m);
                      setSelectedIds(new Set());
                      setShowSortMenu(false);
                    }}
                  >
                    {selectMode ? 'Selesai pilih' : 'Pilih banyak lagu'}
                  </button>
                  {activePlaylist && (
                    <>
                      <button
                        type="button"
                        className="context-menu-item"
                        onClick={async () => {
                          setShowSortMenu(false);
                          const r = await window.auva.exportPlaylistToFile(activePlaylist.id, 'csv');
                          if (r.ok) showToast(`CSV tersimpan: ${r.path}`);
                        }}
                      >
                        Ekspor CSV
                      </button>
                      <button
                        type="button"
                        className="context-menu-item"
                        onClick={async () => {
                          setShowSortMenu(false);
                          const r = await window.auva.exportPlaylistToFile(activePlaylist.id, 'm3u8');
                          if (r.ok) showToast(`M3U8 tersimpan: ${r.path}`);
                        }}
                      >
                        Ekspor M3U8
                      </button>
                      <label className="context-menu-item" style={{ cursor: 'pointer' }}>
                        Ganti sampul playlist
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = async () => {
                              if (typeof reader.result === 'string') {
                                await window.auva.setPlaylistCover(activePlaylist.id, reader.result);
                                await refreshLibrary();
                                showToast('Sampul playlist diperbarui.');
                              }
                            };
                            reader.readAsDataURL(file);
                            setShowSortMenu(false);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="context-menu-item"
                        style={{ color: 'var(--danger)' }}
                        onClick={async () => {
                          await window.auva.deletePlaylist(activePlaylist.id);
                          onSelectPlaylist(null);
                          await refreshLibrary();
                          setShowSortMenu(false);
                        }}
                      >
                        <IconTrash size={14} /> Hapus playlist
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="search-bar-wrap" style={{ minWidth: 230 }}>
              <IconSearch size={15} />
              <input
                type="text"
                className="search-input"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder={isId ? 'Cari di daftar ini' : 'Search this list'}
              />
            </div>
          </div>
        </div>

        {selectMode && (
          <div className="banner-warn">
            <span>{selectedIds.size} dipilih</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn-secondary" onClick={() => setSelectedIds(new Set(songsList.map((s) => s.id)))}>
                Pilih semua
              </button>
              <button type="button" className="btn-secondary" onClick={() => runBulkAction(songsList, 'next')}>
                Putar setelah ini
              </button>
              <button type="button" className="btn-secondary" onClick={() => runBulkAction(songsList, 'queue')}>
                Putar nanti
              </button>
              <button type="button" className="btn-primary" style={{ minHeight: 34 }} onClick={() => runBulkAction(songsList, 'copy')}>
                Simpan salinan
              </button>
            </div>
          </div>
        )}

        {songsList.length === 0 ? (
          <div className="state-box">
            <h3 className="state-title">{isId ? 'Belum ada lagu' : 'No songs yet'}</h3>
            <p className="state-body">{isId ? 'Cari lagu dan tambahkan ke daftar ini.' : 'Search songs and add them here.'}</p>
            <button type="button" className="btn-primary" onClick={() => setActiveTab('search')}>
              <IconSearch size={15} /> {isId ? 'Cari lagu' : 'Search songs'}
            </button>
          </div>
        ) : (
          <div className="track-list">
            {songsList.map((s, idx) => (
              <div key={`${s.id}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selectedIds.has(s.id)}
                    onChange={() => toggleSelectId(s.id)}
                    style={{ width: 17, height: 17, accentColor: '#ffffff' }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <TrackRow
                    song={s}
                    index={idx}
                    queueContext={songsList}
                    midText={s.albumTitle || ''}
                    trailingExtra={
                      activePlaylist ? (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await window.auva.removeSongFromPlaylist(activePlaylist.id, s.id);
                            setPlaylistSongs(await window.auva.getPlaylistSongs(activePlaylist.id));
                            await refreshLibrary();
                          }}
                          title="Hapus dari playlist"
                        >
                          <IconTrash size={14} />
                        </button>
                      ) : undefined
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // MAIN PUSTAKA OVERVIEW (exact ref_09_pustaka_real.png!)
  const q = libSearch.trim().toLowerCase();
  const filteredPlaylists = q ? playlists.filter((p) => p.title.toLowerCase().includes(q)) : playlists;
  const filteredAlbums = q ? albums.filter((a) => `${a.title} ${a.artist}`.toLowerCase().includes(q)) : albums;
  const filteredArtists = q ? artists.filter((a) => a.name.toLowerCase().includes(q)) : artists;
  const hasSavedItems =
    (filter === 'all' && (filteredPlaylists.length > 0 || filteredAlbums.length > 0)) ||
    (filter === 'playlist' && filteredPlaylists.length > 0) ||
    (filter === 'album' && filteredAlbums.length > 0) ||
    (filter === 'artist' && filteredArtists.length > 0);

  return (
    <div className="page-stack">
      {/* Header matching ref_09_pustaka_real.png */}
      <div className="page-header-row">
        <h1 className="display-title">{isId ? 'Pustaka' : 'Library'}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
          <div className="search-bar-wrap liquid-glass" style={{ width: 220 }}>
            <IconSearch size={15} />
            <input
              type="text"
              className="search-input"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder={isId ? 'Cari di Pustaka' : 'Search Library'}
            />
          </div>

          <button type="button" className="btn-circle-glass" onClick={() => setActiveTab('history')} title={isId ? 'Riwayat' : 'History'}>
            <IconHistory size={18} />
          </button>
          <button type="button" className="btn-circle-glass" onClick={() => setActiveTab('downloads')} title={isId ? 'Unduhan' : 'Downloads'}>
            <IconDownload size={18} />
          </button>
          <button type="button" className="btn-secondary" style={{ minHeight: 38, padding: '0 13px', fontSize: 12.5 }} onClick={() => setActiveTab('cache')} title={isId ? 'Cache putar' : 'Playback cache'}>
            Cache
          </button>
          <button type="button" className="btn-circle-glass" onClick={() => setActiveTab('local')} title={isId ? 'Lagu di perangkat' : 'Local music'}>
            <IconFolder size={18} />
          </button>
          <button type="button" className="btn-circle-glass" onClick={() => setActiveTab('import')} title={isId ? 'Impor playlist' : 'Import playlist'}>
            <IconImport size={18} />
          </button>
          <button type="button" className="btn-circle-glass" onClick={() => setShowCreateModal(true)} title={isId ? 'Playlist baru' : 'New playlist'}>
            <IconPlus size={19} />
          </button>

          {/* EXACT 4-ITEM SEGMENTED PILL: Semua | Playlist | Album | Artis */}
          <div className="tab-bar liquid-glass" role="tablist">
            {(
              [
                ['all', isId ? 'Semua' : 'All'],
                ['playlist', 'Playlist'],
                ['album', 'Album'],
                ['artist', isId ? 'Artis' : 'Artists'],
              ] as Array<[LibFilter, string]>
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
        </div>
      </div>

      {/* HERO SPLIT: Left Giant "Lagu yang disukai" Card (NO extra heart icon!) + Right Grid/Empty */}
      <div className="pustaka-hero-grid">
        <button type="button" className="liked-hero-card" onClick={() => setOpenLikedDetail(true)}>
          {likedSongs[0]?.thumbnailUrl && (
            <img
              src={likedSongs[0].thumbnailUrl}
              alt=""
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.34, filter: 'blur(8px)' }}
            />
          )}
          <div style={{ position: 'relative', zIndex: 2 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 40, fontWeight: 800, lineHeight: 1.02, letterSpacing: '-0.03em' }}>
              {isId ? 'Lagu yang' : 'Liked'}
              <br />
              {isId ? 'disukai' : 'songs'}
            </div>
            <div style={{ fontSize: 14, color: 'var(--ink-muted)', marginTop: 8 }}>
              {likedSongs.length} {isId ? 'lagu' : 'songs'}
            </div>
          </div>
        </button>

        <div>
          {!hasSavedItems ? (
            <div style={{ paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
              <h2 className="section-title" style={{ fontSize: 22 }}>{isId ? 'Simpan album dan playlist' : 'Save albums and playlists'}</h2>
              <p className="page-subtitle">{isId ? 'Album dan playlist yang disimpan tampil di sini.' : 'Saved albums and playlists appear here.'}</p>
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn-primary" style={{ minHeight: 42 }} onClick={() => setActiveTab('search')}>
                  <IconSearch size={15} /> {isId ? 'Cari album' : 'Search albums'}
                </button>
                <button type="button" className="btn-secondary" style={{ minHeight: 42 }} onClick={() => setShowCreateModal(true)}>
                  <IconPlus size={15} /> {isId ? 'Playlist baru' : 'New playlist'}
                </button>
              </div>
            </div>
          ) : (
            <div className="playlist-grid">
              {(filter === 'all' || filter === 'playlist') &&
                filteredPlaylists.map((pl) => (
                  <button key={pl.id} type="button" className="media-card" onClick={() => onSelectPlaylist(pl.id)}>
                    {pl.thumbnailUrl ? (
                      <img className="media-card-art" src={pl.thumbnailUrl} alt="" />
                    ) : (
                      <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)' }}>
                        <IconNote size={36} />
                      </div>
                    )}
                    <div className="media-card-title">{pl.title}</div>
                    <div className="media-card-sub">Playlist · {pl.songCount} {isId ? 'lagu' : 'songs'}</div>
                  </button>
                ))}

              {(filter === 'all' || filter === 'album') &&
                filteredAlbums.slice(0, 12).map((al, i) => (
                  <button
                    key={`${al.title}-${i}`}
                    type="button"
                    className="media-card"
                    onClick={() => openAlbum({ title: al.title, artist: al.artist, thumbnailUrl: al.thumbnailUrl, songs: al.songs })}
                  >
                    {al.thumbnailUrl ? <img className="media-card-art" src={al.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                    <div className="media-card-title">{al.title}</div>
                    <div className="media-card-sub">{al.artist}</div>
                  </button>
                ))}

              {filter === 'artist' &&
                filteredArtists.slice(0, 16).map((ar) => (
                  <button
                    key={ar.name}
                    type="button"
                    className="artist-circle-card"
                    onClick={() => openArtist({ name: ar.name, thumbnailUrl: ar.thumbnailUrl })}
                  >
                    {ar.thumbnailUrl ? (
                      <img className="artist-circle-img" src={ar.thumbnailUrl} alt="" />
                    ) : (
                      <div className="artist-circle-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 800 }}>
                        {ar.name[0]?.toUpperCase()}
                      </div>
                    )}
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{ar.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{ar.count} lagu</div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Playlist baru">
            <h3 className="section-title">{isId ? 'Playlist baru' : 'New playlist'}</h3>
            <form
              className="form-row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPlName.trim()) return;
                const pl = await window.auva.createPlaylist(newPlName.trim());
                setNewPlName('');
                setShowCreateModal(false);
                await refreshLibrary();
                onSelectPlaylist(pl.id);
              }}
            >
              <input
                type="text"
                className="text-input"
                style={{ flex: 1 }}
                autoFocus
                placeholder={isId ? 'Nama playlist' : 'Playlist name'}
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ minHeight: 40 }}>
                {isId ? 'Buat' : 'Create'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
