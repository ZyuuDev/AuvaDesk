import React from 'react';
import type { NavTab } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconClock,
  IconDj,
  IconEq,
  IconHome,
  IconIsland,
  IconLibrary,
  IconLogin,
  IconMini,
  IconPin,
  IconRelease,
  IconSearch,
  IconSettings,
  IconStudio,
  IconTanya,
  IconUser,
  IconUsers,
} from './Icons';

interface SidebarProps {
  onOpenPlaylist: (playlistId: string) => void;
}

export function Sidebar({ onOpenPlaylist }: SidebarProps) {
  const {
    activeTab,
    setActiveTab,
    rightPanel,
    setRightPanel,
    playlists,
    copy,
    settings,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    updateState,
    islandOpen,
    toggleDesktopIsland,
    miniPlayerOpen,
    toggleMiniPlayer,
    liveState,
  } = useApp();

  const isId = settings.language === 'id';

  const mainNav: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: copy.nav.home, icon: <IconHome size={18} /> },
    { id: 'search', label: copy.nav.search, icon: <IconSearch size={18} /> },
    { id: 'library', label: copy.nav.library, icon: <IconLibrary size={18} /> },
    { id: 'rilis', label: isId ? 'Kabar Rilis' : 'New Releases', icon: <IconRelease size={18} /> },
    { id: 'you', label: copy.nav.you, icon: <IconUser size={18} /> },
  ];

  const studioNav: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'eq', label: copy.nav.eq, icon: <IconEq size={18} /> },
    { id: 'dj', label: isId ? 'Meja DJ' : 'DJ Table', icon: <IconDj size={18} /> },
    { id: 'studio', label: isId ? 'Poster & Kartu' : 'Poster & Cards', icon: <IconStudio size={18} /> },
    {
      id: 'social',
      label: liveState.role !== 'idle' ? (isId ? 'Sosial (Aktif)' : 'Social (Live)') : isId ? 'Sosial & Game' : 'Social & Games',
      icon: <IconUsers size={18} />,
    },
    { id: 'routines', label: isId ? 'Rutinitas' : 'Routines', icon: <IconClock size={18} /> },
    { id: 'settings', label: copy.nav.settings, icon: <IconSettings size={18} /> },
  ];

  const pinnedPlaylists = playlists.filter((p) => p.pinned);

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <nav className="nav-group">
        {mainNav.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${activeTab === item.id ? ' active' : ''}`}
            onClick={() => setActiveTab(item.id)}
            aria-current={activeTab === item.id ? 'page' : undefined}
            title={item.label}
          >
            {item.icon}
            <span className="nav-item-text">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="nav-group">
        <div className="nav-group-label">Studio</div>
        <button
          type="button"
          className={`nav-item${rightPanel === 'tanya' ? ' active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'tanya' ? 'closed' : 'tanya')}
          title={copy.nav.tanya}
        >
          <IconTanya size={18} />
          <span className="nav-item-text">{copy.nav.tanya}</span>
        </button>
        {studioNav.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${activeTab === item.id ? ' active' : ''}`}
            onClick={() => setActiveTab(item.id)}
            aria-current={activeTab === item.id ? 'page' : undefined}
            title={item.label}
          >
            {item.icon}
            <span className="nav-item-text">{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`nav-item${islandOpen ? ' active' : ''}`}
          onClick={toggleDesktopIsland}
          title={isId ? 'Desktop Island (Ctrl+Alt+I)' : 'Desktop Island (Ctrl+Alt+I)'}
        >
          <IconIsland size={18} />
          <span className="nav-item-text">Desktop Island</span>
        </button>
        <button
          type="button"
          className={`nav-item${miniPlayerOpen ? ' active' : ''}`}
          onClick={toggleMiniPlayer}
          title={isId ? 'Pemutar Mini melayang (Ctrl+Alt+M)' : 'Floating Mini Player (Ctrl+Alt+M)'}
        >
          <IconMini size={18} />
          <span className="nav-item-text">{isId ? 'Pemutar Mini' : 'Mini Player'}</span>
        </button>
      </div>

      <div className="nav-group">
        <div className="nav-group-label">{copy.nav.playlists}</div>
        {pinnedPlaylists.length === 0 ? (
          <div className="pinned-empty">{copy.nav.noPinned}</div>
        ) : (
          pinnedPlaylists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              className="nav-item"
              onClick={() => onOpenPlaylist(pl.id)}
              title={pl.title}
            >
              <IconPin size={15} filled />
              <span className="nav-item-text">{pl.title}</span>
            </button>
          ))
        )}
      </div>

      {/* Google / Chrome Account Card */}
      <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
        {updateState.status === 'downloaded' && (
          <button
            type="button"
            className="nav-item active"
            style={{ marginBottom: 4 }}
            onClick={() => setActiveTab('settings')}
            title={isId ? `Pembaruan v${updateState.latestVersion} siap` : `Update v${updateState.latestVersion} ready`}
          >
            <IconRelease size={17} />
            <span className="nav-item-text" style={{ fontSize: 12 }}>
              {isId ? `Update v${updateState.latestVersion}` : `Update v${updateState.latestVersion}`}
            </span>
          </button>
        )}
        {ytAccount.signedIn ? (
          <button
            type="button"
            className="nav-item"
            onClick={() => setActiveTab('settings')}
            title={ytAccount.name || 'Akun Google'}
          >
            {ytAccount.photoUrl ? (
              <img
                src={ytAccount.photoUrl}
                alt=""
                style={{ width: 24, height: 24, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <IconUser size={18} />
            )}
            <span className="nav-item-text" style={{ fontSize: 12.5 }}>
              {ytAccount.name || 'Akun Google'}
            </span>
          </button>
        ) : ytAccount.oauthConfigured ? (
          <button
            type="button"
            className="nav-item"
            disabled={signingInChrome}
            onClick={signInChromeOAuth}
            title={isId ? 'Masuk lewat Chrome (Google)' : 'Sign in via Chrome (Google)'}
          >
            <IconLogin size={18} />
            <span className="nav-item-text" style={{ fontSize: 12.5 }}>
              {signingInChrome
                ? isId
                  ? 'Membuka Chrome...'
                  : 'Opening Chrome...'
                : isId
                  ? 'Masuk lewat Chrome'
                  : 'Sign in via Chrome'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="nav-item"
            onClick={() => setActiveTab('settings')}
            title={settings.profileName || (isId ? 'Profil Lokal' : 'Local Profile')}
          >
            {settings.profileAvatar ? (
              <img
                src={settings.profileAvatar}
                alt=""
                style={{ width: 24, height: 24, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <IconUser size={18} />
            )}
            <span className="nav-item-text" style={{ fontSize: 12.5 }}>
              {settings.profileName?.trim() || (isId ? 'Profil Lokal' : 'Local Profile')}
            </span>
          </button>
        )}
      </div>
    </aside>
  );
}
