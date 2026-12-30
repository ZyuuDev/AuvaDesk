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
  'saran_kamu',
  'racikan_pendengar',
  'mix_lagu',
  'rilis_baru',
  'hits_masa',
  'hujan_perasaan',
  'trending_komunitas',
  'paling_sering',
  'disematkan',
];

const SHELF_META: Record<string, { id: string; en: string }> = {
  saran_kamu: { id: 'Saran kamu', en: 'For you' },
  racikan_pendengar: { id: 'Racikan pendengar', en: 'Listener mixes' },
  mix_lagu: { id: 'Mix lagu', en: 'Song mixes' },
  rilis_baru: { id: 'Rilis baru', en: 'New releases' },
  hits_masa: { id: 'Hits Sepanjang Masa', en: 'All-time hits' },
  hujan_perasaan: { id: 'Hujan + Perasaan', en: 'Rain + Moods' },
  trending_komunitas: { id: 'Playlist trending komunitas', en: 'Community trending' },
  paling_sering: { id: 'Paling sering', en: 'Most played' },
  disematkan: { id: 'Disematkan', en: 'Pinned' },
};

const MOOD_MIXES: Array<{
  id: MoodMixPreset;
  titleId: string;
  titleEn: string;
  subId: string;
  subEn: string;
  tone: string;
}> = [
  { id: 'sad', titleId: 'Hujan + Perasaan', titleEn: 'Melancholy', subId: 'Ballad lembut & tenang', subEn: 'Soft ballads & calm', tone: '#2d4e73' },
  { id: 'calm', titleId: 'Lagu tenang', titleEn: 'Calm Acoustic', subId: 'Gitar akustik & indie senja', subEn: 'Acoustic & mellow indie', tone: '#2d5c4e' },
  { id: 'focus', titleId: 'Fokus & Lo-fi', titleEn: 'Deep Focus', subId: 'Instrumental tenang & lo-fi', subEn: 'Steady lo-fi & piano', tone: '#4c3e70' },
  { id: 'night', titleId: 'Tengah Malam', titleEn: 'Late Night', subId: 'R&B hangat & ritme pelan', subEn: 'Warm midnight groove', tone: '#63432c' },
  { id: 'energetic', titleId: 'Semangat Pagi', titleEn: 'Upbeat Pop', subId: 'Pop cerah & tempo naik', subEn: 'Bright upbeat pop', tone: '#8c4422' },
  { id: 'nostalgia', titleId: 'Hits Sepanjang Masa', titleEn: '2000s Classics', subId: 'Band & pop klasik pilihan', subEn: 'Classic hits & bands', tone: '#785c22' },
];

interface SpineCardItem {
  id: string;
  title: string;
  subtitle: string;
  thumbnailUrl: string | null;
  collageUrls?: string[];
  accentBg?: string;
  onPlay: () => void;
}

