import React, { useMemo, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LiquidWaterCanvas } from './components/CanvasVisuals';
import { GlobalModals } from './components/GlobalModals';
import { StageOverlays } from './components/Overlays';
import { PlayerBar } from './components/PlayerBar';
import { RightDrawer } from './components/RightDrawer';
import { Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import {
  AllShelvesView,
  CacheView,
  ChartsView,
  CollectionGridView,
  ExternalPreviewView,
  ReleasesView,
} from './views/BrowsePages';
import { AlbumDetailView, ArtistDetailView } from './views/DetailViews';
import { DjStudioView } from './views/DjStudioView';
import { EqView } from './views/EqView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';
import { SocialView } from './views/SocialView';
import {
  DownloadsView,
  HistoryView,
  LocalMusicView,
  RecapView,
  StatsView,
  StreakView,
} from './views/SubPages';
import {
  AccountView,
  GuessSongView,
  ImportPlaylistView,
  PerformanceView,
} from './views/UtilitySubPages';
import { YouView } from './views/YouView';

function Shell() {
  const {
    activeTab,
    setActiveTab,
    selectedPlaylistId,
    setSelectedPlaylistId,
    settings,
    currentSong,
    homeFeed,
    likedSongs,
    toast,
    updateState,
    downloadUpdate,
    installUpdateNow,
    refreshLibrary,
    showToast,
  } = useApp();

  const [quickPlModal, setQuickPlModal] = useState(false);
  const [quickPlName, setQuickPlName] = useState('');
  const isId = settings.language === 'id';

  const showUpdateBanner =
    updateState.status === 'available' ||
    updateState.status === 'downloading' ||
    updateState.status === 'downloaded';

  // Build crisp 2x2 mosaic tiles for Beranda & Playlist Detail (exact ref_01_beranda & ref_ui_full_01!)
  const mosaicCovers = useMemo(() => {
    const urls: string[] = [];
    const pushUnique = (u?: string | null) => {
      if (u && !urls.includes(u)) urls.push(u);
    };
    pushUnique(currentSong?.thumbnailUrl);
    for (const sec of homeFeed?.sections ?? []) {
      for (const it of sec.items) {
        pushUnique(it.thumbnailUrl);
        if (urls.length >= 4) break;
      }
      if (urls.length >= 4) break;
    }
    for (const s of likedSongs) {
      pushUnique(s.thumbnailUrl);
      if (urls.length >= 4) break;
    }
    while (urls.length > 0 && urls.length < 4) urls.push(urls[urls.length % urls.length]);
    return urls.slice(0, 4);
  }, [currentSong?.thumbnailUrl, homeFeed, likedSongs]);

  const backdropCover =
    currentSong?.thumbnailUrl ||
    mosaicCovers[0] ||
    null;

  const useMosaicBackdrop =
    (activeTab === 'home' || (activeTab === 'library' && Boolean(selectedPlaylistId))) &&
    mosaicCovers.length >= 4;

  // Dedicated Fullscreen Hardware Studio Mode (matches ref_05_dj)
  if (activeTab === 'studio') {
    return (
      <div className="app-shell">
        <DjStudioView />
        <StageOverlays />
        <GlobalModals />
        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* FULL-BLEED SHARP 2x2 COVER MOSAIC ON BERANDA & PLAYLIST DETAIL (ref_01_beranda, ref_ui_full_01)
          OR COVER-TINTED ATMOSPHERIC BACKDROP ON ALL OTHER PAGES (ref_09..ref_13) */}
      {settings.coverGlow && useMosaicBackdrop ? (
        <div className="app-mosaic-backdrop" aria-hidden="true">
          <div className="app-mosaic-grid">
            {mosaicCovers.map((u, idx) => (
              <img key={idx} className="app-mosaic-tile" src={u} alt="" />
            ))}
          </div>
          <div className="app-mosaic-scrim" />
        </div>
      ) : (
        <div className="app-ambient-backdrop" aria-hidden="true">
          {settings.coverGlow && backdropCover && (
            <img className="app-ambient-art" src={backdropCover} alt="" />
          )}
          <div className="app-ambient-scrim" />
        </div>
      )}

      {/* Floating Transparent Topbar */}
      <Titlebar />

      {/* Floating Left Liquid Glass Pill Navigation Rail */}
      <Sidebar onQuickCreatePlaylist={() => setQuickPlModal(true)} />

      {/* Full-bleed Scrollable Stage */}
      <div className="workspace">
        <main className="stage">
          {showUpdateBanner && (
            <div className="update-banner" role="status" aria-live="polite">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  {updateState.status === 'downloaded'
                    ? isId
                      ? `Pembaruan AuvaDesk v${updateState.latestVersion} siap dipasang`
                      : `AuvaDesk v${updateState.latestVersion} is ready to install`
                    : updateState.status === 'downloading'
                      ? isId
                        ? `Mengunduh pembaruan v${updateState.latestVersion} (${updateState.progressPct}%)...`
                        : `Downloading update v${updateState.latestVersion} (${updateState.progressPct}%)...`
                      : isId
                        ? `Versi baru AuvaDesk v${updateState.latestVersion} tersedia`
                        : `AuvaDesk v${updateState.latestVersion} is available`}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {updateState.status === 'available' && (
                  <button type="button" className="btn-primary" style={{ minHeight: 34, padding: '0 16px' }} onClick={downloadUpdate}>
                    {isId ? 'Unduh' : 'Download'}
                  </button>
                )}
                {updateState.status === 'downloaded' && (
                  <button type="button" className="btn-primary" style={{ minHeight: 34, padding: '0 16px' }} onClick={installUpdateNow}>
                    {isId ? 'Mulai Ulang & Perbarui' : 'Restart & Update'}
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === 'home' && <HomeView />}
          {activeTab === 'search' && <SearchView />}
          {activeTab === 'library' && (
            <LibraryView
              selectedPlaylistId={selectedPlaylistId}
              onSelectPlaylist={setSelectedPlaylistId}
            />
          )}
          {activeTab === 'social' && <SocialView />}
          {activeTab === 'you' && <YouView />}
          {activeTab === 'settings' && <SettingsView />}

          {/* Dedicated Sub-Pages (100% mapped from bytecode!) */}
          {activeTab === 'eq' && <EqView />}
          {activeTab === 'stats' && <StatsView />}
          {activeTab === 'streak' && <StreakView />}
          {activeTab === 'recap' && <RecapView />}
          {activeTab === 'history' && <HistoryView />}
          {activeTab === 'downloads' && <DownloadsView />}
          {activeTab === 'local' && <LocalMusicView />}
          {activeTab === 'import' && <ImportPlaylistView />}
          {activeTab === 'performance' && <PerformanceView />}
          {activeTab === 'guess' && <GuessSongView />}
          {activeTab === 'account' && <AccountView />}
          {activeTab === 'artist' && <ArtistDetailView />}
          {activeTab === 'album' && <AlbumDetailView />}
          {activeTab === 'shelves' && <AllShelvesView />}
          {activeTab === 'releases' && <ReleasesView />}
          {activeTab === 'charts' && <ChartsView />}
          {activeTab === 'cache' && <CacheView />}
          {activeTab === 'collection_grid' && <CollectionGridView />}
          {activeTab === 'external_preview' && <ExternalPreviewView />}
        </main>
      </div>

      {/* Liquid Glass Water Ripple Canvas (a/je ring0..ring2, zero layout shift!) */}
      <LiquidWaterCanvas />

      {/* Floating Right Translucent Liquid Glass Drawer (Lirik / Antrean / Chord / Versi) */}
      <RightDrawer />

      {/* Floating Bottom Center Liquid Glass Player Capsule */}
      <PlayerBar />

      {/* Stage Overlays (Mode Panggung 3D, Layar Santai, Ambient, Night, Playlist Picker) */}
      <StageOverlays />

      {/* Context Menu, Sleep Timer & Lyric Card Generator Modals */}
      <GlobalModals />

      {/* Quick Create Playlist Modal from Left Rail '+' */}
      {quickPlModal && (
        <div className="modal-backdrop" onClick={() => setQuickPlModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={isId ? 'Playlist baru' : 'New playlist'}>
            <h3 className="section-title">{isId ? 'Playlist baru' : 'New playlist'}</h3>
            <form
              className="form-row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!quickPlName.trim()) return;
                const pl = await window.auva.createPlaylist(quickPlName.trim());
                setQuickPlName('');
                setQuickPlModal(false);
                await refreshLibrary();
                setSelectedPlaylistId(pl.id);
                setActiveTab('library');
                showToast(isId ? `Playlist "${pl.title}" dibuat.` : `Created "${pl.title}".`);
              }}
            >
              <input
                type="text"
                className="text-input"
                style={{ flex: 1 }}
                autoFocus
                placeholder={isId ? 'Nama playlist' : 'Playlist name'}
                value={quickPlName}
                onChange={(e) => setQuickPlName(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ minHeight: 40 }}>
                {isId ? 'Buat' : 'Create'}
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
