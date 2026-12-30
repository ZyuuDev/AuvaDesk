import React from 'react';
import type { NavTab } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconDj,
  IconHome,
  IconNote,
  IconPlus,
  IconSearch,
  IconSettings,
  IconUser,
  IconUsers,
} from './Icons';

interface SidebarProps {
  onQuickCreatePlaylist?: () => void;
}

export function Sidebar({ onQuickCreatePlaylist }: SidebarProps) {
  const { activeTab, setActiveTab, setSelectedPlaylistId, settings } = useApp();
  const isId = settings.language === 'id';

  const isItemActive = (id: NavTab) => {
    if (id === activeTab) return true;
    if (id === 'home' && ['shelves', 'releases', 'charts', 'collection_grid'].includes(activeTab)) return true;
    if (id === 'settings' && (activeTab === 'eq' || activeTab === 'performance')) return true;
    if (id === 'you' && ['stats', 'streak', 'recap', 'guess', 'account'].includes(activeTab)) return true;
    if (id === 'library' && ['downloads', 'local', 'history', 'import', 'cache', 'external_preview', 'album', 'artist'].includes(activeTab)) return true;
    return false;
  };

  const navItems: Array<{ id: NavTab; label: string; renderIcon: (active: boolean) => React.ReactNode }> = [
    { id: 'home', label: isId ? 'Beranda' : 'Home', renderIcon: (a) => <IconHome size={20} filled={a} /> },
    { id: 'search', label: isId ? 'Cari' : 'Search', renderIcon: () => <IconSearch size={20} /> },
    { id: 'library', label: isId ? 'Pustaka' : 'Library', renderIcon: (a) => <IconNote size={20} filled={a} /> },
    { id: 'social', label: isId ? 'Dengar Bersama' : 'Listen Together', renderIcon: () => <IconUsers size={20} /> },
    { id: 'studio', label: 'Studio', renderIcon: () => <IconDj size={20} /> },
    { id: 'you', label: isId ? 'Kamu' : 'You', renderIcon: (a) => <IconUser size={20} filled={a} /> },
    { id: 'settings', label: isId ? 'Pengaturan' : 'Settings', renderIcon: (a) => <IconSettings size={20} filled={a} /> },
  ];

  return (
    <aside className="glass-nav-rail liquid-glass" aria-label="Main navigation">
      {navItems.map((item) => {
        const active = isItemActive(item.id);
        return (
          <button
            key={item.id}
            type="button"
            className={`rail-btn${active ? ' active' : ''}`}
            onClick={() => {
              if (item.id === 'library') setSelectedPlaylistId(null);
              setActiveTab(item.id);
            }}
            aria-current={active ? 'page' : undefined}
            title={item.label}
          >
            <span className="rail-icon">{item.renderIcon(active)}</span>
            <span className="rail-label">{item.label}</span>
          </button>
        );
      })}

      <div className="rail-divider" />

      <button
        type="button"
        className="rail-btn"
        onClick={() => {
          if (onQuickCreatePlaylist) onQuickCreatePlaylist();
          else setActiveTab('library');
        }}
        title={isId ? 'Playlist baru' : 'New playlist'}
      >
        <span className="rail-icon"><IconPlus size={20} /></span>
        <span className="rail-label">{isId ? 'Playlist baru' : 'New playlist'}</span>
      </button>
    </aside>
  );
}
