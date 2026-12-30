import React, { useEffect, useMemo, useState } from 'react';
import type { FileImportPreview, Playlist, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconFolder, IconPin, IconPlay, IconPlus, IconRefresh, IconTrash } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

type LibraryTab = 'liked' | 'playlists' | 'downloads' | 'local' | 'all' | 'import';
type SortMode = 'original' | 'title' | 'artist' | 'album' | 'short' | 'long';

interface LibraryViewProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
}

function sortSongs(songs: Song[], mode: SortMode): Song[] {
  if (mode === 'original') return songs;
  const arr = [...songs];
  if (mode === 'title') arr.sort((a, b) => a.title.localeCompare(b.title));
  else if (mode === 'artist') arr.sort((a, b) => a.artistNames.localeCompare(b.artistNames));
  else if (mode === 'album') arr.sort((a, b) => (a.albumTitle || '').localeCompare(b.albumTitle || ''));
  else if (mode === 'short') arr.sort((a, b) => (a.durationSec ?? 9999) - (b.durationSec ?? 9999));
  else if (mode === 'long') arr.sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0));
  return arr;
}

export function LibraryView({ selectedPlaylistId, onSelectPlaylist }: LibraryViewProps) {
  const {
    settings,
    copy,
    likedSongs,
    playlists,
    downloads,
    deleteDownload,
    refreshDownloads,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    syncYtLibrary,
    syncingYt,
    localSongs,
    allSongs,
    refreshLibrary,
    updateSettings,
    playSong,
    addToQueue,
    playNextInQueue,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [tab, setTab] = useState<LibraryTab>(selectedPlaylistId ? 'playlists' : 'liked');
  const [newPlTitle, setNewPlTitle] = useState('');
  const [activePlaylist, setActivePlaylist] = useState<Playlist | null>(null);
  const [playlistSongs, setPlaylistSongs] = useState<Song[]>([]);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);

  // Filter, Sort, Bulk Multi-Select
  const [filterText, setFilterText] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('original');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());

  // CSV / M3U / M3U8 / TXT File Importer with Column Mapper
  const [filePreview, setFilePreview] = useState<FileImportPreview | null>(null);
  const [filePlName, setFilePlName] = useState('');
  const [titleCol, setTitleCol] = useState(0);
  const [artistCol, setArtistCol] = useState(-1);
  const [linkCol, setLinkCol] = useState(-1);
  const [importingFile, setImportingFile] = useState(false);
  const [copyingAudio, setCopyingAudio] = useState(false);
  const [canUndoRestore, setCanUndoRestore] = useState(false);

  useEffect(() => {
    if (!selectedPlaylistId) {
      setActivePlaylist(null);
      setPlaylistSongs([]);
      return;
    }
    setTab('playlists');
    const found = playlists.find((p) => p.id === selectedPlaylistId) ?? null;
    setActivePlaylist(found);
    if (found) {
      window.auva.getPlaylistSongs(found.id).then(setPlaylistSongs);
    }
  }, [selectedPlaylistId, playlists]);

  const applyFilterAndSort = (list: Song[]) => {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? list.filter((s) => `${s.title} ${s.artistNames} ${s.albumTitle || ''}`.toLowerCase().includes(q))
      : list;
    return sortSongs(filtered, sortMode);
  };

  const displayedLiked = useMemo(() => applyFilterAndSort(likedSongs), [likedSongs, filterText, sortMode]);
  const displayedPlSongs = useMemo(() => applyFilterAndSort(playlistSongs), [playlistSongs, filterText, sortMode]);
  const displayedAll = useMemo(() => applyFilterAndSort(allSongs), [allSongs, filterText, sortMode]);

  const toggleBulkId = (id: string) => {
    setBulkSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveCopies = async (songs: Song[]) => {
    if (songs.length === 0) return;
    setCopyingAudio(true);
    try {
      const fmt = settings.downloadCopyFormat || 'm4a';
      const res = await window.auva.saveAudioCopies(songs, fmt);
      if (res.ok) {
        showToast(isId ? `${res.saved} lagu disimpan (.${fmt}) di ${res.folder}` : `Saved ${res.saved} tracks (.${fmt}) to ${res.folder}`);
      } else if (res.error) {
        showToast(res.error);
      }
    } finally {
      setCopyingAudio(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlTitle.trim()) return;
    await window.auva.createPlaylist(newPlTitle.trim());
    setNewPlTitle('');
    await refreshLibrary();
    showToast(isId ? 'Playlist berhasil dibuat.' : 'Playlist created.');
  };

  const handlePickLocalFolder = async () => {
    setScanning(true);
    try {
      const res = await window.auva.pickLocalFolder();
      if (!res.canceled) {
        const fresh = await window.auva.getSettings();
        await updateSettings({ localFolders: fresh.localFolders });
        await refreshLibrary();
        showToast(isId ? `Memindai folder selesai: ${res.addedCount} file audio ditemukan.` : `Folder scan complete: ${res.addedCount} audio files indexed.`);
      }
    } finally {
      setScanning(false);
    }
  };

  const handleRescan = async () => {
    setScanning(true);
    try {
      const res = await window.auva.scanLocalFolders();
      await refreshLibrary();
      showToast(isId ? `Pemindaian ulang selesai: ${res.totalFiles} file.` : `Rescan complete: ${res.totalFiles} files.`);
    } finally {
      setScanning(false);
    }
  };

  const handleImportLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImporting(true);
    try {
      const res = await window.auva.importFromLink(importUrl.trim());
      if (res.ok && res.playlist) {
        setImportUrl('');
        await refreshLibrary();
        onSelectPlaylist(res.playlist.id);
        showToast(
          isId
            ? `Berhasil mengimpor ${res.importedCount} lagu dari ${res.sourceLabel}.`
            : `Imported ${res.importedCount} songs from ${res.sourceLabel}.`
        );
      } else {
        showToast(res.error || 'Gagal mengimpor tautan.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handlePickPlaylistFile = async () => {
    const prev = await window.auva.pickAndPreviewPlaylistFile();
    if (prev.error) {
      showToast(prev.error);
      return;
    }
    if (!prev.ok) return;
    setFilePreview(prev);
    setFilePlName(prev.fileName.replace(/\.[^.]+$/, ''));
    setTitleCol(prev.detectedMapping.titleCol);
    setArtistCol(prev.detectedMapping.artistCol);
    setLinkCol(prev.detectedMapping.linkCol);
  };

  const handleCommitFileImport = async () => {
    if (!filePreview) return;
    setImportingFile(true);
    try {
      const mapped = filePreview.rows
        .map((r) => ({
          title: r[titleCol] || '',
          artist: artistCol >= 0 ? r[artistCol] || '' : '',
          link: linkCol >= 0 ? r[linkCol] || '' : '',
        }))
        .filter((x) => x.title.trim() || x.link.trim());
      const res = await window.auva.importMappedPlaylistRows({
        playlistName: filePlName || filePreview.fileName,
        rows: mapped,
      });
      if (res.ok && res.playlist) {
        setFilePreview(null);
        await refreshLibrary();
        onSelectPlaylist(res.playlist.id);
        showToast(
          isId
            ? `Impor selesai: ${res.matched} lagu cocok, ${res.failed} tidak ditemukan.`
            : `Import done: ${res.matched} matched, ${res.failed} unmatched.`
        );
      } else {
        showToast(res.error || 'Impor file gagal.');
      }
    } finally {
      setImportingFile(false);
    }
  };

  const renderTrackListControls = (list: Song[]) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {list[0] && (
          <button type="button" className="btn-primary" onClick={() => playSong(list[0], list)}>
            <IconPlay size={14} /> {copy.home.playAll}
          </button>
        )}
        <input
          type="search"
          className="text-input"
          style={{ width: 200, minHeight: 34 }}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={isId ? 'Cari di daftar ini...' : 'Filter list...'}
        />
        <select
          className="select-input"
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          aria-label={isId ? 'Urutkan lagu' : 'Sort tracks'}
        >
          <option value="original">{isId ? 'Urutan asli' : 'Original order'}</option>
          <option value="title">{isId ? 'Judul (A-Z)' : 'Title (A-Z)'}</option>
          <option value="artist">{isId ? 'Artis (A-Z)' : 'Artist (A-Z)'}</option>
          <option value="album">Album</option>
          <option value="short">{isId ? 'Paling pendek' : 'Shortest'}</option>
          <option value="long">{isId ? 'Paling panjang' : 'Longest'}</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={bulkMode ? 'btn-primary' : 'btn-secondary'}
          style={{ fontSize: 12 }}
          onClick={() => {
            setBulkMode((v) => !v);
            setBulkSelected(new Set());
          }}
        >
          {bulkMode ? (isId ? 'Selesai pilih' : 'Done selecting') : isId ? 'Pilih banyak' : 'Bulk select'}
        </button>
        {bulkMode && (
          <>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() => setBulkSelected(new Set(list.map((s) => s.id)))}
            >
              {isId ? 'Pilih semua' : 'Select all'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12 }}
              disabled={bulkSelected.size === 0}
              onClick={() => {
                const chosen = list.filter((s) => bulkSelected.has(s.id));
                chosen.forEach((s) => playNextInQueue(s));
                setBulkMode(false);
                setBulkSelected(new Set());
              }}
            >
              {isId ? `Putar berikutnya (${bulkSelected.size})` : `Play next (${bulkSelected.size})`}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12 }}
              disabled={bulkSelected.size === 0}
              onClick={() => {
                const chosen = list.filter((s) => bulkSelected.has(s.id));
                chosen.forEach((s) => addToQueue(s));
                setBulkMode(false);
                setBulkSelected(new Set());
              }}
            >
              {isId ? 'Tambah antrean' : 'Queue'}
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ fontSize: 12 }}
              disabled={bulkSelected.size === 0 || copyingAudio}
              onClick={() => handleSaveCopies(list.filter((s) => bulkSelected.has(s.id)))}
            >
              {copyingAudio ? '...' : isId ? 'Simpan ke PC' : 'Save Copies'}
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.library.title}</h1>
        </div>
        <div className="tab-bar" role="tablist">
          {(['liked', 'playlists', 'downloads', 'local', 'all', 'import'] as LibraryTab[]).map((t) => {
            const labelMap: Record<LibraryTab, string> = {
              liked: `${copy.library.tabLiked} (${likedSongs.length})`,
              playlists: `${copy.library.tabPlaylists} (${playlists.length})`,
              downloads: `${isId ? 'Unduhan' : 'Downloads'} (${downloads.filter((d) => d.state === 'done').length})`,
              local: `${copy.library.tabLocal} (${localSongs.length})`,
              all: `${copy.library.tabAll} (${allSongs.length})`,
              import: copy.library.tabImport,
            };
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={`tab-btn${tab === t ? ' active' : ''}`}
                onClick={() => {
                  setTab(t);
                  setBulkMode(false);
                  setBulkSelected(new Set());
                  if (t !== 'playlists') onSelectPlaylist(null);
                }}
              >
                {labelMap[t]}
              </button>
            );
          })}
        </div>
      </div>

      {/* LIKED */}
      {tab === 'liked' &&
        (likedSongs.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{copy.library.emptyLiked}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {renderTrackListControls(displayedLiked)}
            {displayedLiked.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {bulkMode && (
                  <input
                    type="checkbox"
                    checked={bulkSelected.has(s.id)}
                    onChange={() => toggleBulkId(s.id)}
                    style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <TrackRow song={s} queueContext={displayedLiked} />
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* PLAYLISTS */}
      {tab === 'playlists' &&
        (activePlaylist ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="btn-ghost" onClick={() => onSelectPlaylist(null)}>
                &larr; {copy.library.tabPlaylists}
              </button>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <label className="btn-secondary" style={{ cursor: 'pointer', fontSize: 12 }}>
                  {isId ? 'Ganti sampul' : 'Change cover'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        if (typeof reader.result === 'string') {
                          await window.auva.setPlaylistCover(activePlaylist.id, reader.result);
                          await refreshLibrary();
                          showToast(isId ? 'Sampul playlist diperbarui.' : 'Playlist cover updated.');
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
                {activePlaylist.thumbnailUrl && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={async () => {
                      await window.auva.setPlaylistCover(activePlaylist.id, null);
                      await refreshLibrary();
                      showToast(isId ? 'Sampul dihapus.' : 'Cover removed.');
                    }}
                  >
                    {isId ? 'Hapus sampul' : 'Remove cover'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    const res = await window.auva.exportPlaylistToFile(activePlaylist.id, 'csv');
                    if (res.ok) showToast(isId ? `Diekspor ke ${res.path}` : `Exported to ${res.path}`);
                    else if (res.error) showToast(res.error);
                  }}
                >
                  {isId ? 'Ekspor CSV' : 'Export CSV'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    const res = await window.auva.exportPlaylistToFile(activePlaylist.id, 'm3u8');
                    if (res.ok) showToast(isId ? `Diekspor ke ${res.path}` : `Exported to ${res.path}`);
                    else if (res.error) showToast(res.error);
                  }}
                >
                  {isId ? 'Ekspor M3U8' : 'Export M3U8'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 12 }}
                  disabled={copyingAudio || playlistSongs.length === 0}
                  onClick={() => handleSaveCopies(playlistSongs)}
                >
                  {isId ? `Simpan Audio (.${settings.downloadCopyFormat || 'm4a'})` : 'Save Audio Copies'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.togglePinPlaylist(activePlaylist.id);
                    await refreshLibrary();
                  }}
                >
                  <IconPin size={14} filled={activePlaylist.pinned} />
                  {activePlaylist.pinned ? copy.library.unpin : copy.library.pin}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.deletePlaylist(activePlaylist.id);
                    onSelectPlaylist(null);
                    await refreshLibrary();
                  }}
                >
                  <IconTrash size={14} /> {copy.library.delete}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              {activePlaylist.thumbnailUrl && (
                <img
                  src={activePlaylist.thumbnailUrl}
                  alt={activePlaylist.title}
                  style={{ width: 84, height: 84, borderRadius: 14, objectFit: 'cover', border: '1px solid var(--border)' }}
                />
              )}
              <div>
                <h2 className="section-title" style={{ fontSize: 22 }}>{activePlaylist.title}</h2>
                <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                  {playlistSongs.length} {copy.library.songsUnit}
                </div>
              </div>
            </div>

            {playlistSongs.length === 0 ? (
              <div className="state-box">
                <p className="state-body">{copy.library.emptyAll}</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {renderTrackListControls(displayedPlSongs)}
                {displayedPlSongs.map((s) => (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {bulkMode && (
                      <input
                        type="checkbox"
                        checked={bulkSelected.has(s.id)}
                        onChange={() => toggleBulkId(s.id)}
                        style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <TrackRow
                        song={s}
                        queueContext={displayedPlSongs}
                        trailingExtra={
                          <button
                            type="button"
                            className="icon-btn"
                            title={copy.library.delete}
                            aria-label="Remove from playlist"
                            onClick={async () => {
                              await window.auva.removeSongFromPlaylist(activePlaylist.id, s.id);
                              const updated = await window.auva.getPlaylistSongs(activePlaylist.id);
                              setPlaylistSongs(updated);
                              await refreshLibrary();
                            }}
                          >
                            <IconTrash size={14} />
                          </button>
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <form className="form-row panel-card" onSubmit={handleCreatePlaylist}>
              <input
                type="text"
                className="text-input"
                value={newPlTitle}
                onChange={(e) => setNewPlTitle(e.target.value)}
                placeholder={copy.library.playlistPlaceholder}
              />
              <button type="submit" className="btn-primary" disabled={!newPlTitle.trim()}>
                <IconPlus size={15} /> {copy.library.createPlaylist}
              </button>
            </form>

            {playlists.length === 0 ? (
              <div className="state-box">
                <p className="state-body">{copy.library.emptyPlaylists}</p>
              </div>
            ) : (
              <div className="playlist-grid">
                {playlists.map((pl) => (
                  <div key={pl.id} className="playlist-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      {pl.thumbnailUrl && (
                        <img
                          src={pl.thumbnailUrl}
                          alt=""
                          style={{ width: 46, height: 46, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <button type="button" style={{ textAlign: 'left', flex: 1 }} onClick={() => onSelectPlaylist(pl.id)}>
                        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>{pl.title}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                          {pl.songCount} {copy.library.songsUnit}
                        </div>
                      </button>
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
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={() => onSelectPlaylist(pl.id)}>
                        {isId ? 'Buka' : 'Open'}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={copy.library.delete}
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
        ))}

      {/* OFFLINE DOWNLOADS */}
      {tab === 'downloads' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
              {downloads.filter((d) => d.state === 'done').length}{' '}
              {isId ? 'lagu tersimpan offline' : 'offline tracks'} ·{' '}
              {(downloads.reduce((a, d) => a + (d.bytes || 0), 0) / (1024 * 1024)).toFixed(1)} MB
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12 }}
                onClick={async () => {
                  const res = await window.auva.pickDownloadFolder();
                  if (res.ok) showToast(isId ? `Folder unduhan: ${res.folder}` : `Downloads folder: ${res.folder}`);
                }}
              >
                <IconFolder size={14} /> {isId ? 'Folder Unduhan' : 'Downloads Folder'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: 12 }}
                onClick={async () => {
                  const res = await window.auva.clearRarelyPlayedDownloads();
                  await refreshDownloads();
                  showToast(isId ? `${res.removed} unduhan lama (>30 hari) dihapus.` : `Cleared ${res.removed} old downloads.`);
                }}
              >
                {isId ? 'Bersihkan Jarang Diputar' : 'Clear Old'}
              </button>
              {downloads.find((d) => d.state === 'done' && d.song)?.song && (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 12 }}
                    disabled={copyingAudio}
                    onClick={() => handleSaveCopies(downloads.filter((d) => d.state === 'done' && d.song).map((d) => d.song!))}
                  >
                    {isId ? `Simpan Salinan (.${settings.downloadCopyFormat || 'm4a'})` : 'Save Copies'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      const ready = downloads.filter((d) => d.state === 'done' && d.song).map((d) => d.song!);
                      if (ready[0]) playSong(ready[0], ready);
                    }}
                  >
                    <IconPlay size={14} /> {copy.home.playAll}
                  </button>
                </>
              )}
              {downloads.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.deleteAllDownloads();
                    await refreshDownloads();
                    showToast(isId ? 'Semua unduhan dihapus.' : 'All downloads deleted.');
                  }}
                >
                  <IconTrash size={14} /> {isId ? 'Hapus semua' : 'Delete all'}
                </button>
              )}
            </div>
          </div>

          {downloads.length === 0 ? (
            <div className="state-box">
              <p className="state-body">
                {isId
                  ? 'Belum ada lagu diunduh offline. Klik ikon unduh pada lagu mana pun untuk menyimpannya di komputer ini.'
                  : 'No offline downloads yet. Click the download icon on any track to save it offline.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {downloads.map((d) =>
                d.song ? (
                  <TrackRow
                    key={d.songId}
                    song={d.song}
                    queueContext={downloads.filter((x) => x.state === 'done' && x.song).map((x) => x.song!)}
                    trailingExtra={
                      <>
                        <span className="tanya-meta-chip">
                          {d.state === 'downloading'
                            ? `${d.totalBytes ? Math.round((d.bytes / d.totalBytes) * 100) : 0}%`
                            : d.state === 'error'
                              ? 'Error'
                              : `${(d.bytes / (1024 * 1024)).toFixed(1)} MB`}
                        </span>
                        <button type="button" className="icon-btn" onClick={() => deleteDownload(d.songId)}>
                          <IconTrash size={14} />
                        </button>
                      </>
                    }
                  />
                ) : null
              )}
            </div>
          )}
        </div>
      )}

      {/* LOCAL FILES */}
      {tab === 'local' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-row">
              <button type="button" className="btn-primary" onClick={handlePickLocalFolder} disabled={scanning}>
                <IconFolder size={15} /> {copy.library.addLocalFolder}
              </button>
              {settings.localFolders.length > 0 && (
                <button type="button" className="btn-secondary" onClick={handleRescan} disabled={scanning}>
                  <IconRefresh size={14} /> {copy.library.rescanLocal}
                </button>
              )}
              {localSongs[0] && (
                <button type="button" className="btn-secondary" onClick={() => playSong(localSongs[0], localSongs)}>
                  <IconPlay size={14} /> {copy.home.playAll}
                </button>
              )}
            </div>
            {settings.localFolders.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {settings.localFolders.map((f) => (
                  <div key={f} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{f}</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={async () => {
                        await window.auva.removeLocalFolder(f);
                        const fresh = await window.auva.getSettings();
                        await updateSettings({ localFolders: fresh.localFolders });
                        await refreshLibrary();
                      }}
                    >
                      {copy.library.delete}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {localSongs.length === 0 ? (
            <div className="state-box">
              <p className="state-body">{copy.library.emptyLocal}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {localSongs.map((s) => (
                <TrackRow key={s.id} song={s} queueContext={localSongs} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ALL SONGS */}
      {tab === 'all' &&
        (allSongs.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{copy.library.emptyAll}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {renderTrackListControls(displayedAll)}
            {displayedAll.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {bulkMode && (
                  <input
                    type="checkbox"
                    checked={bulkSelected.has(s.id)}
                    onChange={() => toggleBulkId(s.id)}
                    style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <TrackRow song={s} queueContext={displayedAll} />
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* IMPORT & BACKUP */}
      {tab === 'import' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {ytAccount.oauthConfigured && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 className="section-title">{isId ? 'Sinkronisasi Google / YouTube' : 'Google / YouTube Sync'}</h2>
              <p className="page-subtitle" style={{ margin: 0 }}>
                {ytAccount.signedIn
                  ? isId
                    ? `Terhubung sebagai ${ytAccount.name || 'Akun Google'}. Tarik Lagu Disukai dan Playlist kamu langsung ke Pustaka lokal.`
                    : `Signed in as ${ytAccount.name || 'Google Account'}. Pull your Liked Songs and Playlists.`
                  : isId
                    ? 'Masuk 1 klik lewat browser Chrome utama kamu untuk menyinkronkan Lagu Disukai & Playlist.'
                    : '1-click sign-in via Chrome to sync your Liked Songs & Playlists.'}
              </p>
              <div className="form-row">
                {ytAccount.signedIn ? (
                  <button type="button" className="btn-primary" disabled={syncingYt} onClick={syncYtLibrary}>
                    <IconRefresh size={14} /> {syncingYt ? (isId ? 'Menyinkronkan...' : 'Syncing...') : isId ? 'Sinkronkan sekarang' : 'Sync now'}
                  </button>
                ) : (
                  <button type="button" className="btn-primary" disabled={signingInChrome} onClick={signInChromeOAuth}>
                    {isId ? 'Masuk lewat Chrome' : 'Sign in via Chrome'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Link Importer (YT Music, Spotify, Apple Music) */}
          <form className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={handleImportLink}>
            <h2 className="section-title">{copy.library.importTitle}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>
              {isId
                ? 'Tempel tautan playlist, album, atau lagu dari YouTube Music, Spotify, atau Apple Music.'
                : 'Paste any playlist, album, or track link from YouTube Music, Spotify, or Apple Music.'}
            </p>
            <input
              type="url"
              className="text-input"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/... atau music.apple.com/..."
            />
            <div>
              <button type="submit" className="btn-primary" disabled={importing || !importUrl.trim()}>
                {importing ? copy.library.importing : copy.library.importButton}
              </button>
            </div>
          </form>

          {/* File Importer (CSV Exportify/TuneMyMusic/Soundiiz, M3U, M3U8, TXT) */}
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">{isId ? 'Impor dari File (CSV, M3U8, TXT)' : 'Import from File (CSV, M3U8, TXT)'}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>
              {isId
                ? 'Mendukung hasil ekspor Exportify, TuneMyMusic, Soundiiz, daftar M3U/M3U8, dan teks biasa.'
                : 'Supports Exportify, TuneMyMusic, Soundiiz CSV exports, M3U/M3U8 playlists, and plain text lists.'}
            </p>
            <div>
              <button type="button" className="btn-primary" onClick={handlePickPlaylistFile}>
                {isId ? 'Pilih File Playlist' : 'Choose Playlist File'}
              </button>
            </div>
            {filePreview && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                  {filePreview.fileName} ({filePreview.rows.length} {isId ? 'baris' : 'rows'})
                </div>
                <input
                  type="text"
                  className="text-input"
                  value={filePlName}
                  onChange={(e) => setFilePlName(e.target.value)}
                  placeholder={isId ? 'Nama playlist baru' : 'New playlist name'}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {isId ? 'Kolom Judul' : 'Title Col'}
                    <select className="select-input" style={{ width: '100%', marginTop: 4 }} value={titleCol} onChange={(e) => setTitleCol(parseInt(e.target.value, 10))}>
                      {filePreview.headers.map((h, i) => (
                        <option key={i} value={i}>{h || `Col ${i + 1}`}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {isId ? 'Kolom Artis' : 'Artist Col'}
                    <select className="select-input" style={{ width: '100%', marginTop: 4 }} value={artistCol} onChange={(e) => setArtistCol(parseInt(e.target.value, 10))}>
                      <option value={-1}>{isId ? 'Lewati' : 'Skip'}</option>
                      {filePreview.headers.map((h, i) => (
                        <option key={i} value={i}>{h || `Col ${i + 1}`}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {isId ? 'Kolom Link' : 'Link Col'}
                    <select className="select-input" style={{ width: '100%', marginTop: 4 }} value={linkCol} onChange={(e) => setLinkCol(parseInt(e.target.value, 10))}>
                      <option value={-1}>{isId ? 'Lewati' : 'Skip'}</option>
                      {filePreview.headers.map((h, i) => (
                        <option key={i} value={i}>{h || `Col ${i + 1}`}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn-primary" disabled={importingFile} onClick={handleCommitFileImport}>
                    {importingFile ? (isId ? 'Mencocokkan lagu...' : 'Matching...') : isId ? 'Impor ke Pustaka' : 'Import to Library'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setFilePreview(null)}>
                    {isId ? 'Batal' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Backup, Restore & Undo Restore */}
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">{copy.library.backupTitle}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>{copy.library.backupSub}</p>
            <div className="form-row" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const res = await window.auva.exportBackup();
                  if (res.ok) showToast(`Cadangan tersimpan di ${res.path}`);
                  else if (res.error) showToast(res.error);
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
                    setCanUndoRestore(true);
                    await refreshLibrary();
                    showToast(`Pulih: ${res.restoredSongs} lagu, ${res.restoredPlaylists} playlist.`);
                  } else if (res.error) showToast(res.error);
                }}
              >
                {copy.library.restoreBackup}
              </button>
              {canUndoRestore && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const res = await window.auva.undoLastRestore();
                    if (res.ok) {
                      setCanUndoRestore(false);
                      await refreshLibrary();
                      showToast(isId ? 'Data sebelum pemulihan dikembalikan.' : 'Previous data restored.');
                    } else if (res.error) showToast(res.error);
                  }}
                >
                  {isId ? 'Kembalikan Data Sebelumnya' : 'Undo Restore'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
