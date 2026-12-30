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
  onOpenPlaylist: (playlistId: string) => void;
  onQuickCreatePlaylist?: () => void;
}

export function Sidebar({ onQuickCreatePlaylist }: SidebarProps) {
  const { activeTab, setActiveTab, settings } = useApp();
  const isId = settings.language === 'id';

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: isId ? 'Beranda' : 'Home', icon: <IconHome size={20} /> },
    { id: 'search', label: isId ? 'Cari' : 'Search', icon: <IconSearch size={20} /> },
    { id: 'library', label: isId ? 'Pustaka' : 'Library', icon: <IconNote size={20} /> },
    { id: 'social', label: isId ? 'Dengar Bersama' : 'Listen Together', icon: <IconUsers size={20} /> },
    { id: 'dj', label: 'Studio', icon: <IconDj size={20} /> },
    { id: 'you', label: isId ? 'Kamu' : 'You', icon: <IconUser size={20} /> },
    {
      id: 'settings',
      label: isId ? 'Pengaturan' : 'Settings',
      icon: <IconSettings size={20} />,
    },
  ];

  // Settings or EQ/Routines/Rilis highlight Settings or appropriate icon
  const isItemActive = (id: NavTab) => {
    if (id === activeTab) return true;
    if (id === 'settings' && (activeTab === 'eq' || activeTab === 'routines')) return true;
    if (id === 'dj' && activeTab === 'studio') return true;
    if (id === 'home' && activeTab === 'rilis') return true;
    return false;
  };

  return (
    <aside className="glass-nav-rail" aria-label="Main navigation">
      {navItems.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`rail-btn${isItemActive(item.id) ? ' active' : ''}`}
          onClick={() => setActiveTab(item.id)}
          aria-current={isItemActive(item.id) ? 'page' : undefined}
          title={item.label}
        >
          {item.icon}
          <span className="rail-label">{item.label}</span>
        </button>
      ))}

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
        <IconPlus size={20} />
        <span className="rail-label">{isId ? 'Playlist baru' : 'New playlist'}</span>
      </button>
    </aside>
  );
}
