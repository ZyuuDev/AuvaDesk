import React, { useMemo, useState } from 'react';
import type { MoodMixPreset, ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconArrowDown,
  IconArrowUp,
  IconClose,
  IconDownload,
  IconHeart,
  IconNote,
  IconPin,
  IconPlay,
  IconPlus,
  IconQueue,
  IconSearch,
  IconShuffle,
} from '../components/Icons';
import { TrackRow } from '../components/TrackRow';
import { formatTime } from '../utils/format';

function shelfToSong(item: ShelfItem): Song {
  return {
    id: item.id,
    title: item.title,
    artistNames: item.subtitle || 'YouTube Music',
    artistIds: '',
    albumId: null,
    albumTitle: null,
    durationSec: item.durationSec ?? null,
    thumbnailUrl: item.thumbnailUrl,
    explicit: Boolean(item.explicit),
    isVideo: false,
    likedAt: null,
    addedAt: null,
    source: 'ytmusic',
  };
}

const DEFAULT_SHELF_ORDER = [
  'quick_picks',
  'mood_mixes',
  'stations',
  'charts',
  'most_played',
  'pinned',
  'local',
];

const SHELF_LABELS: Record<string, { id: string; en: string }> = {
  quick_picks: { id: 'Mix lagu', en: 'Quick Mix' },
  mood_mixes: { id: 'Racikan suasana', en: 'Mood Mixes' },
  stations: { id: 'Stasiun instan', en: 'Instant Stations' },
  charts: { id: 'Hits & Playlist', en: 'Charts & Playlists' },
  most_played: { id: 'Paling sering', en: 'Most Played' },
  pinned: { id: 'Disematkan', en: 'Pinned' },
  local: { id: 'Musik lokal', en: 'Local Music' },
};

const MOOD_MIXES: Array<{
  id: MoodMixPreset;
  titleId: string;
  titleEn: string;
  subId: string;
  subEn: string;
  tone: string;
}> = [
  { id: 'sad', titleId: 'Hujan + Perasaan', titleEn: 'Melancholy', subId: 'Ballad lembut & tenang', subEn: 'Soft ballads & calm', tone: '#3b6ea5' },
  { id: 'calm', titleId: 'Santai & Akustik', titleEn: 'Calm Acoustic', subId: 'Gitar akustik & indie senja', subEn: 'Acoustic & mellow indie', tone: '#55966a' },
  { id: 'focus', titleId: 'Fokus & Lo-fi', titleEn: 'Deep Focus', subId: 'Instrumental tenang & lo-fi', subEn: 'Steady lo-fi & piano', tone: '#7a63a8' },
  { id: 'night', titleId: 'Tengah Malam', titleEn: 'Late Night', subId: 'R&B hangat & ritme pelan', subEn: 'Warm midnight groove', tone: '#b07d56' },
  { id: 'energetic', titleId: 'Semangat', titleEn: 'Upbeat Pop', subId: 'Pop cerah & tempo naik', subEn: 'Bright upbeat pop', tone: '#d97736' },
  { id: 'nostalgia', titleId: 'Hits Sepanjang Masa', titleEn: '2000s Classics', subId: 'Band & pop klasik pilihan', subEn: 'Classic hits & bands', tone: '#c49a3d' },
];

interface SpineCardItem {
  id: string;
  title: string;
  subtitle: string;
  thumbnailUrl: string | null;
  accentBg?: string;
  onPlay: () => void;
}

