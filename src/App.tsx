import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { StageOverlays } from './components/Overlays';
import { PlayerBar } from './components/PlayerBar';
import { RightDrawer } from './components/RightDrawer';
import { Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import { DjStudioView } from './views/DjStudioView';
import { EqView } from './views/EqView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { RilisView } from './views/RilisView';
import { RoutinesView } from './views/RoutinesView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';
import { SocialView } from './views/SocialView';
import { StudioView } from './views/StudioView';
import { YouView } from './views/YouView';

function Shell() {
  const {
    activeTab,
    setActiveTab,
    settings,
    currentSong,
    homeFeed,
    toast,
    updateState,
    downloadUpdate,
    installUpdateNow,
    refreshLibrary,
    showToast,
  } = useApp();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [quickPlModal, setQuickPlModal] = useState(false);
  const [quickPlName, setQuickPlName] = useState('');
  const isId = settings.language === 'id';

  const handleOpenPlaylist = (playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setActiveTab('library');
  };

  const showUpdateBanner =
    updateState.status === 'available' ||
    updateState.status === 'downloading' ||
    updateState.status === 'downloaded';

  // Full-bleed atmospheric backdrop cover (active song or first home cover)
  const backdropCover =
    currentSong?.thumbnailUrl ||
    homeFeed?.sections?.[0]?.items?.[0]?.thumbnailUrl ||
    null;

  // Dedicated Fullscreen Hardware Studio Mode (matches ref_05_dj / ref_07_pengaturan Studio)
  if (activeTab === 'dj') {
    return (
      <div className="app-shell">
        <DjStudioView />
        <StageOverlays />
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
      {/* Full-bleed atmospheric cover backdrop behind entire window */}
      <div className="app-ambient-backdrop" aria-hidden="true">
        {settings.coverGlow && backdropCover && (
          <img className="app-ambient-art" src={backdropCover} alt="" />
        )}
        <div className="app-ambient-scrim" />
      </div>

      {/* Floating Transparent Topbar */}
      <Titlebar />

      {/* Floating Left Liquid Glass Pill Navigation Rail */}
      <Sidebar
        onOpenPlaylist={handleOpenPlaylist}
        onQuickCreatePlaylist={() => setQuickPlModal(true)}
      />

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
                    {isId ? 'Unduh Pembaruan' : 'Download Update'}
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
          {activeTab === 'you' && <YouView />}
          {activeTab === 'eq' && <EqView />}
          {activeTab === 'studio' && <StudioView />}
          {activeTab === 'social' && <SocialView />}
          {activeTab === 'rilis' && <RilisView />}
          {activeTab === 'routines' && <RoutinesView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Floating Right Liquid Glass Panel (Lyrics / Chords / Versions / Queue / Tanya) */}
      <RightDrawer />

      {/* Floating Bottom Center Liquid Glass Player Capsule */}
      <PlayerBar />

      {/* Stage Overlays (Mode Panggung 3D, Layar Santai, Ambient, Night, Modals) */}
      <StageOverlays />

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
                await window.auva.createPlaylist(quickPlName.trim());
                setQuickPlName('');
                setQuickPlModal(false);
                await refreshLibrary();
                setActiveTab('library');
                showToast(isId ? 'Playlist baru dibuat.' : 'Playlist created.');
              }}
            >
              <input
                type="text"
                className="text-input"
                autoFocus
                value={quickPlName}
                onChange={(e) => setQuickPlName(e.target.value)}
                placeholder={isId ? 'Nama playlist' : 'Playlist name'}
              />
              <button type="submit" className="btn-primary" disabled={!quickPlName.trim()}>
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
