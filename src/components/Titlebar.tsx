import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { IconFlame, IconSearch } from './Icons';

export function Titlebar() {
  const {
    activeTab,
    setActiveTab,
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

  return (
    <header className="floating-topbar">
      {/* Left: Pure White Brand Mark + AuvaDesk */}
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-brand-btn"
          onClick={() => setActiveTab('home')}
          title="AuvaDesk"
        >
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M6 21a10 10 0 1 1 20 0" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
            <rect x="10.2" y="15" width="2.6" height="9" rx="1.3" fill="currentColor" />
            <rect x="14.7" y="11" width="2.6" height="13" rx="1.3" fill="currentColor" />
            <rect x="19.2" y="14" width="2.6" height="10" rx="1.3" fill="currentColor" />
          </svg>
          <span className="topbar-brand-text">AuvaDesk</span>
        </button>

        {activeTab !== 'home' && activeTab !== 'dj' && (
          <button type="button" className="glass-back-pill" onClick={() => setActiveTab('home')}>
            &lsaquo; {isId ? 'Beranda' : 'Home'}
          </button>
        )}
      </div>

      {/* Right: Floating Glass Search Pill + Streak Flame Pill + Avatar + Minimal Window Buttons */}
      <div className="topbar-right">
        {activeTab !== 'search' && (
          <button
            type="button"
            className="topbar-search-pill"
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
          className="topbar-streak-pill"
          onClick={() => setActiveTab('you')}
          title={isId ? `Streak ${streakCount} hari` : `${streakCount} day streak`}
        >
          <IconFlame size={15} />
          <span>{streakCount}</span>
        </button>

        <button
          type="button"
          className="topbar-avatar-btn"
          onClick={() => setActiveTab('you')}
          title={ytAccount.name || settings.profileName || 'Profil AuvaDesk'}
        >
          {avatarPhoto ? <img src={avatarPhoto} alt="" /> : avatarInitial}
        </button>

        <div className="window-controls">
          <button
            type="button"
            className="win-btn"
            onClick={() => window.auva?.windowControl('minimize')}
            aria-label="Minimize window"
            title="Minimize"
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
            title={maximized ? 'Restore' : 'Maximize'}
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
            title="Close"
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