export function HomeView() {
  const {
    settings,
    updateSettings,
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
    refreshLibrary,
  } = useApp();

  const isId = settings.language === 'id';
  const [activeShelfKey, setActiveShelfKey] = useState<string>('mix_lagu');
  const [expandedCardIdx, setExpandedCardIdx] = useState<number>(2);
  const [hideRecapWidget, setHideRecapWidget] = useState(false);
  const [showAllShelvesModal, setShowAllShelvesModal] = useState(false);
  const [collectionSearch, setCollectionSearch] = useState('');
  const [collectionView, setCollectionView] = useState<{
    title: string;
    subtitle: string;
    thumbnailUrl: string | null;
    songs: Song[];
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

  const shelfOrder = settings.homeShelfOrder?.length ? settings.homeShelfOrder : DEFAULT_SHELF_ORDER;
  const hiddenShelves = new Set(settings.hiddenHomeShelves ?? []);

  const quickSection = homeFeed?.sections.find((s) => s.kind === 'quick_picks') ?? homeFeed?.sections[0];
  const quickSongs = quickSection ? quickSection.items.filter((i) => i.kind === 'song').map(shelfToSong) : [];
  const otherSections = (homeFeed?.sections ?? []).filter((s) => s !== quickSection);
  const heroPool = quickSongs.length > 0 ? quickSongs : likedSongs.length > 0 ? likedSongs : localSongs;

  // Pool of real cover art URLs for 2x2 collages & 3-card fanned widgets
  const artPool = useMemo(() => {
    const urls = new Set<string>();
    if (currentSong?.thumbnailUrl) urls.add(currentSong.thumbnailUrl);
    for (const s of heroPool) if (s.thumbnailUrl) urls.add(s.thumbnailUrl);
    for (const sec of otherSections) for (const it of sec.items) if (it.thumbnailUrl) urls.add(it.thumbnailUrl);
    for (const s of likedSongs) if (s.thumbnailUrl) urls.add(s.thumbnailUrl);
    return Array.from(urls);
  }, [currentSong?.thumbnailUrl, heroPool, otherSections, likedSongs]);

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

  // Build 7 rich horizontal shelf tabs matching ref_01_beranda.png
  const shelfTabs = useMemo(() => {
    const tabs: Array<{ key: string; label: string; cards: SpineCardItem[] }> = [];
    const pick4 = (offset: number) =>
      artPool.length >= 4
        ? [0, 1, 2, 3].map((i) => artPool[(offset + i) % artPool.length])
        : undefined;

    if (!hiddenShelves.has('saran_kamu') && heroPool.length > 0) {
      tabs.push({
        key: 'saran_kamu',
        label: isId ? 'Saran kamu' : 'For you',
        cards: heroPool.slice(0, 12).map((s) => ({
          id: `saran-${s.id}`,
          title: s.title,
          subtitle: s.artistNames,
          thumbnailUrl: s.thumbnailUrl,
          onPlay: () => playSongWithRadio(s),
        })),
      });
    }

    if (!hiddenShelves.has('racikan_pendengar')) {
      const stations: Array<{ id: string; title: string; sub: string; mood: MoodMixPreset }> = [
        { id: 'akrab', title: isId ? 'Stasiun Akrab' : 'Familiar Mix', sub: isId ? 'Lagu yang sering kamu putar' : 'Songs you love', mood: 'calm' },
        { id: 'campur', title: isId ? 'Stasiun Campur' : 'Discovery Mix', sub: isId ? 'Lagu favorit dan lagu baru' : 'Favorites + new finds', mood: 'energetic' },
        { id: 'baru', title: isId ? 'Stasiun Baru' : 'Fresh Mix', sub: isId ? 'Lagu yang belum kamu putar' : 'Brand new tracks', mood: 'focus' },
        ...MOOD_MIXES.map((m) => ({ id: m.id, title: isId ? m.titleId : m.titleEn, sub: isId ? m.subId : m.subEn, mood: m.id })),
      ];
      tabs.push({
        key: 'racikan_pendengar',
        label: isId ? 'Racikan pendengar' : 'Listener mixes',
        cards: stations.map((st, i) => ({
          id: `st-${st.id}`,
          title: st.title,
          subtitle: st.sub,
          thumbnailUrl: artPool[i % Math.max(1, artPool.length)] || null,
          collageUrls: pick4(i * 2),
          onPlay: () => playMoodMix(st.mood, undefined, false, st.title),
        })),
      });
    }

    if (!hiddenShelves.has('mix_lagu') && quickSongs.length > 0) {
      tabs.push({
        key: 'mix_lagu',
        label: isId ? 'Mix lagu' : 'Song mixes',
        cards: quickSongs.slice(0, 14).map((s, idx) => ({
          id: `mix-${s.id}`,
          title: s.title,
          subtitle: s.artistNames,
          thumbnailUrl: s.thumbnailUrl,
          collageUrls: idx % 3 === 2 ? pick4(idx) : undefined,
          onPlay: () => playSongWithRadio(s),
        })),
      });
    }

    // Add real YouTube Music feed sections (Rilis baru, Hits Sepanjang Masa, Trending, etc.)
    for (const sec of otherSections.slice(0, 4)) {
      if (sec.items.length > 0) {
        tabs.push({
          key: `sec_${sec.id}`,
          label: sec.title,
          cards: sec.items.slice(0, 14).map((it, idx) => ({
            id: `${sec.id}-${it.id}`,
            title: it.title,
            subtitle: it.subtitle,
            thumbnailUrl: it.thumbnailUrl,
            collageUrls: it.kind === 'playlist' ? pick4(idx + 1) : undefined,
            onPlay: () => openCollection(it),
          })),
        });
      }
    }

    if (!hiddenShelves.has('hujan_perasaan')) {
      tabs.push({
        key: 'hujan_perasaan',
        label: isId ? 'Hujan + Perasaan' : 'Rain + Moods',
        cards: MOOD_MIXES.map((m, idx) => ({
          id: `mood-${m.id}`,
          title: isId ? m.titleId : m.titleEn,
          subtitle: isId ? m.subId : m.subEn,
          thumbnailUrl: artPool[idx % Math.max(1, artPool.length)] || null,
          collageUrls: pick4(idx + 3),
          accentBg: m.tone,
          onPlay: () => playMoodMix(m.id),
        })),
      });
    }

    if (!hiddenShelves.has('paling_sering') && stats && stats.topSongs.length > 0) {
      tabs.push({
        key: 'paling_sering',
        label: isId ? 'Paling sering' : 'Most played',
        cards: stats.topSongs.slice(0, 12).map((t) => ({
          id: `top-${t.song.id}`,
          title: t.song.title,
          subtitle: `${t.song.artistNames} · ${t.plays}x`,
          thumbnailUrl: t.song.thumbnailUrl,
          onPlay: () => playSong(t.song, stats.topSongs.map((x) => x.song)),
        })),
      });
    }

    if (!hiddenShelves.has('disematkan') && playlists.length > 0) {
      tabs.push({
        key: 'disematkan',
        label: isId ? 'Playlist kamu' : 'Your playlists',
        cards: playlists.slice(0, 12).map((pl, idx) => ({
          id: pl.id,
          title: pl.title,
          subtitle: `${pl.songCount} ${isId ? 'lagu' : 'songs'}`,
          thumbnailUrl: pl.thumbnailUrl || artPool[idx % Math.max(1, artPool.length)] || null,
          collageUrls: !pl.thumbnailUrl ? pick4(idx) : undefined,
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

    // Deduplicate shelf tabs by normalized title (strips emojis/symbols so "Hujan + Perasaan" never duplicates)
    const seenNorm = new Set<string>();
    return tabs.filter((t) => {
      const norm = t.label
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
      if (!norm || seenNorm.has(norm)) return false;
      seenNorm.add(norm);
      return true;
    });
  }, [heroPool, quickSongs, otherSections, stats, playlists, artPool, hiddenShelves, isId]);

  const activeShelf = shelfTabs.find((t) => t.key === activeShelfKey) ?? shelfTabs[0] ?? null;
  const activeCards = activeShelf?.cards ?? [];
  const safeExpandedIdx = Math.min(expandedCardIdx, Math.max(0, activeCards.length - 1));

  // INLINE PLAYLIST / COLLECTION DETAIL VIEW (exact ref_ui_full_01.png)
  if (collectionView) {
    const q = collectionSearch.trim().toLowerCase();
    const filtered = q
      ? collectionView.songs.filter((s) => `${s.title} ${s.artistNames} ${s.albumTitle || ''}`.toLowerCase().includes(q))
      : collectionView.songs;

    return (
      <div className="page-stack">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button type="button" className="glass-back-pill liquid-glass" style={{ alignSelf: 'flex-start' }} onClick={() => setCollectionView(null)}>
            &lsaquo; {isId ? 'Beranda' : 'Home'}
          </button>

          <span style={{ color: 'var(--accent-coral)', fontWeight: 700, fontSize: 13.5, marginTop: 8 }}>Playlist</span>
          <h1 className="display-title" style={{ fontSize: 'clamp(46px, 5.4vw, 68px)' }}>{collectionView.title}</h1>
          <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
            {collectionView.songs.length} {isId ? 'lagu' : 'songs'}
          </div>

          <div className="home-hero-actions" style={{ justifyContent: 'space-between', marginTop: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
                className="btn-circle-glass"
                onClick={() => {
                  toggleShuffle();
                  if (filtered[0]) playSong(filtered[0], filtered);
                }}
                title="Acak"
              >
                <IconShuffle size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => filtered.slice(0, 20).forEach((s) => addToQueue(s))}
                title="Tambah ke antrean"
              >
                <IconQueue size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => filtered[0] && downloadSong(filtered[0])}
                title="Unduh"
              >
                <IconDownload size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={async () => {
                  await window.auva.createPlaylist(collectionView.title, collectionView.songs);
                  await refreshLibrary();
                  showToast(isId ? 'Tersimpan di Pustaka.' : 'Saved to Library.');
                }}
                title="Simpan ke Pustaka"
              >
                <IconHeart size={17} />
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={async () => {
                  const pl = await window.auva.createPlaylist(collectionView.title, collectionView.songs);
                  await window.auva.togglePinPlaylist(pl.id);
                  await refreshLibrary();
                  showToast(isId ? 'Playlist disematkan ke Pustaka.' : 'Pinned to Library.');
                }}
                title={isId ? 'Sematkan' : 'Pin'}
              >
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
                placeholder={isId ? 'Cari di daftar ini' : 'Filter this list'}
              />
            </div>
          </div>
        </div>

        <div className="track-list">
          {filtered.map((s, idx) => (
            <TrackRow key={`${s.id}-${idx}`} song={s} index={idx} queueContext={filtered} midText={s.albumTitle || collectionView.title} />
          ))}
        </div>
      </div>
    );
  }

  const totalListenedMin = Math.round((stats?.totalPlayedMs || 0) / 60000);
  const unfinishedSong = currentSong || stats?.recentHistory?.[0]?.song || heroPool[0] || null;
  const fanCoversA = artPool.slice(0, 3);
  const fanCoversB = [unfinishedSong?.thumbnailUrl, ...artPool.filter((u) => u !== unfinishedSong?.thumbnailUrl)].filter(Boolean).slice(0, 3) as string[];

  const moveShelfOrder = (key: string, dir: -1 | 1) => {
    const idx = shelfOrder.indexOf(key);
    if (idx < 0) return;
    const next = [...shelfOrder];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    updateSettings({ homeShelfOrder: next });
  };

  const toggleHideShelf = (key: string) => {
    const next = new Set(hiddenShelves);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    updateSettings({ hiddenHomeShelves: Array.from(next) });
  };

  return (
    <div className="page-stack">
      {/* HERO: MASSIVE 2-LINE GREETING LEFT + LAYERED LIQUID GLASS WIDGETS RIGHT (ref_01_beranda.png!) */}
      <section className="home-hero-grid">
        <div className="home-greeting-col">
          <div className="home-greeting-meta">
            <span className="home-greeting-accent">{isId ? 'Lagu jam segini' : 'Music for right now'}</span>
            <span className="home-greeting-date">{kickerTime}</span>
          </div>

          <h1 className="hero-greeting-title">
            {isId ? 'Selamat' : 'Good'}
            <br />
            {isId ? partOfDayId : partOfDayEn}
          </h1>

          <p className="home-greeting-artists">{heroArtistsSummary}</p>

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
              className="btn-circle-glass"
              disabled={heroPool.length === 0}
              onClick={() => {
                toggleShuffle();
                const pick = heroPool[Math.floor(Math.random() * heroPool.length)];
                if (pick) playSong(pick, heroPool);
              }}
              title={isId ? 'Acak' : 'Shuffle'}
            >
              <IconShuffle size={17} />
            </button>
            <button
              type="button"
              className="btn-circle-glass"
              disabled={heroPool.length === 0}
              onClick={() => {
                heroPool.slice(0, 12).forEach((s) => addToQueue(s));
                showToast(isId ? 'Ditambahkan ke antrean.' : 'Added to queue.');
              }}
              title={isId ? 'Putar nanti' : 'Add to queue'}
            >
              <IconQueue size={17} />
            </button>
            <button
              type="button"
              className="btn-circle-glass"
              onClick={async () => {
                if (heroPool.length === 0) return;
                await window.auva.createPlaylist(`Lagu ${partOfDayId} ini`, heroPool.slice(0, 20));
                await refreshLibrary();
                showToast(isId ? 'Disimpan sebagai playlist.' : 'Saved as playlist.');
              }}
              title={isId ? 'Simpan sebagai playlist' : 'Save as playlist'}
            >
              <IconPlus size={18} />
            </button>
          </div>
        </div>

        {/* Right Floating Translucent Liquid Glass Widgets with 3-cover fan */}
        <div className="home-widgets-col">
          {!hideRecapWidget && (
            <div className="glass-widget-card liquid-glass" role="button" tabIndex={0} onClick={() => setActiveTab('recap')}>
              <div className="widget-cover-fan">
                {fanCoversA.length > 0 ? (
                  fanCoversA.map((u, i) => <img key={i} src={u} alt="" />)
                ) : (
                  <div style={{ width: 56, height: 56, borderRadius: 12, background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <IconNote size={22} />
                  </div>
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12, color: 'rgba(239,241,245,0.72)' }}>{isId ? 'Kilas balik' : 'Recap'}</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>
                  {now.getFullYear()}
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(239,241,245,0.74)' }}>
                  {totalListenedMin} {isId ? 'menit didengar' : 'min listened'}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setHideRecapWidget(true);
                }}
                aria-label="Close widget"
              >
                <IconClose size={14} />
              </button>
            </div>
          )}

          {unfinishedSong && (
            <div
              className="glass-widget-card liquid-glass"
              role="button"
              tabIndex={0}
              onClick={() => playSong(unfinishedSong, queue.length > 0 ? queue : heroPool)}
            >
              <div className="widget-cover-fan">
                {fanCoversB.length > 0 ? (
                  fanCoversB.map((u, i) => <img key={i} src={u} alt="" />)
                ) : (
                  <div style={{ width: 56, height: 56, borderRadius: 12, background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <IconNote size={22} />
                  </div>
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12, color: 'rgba(239,241,245,0.72)' }}>{isId ? 'Belum selesai' : 'Unfinished'}</div>
                <div style={{ fontWeight: 800, fontSize: 15.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {unfinishedSong.title}
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(239,241,245,0.74)' }}>
                  {queue.length > 1
                    ? `${isId ? 'Lagu' : 'Track'} ${Math.max(1, queueIndex + 1)} ${isId ? 'dari' : 'of'} ${queue.length}`
                    : unfinishedSong.artistNames}
                </div>
              </div>
              <span className="spine-play-btn" style={{ width: 42, height: 42 }}>
                <IconPlay size={16} />
              </span>
            </div>
          )}
        </div>
      </section>

      {/* HORIZONTAL SHELF TABS + SEMUA RAK (ref_01_beranda.png) */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="shelf-tabs-row">
          <div className="shelf-tabs-scroll" role="tablist">
            {shelfTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeShelf?.key === tab.key}
                className={`shelf-tab-heading${activeShelf?.key === tab.key ? ' active' : ''}`}
                onClick={() => {
                  setActiveShelfKey(tab.key);
                  setExpandedCardIdx(Math.min(2, Math.max(0, tab.cards.length - 1)));
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button type="button" className="btn-secondary" onClick={() => setActiveTab('releases')}>
              {isId ? 'Rilis baru' : 'New releases'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setActiveTab('charts')}>
              {isId ? 'Tangga lagu' : 'Charts'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setActiveTab('shelves')}>
              {isId ? 'Semua rak' : 'All shelves'}
            </button>
          </div>
        </div>

        {/* SIGNATURE ACCORDION VERTICAL-SPINE CAROUSEL (NO SCROLLBAR!) */}
        {homeLoading && activeCards.length === 0 ? (
          <div className="spine-carousel">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className={`spine-card${i === 2 ? ' expanded' : ''}`}>
                <div className="skeleton-line" style={{ height: '100%', borderRadius: 0 }} />
              </div>
            ))}
          </div>
        ) : activeCards.length > 0 ? (
          <div className="spine-carousel">
            {activeCards.map((card, idx) => {
              const isExpanded = idx === safeExpandedIdx;
              return (
                <div
                  key={card.id}
                  className={`spine-card${isExpanded ? ' expanded' : ''}`}
                  style={card.accentBg && !card.thumbnailUrl ? { background: card.accentBg } : undefined}
                  onMouseEnter={() => setExpandedCardIdx(idx)}
                  onClick={() => {
                    if (isExpanded) card.onPlay();
                    else setExpandedCardIdx(idx);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (isExpanded) card.onPlay();
                      else setExpandedCardIdx(idx);
                    }
                  }}
                >
                  {card.collageUrls && card.collageUrls.length >= 4 ? (
                    isExpanded ? (
                      <div className="spine-collage-2x2">
                        {card.collageUrls.slice(0, 4).map((u, ci) => <img key={ci} src={u} alt="" loading="lazy" />)}
                      </div>
                    ) : (
                      <div className="spine-split-2">
                        <img src={card.collageUrls[0]} alt="" loading="lazy" />
                        <img src={card.collageUrls[2]} alt="" loading="lazy" />
                      </div>
                    )
                  ) : card.thumbnailUrl ? (
                    <img className="spine-card-bg" src={card.thumbnailUrl} alt="" loading="lazy" />
                  ) : null}

                  <div className="spine-scrim" />

                  {isExpanded ? (
                    <div className="spine-expanded-meta">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 800, color: '#ffffff', lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {card.title}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.78)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                          {card.subtitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="spine-play-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          card.onPlay();
                        }}
                        aria-label={`Putar ${card.title}`}
                      >
                        <IconPlay size={17} />
                      </button>
                    </div>
                  ) : (
                    <span className="spine-vertical-label">{card.title}</span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="state-box">
            <p className="state-body">{isId ? 'Halaman gagal dimuat.' : 'Failed to load feed.'}</p>
            <button type="button" className="btn-primary" onClick={refreshHome}>
              {isId ? 'Coba lagi' : 'Try again'}
            </button>
          </div>
        )}
      </section>

      {/* BELOW-THE-FOLD: QUICK PICKS & FEED SHELVES */}
      {quickSongs.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Pilihan cepat untukmu' : 'Quick picks'}</h2>
            <button type="button" className="btn-secondary" onClick={() => playSong(quickSongs[0], quickSongs)}>
              <IconPlay size={13} /> {isId ? 'Putar semua' : 'Play all'}
            </button>
          </div>
          <div className="quick-picks-grid">
            {quickSongs.slice(0, 8).map((s) => (
              <TrackRow key={s.id} song={s} />
            ))}
          </div>
        </section>
      )}

      {loadingCol && (
        <div className="state-box" style={{ padding: 18 }}>
          <p className="state-body">{isId ? 'Membuka daftar lagu...' : 'Opening collection...'}</p>
        </div>
      )}

      {/* ATUR RAK / SEMUA RAK MODAL */}
      {showAllShelvesModal && (
        <div className="modal-backdrop" onClick={() => setShowAllShelvesModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Atur rak">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-title">{isId ? 'Atur rak Beranda' : 'Customize Home Shelves'}</h3>
              <button type="button" className="icon-btn" onClick={() => setShowAllShelvesModal(false)}><IconClose size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {shelfOrder.map((key, idx) => {
                const label = SHELF_META[key]?.[isId ? 'id' : 'en'] || key;
                const hidden = hiddenShelves.has(key);
                return (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 14, background: 'rgba(255,255,255,0.06)' }}>
                    <span style={{ fontWeight: 600, opacity: hidden ? 0.45 : 1 }}>{label}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button type="button" className="icon-btn" disabled={idx === 0} onClick={() => moveShelfOrder(key, -1)}><IconArrowUp size={15} /></button>
                      <button type="button" className="icon-btn" disabled={idx === shelfOrder.length - 1} onClick={() => moveShelfOrder(key, 1)}><IconArrowDown size={15} /></button>
                      <button type="button" className={`toggle-switch${!hidden ? ' on' : ''}`} onClick={() => toggleHideShelf(key)}>
                        <span className="toggle-thumb" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
