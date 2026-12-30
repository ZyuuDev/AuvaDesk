import React, { useMemo, useState } from 'react';
import type { MoodMixPreset, ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconArrowDown,
  IconArrowUp,
  IconClose,
  IconFlame,
  IconFolder,
  IconNote,
  IconPin,
  IconPlay,
  IconRadio,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconWave,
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
  'spotlight',
  'stations',
  'time_of_day',
  'mood_mixes',
  'most_played',
  'pinned',
  'moods',
  'quick_picks',
  'charts',
  'local',
];

const SHELF_LABELS: Record<string, { id: string; en: string }> = {
  spotlight: { id: 'Sorotan & Baru Didengar', en: 'Spotlight & Recently Played' },
  stations: { id: 'Stasiun Instan (Akrab / Campur / Baru)', en: 'Instant Stations (Familiar / Mix / Fresh)' },
  time_of_day: { id: 'Lagu Jam Segini', en: 'Songs For This Hour' },
  mood_mixes: { id: 'Racik Suasana Instan', en: 'Instant Mood Mixes' },
  most_played: { id: 'Paling Sering Diputar', en: 'Most Played' },
  pinned: { id: 'Playlist Disematkan', en: 'Pinned Playlists' },
  moods: { id: 'Suasana & Aliran', en: 'Moods & Genres' },
  quick_picks: { id: 'Pilihan Cepat', en: 'Quick Picks' },
  charts: { id: 'Tangga Lagu & Album', en: 'Charts & Albums' },
  local: { id: 'Musik Lokal', en: 'Local Music' },
};

const MOOD_MIXES: Array<{
  id: MoodMixPreset;
  titleId: string;
  titleEn: string;
  subId: string;
  subEn: string;
  tone: string;
}> = [
  { id: 'sad', titleId: 'Galau & Sedih', titleEn: 'Melancholy', subId: 'Ballad lembut, bebas DJ/remix', subEn: 'Soft ballads, zero remix clash', tone: '#3b6ea5' },
  { id: 'calm', titleId: 'Santai & Akustik', titleEn: 'Calm Acoustic', subId: 'Gitar akustik, indie & senja', subEn: 'Acoustic, folk & mellow indie', tone: '#55966a' },
  { id: 'focus', titleId: 'Fokus & Lo-fi', titleEn: 'Deep Focus', subId: 'Instrumental tenang & lo-fi', subEn: 'Steady lo-fi & soft piano', tone: '#7a63a8' },
  { id: 'night', titleId: 'Tengah Malam', titleEn: 'Late Night', subId: 'R&B hangat & ritme pelan', subEn: 'Warm R&B & slow midnight groove', tone: '#b07d56' },
  { id: 'energetic', titleId: 'Semangat', titleEn: 'Upbeat Pop', subId: 'Pop cerah & tempo naik', subEn: 'Bright pop & lively rhythm', tone: '#d97736' },
  { id: 'nostalgia', titleId: 'Nostalgia 2000an', titleEn: '2000s Classics', subId: 'Band & pop klasik pilihan', subEn: 'Classic 2000s bands & hits', tone: '#c49a3d' },
];

