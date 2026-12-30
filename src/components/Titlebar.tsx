import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BrandMark, IconSearch } from './Icons';
import { AnimatedFlameCanvas, tierIndexFromDays } from './CanvasVisuals';

export function Titlebar() {
  const {
    activeTab,
    setActiveTab,
    selectedPlaylistId,
    setSelectedPlaylistId,
    goBack,
    settings,
    stats,
    ytAccount,
  } = useApp();
  const [maximized, setMaximized] = useState(false);
  const isId = settings.language === 'id';

  useEffect(() => {
    if (!window.auva) return;
    window.auva.isMaximized().then(setMaximized);
    return window.auva.onMaximizeChange(setMaximized);
  }, []);

  const avatarInitial = (ytAccount.name || settings.profileName || 'A').trim()[0]?.toUpperCase() || 'A';
  const avatarPhoto = ytAccount.photoUrl || settings.profileAvatar || null;
  const streakCount = stats?.currentStreakDays ?? 0;

  // Match ref: "< Beranda" pill in topbar ONLY on drill-in detail pages (Playlist / Album / Artist detail),
  // never cluttering top-level pages (Beranda, Cari, Pustaka, Dengar Bersama, Kamu, Pengaturan, Suara)
  // Match ref: "< Beranda" pill in topbar ONLY on drill-in detail pages without their own circle-back-btn
  const isDetailPage =
    (activeTab === 'library' && Boolean(selectedPlaylistId)) ||
    activeTab === 'artist' ||
    activeTab === 'album' ||
    activeTab === 'external_preview';

  const backLabel = activeTab === 'library' && selectedPlaylistId
    ? isId ? 'Pustaka' : 'Library'
    : activeTab === 'external_preview'
      ? isId ? 'Impor' : 'Import'
      : isId ? 'Beranda' : 'Home';

  return (
    <header className="floating-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-brand-btn"
          onClick={() => {
            setSelectedPlaylistId(null);
            setActiveTab('home');
          }}
          title="AuvaDesk"
        >
          <BrandMark size={28} />
          {!isDetailPage && <span className="topbar-brand-text">AuvaDesk</span>}
        </button>

        {isDetailPage && (
          <button type="button" className="glass-back-pill liquid-glass" onClick={goBack}>
            &lsaquo; {backLabel}
          </button>
        )}
      </div>

      <div className="topbar-right">
        {activeTab !== 'search' && (
          <button
            type="button"
            className="topbar-search-pill liquid-glass"
            onClick={() => setActiveTab('search')}
            aria-label={isId ? 'Cari lagu, artis, atau lirik' : 'Search songs, artists, or lyrics'}
          >
            <span className="topbar-search-left">
              <IconSearch size={15} />
              <span>{isId ? 'Cari lagu, artis, atau lirik' : 'Search songs, artists, or lyrics'}</span>
            </span>
            <span className="topbar-kbd">Ctrl K</span>
          </button>
        )}

        <button
          type="button"
          className="topbar-streak-pill liquid-glass"
          onClick={() => setActiveTab('streak')}
          title={isId ? `Streak ${streakCount} hari` : `${streakCount} day streak`}
        >
          <AnimatedFlameCanvas tier={tierIndexFromDays(streakCount)} lit={streakCount > 0} size={20} />
          <span>{streakCount}</span>
        </button>

        <button
          type="button"
          className="topbar-avatar-btn"
          onClick={() => setActiveTab('you')}
          title={ytAccount.name || settings.profileName || 'Akun AuvaDesk'}
        >
          {avatarPhoto ? <img src={avatarPhoto} alt="" /> : avatarInitial}
        </button>

        <div className="window-controls">
          <button
            type="button"
            className="win-btn"
            onClick={() => window.auva?.windowControl('minimize')}
            aria-label="Minimize window"
            title={isId ? 'Kecilkan' : 'Minimize'}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 6h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            className="win-btn"
            onClick={() => window.auva?.windowControl('maximize')}
            aria-label={maximized ? 'Restore window' : 'Maximize window'}
            title={maximized ? (isId ? 'Pulihkan' : 'Restore') : (isId ? 'Ukuran jendela' : 'Maximize')}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
          <button
            type="button"
            className="win-btn close"
            onClick={() => window.auva?.windowControl('close')}
            aria-label="Close window"
            title={isId ? 'Tutup' : 'Close'}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <path d="m2.5 2.5 7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