export function HomeView() {
  const {
    settings,
    updateSettings,
    copy,
    homeFeed,
    homeLoading,
    refreshHome,
    stats,
    localSongs,
    likedSongs,
    playlists,
    currentSong,
    queue,
    queueIndex,
    playSong,
    playSongWithRadio,
    playMoodMix,
    addToQueue,
    toggleShuffle,
    setActiveTab,
    downloadSong,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [activeShelfKey, setActiveShelfKey] = useState<string>('quick_picks');
  const [expandedCardIdx, setExpandedCardIdx] = useState<number>(2);
  const [showAllShelvesModal, setShowAllShelvesModal] = useState(false);
  const [collectionSearch, setCollectionSearch] = useState('');

  const [collectionView, setCollectionView] = useState<{
    title: string;
    subtitle: string;
    thumbnailUrl: string | null;
    songs: Song[];
    playlists?: ShelfItem[];
  } | null>(null);
  const [loadingCol, setLoadingCol] = useState(false);

  const now = new Date();
  const hour = now.getHours();
  const dayNamesId = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const dayNamesEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const partOfDayId = hour < 11 ? 'pagi' : hour < 15 ? 'siang' : hour < 19 ? 'sore' : 'malam';
  const partOfDayEn = hour < 11 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const timeStamp = `${String(hour).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
  const kickerTime = isId
    ? `${dayNamesId[now.getDay()]} ${partOfDayId}, ${timeStamp}`
    : `${dayNamesEn[now.getDay()]} ${partOfDayEn}, ${timeStamp}`;

  const greetingLine1 = isId ? 'Selamat' : 'Good';
  const greetingLine2 = isId ? partOfDayId : partOfDayEn;

  const shelfOrder = settings.homeShelfOrder?.length ? settings.homeShelfOrder : DEFAULT_SHELF_ORDER;
  const hiddenShelves = new Set(settings.hiddenHomeShelves ?? []);

  const quickSection = homeFeed?.sections.find((s) => s.kind === 'quick_picks') ?? homeFeed?.sections[0];
  const quickSongs = quickSection ? quickSection.items.filter((i) => i.kind === 'song').map(shelfToSong) : [];
  const otherSections = (homeFeed?.sections ?? []).filter((s) => s !== quickSection);
  const heroPool = quickSongs.length > 0 ? quickSongs : likedSongs.length > 0 ? likedSongs : localSongs;

  const heroArtistsSummary = useMemo(() => {
    const names = Array.from(new Set(heroPool.map((s) => s.artistNames.split(/[,&]/)[0].trim()).filter(Boolean)));
    const totalMin = Math.max(1, Math.round(heroPool.reduce((acc, s) => acc + (s.durationSec || 210), 0) / 60));
    if (names.length === 0) return isId ? 'Putar musik dari YouTube Music atau pustaka lokal.' : 'Stream from YouTube Music or local library.';
    const top3 = names.slice(0, 3).join(', ');
    const rest = names.length > 3 ? (isId ? `, dan ${names.length - 3} lainnya.` : `, and ${names.length - 3} more.`) : '.';
    return `${top3}${rest} ${heroPool.length} ${isId ? 'lagu' : 'songs'}, ${totalMin} ${isId ? 'menit' : 'min'}.`;
  }, [heroPool, isId]);

  const openCollection = async (item: ShelfItem) => {
    if (item.kind === 'song') {
      await playSongWithRadio(shelfToSong(item));
      return;
    }
    if (!item.browseId) return;
    setLoadingCol(true);
    try {
      const col = await window.auva.getCollectionTracks(item.browseId);
      setCollectionView({
        title: col.title || item.title,
        subtitle: col.subtitle || item.subtitle,
        thumbnailUrl: col.thumbnailUrl || item.thumbnailUrl,
        songs: col.songs,
      });
      setCollectionSearch('');
    } catch {
      showToast(isId ? 'Gagal membuka daftar lagu.' : 'Failed to open collection.');
    } finally {
      setLoadingCol(false);
    }
  };

  // Build available shelf tabs matching ref_01_beranda.png horizontal shelf switcher
  const shelfTabs = useMemo(() => {
    const tabs: Array<{ key: string; label: string; cards: SpineCardItem[] }> = [];

    if (!hiddenShelves.has('quick_picks') && quickSongs.length > 0) {
      tabs.push({
        key: 'quick_picks',
        label: isId ? 'Mix lagu' : 'Quick Mix',
        cards: quickSongs.slice(0, 14).map((s) => ({
          id: s.id,
          title: s.title,
          subtitle: s.artistNames,
          thumbnailUrl: s.thumbnailUrl,
          onPlay: () => playSongWithRadio(s),
        })),
      });
    }

    if (!hiddenShelves.has('mood_mixes')) {
      tabs.push({
        key: 'mood_mixes',
        label: isId ? 'Hujan + Perasaan' : 'Mood Mixes',
        cards: MOOD_MIXES.map((m, idx) => ({
          id: m.id,
          title: isId ? m.titleId : m.titleEn,
          subtitle: isId ? m.subId : m.subEn,
          thumbnailUrl: heroPool[idx]?.thumbnailUrl || null,
          accentBg: m.tone,
          onPlay: () => playMoodMix(m.id),
        })),
      });
    }

    if (!hiddenShelves.has('charts')) {
      for (const sec of otherSections.slice(0, 4)) {
        if (sec.items.length > 0) {
          tabs.push({
            key: `sec_${sec.id}`,
            label: sec.title,
            cards: sec.items.slice(0, 14).map((it) => ({
              id: it.id,
              title: it.title,
              subtitle: it.subtitle,
              thumbnailUrl: it.thumbnailUrl,
              onPlay: () => openCollection(it),
            })),
          });
        }
      }
    }

    if (!hiddenShelves.has('most_played') && stats && stats.topSongs.length > 0) {
      tabs.push({
        key: 'most_played',
        label: isId ? 'Paling sering' : 'Most Played',
        cards: stats.topSongs.slice(0, 12).map((t) => ({
          id: t.song.id,
          title: t.song.title,
          subtitle: `${t.song.artistNames} · ${t.plays}x`,
          thumbnailUrl: t.song.thumbnailUrl,
          onPlay: () => playSong(t.song, stats.topSongs.map((x) => x.song)),
        })),
      });
    }

    if (!hiddenShelves.has('pinned') && playlists.length > 0) {
      tabs.push({
        key: 'pinned',
        label: isId ? 'Playlist kamu' : 'Your Playlists',
        cards: playlists.slice(0, 12).map((pl) => ({
          id: pl.id,
          title: pl.title,
          subtitle: `${pl.songCount} ${isId ? 'lagu' : 'songs'}`,
          thumbnailUrl: pl.thumbnailUrl || heroPool[0]?.thumbnailUrl || null,
          onPlay: async () => {
            const songs = await window.auva.getPlaylistSongs(pl.id);
            setCollectionView({
              title: pl.title,
              subtitle: `${songs.length} ${isId ? 'lagu' : 'songs'}`,
              thumbnailUrl: pl.thumbnailUrl || songs[0]?.thumbnailUrl || null,
              songs,
            });
          },
        })),
      });
    }

    if (!hiddenShelves.has('local') && localSongs.length > 0) {
      tabs.push({
        key: 'local',
        label: isId ? 'Musik lokal' : 'Local Music',
        cards: localSongs.slice(0, 12).map((s) => ({
          id: s.id,
          title: s.title,
          subtitle: s.artistNames,
          thumbnailUrl: s.thumbnailUrl,
          onPlay: () => playSong(s, localSongs),
        })),
      });
    }

    return tabs;
  }, [hiddenShelves, quickSongs, otherSections, stats, playlists, localSongs, heroPool, isId]);

  const currentTabObj = shelfTabs.find((t) => t.key === activeShelfKey) || shelfTabs[0] || null;
  const activeCards = currentTabObj?.cards ?? [];
  const safeExpandedIdx = Math.min(Math.max(0, expandedCardIdx), Math.max(0, activeCards.length - 1));

  // Stacked mini covers for the Kilas Balik floating pill
  const miniCovers = useMemo(() => {
    const urls: string[] = [];
    for (const s of [...(stats?.topSongs.map((t) => t.song) ?? []), ...heroPool]) {
      if (s.thumbnailUrl && !urls.includes(s.thumbnailUrl)) urls.push(s.thumbnailUrl);
      if (urls.length >= 3) break;
    }
    return urls;
  }, [stats?.topSongs, heroPool]);

  const totalMinutes = Math.round((stats?.totalPlayedMs ?? 0) / 60000);
  const resumeSong = currentSong || stats?.recentHistory?.[0]?.song || heroPool[0] || null;

  // FULL-BLEED PLAYLIST / COLLECTION DETAIL VIEW (matches ref_ui_full_01.png!)
  if (collectionView) {
    const filtered = collectionSearch.trim()
      ? collectionView.songs.filter((s) =>
          `${s.title} ${s.artistNames} ${s.albumTitle || ''}`.toLowerCase().includes(collectionSearch.trim().toLowerCase())
        )
      : collectionView.songs;

    return (
      <div className="stage-inner" style={{ paddingTop: 6 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button type="button" className="glass-back-pill" style={{ alignSelf: 'flex-start' }} onClick={() => setCollectionView(null)}>
            &lsaquo; {isId ? 'Beranda' : 'Home'}
          </button>
          <span style={{ color: 'var(--accent-coral)', fontWeight: 700, fontSize: 13.5, marginTop: 8 }}>Playlist</span>
          <h1 className="home-greeting-massive" style={{ fontSize: 'clamp(46px, 5.5vw, 68px)' }}>{collectionView.title}</h1>
          <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
            {collectionView.songs.length} {isId ? 'lagu' : 'songs'}
          </div>

          <div className="home-hero-actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                disabled={filtered.length === 0}
                onClick={() => filtered[0] && playSong(filtered[0], filtered)}
              >
                <IconPlay size={16} /> {isId ? 'Putar' : 'Play'}
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={() => {
                  toggleShuffle();
                  if (filtered[0]) playSong(filtered[0], filtered);
                }}
                title="Shuffle"
              >
                <IconShuffle size={18} />
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={() => {
                  filtered.slice(0, 15).forEach((s) => addToQueue(s));
                }}
                title={isId ? 'Tambahkan ke antrean' : 'Add to queue'}
              >
                <IconQueue size={18} />
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={() => {
                  if (filtered[0]) downloadSong(filtered[0]);
                }}
                title={isId ? 'Unduh' : 'Download'}
              >
                <IconDownload size={18} />
              </button>
              <button
                type="button"
                className="circle-glass-btn"
                onClick={async () => {
                  await window.auva.createPlaylist(collectionView.title, collectionView.songs);
                  showToast(isId ? `Disimpan ke Pustaka: ${collectionView.title}` : `Saved to Library`);
                }}
                title={isId ? 'Simpan ke Pustaka' : 'Save to Library'}
              >
                <IconHeart size={18} />
              </button>
              <button type="button" className="circle-glass-btn" onClick={() => setActiveTab('library')} title="Pustaka">
                <IconPin size={17} />
              </button>
            </div>

            <div className="search-bar-wrap" style={{ minWidth: 230 }}>
              <IconSearch size={15} />
              <input
                type="text"
                className="search-input"
                value={collectionSearch}
                onChange={(e) => setCollectionSearch(e.target.value)}
                placeholder={isId ? 'Cari di daftar ini' : 'Search in this list'}
              />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 10 }}>
          {filtered.map((s, idx) => (
            <div key={`${s.id}_${idx}`} style={{ display: 'grid', gridTemplateColumns: '32px 1fr', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  textAlign: 'center',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: currentSong?.id === s.id ? 'var(--accent-coral)' : 'var(--ink-muted)',
                }}
              >
                {idx + 1}
              </span>
              <TrackRow
                song={s}
                queueContext={filtered}
                trailingExtra={
                  s.albumTitle ? (
                    <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginRight: 28, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.albumTitle}
                    </span>
                  ) : null
                }
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="stage-inner">
      {homeFeed?.offlineFallback && (
        <div className="banner-warn">
          <span>{copy.home.offlineBanner}</span>
          <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={refreshHome}>
            {copy.player.retry}
          </button>
        </div>
      )}

      {/* TOP HERO SECTION (exact ref_01_beranda.png layout) */}
      <section className="home-hero-grid" aria-label="Beranda Hero">
        <div>
          <div className="home-kicker-row">
            <span className="home-kicker-blue">{isId ? 'Lagu jam segini' : 'For this hour'}</span>
            <span className="home-kicker-time">{kickerTime}</span>
          </div>

          <h1 className="home-greeting-massive">
            {greetingLine1}
            <br />
            {greetingLine2}
          </h1>

          <p className="home-hero-summary">{heroArtistsSummary}</p>

          <div className="home-hero-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={heroPool.length === 0}
              onClick={() => heroPool[0] && playSong(heroPool[0], heroPool)}
            >
              <IconPlay size={16} /> {isId ? 'Putar' : 'Play'}
            </button>
            <button
              type="button"
              className="circle-glass-btn"
              disabled={heroPool.length === 0}
              onClick={() => {
                toggleShuffle();
                if (heroPool[0]) playSong(heroPool[0], heroPool);
              }}
              title="Shuffle"
            >
              <IconShuffle size={18} />
            </button>
            <button
              type="button"
              className="circle-glass-btn"
              disabled={heroPool.length === 0}
              onClick={() => {
                heroPool.slice(0, 12).forEach((s) => addToQueue(s));
              }}
              title={isId ? 'Tambahkan ke antrean' : 'Add to queue'}
            >
              <IconQueue size={18} />
            </button>
            <button
              type="button"
              className="circle-glass-btn"
              onClick={() => setActiveTab('library')}
              title={isId ? 'Simpan ke playlist' : 'Save to playlist'}
            >
              <IconPlus size={19} />
            </button>
          </div>
        </div>

        {/* Right Floating Liquid Glass Widgets (Kilas Balik + Belum Selesai) */}
        <div className="home-right-widgets">
          <button type="button" className="glass-widget-pill" onClick={() => setActiveTab('you')}>
            <div className="stacked-mini-covers">
              {miniCovers.length > 0 ? (
                miniCovers.map((u, i) => <img key={i} src={u} alt="" />)
              ) : (
                <div style={{ width: 58, height: 58, borderRadius: 12, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <IconNote size={22} />
                </div>
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                {isId ? 'Kilas balik' : 'Look back'}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>
                {new Date().getFullYear()}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                {totalMinutes} {isId ? 'menit didengar' : 'minutes listened'}
              </div>
            </div>
          </button>

          {resumeSong && (
            <div className="glass-widget-pill" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                {resumeSong.thumbnailUrl ? (
                  <img src={resumeSong.thumbnailUrl} alt="" style={{ width: 58, height: 58, borderRadius: 14, objectFit: 'cover', flexShrink: 0 }} />
                ) : (
                  <div style={{ width: 58, height: 58, borderRadius: 14, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <IconNote size={22} />
                  </div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                    {isId ? 'Belum selesai' : 'Continue listening'}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {resumeSong.title}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {queue.length > 0
                      ? isId
                        ? `Lagu ${Math.max(1, queueIndex + 1)} dari ${queue.length}`
                        : `Track ${Math.max(1, queueIndex + 1)} of ${queue.length}`
                      : resumeSong.artistNames}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="circle-white-play"
                onClick={() => playSongWithRadio(resumeSong)}
                aria-label={isId ? 'Lanjutkan putar' : 'Resume playback'}
              >
                <IconPlay size={20} />
              </button>
            </div>
          )}
        </div>
      </section>

      {(homeLoading || loadingCol) && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{copy.home.loading}</div>
          <div className="skeleton-line" style={{ width: '44%' }} />
          <div className="skeleton-line" style={{ width: '72%' }} />
        </div>
      )}

      {/* HORIZONTAL SHELF TITLE TABS + SIGNATURE ACCORDION VERTICAL-SPINE CAROUSEL */}
      {shelfTabs.length > 0 && (
        <section>
          <div className="shelf-tabs-row">
            <div className="shelf-tabs-scroll" role="tablist">
              {shelfTabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={currentTabObj?.key === t.key}
                  className={`shelf-tab-heading${currentTabObj?.key === t.key ? ' active' : ''}`}
                  onClick={() => {
                    setActiveShelfKey(t.key);
                    setExpandedCardIdx(0);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn-secondary" style={{ minHeight: 36, padding: '0 16px' }} onClick={() => setShowAllShelvesModal(true)}>
              {isId ? 'Semua rak' : 'All shelves'}
            </button>
          </div>

          {/* Accordion Book-Spine Carousel */}
          <div className="spine-carousel">
            {activeCards.map((card, idx) => {
              const isExp = idx === safeExpandedIdx;
              return (
                <div
                  key={`${currentTabObj?.key}_${card.id}_${idx}`}
                  role="button"
                  tabIndex={0}
                  className={`spine-card${isExp ? ' expanded' : ''}`}
                  style={!card.thumbnailUrl && card.accentBg ? { background: `linear-gradient(160deg, ${card.accentBg}, #0d1216)` } : undefined}
                  onMouseEnter={() => setExpandedCardIdx(idx)}
                  onClick={() => {
                    if (isExp) card.onPlay();
                    else setExpandedCardIdx(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      card.onPlay();
                    }
                  }}
                >
                  {card.thumbnailUrl && <img className="spine-card-img" src={card.thumbnailUrl} alt="" loading="lazy" />}
                  <div className="spine-card-scrim" />
                  <span className="spine-vertical-title">{card.title}</span>
                  <div className="spine-expanded-overlay">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="spine-expanded-title">{card.title}</div>
                      <div className="spine-expanded-sub">{card.subtitle}</div>
                    </div>
                    <button
                      type="button"
                      className="circle-white-play"
                      style={{ width: 44, height: 44 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        card.onPlay();
                      }}
                      aria-label={`Play ${card.title}`}
                    >
                      <IconPlay size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Picks Track List below spine carousel for instant 1-click play */}
      {quickSongs.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">{isId ? 'Pilihan cepat untukmu' : 'Quick picks for you'}</h2>
            <button type="button" className="btn-ghost" onClick={() => playSong(quickSongs[0], quickSongs)}>
              <IconPlay size={14} /> {copy.home.playAll}
            </button>
          </div>
          <div className="quick-picks-grid">
            {quickSongs.slice(0, 8).map((song) => (
              <TrackRow
                key={song.id}
                song={song}
                trailingExtra={song.durationSec ? <span className="track-dur">{formatTime(song.durationSec)}</span> : null}
              />
            ))}
          </div>
        </section>
      )}

      {/* Semua Rak / Atur Rak Modal */}
      {showAllShelvesModal && (
        <div className="modal-backdrop" onClick={() => setShowAllShelvesModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={isId ? 'Atur Rak Beranda' : 'Customize Home Shelves'}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-title">{isId ? 'Semua Rak Beranda' : 'All Home Shelves'}</h3>
              <button type="button" className="icon-btn" onClick={() => setShowAllShelvesModal(false)} aria-label="Close">
                <IconClose size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {shelfOrder.map((id, idx) => {
                const lbl = SHELF_LABELS[id];
                if (!lbl) return null;
                const hidden = hiddenShelves.has(id);
                return (
                  <div
                    key={id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 14px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.06)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={!hidden}
                        onChange={() => {
                          const arr = settings.hiddenHomeShelves ?? [];
                          updateSettings({
                            hiddenHomeShelves: arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id],
                          });
                        }}
                      />
                      <span style={{ opacity: hidden ? 0.5 : 1 }}>{isId ? lbl.id : lbl.en}</span>
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === 0}
                        onClick={() => {
                          const next = [...shelfOrder];
                          const [m] = next.splice(idx, 1);
                          next.splice(idx - 1, 0, m);
                          updateSettings({ homeShelfOrder: next });
                        }}
                      >
                        <IconArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === shelfOrder.length - 1}
                        onClick={() => {
                          const next = [...shelfOrder];
                          const [m] = next.splice(idx, 1);
                          next.splice(idx + 1, 0, m);
                          updateSettings({ homeShelfOrder: next });
                        }}
                      >
                        <IconArrowDown size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn-secondary" onClick={() => updateSettings({ homeShelfOrder: DEFAULT_SHELF_ORDER, hiddenHomeShelves: [] })}>
                Reset
              </button>
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => setShowAllShelvesModal(false)}>
                {isId ? 'Selesai' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
