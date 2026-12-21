import React, { useState } from 'react';
import type { ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconFlame, IconFolder, IconNote, IconPlay, IconRefresh, IconSearch } from '../components/Icons';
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

export function HomeView() {
  const {
    settings,
    copy,
    ytAccount,
    homeFeed,
    homeLoading,
    refreshHome,
    stats,
    localSongs,
    likedSongs,
    currentSong,
    playSong,
    setActiveTab,
    setPendingSearchQuery,
    showToast,
  } = useApp();

  const [collectionView, setCollectionView] = useState<{
    title: string;
    subtitle: string;
    thumbnailUrl: string | null;
    songs: Song[];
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

  const openCollection = async (item: ShelfItem) => {
    if (item.kind === 'song') {
      await playSong(shelfToSong(item));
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
      showToast(settings.language === 'id' ? 'Gagal membuka daftar lagu.' : 'Failed to open collection.');
    } finally {
      setLoadingCol(false);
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

  const quickSection = homeFeed?.sections.find((s) => s.kind === 'quick_picks') ?? homeFeed?.sections[0];
  const quickSongs = quickSection ? quickSection.items.filter((i) => i.kind === 'song').map(shelfToSong) : [];
  const otherSections = (homeFeed?.sections ?? []).filter((s) => s !== quickSection);
  const spotlightSong = currentSong ?? quickSongs[0] ?? likedSongs[0] ?? localSongs[0] ?? null;
  const recentSongs = (stats?.recentHistory ?? []).reduce<Song[]>((acc, ev) => {
    if (!acc.some((s) => s.id === ev.song.id)) acc.push(ev.song);
    return acc;
  }, []).slice(0, 8);

  return (
    <div className="stage-inner">
      {/* Header with Greeting + Real Streak */}
      <div className="page-header">
        <div>
          <h1 className="display-title">{greeting}</h1>
          <p className="page-subtitle">{copy.home.subtitle}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {stats && stats.currentStreakDays > 0 && (
            <button type="button" className="streak-chip" onClick={() => setActiveTab('you')}>
              <IconFlame size={15} />
              <span>
                {stats.currentStreakDays} {copy.home.streakDays}
              </span>
            </button>
          )}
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

      {/* Loading state (R-27) */}
      {(homeLoading || loadingCol) && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{copy.home.loading}</div>
          <div className="skeleton-line" style={{ width: '48%' }} />
          <div className="skeleton-line" style={{ width: '76%' }} />
          <div className="skeleton-line" style={{ width: '62%' }} />
        </div>
      )}

      {/* Spotlight + Recent Asymmetric Hero Row (RHYTHM 2) */}
      {!homeLoading && spotlightSong && (
        <section className="hero-spotlight" aria-label="Spotlight">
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
                {currentSong ? (settings.language === 'id' ? 'Sedang diputar' : 'Now playing') : copy.home.quickPicks}
              </span>
              <h2 className="spotlight-title">{spotlightSong.title}</h2>
              <p className="spotlight-sub">{spotlightSong.artistNames}</p>
              <div className="spotlight-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => playSong(spotlightSong, quickSongs.length > 0 ? quickSongs : [spotlightSong])}
                >
                  <IconPlay size={15} /> {settings.language === 'id' ? 'Putar' : 'Play'}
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
                  <TrackRow key={s.id} song={s} queueContext={recentSongs} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Quick Picks 2-Column Track Grid */}
      {quickSongs.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">{quickSection?.title || copy.home.quickPicks}</h2>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => playSong(quickSongs[0], quickSongs)}
            >
              <IconPlay size={14} /> {copy.home.playAll}
            </button>
          </div>
          <div className="quick-picks-grid">
            {quickSongs.slice(0, 12).map((song) => (
              <TrackRow key={song.id} song={song} queueContext={quickSongs} />
            ))}
          </div>
        </section>
      )}

      {/* Charts & Carousel Shelves */}
      {otherSections.map((sec) => (
        <section key={sec.id}>
          <div className="section-header">
            <h2 className="section-title">{sec.title}</h2>
          </div>
          {sec.kind === 'charts' ? (
            <div className="quick-picks-grid">
              {sec.items.slice(0, 10).map((it) => {
                const s = shelfToSong(it);
                return <TrackRow key={it.id} song={s} queueContext={sec.items.map(shelfToSong)} />;
              })}
            </div>
          ) : (
            <div className="shelf-scroll">
              {sec.items.map((it) => (
                <button
                  key={`${sec.id}_${it.id}`}
                  type="button"
                  className="media-card"
                  onClick={() => openCollection(it)}
                >
                  {it.thumbnailUrl ? (
                    <img className="media-card-art" src={it.thumbnailUrl} alt="" loading="lazy" />
                  ) : (
                    <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <IconNote size={28} />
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

      {/* Moods & Genres */}
      {homeFeed && homeFeed.moods.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">{copy.home.moods}</h2>
          </div>
          <div className="mood-strip">
            {homeFeed.moods.map((m) => (
              <button
                key={m.title}
                type="button"
                className="mood-chip"
                onClick={() => {
                  setPendingSearchQuery(m.title);
                  setActiveTab('search');
                }}
              >
                {m.title}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Empty fallback if offline & no local songs yet (R-27) */}
      {!homeLoading && quickSongs.length === 0 && otherSections.length === 0 && localSongs.length === 0 && likedSongs.length === 0 && (
        <div className="state-box">
          <h2 className="state-title">{copy.home.emptyTitle}</h2>
          <p className="state-body">{copy.home.emptyBody}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn-primary" onClick={() => setActiveTab('search')}>
              <IconSearch size={15} /> {copy.home.ctaSearch}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setActiveTab('library')}>
              <IconFolder size={15} /> {copy.home.ctaLocal}
            </button>
          </div>
        </div>
      )}

      {/* Offline local library showcase */}
      {!homeLoading && quickSongs.length === 0 && localSongs.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">{copy.library.tabLocal}</h2>
          </div>
          <div className="quick-picks-grid">
            {localSongs.slice(0, 12).map((s) => (
              <TrackRow key={s.id} song={s} queueContext={localSongs} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
