import React, { useEffect, useMemo, useState } from 'react';
import type { FileImportPreview, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconDownload,
  IconFolder,
  IconHeart,
  IconNote,
  IconPin,
  IconPlay,
  IconPlus,
  IconQueue,
  IconSearch,
  IconShuffle,
  IconTrash,
} from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

interface LibraryViewProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
}

type LibFilterTab = 'all' | 'liked' | 'playlists' | 'downloads' | 'local' | 'import';

export function LibraryView({ selectedPlaylistId, onSelectPlaylist }: LibraryViewProps) {
  const {
    settings,
    copy,
    likedSongs,
    playlists,
    localSongs,
    downloads,
    refreshLibrary,
    refreshDownloads,
    playSong,
    addToQueue,
    playNextInQueue,
    toggleShuffle,
    deleteDownload,
    downloadSong,
    showToast,
    setActiveTab,
    currentSong,
  } = useApp();

  const isId = settings.language === 'id';
  const [tab, setTab] = useState<LibFilterTab>(selectedPlaylistId ? 'playlists' : 'all');
  const [libSearch, setLibSearch] = useState('');
  const [playlistSongs, setPlaylistSongs] = useState<Song[]>([]);
  const [newPlName, setNewPlName] = useState('');
  const [showCreateRow, setShowCreateRow] = useState(false);

  // Bulk select
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Import states (link + CSV/M3U8/TXT)
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<FileImportPreview | null>(null);
  const [mapTitleCol, setMapTitleCol] = useState(0);
  const [mapArtistCol, setMapArtistCol] = useState(-1);
  const [mapLinkCol, setMapLinkCol] = useState(-1);
  const [filePlName, setFilePlName] = useState('');

  useEffect(() => {
    if (selectedPlaylistId) {
      window.auva.getPlaylistSongs(selectedPlaylistId).then(setPlaylistSongs);
    }
  }, [selectedPlaylistId, playlists]);

  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? null;
  const doneDownloads = downloads.filter((d) => d.state === 'done');

  const filterList = (list: Song[]) => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => `${s.title} ${s.artistNames} ${s.albumTitle || ''}`.toLowerCase().includes(q));
  };

  const filteredLiked = useMemo(() => filterList(likedSongs), [likedSongs, libSearch]);
  const filteredLocal = useMemo(() => filterList(localSongs), [localSongs, libSearch]);
  const filteredPlSongs = useMemo(() => filterList(playlistSongs), [playlistSongs, libSearch]);
  const filteredPlaylists = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((p) => p.title.toLowerCase().includes(q));
  }, [playlists, libSearch]);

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
    if (action === 'next') {
      [...picked].reverse().forEach((s) => playNextInQueue(s));
    } else if (action === 'queue') {
      picked.forEach((s) => addToQueue(s));
    } else {
      const fmt = settings.downloadCopyFormat || 'm4a';
      const res = await window.auva.saveAudioCopies(picked, fmt);
      if (res.ok) showToast(isId ? `Menyimpan ${res.saved} salinan .${fmt}` : `Saved ${res.saved} copies.`);
      else if (res.error) showToast(res.error);
    }
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  const handleImportLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportMsg(null);
    try {
      const res = await window.auva.importFromLink(importUrl.trim());
      if (res.ok) {
        setImportMsg(`${res.sourceLabel}: ${res.importedCount} ${copy.library.songsUnit}`);
        setImportUrl('');
        await refreshLibrary();
        if (res.playlist) onSelectPlaylist(res.playlist.id);
      } else {
        setImportMsg(res.error || 'Impor gagal.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handlePickImportFile = async () => {
    const prev = await window.auva.pickAndPreviewPlaylistFile();
    if (!prev.ok) {
      if (prev.error && prev.error !== 'Dibatalkan.') showToast(prev.error);
      return;
    }
    setFilePreview(prev);
    setMapTitleCol(prev.detectedMapping.titleCol);
    setMapArtistCol(prev.detectedMapping.artistCol);
    setMapLinkCol(prev.detectedMapping.linkCol);
    setFilePlName(prev.fileName.replace(/\.[^.]+$/, ''));
  };

  const handleRunMappedImport = async () => {
    if (!filePreview) return;
    setImporting(true);
    try {
      const rows = filePreview.rows.map((r) => ({
        title: (r[mapTitleCol] || '').trim(),
        artist: mapArtistCol >= 0 ? (r[mapArtistCol] || '').trim() : undefined,
        link: mapLinkCol >= 0 ? (r[mapLinkCol] || '').trim() : undefined,
      }));
      const res = await window.auva.importMappedPlaylistRows({
        playlistName: filePlName.trim() || 'Playlist Impor',
        rows,
      });
      if (res.ok && res.playlist) {
        showToast(isId ? `Impor selesai: ${res.matched} lagu ditemukan.` : `Imported ${res.matched} songs.`);
        setFilePreview(null);
        await refreshLibrary();
        onSelectPlaylist(res.playlist.id);
      } else if (res.error) {
        showToast(res.error);
      }
    } finally {
      setImporting(false);
    }
  };

  // FULL-BLEED PLAYLIST / LIKED SONGS DETAIL VIEW (matches ref_ui_full_01.png!)
  if (activePlaylist || tab === 'liked') {
    const isLikedDetail = !activePlaylist && tab === 'liked';
    const title = isLikedDetail ? (isId ? 'Lagu yang disukai' : 'Liked songs') : activePlaylist!.title;
    const songsList = isLikedDetail ? filteredLiked : filteredPlSongs;

    return (
      <div className="stage-inner" style={{ paddingTop: 6 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="glass-back-pill"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => {
              onSelectPlaylist(null);
              setTab('all');
              setSelectMode(false);
            }}
          >
            &lsaquo; {isId ? 'Pustaka' : 'Library'}
          </button>

          <span style={{ color: 'var(--accent-coral)', fontWeight: 700, fontSize: 13.5, marginTop: 6 }}>
            {isLikedDetail ? (isId ? 'Koleksi' : 'Collection') : 'Playlist'}
          </span>
          <h1 className="home-greeting-massive" style={{ fontSize: 'clamp(44px, 5.2vw, 66px)' }}>{title}</h1>
          <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
            {songsList.length} {isId ? 'lagu' : 'songs'}
          </div>

          <div className="home-hero-actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
                className="circle-glass-btn"
                onClick={() => {
                  toggleShuffle();
                  if (songsList[0]) playSong(songsList[0], songsList);
                }}
                title="Shuffle"
              >
                <IconShuffle size={18} />
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={() => songsList.slice(0, 20).forEach((s) => addToQueue(s))}
                title={isId ? 'Tambahkan ke antrean' : 'Queue all'}
              >
                <IconQueue size={18} />
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={() => songsList[0] && downloadSong(songsList[0])}
                title={isId ? 'Unduh' : 'Download'}
              >
                <IconDownload size={18} />
              </button>
              <button
                type="button"
                className={`btn-secondary${selectMode ? ' active' : ''}`}
                style={{ minHeight: 40 }}
                onClick={() => {
                  setSelectMode((m) => !m);
                  setSelectedIds(new Set());
                }}
              >
                {selectMode ? (isId ? 'Selesai' : 'Done') : isId ? 'Pilih banyak' : 'Select'}
              </button>
              {activePlaylist && (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 40 }}
                    onClick={async () => {
                      const r = await window.auva.exportPlaylistToFile(activePlaylist.id, 'csv');
                      if (r.ok) showToast(`CSV: ${r.path}`);
                    }}
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 40 }}
                    onClick={async () => {
                      const r = await window.auva.exportPlaylistToFile(activePlaylist.id, 'm3u8');
                      if (r.ok) showToast(`M3U8: ${r.path}`);
                    }}
                  >
                    M3U8
                  </button>
                  <label className="btn-secondary" style={{ minHeight: 40, cursor: 'pointer' }}>
                    {isId ? 'Sampul' : 'Cover'}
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
                            showToast(isId ? 'Sampul diperbarui.' : 'Cover updated.');
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="circle-glass-btn"
                    onClick={async () => {
                      await window.auva.togglePinPlaylist(activePlaylist.id);
                      await refreshLibrary();
                    }}
                    title="Pin"
                  >
                    <IconPin size={17} filled={activePlaylist.pinned} />
                  </button>
                </>
              )}
            </div>

            <div className="search-bar-wrap" style={{ minWidth: 230 }}>
              <IconSearch size={15} />
              <input
                type="text"
                className="search-input"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder={isId ? 'Cari di daftar ini' : 'Search in this list'}
              />
            </div>
          </div>
        </div>

        {selectMode && (
          <div className="banner-warn">
            <span>{selectedIds.size} {isId ? 'lagu dipilih' : 'selected'}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={() => setSelectedIds(new Set(songsList.map((s) => s.id)))}>
                {isId ? 'Pilih semua' : 'Select all'}
              </button>
              <button type="button" className="btn-secondary" style={{ minHeight: 32 }} disabled={selectedIds.size === 0} onClick={() => runBulkAction(songsList, 'next')}>
                {isId ? 'Putar berikut' : 'Play next'}
              </button>
              <button type="button" className="btn-secondary" style={{ minHeight: 32 }} disabled={selectedIds.size === 0} onClick={() => runBulkAction(songsList, 'queue')}>
                {isId ? 'Ke antrean' : 'Queue'}
              </button>
              <button type="button" className="btn-primary" style={{ minHeight: 32 }} disabled={selectedIds.size === 0} onClick={() => runBulkAction(songsList, 'copy')}>
                {isId ? 'Salinan audio' : 'Save copies'}
              </button>
            </div>
          </div>
        )}

        {songsList.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{isId ? 'Belum ada lagu di daftar ini.' : 'No songs in this list yet.'}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {songsList.map((s, idx) => (
              <div key={`${s.id}_${idx}`} style={{ display: 'grid', gridTemplateColumns: '34px 1fr', alignItems: 'center', gap: 8 }}>
                {selectMode ? (
                  <input type="checkbox" checked={selectedIds.has(s.id)} onChange={() => toggleSelectId(s.id)} />
                ) : (
                  <span
                    style={{
                      textAlign: 'center',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 13,
                      fontWeight: 700,
                      color: currentSong?.id === s.id ? 'var(--accent-coral)' : 'var(--ink-muted)',
                    }}
                  >
                    {idx + 1}
                  </span>
                )}
                <TrackRow song={s} queueContext={songsList} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stage-inner">
      {/* HEADER MATCHING ref_09_pustaka_real.png! */}
      <div className="page-header" style={{ alignItems: 'center' }}>
        <h1 className="display-title">{isId ? 'Pustaka' : 'Library'}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="search-bar-wrap" style={{ minWidth: 210 }}>
            <IconSearch size={15} />
            <input
              type="text"
              className="search-input"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder={isId ? 'Cari di Pustaka' : 'Search Library'}
            />
          </div>

          <button
            type="button"
            className={`circle-glass-btn${selectMode ? ' active' : ''}`}
            onClick={() => {
              setSelectMode((m) => !m);
              setTab('liked');
            }}
            title={isId ? 'Pilih banyak' : 'Select multiple'}
          >
            <IconQueue size={17} />
          </button>
          <button
            type="button"
            className={`circle-glass-btn${tab === 'downloads' ? ' active' : ''}`}
            onClick={() => setTab(tab === 'downloads' ? 'all' : 'downloads')}
            title={isId ? 'Unduhan offline' : 'Offline downloads'}
          >
            <IconDownload size={17} />
          </button>
          <button
            type="button"
            className={`circle-glass-btn${tab === 'local' ? ' active' : ''}`}
            onClick={() => setTab(tab === 'local' ? 'all' : 'local')}
            title={isId ? 'Folder lokal' : 'Local folders'}
          >
            <IconFolder size={17} />
          </button>
          <button
            type="button"
            className={`circle-glass-btn${tab === 'import' ? ' active' : ''}`}
            onClick={() => setTab(tab === 'import' ? 'all' : 'import')}
            title={isId ? 'Impor & Cadangan' : 'Import & Backup'}
          >
            <IconNote size={17} />
          </button>
          <button
            type="button"
            className="circle-glass-btn"
            onClick={() => setShowCreateRow((v) => !v)}
            title={isId ? 'Playlist baru' : 'New playlist'}
          >
            <IconPlus size={19} />
          </button>

          <div className="tab-bar" role="tablist">
            {(
              [
                ['all', isId ? 'Semua' : 'All'],
                ['playlists', 'Playlist'],
                ['downloads', isId ? 'Unduhan' : 'Downloads'],
                ['import', isId ? 'Impor' : 'Import'],
              ] as Array<[LibFilterTab, string]>
            ).map(([t, lbl]) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab-btn${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showCreateRow && (
        <form
          className="panel-card form-row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newPlName.trim()) return;
            await window.auva.createPlaylist(newPlName.trim());
            setNewPlName('');
            setShowCreateRow(false);
            await refreshLibrary();
            showToast(isId ? 'Playlist baru dibuat.' : 'Playlist created.');
          }}
        >
          <input
            type="text"
            className="text-input"
            autoFocus
            value={newPlName}
            onChange={(e) => setNewPlName(e.target.value)}
            placeholder={isId ? 'Nama playlist baru...' : 'New playlist name...'}
          />
          <button type="submit" className="btn-primary" style={{ minHeight: 38 }} disabled={!newPlName.trim()}>
            {isId ? 'Buat Playlist' : 'Create'}
          </button>
        </form>
      )}

      {/* MAIN PUSTAKA HERO GRID (matches ref_09_pustaka_real.png: Tall Left 'Lagu yang disukai' card + Right Playlists Grid) */}
      {(tab === 'all' || tab === 'playlists') && (
        <div className="pustaka-hero-grid">
          <button type="button" className="liked-hero-card" onClick={() => setTab('liked')}>
            {likedSongs[0]?.thumbnailUrl && (
              <img
                src={likedSongs[0].thumbnailUrl}
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.25 }}
              />
            )}
            <div style={{ position: 'relative', zIndex: 2 }}>
              <IconHeart size={28} filled />
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 40, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.03em', marginTop: 12 }}>
                {isId ? 'Lagu yang' : 'Liked'}
                <br />
                {isId ? 'disukai' : 'songs'}
              </div>
              <div style={{ fontSize: 14, color: 'var(--ink-muted)', marginTop: 10 }}>
                {likedSongs.length} {isId ? 'lagu' : 'songs'}
              </div>
            </div>
          </button>

          <div>
            {filteredPlaylists.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12 }}>
                <h2 className="section-title" style={{ fontSize: 22 }}>
                  {isId ? 'Simpan album dan playlist' : 'Save albums and playlists'}
                </h2>
                <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>
                  {isId ? 'Album dan playlist yang disimpan tampil di sini.' : 'Saved albums and playlists appear here.'}
                </p>
                <div className="form-row" style={{ marginTop: 10 }}>
                  <button type="button" className="btn-primary" onClick={() => setActiveTab('search')}>
                    <IconSearch size={15} /> {isId ? 'Cari album' : 'Search albums'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setShowCreateRow(true)}>
                    <IconPlus size={15} /> {isId ? 'Playlist baru' : 'New playlist'}
                  </button>
                  {likedSongs.length > 0 && (
                    <button type="button" className="btn-secondary" onClick={() => { setSelectMode(true); setTab('liked'); }}>
                      {isId ? 'Pilih banyak' : 'Select multiple'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="playlist-grid">
                {filteredPlaylists.map((pl) => (
                  <div key={pl.id} className="playlist-card">
                    <button
                      type="button"
                      style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10 }}
                      onClick={() => onSelectPlaylist(pl.id)}
                    >
                      {pl.thumbnailUrl ? (
                        <img className="media-card-art" src={pl.thumbnailUrl} alt="" />
                      ) : (
                        <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconNote size={30} />
                        </div>
                      )}
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{pl.title}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{pl.songCount} {isId ? 'lagu' : 'songs'}</div>
                      </div>
                    </button>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto' }}>
                      <button
                        type="button"
                        className={`icon-btn${pl.pinned ? ' active' : ''}`}
                        onClick={async () => {
                          await window.auva.togglePinPlaylist(pl.id);
                          await refreshLibrary();
                        }}
                      >
                        <IconPin size={15} filled={pl.pinned} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={async () => {
                          await window.auva.deletePlaylist(pl.id);
                          await refreshLibrary();
                        }}
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DOWNLOADS TAB */}
      {tab === 'downloads' && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 className="section-title">{isId ? `Lagu Tersimpan Offline (${doneDownloads.length})` : `Offline Downloads (${doneDownloads.length})`}</h2>
            <div className="form-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const res = await window.auva.pickDownloadFolder();
                  if (res.ok) showToast(isId ? `Folder unduhan: ${res.folder}` : `Downloads folder: ${res.folder}`);
                }}
              >
                {isId ? 'Ganti Folder' : 'Change Folder'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const r = await window.auva.clearRarelyPlayedDownloads();
                  await refreshDownloads();
                  showToast(isId ? `Dibersihkan: ${r.removed} file.` : `Cleared ${r.removed} old files.`);
                }}
              >
                {isId ? 'Bersihkan >30 hari' : 'Clear >30d'}
              </button>
            </div>
          </div>
          {doneDownloads.length === 0 ? (
            <p className="state-body">{isId ? 'Belum ada lagu diunduh offline.' : 'No offline tracks yet.'}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {doneDownloads.map((item) =>
                item.song ? (
                  <TrackRow
                    key={item.songId}
                    song={item.song}
                    queueContext={doneDownloads.map((d) => d.song!).filter(Boolean)}
                    trailingExtra={
                      <button type="button" className="icon-btn" onClick={() => deleteDownload(item.songId)} aria-label="Delete">
                        <IconTrash size={14} />
                      </button>
                    }
                  />
                ) : null
              )}
            </div>
          )}
        </section>
      )}

      {/* LOCAL FOLDERS TAB */}
      {tab === 'local' && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 className="section-title">{isId ? `Musik Lokal (${filteredLocal.length})` : `Local Music (${filteredLocal.length})`}</h2>
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                const res = await window.auva.pickLocalFolder();
                if (!res.canceled) {
                  await refreshLibrary();
                  showToast(isId ? `Ditemukan ${res.addedCount} lagu lokal.` : `Added ${res.addedCount} local tracks.`);
                }
              }}
            >
              <IconFolder size={16} /> {isId ? 'Tambah Folder' : 'Add Folder'}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {filteredLocal.map((s) => (
              <TrackRow key={s.id} song={s} queueContext={filteredLocal} />
            ))}
          </div>
        </section>
      )}

      {/* IMPORT & BACKUP TAB (Link + CSV/M3U8/TXT Column Mapper + Backup Undo) */}
      {tab === 'import' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Impor dari Tautan (YouTube / Spotify / Apple)' : 'Import from Link'}</h2>
            <form className="form-row" onSubmit={handleImportLink}>
              <input
                type="url"
                className="text-input"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://music.youtube.com/playlist?list=... atau open.spotify.com/..."
              />
              <button type="submit" className="btn-primary" disabled={!importUrl.trim() || importing}>
                {importing ? (isId ? 'Mengimpor...' : 'Importing...') : isId ? 'Impor' : 'Import'}
              </button>
            </form>
            {importMsg && <div className="banner-warn">{importMsg}</div>}

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="setting-label">{isId ? 'Impor File Playlist (.CSV, .M3U8, .TXT)' : 'Import File (.CSV, .M3U8, .TXT)'}</div>
              <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={handlePickImportFile}>
                {isId ? 'Pilih File CSV / M3U / TXT...' : 'Pick CSV / M3U / TXT File...'}
              </button>

              {filePreview && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 16, background: 'rgba(255,255,255,0.06)' }}>
                  <input className="text-input" value={filePlName} onChange={(e) => setFilePlName(e.target.value)} placeholder="Nama Playlist" />
                  <div className="form-row">
                    <select className="select-input" value={mapTitleCol} onChange={(e) => setMapTitleCol(parseInt(e.target.value, 10))}>
                      {filePreview.headers.map((h, i) => <option key={i} value={i}>Judul: {h}</option>)}
                    </select>
                    <select className="select-input" value={mapArtistCol} onChange={(e) => setMapArtistCol(parseInt(e.target.value, 10))}>
                      <option value={-1}>Artis: (Tidak ada)</option>
                      {filePreview.headers.map((h, i) => <option key={i} value={i}>Artis: {h}</option>)}
                    </select>
                  </div>
                  <button type="button" className="btn-primary" disabled={importing} onClick={handleRunMappedImport}>
                    {isId ? `Impor ${filePreview.rows.length} baris` : `Import ${filePreview.rows.length} rows`}
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{copy.library.backupTitle}</h2>
            <p className="setting-desc">{copy.library.backupSub}</p>
            <div className="form-row">
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const res = await window.auva.exportBackup();
                  if (res.ok) showToast(isId ? `Cadangan: ${res.path}` : `Backup: ${res.path}`);
                }}
              >
                {copy.library.exportBackup}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const res = await window.auva.restoreBackup();
                  if (res.ok) {
                    await refreshLibrary();
                    showToast(isId ? `Pulih: ${res.restoredSongs} lagu.` : `Restored ${res.restoredSongs} songs.`);
                  }
                }}
              >
                {copy.library.restoreBackup}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const res = await window.auva.undoLastRestore();
                  if (res.ok) {
                    await refreshLibrary();
                    showToast(isId ? 'Pemulihan dibatalkan.' : 'Restore undone.');
                  } else if (res.error) showToast(res.error);
                }}
              >
                {isId ? 'Batalkan Pemulihan' : 'Undo Restore'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
