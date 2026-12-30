import React, { useEffect, useMemo, useState } from 'react';
import type { MoodMixPreset, ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconArrowDown,
  IconArrowUp,
  IconBack,
  IconCheck,
  IconHeart,
  IconNote,
  IconPlay,
  IconSearch,
  IconShuffle,
  IconTrash,
} from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

function shelfItemToSong(item: ShelfItem): Song {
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

const SHELF_LABELS: Record<string, { id: string; en: string }> = {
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

/* ============================================================================
   1. SEMUA RAK (m0$r / Rak) - Complete customizable shelf directory
   ============================================================================ */
export function AllShelvesView() {
  const {
    settings,
    updateSettings,
    homeFeed,
    stats,
    playlists,
    likedSongs,
    goBack,
    setActiveTab,
    playSong,
    playSongWithRadio,
    playMoodMix,
    openPlaylist,
    openAlbum,
    openCollectionGrid,
  } = useApp();

  const isId = settings.language === 'id';
  const [editingOrder, setEditingOrder] = useState(false);

  const shelfOrder = settings.homeShelfOrder?.length ? settings.homeShelfOrder : DEFAULT_SHELF_ORDER;
  const hiddenShelves = new Set(settings.hiddenHomeShelves ?? []);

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

  const stations: Array<{ id: string; title: string; sub: string; mood: MoodMixPreset }> = [
    { id: 'akrab', title: isId ? 'Stasiun Akrab' : 'Familiar Station', sub: isId ? 'Lagu yang sering kamu putar' : 'Songs you love', mood: 'calm' },
    { id: 'campur', title: isId ? 'Stasiun Campur' : 'Discovery Station', sub: isId ? 'Favorit + lagu baru' : 'Favorites + new finds', mood: 'energetic' },
    { id: 'baru', title: isId ? 'Stasiun Baru' : 'Fresh Station', sub: isId ? 'Temuan segar untukmu' : 'Brand new tracks', mood: 'focus' },
    { id: 'hujan', title: isId ? 'Hujan + Perasaan' : 'Rain + Moods', sub: isId ? 'Ballad lembut & tenang' : 'Soft calm ballads', mood: 'sad' },
    { id: 'malam', title: isId ? 'Tengah Malam' : 'Late Night', sub: isId ? 'R&B hangat & pelan' : 'Warm midnight groove', mood: 'night' },
    { id: 'klasik', title: isId ? 'Hits Sepanjang Masa' : 'All-Time Hits', sub: isId ? 'Pop & band klasik pilihan' : 'Classic hits & bands', mood: 'nostalgia' },
  ];

  const recentSongs = useMemo(() => {
    const seen = new Set<string>();
    const out: Song[] = [];
    for (const h of stats?.recentHistory ?? []) {
      if (!seen.has(h.song.id)) {
        seen.add(h.song.id);
        out.push(h.song);
      }
      if (out.length >= 16) break;
    }
    return out;
  }, [stats]);

  const topSongs = useMemo(() => (stats?.topSongs ?? []).map((x) => x.song), [stats]);

  const stationArtPool = useMemo(() => {
    const urls: string[] = [];
    for (const s of likedSongs) if (s.thumbnailUrl && !urls.includes(s.thumbnailUrl)) urls.push(s.thumbnailUrl);
    for (const s of recentSongs) if (s.thumbnailUrl && !urls.includes(s.thumbnailUrl)) urls.push(s.thumbnailUrl);
    for (const sec of homeFeed?.sections ?? []) {
      for (const it of sec.items) {
        if (it.thumbnailUrl && !urls.includes(it.thumbnailUrl)) urls.push(it.thumbnailUrl);
      }
    }
    return urls;
  }, [likedSongs, recentSongs, homeFeed]);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{isId ? 'Semua rak' : 'All shelves'}</h1>
            <p className="setting-desc" style={{ marginTop: 4 }}>
              {isId ? 'Jelajahi semua rak Beranda, stasiun, rilis baru, dan tangga lagu.' : 'Explore every Home shelf, stations, new releases, and charts.'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={() => setActiveTab('releases')}>
            {isId ? 'Rilis baru' : 'New releases'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setActiveTab('charts')}>
            {isId ? 'Tangga lagu' : 'Charts'}
          </button>
          <button
            type="button"
            className={`btn-secondary${editingOrder ? ' active' : ''}`}
            onClick={() => setEditingOrder((v) => !v)}
          >
            {editingOrder ? (isId ? 'Selesai atur' : 'Done') : (isId ? 'Atur rak' : 'Customize shelves')}
          </button>
        </div>
      </div>

      {editingOrder && (
        <div className="panel-card">
          <h2 className="section-title">{isId ? 'Urutan & visibilitas rak Beranda' : 'Home shelf order & visibility'}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shelfOrder.map((key, idx) => {
              const label = SHELF_LABELS[key]?.[isId ? 'id' : 'en'] || key;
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
      )}

      {/* Stasiun Pribadi */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="section-title">{isId ? 'Stasiun & racikan untukmu' : 'Stations & mixes'}</h2>
        <div className="playlist-grid">
          {stations.map((st, idx) => {
            const cover = stationArtPool[idx % Math.max(1, stationArtPool.length)] || null;
            return (
              <button
                key={st.id}
                type="button"
                className="media-card"
                onClick={() => playMoodMix(st.mood, undefined, false, st.title)}
              >
                {cover ? (
                  <img className="media-card-art" src={cover} alt="" />
                ) : (
                  <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={30} /></div>
                )}
                <div className="media-card-title">{st.title}</div>
                <div className="media-card-sub">{st.sub}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Baru didengar */}
      {recentSongs.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Baru didengar' : 'Recently played'}</h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openCollectionGrid({ title: isId ? 'Baru didengar' : 'Recently played', songs: recentSongs })}
            >
              {isId ? 'Lihat semua' : 'See all'}
            </button>
          </div>
          <div className="shelf-scroll">
            {recentSongs.slice(0, 10).map((s) => (
              <button key={s.id} type="button" className="media-card" onClick={() => playSong(s, recentSongs)}>
                {s.thumbnailUrl ? <img className="media-card-art" src={s.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                <div className="media-card-title">{s.title}</div>
                <div className="media-card-sub">{s.artistNames}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Paling sering */}
      {topSongs.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Paling sering diputar' : 'Most played'}</h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openCollectionGrid({ title: isId ? 'Paling sering diputar' : 'Most played', songs: topSongs })}
            >
              {isId ? 'Lihat semua' : 'See all'}
            </button>
          </div>
          <div className="shelf-scroll">
            {topSongs.slice(0, 10).map((s) => (
              <button key={s.id} type="button" className="media-card" onClick={() => playSong(s, topSongs)}>
                {s.thumbnailUrl ? <img className="media-card-art" src={s.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                <div className="media-card-title">{s.title}</div>
                <div className="media-card-sub">{s.artistNames}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* All Live YouTube Music Feed Sections */}
      {(homeFeed?.sections ?? []).map((sec) => {
        if (!sec.items.length) return null;
        return (
          <section key={sec.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="section-title">{sec.title}</h2>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => openCollectionGrid({ title: sec.title, items: sec.items })}
              >
                {isId ? 'Lihat semua' : 'See all'}
              </button>
            </div>
            <div className="shelf-scroll">
              {sec.items.slice(0, 12).map((it) => (
                <button
                  key={`${sec.id}-${it.id}`}
                  type="button"
                  className="media-card"
                  onClick={() => {
                    if (it.kind === 'song') playSongWithRadio(shelfItemToSong(it));
                    else openAlbum({ title: it.title, artist: it.subtitle, id: it.browseId || it.id, thumbnailUrl: it.thumbnailUrl });
                  }}
                >
                  {it.thumbnailUrl ? (
                    <img className="media-card-art" src={it.thumbnailUrl} alt="" loading="lazy" />
                  ) : (
                    <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={28} /></div>
                  )}
                  <div className="media-card-title">{it.title}</div>
                  <div className="media-card-sub">{it.subtitle}</div>
                </button>
              ))}
            </div>
          </section>
        );
      })}

      {/* Disematkan / Playlist kamu */}
      {playlists.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">{isId ? 'Playlist kamu' : 'Your playlists'}</h2>
          <div className="shelf-scroll">
            {playlists.map((pl) => (
              <button key={pl.id} type="button" className="media-card" onClick={() => openPlaylist(pl.id)}>
                {pl.thumbnailUrl ? <img className="media-card-art" src={pl.thumbnailUrl} alt="" /> : <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={28} /></div>}
                <div className="media-card-title">{pl.title}</div>
                <div className="media-card-sub">{pl.songCount} {isId ? 'lagu' : 'songs'}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================================================================
   2. RILIS BARU (m0$t / Rilis, exact a.em filter tabs!)
   ============================================================================ */
type ReleaseFilter = 'all' | 'album' | 'single' | 'ep' | 'your_artists';

export function ReleasesView() {
  const { settings, stats, homeFeed, goBack, playSongWithRadio, openAlbum } = useApp();
  const isId = settings.language === 'id';
  const [filter, setFilter] = useState<ReleaseFilter>('all');
  const [items, setItems] = useState<ShelfItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const res = await window.auva.getNewReleases();
        let combined: ShelfItem[] = (res ?? []).map((r) => ({
          id: r.id,
          kind: 'album' as const,
          title: r.title,
          subtitle: `${r.artist}${r.year ? ` · ${r.year}` : ''}${r.fromLibraryArtist ? ' · Artis kamu' : ''}`,
          thumbnailUrl: r.thumbnailUrl,
          browseId: r.browseId || r.id,
        }));
        if (combined.length < 6) {
          const fallback = await window.auva.searchMusic(
            isId ? 'rilis baru album indonesia 2026' : 'new album releases 2026'
          );
          combined = [
            ...combined,
            ...(fallback.albums ?? []),
            ...(fallback.songs ?? []).slice(0, 10).map((s) => ({
              id: s.id,
              kind: 'song' as const,
              title: s.title,
              subtitle: `Single · ${s.artistNames}`,
              thumbnailUrl: s.thumbnailUrl,
              durationSec: s.durationSec,
            })),
          ];
        }
        const seen = new Set<string>();
        const deduped = combined.filter((x) => {
          const k = `${x.kind}_${x.id}_${x.title.toLowerCase()}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        if (alive) setItems(deduped);
      } catch {
        const fromFeed = (homeFeed?.sections ?? []).flatMap((s) => s.items).slice(0, 24);
        if (alive) setItems(fromFeed);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [homeFeed, isId]);

  const userArtistTokens = useMemo(() => {
    return new Set(
      (stats?.topArtists ?? [])
        .map((a) => a.artist.toLowerCase().trim())
        .filter((a) => a.length > 1)
    );
  }, [stats]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      const sub = `${it.subtitle} ${it.title}`.toLowerCase();
      if (filter === 'all') return true;
      if (filter === 'album') return it.kind === 'album' || sub.includes('album');
      if (filter === 'single') return it.kind === 'song' || sub.includes('single');
      if (filter === 'ep') return /\bep\b/i.test(sub);
      if (filter === 'your_artists') {
        if (userArtistTokens.size === 0) return true;
        return Array.from(userArtistTokens).some((tok) => sub.includes(tok));
      }
      return true;
    });
  }, [items, filter, userArtistTokens]);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{isId ? 'Rilis baru' : 'New releases'}</h1>
            <p className="setting-desc" style={{ marginTop: 4 }}>
              {isId ? 'Album, single, dan EP terbaru dari YouTube Music.' : 'Latest albums, singles, and EPs from YouTube Music.'}
            </p>
          </div>
        </div>

        {/* Exact filter tabs from decompiled a.em */}
        <div className="tab-bar">
          {(
            [
              ['all', isId ? 'Semua' : 'All'],
              ['album', 'Album'],
              ['single', 'Single'],
              ['ep', 'EP'],
              ['your_artists', isId ? 'Artis kamu' : 'Your artists'],
            ] as Array<[ReleaseFilter, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`tab-btn${filter === id ? ' active' : ''}`}
              onClick={() => setFilter(id)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="playlist-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="media-card">
              <div className="skeleton-line" style={{ aspectRatio: '1', height: 'auto', borderRadius: 14 }} />
              <div className="skeleton-line" style={{ width: '72%' }} />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="state-box">
          <p className="state-title">{isId ? 'Belum ada rilis di kategori ini' : 'No releases in this filter'}</p>
          <button type="button" className="btn-secondary" onClick={() => setFilter('all')}>
            {isId ? 'Tampilkan semua' : 'Show all'}
          </button>
        </div>
      ) : (
        <div className="playlist-grid">
          {filtered.map((it) => (
            <button
              key={`${it.kind}-${it.id}`}
              type="button"
              className="media-card"
              onClick={() => {
                if (it.kind === 'song') playSongWithRadio(shelfItemToSong(it));
                else openAlbum({ title: it.title, artist: it.subtitle, id: it.browseId || it.id, thumbnailUrl: it.thumbnailUrl });
              }}
            >
              {it.thumbnailUrl ? (
                <img className="media-card-art" src={it.thumbnailUrl} alt="" loading="lazy" />
              ) : (
                <div className="media-card-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={30} /></div>
              )}
              <div className="media-card-title">{it.title}</div>
              <div className="media-card-sub">{it.subtitle}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. TANGGA LAGU (m0$z / Tangga) - Regional Top Charts & Trending Playlists
   ============================================================================ */
const CHART_COUNTRIES = [
  { code: 'ID', label: 'Indonesia', query: 'top hits indonesia terbaru' },
  { code: 'GLOBAL', label: 'Global', query: 'global top 50 hits songs' },
  { code: 'US', label: 'Amerika Serikat', query: 'billboard hot 100 top songs' },
  { code: 'JP', label: 'Jepang', query: 'jpop top charts japan hits' },
  { code: 'KR', label: 'Korea', query: 'kpop melon top chart hits' },
  { code: 'GB', label: 'Inggris', query: 'uk official top 40 chart songs' },
];

export function ChartsView() {
  const { settings, goBack, playSong, openAlbum } = useApp();
  const isId = settings.language === 'id';
  const [country, setCountry] = useState(settings.contentCountry || 'ID');
  const [topSongs, setTopSongs] = useState<Song[]>([]);
  const [topPlaylists, setTopPlaylists] = useState<ShelfItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const entry = CHART_COUNTRIES.find((c) => c.code === country) ?? CHART_COUNTRIES[0];
    (async () => {
      setLoading(true);
      try {
        const res = await window.auva.searchMusic(entry.query);
        if (!alive) return;
        setTopSongs((res.songs ?? []).slice(0, 20));
        setTopPlaylists([...(res.playlists ?? []), ...(res.albums ?? [])].slice(0, 8));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [country]);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{isId ? 'Tangga lagu' : 'Charts'}</h1>
            <p className="setting-desc" style={{ marginTop: 4 }}>
              {isId ? 'Lagu paling ramai dan playlist trending berdasarkan negara.' : 'Top songs and trending playlists by country.'}
            </p>
          </div>
        </div>

        {topSongs.length > 0 && (
          <button type="button" className="btn-primary" onClick={() => playSong(topSongs[0], topSongs)}>
            <IconPlay size={15} /> {isId ? 'Putar tangga lagu' : 'Play chart'}
          </button>
        )}
      </div>

      <div className="preset-chips">
        {CHART_COUNTRIES.map((c) => (
          <button
            key={c.code}
            type="button"
            className={`preset-chip${country === c.code ? ' active' : ''}`}
            onClick={() => setCountry(c.code)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <section className="panel-card">
        <h2 className="section-title">{isId ? 'Lagu teratas' : 'Top songs'}</h2>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton-line" style={{ height: 48, borderRadius: 12 }} />)}
          </div>
        ) : (
          <div className="track-list">
            {topSongs.map((s, idx) => (
              <TrackRow key={s.id} song={s} index={idx} queueContext={topSongs} midText={`#${idx + 1}`} />
            ))}
          </div>
        )}
      </section>

      {topPlaylists.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">{isId ? 'Playlist tangga lagu' : 'Chart playlists'}</h2>
          <div className="playlist-grid">
            {topPlaylists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                className="media-card"
                onClick={() => openAlbum({ title: pl.title, artist: pl.subtitle, id: pl.browseId || pl.id, thumbnailUrl: pl.thumbnailUrl })}
              >
                {pl.thumbnailUrl ? <img className="media-card-art" src={pl.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                <div className="media-card-title">{pl.title}</div>
                <div className="media-card-sub">{pl.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================================================================
   4. CACHE PUTAR (m0$d / Cache) - Playback cache manager & limit slider
   ============================================================================ */
export function CacheView() {
  const { settings, updateSettings, downloads, deleteDownload, playSong, goBack, showToast } = useApp();
  const isId = settings.language === 'id';
  const [storage, setStorage] = useState<{ downloadsBytes: number; coversBytes: number; dbBytes: number } | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadStorage = async () => {
    try {
      const s = await window.auva.getStorageStats();
      setStorage(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadStorage();
  }, [downloads.length]);

  const limitMb = settings.cacheMb ?? 512;
  const totalMb = storage ? ((storage.coversBytes + storage.downloadsBytes) / (1024 * 1024)).toFixed(1) : '0.0';
  const coverMb = storage ? (storage.coversBytes / (1024 * 1024)).toFixed(1) : '0.0';
  const limitPct = ((limitMb - 100) / (4096 - 100)) * 100;

  const clearAllCache = async () => {
    setClearing(true);
    try {
      const r = await window.auva.clearRarelyPlayedDownloads();
      await loadStorage();
      showToast(isId ? `Cache dibersihkan (${r.removed} item jarang diputar dihapus).` : `Cache cleared (${r.removed} items removed).`);
    } finally {
      setClearing(false);
    }
  };

  const cachedSongs = downloads.filter((d) => d.state === 'done' && d.song).map((d) => d.song!);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{isId ? 'Cache putar' : 'Playback cache'}</h1>
            <p className="setting-desc" style={{ marginTop: 4 }}>
              {isId ? 'Lagu dan sampul yang disimpan sementara agar putar ulang lebih cepat.' : 'Temporary audio & artwork cache for faster replay.'}
            </p>
          </div>
        </div>

        <button type="button" className="btn-secondary" disabled={clearing} onClick={clearAllCache}>
          <IconTrash size={15} /> {clearing ? (isId ? 'Membersihkan...' : 'Clearing...') : (isId ? 'Bersihkan cache' : 'Clear cache')}
        </button>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Total dipakai' : 'Total used'}</div>
          <div className="kpi-value">{totalMb} MB</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Cache sampul' : 'Cover cache'}</div>
          <div className="kpi-value">{coverMb} MB</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Lagu tersimpan' : 'Cached tracks'}</div>
          <div className="kpi-value">{cachedSongs.length}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Batas cache' : 'Cache limit'}</div>
          <div className="kpi-value">{limitMb >= 1024 ? `${(limitMb / 1024).toFixed(1)} GB` : `${limitMb} MB`}</div>
        </div>
      </div>

      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="setting-label">{isId ? 'Batas penyimpanan cache putar' : 'Playback cache storage limit'}</div>
            <div className="setting-desc">
              {isId ? 'Atur ruang maksimal untuk menyimpan audio dan sampul secara otomatis.' : 'Configure maximum disk space for cached streams and artwork.'}
            </div>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15 }}>
            {limitMb >= 1024 ? `${(limitMb / 1024).toFixed(1)} GB` : `${limitMb} MB`}
          </span>
        </div>

        <div className="bar-slider-wrap thick">
          <div className="bar-slider-track">
            <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, limitPct))}%` }} />
          </div>
          <input
            type="range"
            className="bar-slider-input"
            min={100}
            max={4096}
            step={64}
            value={limitMb}
            onChange={(e) => updateSettings({ cacheMb: parseInt(e.target.value, 10) })}
            aria-label="Batas cache"
          />
        </div>
      </div>

      <div className="panel-card">
        <h2 className="section-title">{isId ? 'Lagu di cache & offline' : 'Cached & offline tracks'}</h2>
        {cachedSongs.length === 0 ? (
          <div className="state-box" style={{ background: 'transparent', border: 'none' }}>
            <p className="state-body">
              {isId ? 'Belum ada lagu di cache. Unduh atau putar lagu untuk mempercepat pemutaran berikutnya.' : 'No tracks cached yet.'}
            </p>
          </div>
        ) : (
          <div className="track-list">
            {downloads.filter((d) => d.state === 'done' && d.song).map((d, idx) => (
              <div key={d.songId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <TrackRow
                    song={d.song!}
                    index={idx}
                    queueContext={cachedSongs}
                    midText={`${(d.bytes / (1024 * 1024)).toFixed(1)} MB`}
                  />
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  title={isId ? 'Hapus dari cache' : 'Remove from cache'}
                  onClick={() => deleteDownload(d.songId)}
                >
                  <IconTrash size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   5. LIHAT SEMUA / COLLECTION GRID (m0$d0 Whole & m0$l More)
   ============================================================================ */
export function CollectionGridView() {
  const { settings, collectionGridTarget, goBack, playSong, playSongWithRadio, openAlbum, toggleShuffle } = useApp();
  const isId = settings.language === 'id';
  const [filter, setFilter] = useState('');

  if (!collectionGridTarget) {
    return (
      <div className="page-stack">
        <button type="button" className="circle-back-btn" onClick={goBack}><IconBack size={18} /></button>
        <div className="state-box"><p className="state-body">{isId ? 'Koleksi tidak ditemukan.' : 'Collection not found.'}</p></div>
      </div>
    );
  }

  const q = filter.trim().toLowerCase();
  const songs = (collectionGridTarget.songs ?? []).filter((s) =>
    !q || `${s.title} ${s.artistNames}`.toLowerCase().includes(q)
  );
  const items = (collectionGridTarget.items ?? []).filter((it) =>
    !q || `${it.title} ${it.subtitle}`.toLowerCase().includes(q)
  );

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{collectionGridTarget.title}</h1>
            <p className="setting-desc" style={{ marginTop: 4 }}>
              {songs.length > 0 ? `${songs.length} ${isId ? 'lagu' : 'songs'}` : `${items.length} ${isId ? 'item' : 'items'}`}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {songs.length > 0 && (
            <>
              <button type="button" className="btn-primary" onClick={() => playSong(songs[0], songs)}>
                <IconPlay size={15} /> {isId ? 'Putar' : 'Play'}
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                onClick={() => {
                  toggleShuffle();
                  playSong(songs[0], songs);
                }}
              >
                <IconShuffle size={16} />
              </button>
            </>
          )}
          <div className="search-bar-wrap" style={{ minWidth: 210 }}>
            <IconSearch size={14} />
            <input
              type="text"
              className="search-input"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={isId ? 'Filter...' : 'Filter...'}
            />
          </div>
        </div>
      </div>

      {songs.length > 0 ? (
        <div className="track-list">
          {songs.map((s, idx) => (
            <TrackRow key={`${s.id}-${idx}`} song={s} index={idx} queueContext={songs} />
          ))}
        </div>
      ) : (
        <div className="playlist-grid">
          {items.map((it) => (
            <button
              key={`${it.kind}-${it.id}`}
              type="button"
              className="media-card"
              onClick={() => {
                if (it.kind === 'song') playSongWithRadio(shelfItemToSong(it));
                else openAlbum({ title: it.title, artist: it.subtitle, id: it.browseId || it.id, thumbnailUrl: it.thumbnailUrl });
              }}
            >
              {it.thumbnailUrl ? <img className="media-card-art" src={it.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
              <div className="media-card-title">{it.title}</div>
              <div className="media-card-sub">{it.subtitle}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   6. PRATINJAU PLAYLIST / ALBUM LUAR (m0$j / Luar, a/t2)
   ============================================================================ */
export function ExternalPreviewView() {
  const {
    settings,
    externalPreviewTarget,
    goBack,
    playSong,
    toggleShuffle,
    refreshLibrary,
    openPlaylist,
    showToast,
  } = useApp();
  const isId = settings.language === 'id';
  const [filter, setFilter] = useState('');
  const [saving, setSaving] = useState(false);

  if (!externalPreviewTarget) {
    return (
      <div className="page-stack">
        <button type="button" className="circle-back-btn" onClick={goBack}><IconBack size={18} /></button>
        <div className="state-box"><p className="state-body">{isId ? 'Belum ada tautan yang dipratinjau.' : 'No external link loaded.'}</p></div>
      </div>
    );
  }

  const matchedSongs = externalPreviewTarget.tracks.filter((t) => Boolean(t.matched)).map((t) => t.matched!);
  const q = filter.trim().toLowerCase();
  const rows = externalPreviewTarget.tracks.filter((t) =>
    !q || `${t.title} ${t.artist}`.toLowerCase().includes(q)
  );

  const saveToLibrary = async () => {
    if (matchedSongs.length === 0) return;
    setSaving(true);
    try {
      const pl = await window.auva.createPlaylist(externalPreviewTarget.title, matchedSongs);
      await refreshLibrary();
      showToast(isId ? `Tersimpan ke Pustaka (${matchedSongs.length} lagu).` : `Saved to Library (${matchedSongs.length} songs).`);
      openPlaylist(pl.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-stack">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" className="glass-back-pill liquid-glass" style={{ alignSelf: 'flex-start' }} onClick={goBack}>
          &lsaquo; {isId ? 'Kembali' : 'Back'}
        </button>

        <div style={{ display: 'flex', gap: 22, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          {externalPreviewTarget.thumbnailUrl ? (
            <img
              src={externalPreviewTarget.thumbnailUrl}
              alt=""
              style={{ width: 146, height: 146, borderRadius: 20, objectFit: 'cover', boxShadow: 'var(--shadow-float)' }}
            />
          ) : (
            <div style={{ width: 146, height: 146, borderRadius: 20, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconNote size={44} />
            </div>
          )}

          <div style={{ flex: 1, minWidth: 240 }}>
            <span style={{ color: '#74c0f5', fontWeight: 700, fontSize: 13 }}>
              {externalPreviewTarget.sourceLabel}
            </span>
            <h1 className="display-title" style={{ marginTop: 4 }}>{externalPreviewTarget.title}</h1>
            <p className="setting-desc" style={{ marginTop: 6 }}>
              {isId
                ? `${matchedSongs.length} dari ${externalPreviewTarget.tracks.length} lagu cocok di YouTube Music.`
                : `${matchedSongs.length} of ${externalPreviewTarget.tracks.length} tracks matched on YouTube Music.`}
            </p>

            <div className="home-hero-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn-primary"
                disabled={matchedSongs.length === 0}
                onClick={() => matchedSongs[0] && playSong(matchedSongs[0], matchedSongs)}
              >
                <IconPlay size={15} /> {isId ? 'Putar' : 'Play'}
              </button>
              <button
                type="button"
                className="btn-circle-glass"
                disabled={matchedSongs.length === 0}
                onClick={() => {
                  toggleShuffle();
                  if (matchedSongs[0]) playSong(matchedSongs[0], matchedSongs);
                }}
                title={isId ? 'Acak' : 'Shuffle'}
              >
                <IconShuffle size={16} />
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={matchedSongs.length === 0 || saving}
                onClick={saveToLibrary}
              >
                <IconHeart size={15} /> {saving ? (isId ? 'Menyimpan...' : 'Saving...') : (isId ? 'Simpan ke Pustaka' : 'Save to Library')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <div className="search-bar-wrap" style={{ minWidth: 240 }}>
          <IconSearch size={14} />
          <input
            type="text"
            className="search-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={isId ? 'Cari di daftar ini' : 'Search this list'}
          />
        </div>
      </div>

      <div className="panel-card" style={{ gap: 6 }}>
        {rows.map((row, idx) => (
          <div
            key={`${row.title}-${idx}`}
            style={{
              display: 'grid',
              gridTemplateColumns: '28px 42px 1fr auto',
              alignItems: 'center',
              gap: 12,
              padding: '8px 10px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.03)',
              cursor: row.matched ? 'pointer' : 'default',
              opacity: row.matched ? 1 : 0.55,
            }}
            onClick={() => row.matched && playSong(row.matched, matchedSongs)}
          >
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>{idx + 1}</span>
            {row.matched?.thumbnailUrl ? (
              <img src={row.matched.thumbnailUrl} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} />
            ) : (
              <div style={{ width: 40, height: 40, borderRadius: 8, background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <IconNote size={16} />
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {row.matched?.title || row.title}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {row.matched?.artistNames || row.artist}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {row.matched ? (
                <>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#58d68d', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconCheck size={13} /> {isId ? 'Cocok' : 'Matched'}
                  </span>
                  <span className="track-dur">
                    {row.matched.durationSec != null ? formatTime(row.matched.durationSec) : ''}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                  {isId ? 'Tidak ada di YouTube Music' : 'Not found on YouTube Music'}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
