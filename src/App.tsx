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
  const { activeTab, setActiveTab, settings, toast, updateState, downloadUpdate, installUpdateNow } = useApp();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const isId = settings.language === 'id';

  const handleOpenPlaylist = (playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setActiveTab('library');
  };

  const showUpdateBanner =
    updateState.status === 'available' ||
    updateState.status === 'downloading' ||
    updateState.status === 'downloaded';

  return (
    <div className="app-shell">
      <Titlebar />
      <div className="workspace">
        <Sidebar onOpenPlaylist={handleOpenPlaylist} />
        <main className={`stage${settings.coverGlow ? ' with-glow' : ''}`}>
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
                {updateState.releaseNotes && (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {updateState.releaseNotes}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {updateState.status === 'available' && (
                  <button type="button" className="btn-primary" onClick={downloadUpdate}>
                    {isId ? 'Unduh Pembaruan' : 'Download Update'}
                  </button>
                )}
                {updateState.status === 'downloaded' && (
                  <button type="button" className="btn-primary" onClick={installUpdateNow}>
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
          {activeTab === 'dj' && <DjStudioView />}
          {activeTab === 'studio' && <StudioView />}
          {activeTab === 'social' && <SocialView />}
          {activeTab === 'rilis' && <RilisView />}
          {activeTab === 'routines' && <RoutinesView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
        <RightDrawer />
      </div>
      <PlayerBar />
      <StageOverlays />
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