export function HomeView() {
  const {
    settings,
    updateSettings,
    copy,
    ytAccount,
    homeFeed,
    homeLoading,
    refreshHome,
    stats,
    localSongs,
    likedSongs,
    playlists,
    currentSong,
    playSong,
    playSongWithRadio,
    playMoodMix,
    setActiveTab,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const [collectionView, setCollectionView] = useState<{
    title: string;
    subtitle: string;
    thumbnailUrl: string | null;
    songs: Song[];
    playlists?: ShelfItem[];
  } | null>(null);
  const [loadingCol, setLoadingCol] = useState(false);

  const hour = new Date().getHours();
  const baseGreeting =
    hour < 11
      ? copy.home.greetingMorning
      : hour < 15
        ? copy.home.greetingAfternoon
        : hour < 19
          ? copy.home.greetingEvening
          : copy.home.greetingNight;
  const userFirstName = (ytAccount.name || settings.profileName || '').trim().split(/\s+/)[0];
  const greeting = userFirstName ? `${baseGreeting}, ${userFirstName}` : baseGreeting;

  const shelfOrder = settings.homeShelfOrder?.length ? settings.homeShelfOrder : DEFAULT_SHELF_ORDER;
  const hiddenShelves = new Set(settings.hiddenHomeShelves ?? []);

  const moveShelf = (id: string, dir: -1 | 1) => {
    const idx = shelfOrder.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= shelfOrder.length) return;
    const next = [...shelfOrder];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    updateSettings({ homeShelfOrder: next });
  };

  const toggleShelf = (id: string) => {
    const arr = settings.hiddenHomeShelves ?? [];
    const next = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
    updateSettings({ hiddenHomeShelves: next });
  };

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
    } catch {
      showToast(isId ? 'Gagal membuka daftar lagu.' : 'Failed to open collection.');
    } finally {
      setLoadingCol(false);
    }
  };

  const openMoodChip = async (m: { title: string; browseId: string; params: string }) => {
    setLoadingCol(true);
    try {
      const col = await window.auva.getMoodCollection(m.browseId, m.params);
      setCollectionView({
        title: col.title || m.title,
        subtitle: col.subtitle || (isId ? 'Suasana & Aliran YouTube Music' : 'YouTube Music Mood & Genre'),
        thumbnailUrl: col.thumbnailUrl,
        songs: col.songs,
        playlists: col.playlists,
      });
    } catch {
      showToast(isId ? 'Gagal membuka suasana ini.' : 'Failed to load this mood.');
    } finally {
      setLoadingCol(false);
    }
  };

  const quickSection = homeFeed?.sections.find((s) => s.kind === 'quick_picks') ?? homeFeed?.sections[0];
  const quickSongs = quickSection ? quickSection.items.filter((i) => i.kind === 'song').map(shelfToSong) : [];
  const otherSections = (homeFeed?.sections ?? []).filter((s) => s !== quickSection);
  const spotlightSong = currentSong ?? quickSongs[0] ?? likedSongs[0] ?? localSongs[0] ?? null;
  const recentSongs = (stats?.recentHistory ?? []).reduce<Song[]>((acc, ev) => {
    if (!acc.some((s) => s.id === ev.song.id)) acc.push(ev.song);
    return acc;
  }, []).slice(0, 8);

  const pinnedPlaylists = playlists.filter((p) => p.pinned);

  // Songs historically played within +/- 3 hours of current clock hour
  const hourSongs = useMemo(() => {
    if (!stats?.recentHistory?.length) return [];
    const matched: Song[] = [];
    for (const ev of stats.recentHistory) {
      const h = new Date(ev.startedAt).getHours();
      const diff = Math.min(Math.abs(h - hour), 24 - Math.abs(h - hour));
      if (diff <= 3 && !matched.some((s) => s.id === ev.song.id)) {
        matched.push(ev.song);
      }
      if (matched.length >= 6) break;
    }
    return matched;
  }, [stats?.recentHistory, hour]);

  const startStation = async (mode: 'familiar' | 'mix' | 'fresh') => {
    if (mode === 'familiar') {
      const pool = stats?.topSongs.map((t) => t.song) || [];
      const merged = [...pool, ...likedSongs].filter((s, i, a) => a.findIndex((x) => x.id === s.id) === i);
      if (merged[0]) {
        await playSong(merged[0], merged);
        showToast(isId ? 'Memutar Stasiun Akrab (favorit kamu).' : 'Playing Familiar Station.');
      } else {
        await playMoodMix('nostalgia');
      }
    } else if (mode === 'mix') {
      const combined = [...likedSongs.slice(0, 6), ...quickSongs.slice(0, 8)].filter(
        (s, i, a) => a.findIndex((x) => x.id === s.id) === i
      );
      if (combined[0]) {
        await playSong(combined[0], combined);
        showToast(isId ? 'Memutar Stasiun Campur (akrab + penemuan).' : 'Playing Blend Station.');
      } else {
        await playMoodMix('calm');
      }
    } else {
      const likedIds = new Set(likedSongs.map((s) => s.id));
      const fresh = quickSongs.filter((s) => !likedIds.has(s.id));
      if (fresh[0]) {
        await playSongWithRadio(fresh[0]);
        showToast(isId ? 'Memutar Stasiun Baru (kenalan baru).' : 'Playing Discovery Station.');
      } else {
        await playMoodMix('energetic');
      }
    }
  };

  if (collectionView) {
    return (
      <div className="stage-inner">
        <div>
          <button type="button" className="btn-ghost" onClick={() => setCollectionView(null)}>
            &larr; {copy.nav.home}
          </button>
        </div>
        <div className="spotlight-card">
          {collectionView.thumbnailUrl ? (
            <img className="spotlight-art" src={collectionView.thumbnailUrl} alt="" />
          ) : (
            <div className="spotlight-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconNote size={34} />
            </div>
          )}
          <div className="spotlight-meta">
            <h1 className="display-title">{collectionView.title}</h1>
            {collectionView.subtitle && <p className="spotlight-sub">{collectionView.subtitle}</p>}
            <div className="spotlight-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={collectionView.songs.length === 0}
                onClick={() => collectionView.songs[0] && playSong(collectionView.songs[0], collectionView.songs)}
              >
                <IconPlay size={15} /> {copy.home.playAll} ({collectionView.songs.length})
              </button>
            </div>
          </div>
        </div>

        {collectionView.playlists && collectionView.playlists.length > 0 && (
          <section>
            <div className="section-header">
              <h2 className="section-title">{isId ? 'Playlist Pilihan' : 'Featured Playlists'}</h2>
            </div>
            <div className="shelf-scroll">
              {collectionView.playlists.map((pl) => (
                <button key={pl.id} type="button" className="media-card" onClick={() => openCollection(pl)}>
                  {pl.thumbnailUrl ? (
                    <img className="media-card-art" src={pl.thumbnailUrl} alt="" loading="lazy" />
                  ) : (
                    <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <IconNote size={26} />
                    </div>
                  )}
                  <div className="media-card-title">{pl.title}</div>
                  <div className="media-card-sub">{pl.subtitle}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        {collectionView.songs.length === 0 ? (
          <div className="state-box">
            <p className="state-body">{copy.search.noResults}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {collectionView.songs.map((s) => (
              <TrackRow key={s.id} song={s} queueContext={collectionView.songs} />
            ))}
          </div>
        )}
      </div>
    );
  }

  const renderShelf = (shelfId: string) => {
    if (hiddenShelves.has(shelfId)) return null;

    if (shelfId === 'spotlight' && !homeLoading && spotlightSong) {
      return (
        <section key="spotlight" className="hero-spotlight" aria-label="Spotlight">
          <div className="spotlight-card">
            {spotlightSong.thumbnailUrl ? (
              <img className="spotlight-art" src={spotlightSong.thumbnailUrl} alt="" />
            ) : (
              <div className="spotlight-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <IconNote size={36} />
              </div>
            )}
            <div className="spotlight-meta">
              <span className="spotlight-kicker">
                {currentSong ? (isId ? 'Sedang diputar' : 'Now playing') : copy.home.quickPicks}
              </span>
              <h2 className="spotlight-title">{spotlightSong.title}</h2>
              <p className="spotlight-sub">{spotlightSong.artistNames}</p>
              <div className="spotlight-actions">
                <button type="button" className="btn-primary" onClick={() => playSongWithRadio(spotlightSong)}>
                  <IconRadio size={15} /> {isId ? 'Putar + Radio Pintar' : 'Play + Smart Radio'}
                </button>
                <button type="button" className="btn-secondary" onClick={() => setActiveTab('eq')}>
                  {copy.nav.eq}
                </button>
              </div>
            </div>
          </div>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong className="section-title" style={{ fontSize: 16 }}>{copy.home.recentlyPlayed}</strong>
              <button type="button" className="btn-ghost" onClick={() => setActiveTab('you')}>
                {copy.nav.you}
              </button>
            </div>
            {recentSongs.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>{copy.you.emptyStats}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {recentSongs.slice(0, 3).map((s) => (
                  <TrackRow key={s.id} song={s} />
                ))}
              </div>
            )}
          </div>
        </section>
      );
    }

    if (shelfId === 'stations') {
      return (
        <section key="stations">
          <div className="section-header">
            <h2 className="section-title">{isId ? 'Stasiun Instan' : 'Instant Stations'}</h2>
          </div>
          <div className="mood-mix-grid">
            <button type="button" className="mood-mix-card" style={{ '--mix-tone': '#d97736' } as React.CSSProperties} onClick={() => startStation('familiar')}>
              <div className="mood-mix-head"><IconRadio size={16} /><span>{isId ? 'Stasiun Akrab' : 'Familiar Station'}</span></div>
              <div className="mood-mix-sub">{isId ? 'Lagu paling sering kamu putar & disukai.' : 'Your most-played & favorite tracks.'}</div>
            </button>
            <button type="button" className="mood-mix-card" style={{ '--mix-tone': '#55966a' } as React.CSSProperties} onClick={() => startStation('mix')}>
              <div className="mood-mix-head"><IconWave size={16} /><span>{isId ? 'Stasiun Campur' : 'Mix Station'}</span></div>
              <div className="mood-mix-sub">{isId ? 'Perpaduan lagu akrab dan rekomendasi baru.' : 'Blend of favorites and fresh picks.'}</div>
            </button>
            <button type="button" className="mood-mix-card" style={{ '--mix-tone': '#318bad' } as React.CSSProperties} onClick={() => startStation('fresh')}>
              <div className="mood-mix-head"><IconPlay size={16} /><span>{isId ? 'Stasiun Baru (Kenalan Baru)' : 'Discovery Station'}</span></div>
              <div className="mood-mix-sub">{isId ? 'Jelajahi lagu baru di luar daftar disukai.' : 'Explore fresh tracks outside your library.'}</div>
            </button>
          </div>
        </section>
      );
    }

    if (shelfId === 'time_of_day' && hourSongs.length > 0) {
      return (
        <section key="time_of_day">
          <div className="section-header">
            <h2 className="section-title">
              {isId ? `Lagu Jam Segini (${String(hour).padStart(2, '0')}:00)` : `For This Hour (${String(hour).padStart(2, '0')}:00)`}
            </h2>
          </div>
          <div className="quick-picks-grid">
            {hourSongs.map((s) => (
              <TrackRow key={s.id} song={s} queueContext={hourSongs} />
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'mood_mixes') {
      return (
        <section key="mood_mixes">
          <div className="section-header">
            <div>
              <h2 className="section-title">{isId ? 'Racik Suasana Instan' : 'Instant Mood Mixes'}</h2>
              <p className="page-subtitle" style={{ marginTop: 2 }}>
                {isId
                  ? 'Menjaga ritme & mood tetap konsisten, lagu sedih tetap nyambung tenang tanpa nyasar ke DJ/remix.'
                  : 'Keeps tempo & mood consistent without jarring remix or genre clashes.'}
              </p>
            </div>
          </div>
          <div className="mood-mix-grid">
            {MOOD_MIXES.map((m) => (
              <button
                key={m.id}
                type="button"
                className="mood-mix-card"
                style={{ '--mix-tone': m.tone } as React.CSSProperties}
                onClick={() => playMoodMix(m.id)}
              >
                <div className="mood-mix-head">
                  <IconWave size={16} />
                  <span>{isId ? m.titleId : m.titleEn}</span>
                </div>
                <div className="mood-mix-sub">{isId ? m.subId : m.subEn}</div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'most_played' && stats && stats.topSongs.length > 0) {
      return (
        <section key="most_played">
          <div className="section-header">
            <h2 className="section-title">{isId ? 'Paling Sering Diputar' : 'Most Played'}</h2>
            <button type="button" className="btn-ghost" onClick={() => playSong(stats.topSongs[0].song, stats.topSongs.map((t) => t.song))}>
              <IconPlay size={14} /> {copy.home.playAll}
            </button>
          </div>
          <div className="quick-picks-grid">
            {stats.topSongs.slice(0, 6).map(({ song, plays }) => (
              <TrackRow
                key={song.id}
                song={song}
                queueContext={stats.topSongs.map((t) => t.song)}
                trailingExtra={<span className="tanya-meta-chip">{plays}x</span>}
              />
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'pinned' && pinnedPlaylists.length > 0) {
      return (
        <section key="pinned">
          <div className="section-header">
            <h2 className="section-title">{isId ? 'Disematkan' : 'Pinned Playlists'}</h2>
          </div>
          <div className="shelf-scroll">
            {pinnedPlaylists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                className="media-card"
                onClick={async () => {
                  const songs = await window.auva.getPlaylistSongs(pl.id);
                  if (songs[0]) playSong(songs[0], songs);
                  else setActiveTab('library');
                }}
              >
                {pl.thumbnailUrl ? (
                  <img className="media-card-art" src={pl.thumbnailUrl} alt="" />
                ) : (
                  <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <IconPin size={26} filled />
                  </div>
                )}
                <div className="media-card-title">{pl.title}</div>
                <div className="media-card-sub">{pl.songCount} {copy.library.songsUnit}</div>
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'moods' && homeFeed && homeFeed.moods.length > 0) {
      return (
        <section key="moods">
          <div className="section-header">
            <h2 className="section-title">{copy.home.moods}</h2>
          </div>
          <div className="mood-strip">
            {homeFeed.moods.map((m) => (
              <button key={`${m.browseId}_${m.params}_${m.title}`} type="button" className="mood-chip" onClick={() => openMoodChip(m)}>
                {m.title}
              </button>
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'quick_picks' && quickSongs.length > 0) {
      return (
        <section key="quick_picks">
          <div className="section-header">
            <h2 className="section-title">{quickSection?.title || copy.home.quickPicks}</h2>
            <button type="button" className="btn-ghost" onClick={() => playSong(quickSongs[0], quickSongs)}>
              <IconPlay size={14} /> {copy.home.playAll}
            </button>
          </div>
          <div className="quick-picks-grid">
            {quickSongs.slice(0, 12).map((song) => (
              <TrackRow key={song.id} song={song} />
            ))}
          </div>
        </section>
      );
    }

    if (shelfId === 'charts' && otherSections.length > 0) {
      return (
        <React.Fragment key="charts">
          {otherSections.map((sec) => (
            <section key={sec.id}>
              <div className="section-header">
                <h2 className="section-title">{sec.title}</h2>
              </div>
              {sec.kind === 'charts' ? (
                <div className="quick-picks-grid">
                  {sec.items.slice(0, 10).map((it) => (
                    <TrackRow key={it.id} song={shelfToSong(it)} />
                  ))}
                </div>
              ) : (
                <div className="shelf-scroll">
                  {sec.items.map((it) => (
                    <button key={`${sec.id}_${it.id}`} type="button" className="media-card" onClick={() => openCollection(it)}>
                      {it.thumbnailUrl ? (
                        <img className="media-card-art" src={it.thumbnailUrl} alt="" loading="lazy" />
                      ) : (
                        <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconNote size={26} />
                        </div>
                      )}
                      <div className="media-card-title">{it.title}</div>
                      <div className="media-card-sub">{it.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ))}
        </React.Fragment>
      );
    }

    if (shelfId === 'local' && localSongs.length > 0) {
      return (
        <section key="local">
          <div className="section-header">
            <h2 className="section-title">{copy.library.tabLocal} ({localSongs.length})</h2>
            <button type="button" className="btn-ghost" onClick={() => setActiveTab('library')}>
              {copy.nav.library}
            </button>
          </div>
          <div className="quick-picks-grid">
            {localSongs.slice(0, 6).map((s) => (
              <TrackRow key={s.id} song={s} queueContext={localSongs} />
            ))}
          </div>
        </section>
      );
    }

    return null;
  };

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{greeting}</h1>
          <p className="page-subtitle">{copy.home.subtitle}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {stats && stats.currentStreakDays > 0 && (
            <button type="button" className="streak-chip" onClick={() => setActiveTab('you')}>
              <IconFlame size={15} />
              <span>
                {stats.currentStreakDays} {copy.home.streakDays}
              </span>
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={() => setCustomizeOpen(true)}>
            <IconSettings size={14} /> {isId ? 'Atur Rak' : 'Customize'}
          </button>
          <button type="button" className="btn-secondary" onClick={refreshHome} disabled={homeLoading}>
            <IconRefresh size={14} /> {copy.home.refresh}
          </button>
        </div>
      </div>

      {homeFeed?.offlineFallback && (
        <div className="banner-warn">
          <span>{copy.home.offlineBanner}</span>
          <button type="button" className="btn-secondary" style={{ minHeight: 30 }} onClick={refreshHome}>
            {copy.player.retry}
          </button>
        </div>
      )}

      {(homeLoading || loadingCol) && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{copy.home.loading}</div>
          <div className="skeleton-line" style={{ width: '48%' }} />
          <div className="skeleton-line" style={{ width: '76%' }} />
          <div className="skeleton-line" style={{ width: '62%' }} />
        </div>
      )}

      {shelfOrder.map((id) => renderShelf(id))}

      {!homeLoading && (!homeFeed || homeFeed.sections.length === 0) && localSongs.length === 0 && likedSongs.length === 0 && (
        <div className="state-box">
          <h2 className="state-title">{copy.home.emptyTitle}</h2>
          <p className="state-body">{copy.home.emptyBody}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button type="button" className="btn-primary" onClick={() => setActiveTab('search')}>
              <IconSearch size={15} /> {copy.home.ctaSearch}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setActiveTab('library')}>
              <IconFolder size={15} /> {copy.home.ctaLocal}
            </button>
          </div>
        </div>
      )}

      {/* Atur Rak Beranda Modal */}
      {customizeOpen && (
        <div className="modal-backdrop" onClick={() => setCustomizeOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={isId ? 'Atur Rak Beranda' : 'Customize Home Shelves'}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="section-title">{isId ? 'Atur Rak Beranda' : 'Customize Home Shelves'}</h3>
              <button type="button" className="icon-btn" onClick={() => setCustomizeOpen(false)} aria-label="Close">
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
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-recessed)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <input type="checkbox" checked={!hidden} onChange={() => toggleShelf(id)} />
                      <span style={{ opacity: hidden ? 0.5 : 1 }}>{isId ? lbl.id : lbl.en}</span>
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} disabled={idx === 0} onClick={() => moveShelf(id, -1)}>
                        <IconArrowUp size={14} />
                      </button>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} disabled={idx === shelfOrder.length - 1} onClick={() => moveShelf(id, 1)}>
                        <IconArrowDown size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn-secondary" onClick={() => updateSettings({ homeShelfOrder: DEFAULT_SHELF_ORDER, hiddenHomeShelves: [] })}>
                {isId ? 'Reset Urutan' : 'Reset Order'}
              </button>
              <button type="button" className="btn-primary" onClick={() => setCustomizeOpen(false)}>
                {isId ? 'Selesai' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
