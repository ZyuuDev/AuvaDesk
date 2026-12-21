import React, { useEffect, useState } from 'react';
import type { Playlist, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconFolder, IconPin, IconPlay, IconPlus, IconRefresh, IconTrash } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

type LibraryTab = 'liked' | 'playlists' | 'downloads' | 'local' | 'all' | 'import';

interface LibraryViewProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (id: string | null) => void;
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
    signInGoogle,
    syncYtLibrary,
    syncingYt,
    localSongs,
    allSongs,
    refreshLibrary,
    updateSettings,
    playSong,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<LibraryTab>(selectedPlaylistId ? 'playlists' : 'liked');
  const [newPlTitle, setNewPlTitle] = useState('');
  const [activePlaylist, setActivePlaylist] = useState<Playlist | null>(null);
  const [playlistSongs, setPlaylistSongs] = useState<Song[]>([]);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);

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

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlTitle.trim()) return;
    await window.auva.createPlaylist(newPlTitle.trim());
    setNewPlTitle('');
    await refreshLibrary();
    showToast(settings.language === 'id' ? 'Playlist berhasil dibuat.' : 'Playlist created.');
  };

  const handlePickLocalFolder = async () => {
    setScanning(true);
    try {
      const res = await window.auva.pickLocalFolder();
      if (!res.canceled) {
        const fresh = await window.auva.getSettings();
        await updateSettings({ localFolders: fresh.localFolders });
        await refreshLibrary();
        showToast(
          settings.language === 'id'
            ? `Memindai folder selesai: ${res.addedCount} file audio ditemukan.`
            : `Folder scan complete: ${res.addedCount} audio files indexed.`
        );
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
      showToast(
        settings.language === 'id'
          ? `Pemindaian ulang selesai: ${res.totalFiles} file.`
          : `Rescan complete: ${res.totalFiles} files.`
      );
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
          settings.language === 'id'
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
              downloads: `${settings.language === 'id' ? 'Unduhan' : 'Downloads'} (${downloads.filter((d) => d.state === 'done').length})`,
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
      {tab === 'liked' && (
        likedSongs.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{copy.library.emptyLiked}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div>
              <button type="button" className="btn-primary" onClick={() => playSong(likedSongs[0], likedSongs)}>
                <IconPlay size={15} /> {copy.home.playAll}
              </button>
            </div>
            {likedSongs.map((s) => (
              <TrackRow key={s.id} song={s} queueContext={likedSongs} />
            ))}
          </div>
        )
      )}

      {/* PLAYLISTS */}
      {tab === 'playlists' && (
        activePlaylist ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="btn-ghost" onClick={() => onSelectPlaylist(null)}>
                &larr; {copy.library.tabPlaylists}
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                {playlistSongs[0] && (
                  <button type="button" className="btn-primary" onClick={() => playSong(playlistSongs[0], playlistSongs)}>
                    <IconPlay size={14} /> {copy.home.playAll}
                  </button>
                )}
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
            <h2 className="section-title">{activePlaylist.title}</h2>
            {playlistSongs.length === 0 ? (
              <div className="state-box">
                <p className="state-body">{copy.library.emptyAll}</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {playlistSongs.map((s) => (
                  <TrackRow
                    key={s.id}
                    song={s}
                    queueContext={playlistSongs}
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <button
                        type="button"
                        style={{ textAlign: 'left', flex: 1 }}
                        onClick={() => onSelectPlaylist(pl.id)}
                      >
                        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>{pl.title}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                          {pl.songCount} {copy.library.songsUnit}
                        </div>
                      </button>
                      <button
                        type="button"
                        className={`icon-btn${pl.pinned ? ' active' : ''}`}
                        title={pl.pinned ? copy.library.unpin : copy.library.pin}
                        aria-label={pl.pinned ? copy.library.unpin : copy.library.pin}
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
                        {settings.language === 'id' ? 'Buka' : 'Open'}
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
        )
      )}

      {/* OFFLINE DOWNLOADS */}
      {tab === 'downloads' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {downloads.length > 0 && (
            <div className="panel-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                {downloads.filter((d) => d.state === 'done').length}{' '}
                {settings.language === 'id' ? 'lagu tersimpan offline' : 'offline tracks'} ·{' '}
                {(downloads.reduce((a, d) => a + (d.bytes || 0), 0) / (1024 * 1024)).toFixed(1)} MB
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {downloads.find((d) => d.state === 'done' && d.song)?.song && (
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
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.deleteAllDownloads();
                    await refreshDownloads();
                    showToast(settings.language === 'id' ? 'Semua unduhan dihapus.' : 'All downloads deleted.');
                  }}
                >
                  <IconTrash size={14} /> {settings.language === 'id' ? 'Hapus semua' : 'Delete all'}
                </button>
              </div>
            </div>
          )}

          {downloads.length === 0 ? (
            <div className="state-box">
              <p className="state-body">
                {settings.language === 'id'
                  ? 'Belum ada lagu diunduh offline. Klik ikon unduh pada lagu mana pun untuk menyimpannya di komputer ini.'
                  : 'No offline downloads yet. Click the download icon on any track to save it for offline playback.'}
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
                        <button
                          type="button"
                          className="icon-btn"
                          title={copy.library.delete}
                          aria-label={copy.library.delete}
                          onClick={() => deleteDownload(d.songId)}
                        >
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
      {tab === 'all' && (
        allSongs.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{copy.library.emptyAll}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {allSongs.map((s) => (
              <TrackRow key={s.id} song={s} queueContext={allSongs} />
            ))}
          </div>
        )
      )}

      {/* IMPORT & BACKUP */}
      {tab === 'import' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">
              {settings.language === 'id' ? 'Sinkronisasi YouTube Music' : 'YouTube Music Sync'}
            </h2>
            <p className="page-subtitle" style={{ margin: 0 }}>
              {ytAccount.signedIn
                ? settings.language === 'id'
                  ? `Terhubung sebagai ${ytAccount.name || 'YouTube Music'}. Tarik Lagu Disukai dan Playlist kamu langsung ke Pustaka lokal.`
                  : `Signed in as ${ytAccount.name || 'YouTube Music'}. Pull your Liked Music and Playlists into your local Library.`
                : settings.language === 'id'
                  ? 'Masuk dengan akun Google resmi (kata sandi diketik langsung di halaman Google) untuk menyinkronkan pustaka YouTube Music kamu.'
                  : 'Sign in via official Google login (password entered only on Google) to sync your YouTube Music library.'}
            </p>
            <div className="form-row">
              {ytAccount.signedIn ? (
                <button type="button" className="btn-primary" disabled={syncingYt} onClick={syncYtLibrary}>
                  <IconRefresh size={14} />{' '}
                  {syncingYt
                    ? settings.language === 'id'
                      ? 'Menyinkronkan...'
                      : 'Syncing...'
                    : settings.language === 'id'
                      ? 'Sinkronkan sekarang'
                      : 'Sync now'}
                </button>
              ) : (
                <>
                  <button type="button" className="btn-primary" disabled={signingInChrome} onClick={signInChromeOAuth}>
                    {settings.language === 'id' ? 'Masuk lewat Chrome' : 'Sign in via Chrome'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={signInGoogle}>
                    {settings.language === 'id' ? 'Jendela YT Music' : 'YT Music Window'}
                  </button>
                </>
              )}
            </div>
          </div>

          <form className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={handleImportLink}>
            <h2 className="section-title">{copy.library.importTitle}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>{copy.library.importSub}</p>
            <input
              type="url"
              className="text-input"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder={copy.library.importPlaceholder}
            />
            <div>
              <button type="submit" className="btn-primary" disabled={importing || !importUrl.trim()}>
                {importing ? copy.library.importing : copy.library.importButton}
              </button>
            </div>
          </form>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">{copy.library.backupTitle}</h2>
            <p className="page-subtitle" style={{ margin: 0 }}>{copy.library.backupSub}</p>
            <div className="form-row">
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
                    await refreshLibrary();
                    showToast(`Pulih: ${res.restoredSongs} lagu, ${res.restoredPlaylists} playlist.`);
                  } else if (res.error) {
                    showToast(res.error);
                  }
                }}
              >
                {copy.library.restoreBackup}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
