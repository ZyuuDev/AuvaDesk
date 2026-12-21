import React, { useCallback, useEffect, useState } from 'react';
import type { NewReleaseItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconClose, IconNote, IconPlay, IconRelease } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

export function RilisView() {
  const { settings, playSong, refreshLibrary, showToast } = useApp();
  const isId = settings.language === 'id';

  const [items, setItems] = useState<NewReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'library'>('all');

  const [openedAlbum, setOpenedAlbum] = useState<{
    title: string;
    subtitle: string;
    thumbnailUrl: string | null;
    songs: Song[];
  } | null>(null);
  const [loadingAlbum, setLoadingAlbum] = useState(false);

  const loadReleases = useCallback(async () => {
    if (!window.auva) return;
    setLoading(true);
    setError(null);
    try {
      const list = await window.auva.getNewReleases();
      setItems(list);
      if (list.length === 0) {
        setError(
          isId
            ? 'Belum ada daftar rilis baru yang bisa diambil saat ini. Periksa koneksi lalu coba muat ulang.'
            : 'No new releases could be loaded right now. Check your connection and try refreshing.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rilis baru.');
    } finally {
      setLoading(false);
    }
  }, [isId]);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  const openRelease = async (item: NewReleaseItem) => {
    if (!window.auva) return;
    setLoadingAlbum(true);
    try {
      const col = await window.auva.getCollectionTracks(item.browseId);
      setOpenedAlbum({
        title: col.title || item.title,
        subtitle: col.subtitle || `${item.artist}${item.year ? ` · ${item.year}` : ''}`,
        thumbnailUrl: col.thumbnailUrl || item.thumbnailUrl,
        songs: col.songs.map((s) => ({
          ...s,
          artistNames: !s.artistNames || s.artistNames === 'Unknown Artist' ? item.artist : s.artistNames,
          thumbnailUrl: s.thumbnailUrl || col.thumbnailUrl || item.thumbnailUrl,
        })),
      });
    } catch {
      showToast(isId ? 'Gagal membuka daftar lagu album ini.' : 'Failed to open album tracklist.');
    } finally {
      setLoadingAlbum(false);
    }
  };

  const libraryCount = items.filter((i) => i.fromLibraryArtist).length;
  const visible = filterMode === 'library' ? items.filter((i) => i.fromLibraryArtist) : items;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <header className="page-header">
        <div>
          <h1 className="display-title">{isId ? 'Kabar Rilis' : 'New Releases'}</h1>
          <p className="page-subtitle">
            {isId
              ? 'Radar album dan single terbaru langsung dari YouTube Music, dengan sorotan artis dari pustakamu.'
              : 'Fresh albums and singles directly from YouTube Music, highlighting artists already in your library.'}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={loadReleases} disabled={loading}>
          {loading ? (isId ? 'Memuat...' : 'Loading...') : isId ? 'Muat Ulang' : 'Refresh'}
        </button>
      </header>

      <div className="tab-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={filterMode === 'all'}
          className={`tab-btn${filterMode === 'all' ? ' active' : ''}`}
          onClick={() => setFilterMode('all')}
        >
          {isId ? `Semua Rilis (${items.length})` : `All Releases (${items.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filterMode === 'library'}
          className={`tab-btn${filterMode === 'library' ? ' active' : ''}`}
          onClick={() => setFilterMode('library')}
        >
          {isId ? `Artis di Pustakamu (${libraryCount})` : `From Your Artists (${libraryCount})`}
        </button>
      </div>

      {/* Inline Album Detail Drawer */}
      {(loadingAlbum || openedAlbum) && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {loadingAlbum ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="skeleton-line" style={{ width: '40%', height: 22 }} />
              <div className="skeleton-line" style={{ width: '75%' }} />
              <div className="skeleton-line" style={{ width: '68%' }} />
            </div>
          ) : (
            openedAlbum && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                    {openedAlbum.thumbnailUrl ? (
                      <img
                        src={openedAlbum.thumbnailUrl}
                        alt=""
                        style={{ width: 68, height: 68, borderRadius: 12, objectFit: 'cover' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 68,
                          height: 68,
                          borderRadius: 12,
                          background: 'var(--bg-recessed)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <IconNote size={24} />
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <h2 className="section-title">{openedAlbum.title}</h2>
                      <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{openedAlbum.subtitle}</div>
                    </div>
                  </div>
                  <div className="form-row">
                    {openedAlbum.songs.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => playSong(openedAlbum.songs[0], openedAlbum.songs)}
                        >
                          <IconPlay size={15} /> {isId ? 'Putar Semua' : 'Play All'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={async () => {
                            await window.auva.createPlaylist(openedAlbum.title, openedAlbum.songs);
                            await refreshLibrary();
                            showToast(isId ? `Album "${openedAlbum.title}" disimpan sebagai playlist.` : `Saved "${openedAlbum.title}" as playlist.`);
                          }}
                        >
                          {isId ? 'Simpan Playlist' : 'Save Playlist'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setOpenedAlbum(null)}
                      aria-label={isId ? 'Tutup detail album' : 'Close album detail'}
                    >
                      <IconClose size={18} />
                    </button>
                  </div>
                </div>

                {openedAlbum.songs.length === 0 ? (
                  <p className="state-body" style={{ textAlign: 'left' }}>
                    {isId ? 'Daftar lagu tidak ditemukan pada rilisan ini.' : 'No track entries found for this release.'}
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {openedAlbum.songs.map((song) => (
                      <TrackRow key={song.id} song={song} queueContext={openedAlbum.songs} />
                    ))}
                  </div>
                )}
              </>
            )
          )}
        </section>
      )}

      {loading ? (
        <div className="playlist-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="media-card">
              <div className="media-card-art skeleton-line" style={{ height: 'auto' }} />
              <div className="skeleton-line" style={{ width: '80%' }} />
              <div className="skeleton-line" style={{ width: '55%' }} />
            </div>
          ))}
        </div>
      ) : error && visible.length === 0 ? (
        <div className="state-box">
          <IconRelease size={30} />
          <h3 className="state-title">{isId ? 'Kabar Rilis Belum Tersedia' : 'New Releases Unavailable'}</h3>
          <p className="state-body">{error}</p>
          <button type="button" className="btn-primary" onClick={loadReleases}>
            {isId ? 'Coba Lagi' : 'Retry'}
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="state-box">
          <IconRelease size={30} />
          <h3 className="state-title">
            {isId ? 'Belum Ada Rilis Baru dari Artismu' : 'No Matching Releases From Your Artists'}
          </h3>
          <p className="state-body">
            {isId
              ? 'Sukai beberapa lagu atau artis di Pustaka agar radar ini otomatis menyorot rilis terbaru mereka.'
              : 'Like songs or artists in your Library so this radar automatically highlights their latest drops.'}
          </p>
          <button type="button" className="btn-secondary" onClick={() => setFilterMode('all')}>
            {isId ? 'Lihat Semua Rilis' : 'Show All Releases'}
          </button>
        </div>
      ) : (
        <div className="playlist-grid">
          {visible.map((item) => (
            <button
              key={item.browseId}
              type="button"
              className="media-card"
              onClick={() => openRelease(item)}
            >
              {item.thumbnailUrl ? (
                <img className="media-card-art" src={item.thumbnailUrl} alt={item.title} loading="lazy" />
              ) : (
                <div
                  className="media-card-art"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <IconNote size={32} />
                </div>
              )}
              {item.fromLibraryArtist && (
                <span className="tanya-meta-chip" style={{ alignSelf: 'flex-start', color: 'var(--accent-text)' }}>
                  {isId ? 'Artis Pustakamu' : 'Your Artist'}
                </span>
              )}
              <div className="media-card-title">{item.title}</div>
              <div className="media-card-sub">
                {item.artist}
                {item.year ? ` · ${item.year}` : ''}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
