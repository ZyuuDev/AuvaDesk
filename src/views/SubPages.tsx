import React, { useEffect, useMemo, useState } from 'react';
import type { StorageStats } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconBack,
  IconClose,
  IconDownload,
  IconFolder,
  IconPlay,
  IconRefresh,
  IconSearch,
  IconShuffle,
  IconTrash,
} from '../components/Icons';
import { AnimatedFlameCanvas, tierIndexFromDays } from '../components/CanvasVisuals';
import { TrackRow } from '../components/TrackRow';
import { getStreakTier, STREAK_TIERS } from './YouView';

/* ============================================================================
   1. STATISTIK PAGE (a/kv, a/ep) - real dynamic time-range filtering
   ============================================================================ */
export function StatsView() {
  const { settings, stats, goBack, setActiveTab, openArtist, playSong } = useApp();
  const isId = settings.language === 'id';
  const [range, setRange] = useState<'day' | 'week' | 'month' | 'year' | 'all'>('month');

  const computed = useMemo(() => {
    const history = stats?.recentHistory ?? [];
    const nowMs = Date.now();
    const cutoffMs =
      range === 'day'
        ? nowMs - 24 * 3600 * 1000
        : range === 'week'
          ? nowMs - 7 * 24 * 3600 * 1000
          : range === 'month'
            ? nowMs - 30 * 24 * 3600 * 1000
            : range === 'year'
              ? nowMs - 365 * 24 * 3600 * 1000
              : 0;

    if (range === 'all' || history.length === 0) {
      return {
        totalPlayedMs: stats?.totalPlayedMs ?? 0,
        totalPlays: stats?.totalPlays ?? 0,
        activeDays: (stats?.dailyPlays ?? []).filter((d) => d.plays > 0).length,
        uniqueSongs: stats?.uniqueSongs ?? 0,
        uniqueArtists: stats?.uniqueArtists ?? 0,
        hourlyPlays: stats?.hourlyPlays ?? Array(24).fill(0),
        topSongs: stats?.topSongs ?? [],
        topArtists: stats?.topArtists ?? [],
      };
    }

    const filtered = history.filter((ev) => ev.startedAt >= cutoffMs);
    let totalPlayedMs = 0;
    const daySet = new Set<string>();
    const hourlyPlays = Array(24).fill(0);
    const songMap = new Map<string, { song: typeof history[number]['song']; plays: number; playedMs: number }>();
    const artistMap = new Map<string, { artist: string; plays: number; playedMs: number; thumbnailUrl: string | null }>();

    for (const ev of filtered) {
      totalPlayedMs += ev.playedMs;
      const dt = new Date(ev.startedAt);
      daySet.add(dt.toISOString().slice(0, 10));
      hourlyPlays[dt.getHours()]++;

      const curSong = songMap.get(ev.song.id);
      if (curSong) {
        curSong.plays += 1;
        curSong.playedMs += ev.playedMs;
      } else {
        songMap.set(ev.song.id, { song: ev.song, plays: 1, playedMs: ev.playedMs });
      }

      const mainArtist = ev.song.artistNames.split(/[,&]/)[0].trim() || ev.song.artistNames;
      const curArt = artistMap.get(mainArtist);
      if (curArt) {
        curArt.plays += 1;
        curArt.playedMs += ev.playedMs;
      } else {
        artistMap.set(mainArtist, {
          artist: mainArtist,
          plays: 1,
          playedMs: ev.playedMs,
          thumbnailUrl: ev.song.thumbnailUrl,
        });
      }
    }

    return {
      totalPlayedMs,
      totalPlays: filtered.length,
      activeDays: daySet.size,
      uniqueSongs: songMap.size,
      uniqueArtists: artistMap.size,
      hourlyPlays,
      topSongs: Array.from(songMap.values()).sort((a, b) => b.plays - a.plays || b.playedMs - a.playedMs),
      topArtists: Array.from(artistMap.values()).sort((a, b) => b.plays - a.plays || b.playedMs - a.playedMs),
    };
  }, [stats, range]);

  const totalMin = Math.round(computed.totalPlayedMs / 60000);
  const totalHrs = (totalMin / 60).toFixed(1);
  const activeDays = computed.activeDays;
  const maxHour = Math.max(1, ...computed.hourlyPlays);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <h1 className="display-title">{isId ? 'Statistik' : 'Statistics'}</h1>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="tab-bar liquid-glass">
            {(
              [
                ['day', 'Hari'],
                ['week', 'Minggu'],
                ['month', 'Bulan'],
                ['year', 'Tahun'],
                ['all', 'Sejak awal'],
              ] as const
            ).map(([k, lbl]) => (
              <button key={k} type="button" className={`tab-btn${range === k ? ' active' : ''}`} onClick={() => setRange(k)}>
                {lbl}
              </button>
            ))}
          </div>
          <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => setActiveTab('recap')}>
            {isId ? 'Kilas balik' : 'Recap'}
          </button>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Total waktu dengar' : 'Total time'}</div>
          <div className="kpi-value">{totalMin >= 120 ? `${totalHrs} jam` : `${totalMin} mnt`}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Total pemutaran' : 'Total plays'}</div>
          <div className="kpi-value">{computed.totalPlays}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Hari aktif' : 'Active days'}</div>
          <div className="kpi-value">{activeDays}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{isId ? 'Lagu / Artis unik' : 'Unique songs / artists'}</div>
          <div className="kpi-value">{computed.uniqueSongs} / {computed.uniqueArtists}</div>
        </div>
      </div>

      <div className="panel-card">
        <h2 className="section-title">{isId ? 'Jam paling aktif (24 jam)' : 'Listening clock'}</h2>
        <div className="clock-chart">
          {computed.hourlyPlays.map((v, hr) => (
            <div key={hr} className="clock-bar-col" title={`${String(hr).padStart(2, '0')}:00 · ${v}x`}>
              <div className="clock-bar" style={{ height: `${Math.max(4, Math.round((v / maxHour) * 100))}%`, opacity: v > 0 ? 1 : 0.2 }} />
              <span className="clock-hour">{hr % 3 === 0 ? hr : ''}</span>
            </div>
          ))}
        </div>
      </div>

      {computed.topArtists.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">{isId ? 'Artis paling sering diputar' : 'Top artists'}</h2>
          <div className="artist-circle-row">
            {computed.topArtists.slice(0, 10).map((ar) => (
              <button key={ar.artist} type="button" className="artist-circle-card" onClick={() => openArtist({ name: ar.artist, thumbnailUrl: ar.thumbnailUrl })}>
                {ar.thumbnailUrl ? (
                  <img className="artist-circle-img" src={ar.thumbnailUrl} alt="" />
                ) : (
                  <div className="artist-circle-img" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 800 }}>
                    {ar.artist[0]?.toUpperCase()}
                  </div>
                )}
                <div style={{ fontWeight: 700, fontSize: 14 }}>{ar.artist}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{ar.plays} kali putar</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {computed.topSongs.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Lagu paling sering diputar' : 'Most played songs'}</h2>
            <button type="button" className="btn-secondary" onClick={() => playSong(computed.topSongs[0].song, computed.topSongs.map((x) => x.song))}>
              <IconPlay size={14} /> Putar semua
            </button>
          </div>
          <div className="track-list">
            {computed.topSongs.slice(0, 20).map((item, idx) => (
              <TrackRow key={item.song.id} song={item.song} index={idx} queueContext={computed.topSongs.map((x) => x.song)} midText={`${item.plays} kali`} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================================================================
   2. STREAK & KALENDER API PAGE (a/nl, a/tv)
   ============================================================================ */
export function StreakView() {
  const { settings, stats, goBack } = useApp();
  const isId = settings.language === 'id';
  const [monthOffset, setMonthOffset] = useState(0);
  const [previewTierIdx, setPreviewTierIdx] = useState<number | null>(null);

  const streakDays = stats?.currentStreakDays ?? 0;
  const longest = stats?.longestStreakDays ?? streakDays;
  const tier = getStreakTier(streakDays);
  const activeTierIdx = previewTierIdx ?? tierIndexFromDays(streakDays);
  const heroLit = previewTierIdx !== null ? true : streakDays > 0;
  const heroTierName = STREAK_TIERS[activeTierIdx]?.name || tier.name;
  const activeDaySet = useMemo(() => new Set((stats?.dailyPlays ?? []).filter((d) => d.plays > 0).map((d) => d.day)), [stats]);

  const calDate = new Date();
  calDate.setDate(1);
  calDate.setMonth(calDate.getMonth() + monthOffset);
  const year = calDate.getFullYear();
  const month = calDate.getMonth();
  const monthLabel = calDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="page-stack">
      <div className="page-header-left">
        <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
          <IconBack size={18} />
        </button>
        <h1 className="display-title">Streak</h1>
      </div>

      <div className="eq-layout">
        <div className="panel-card" style={{ alignItems: 'center', textAlign: 'center', padding: 30 }}>
          <AnimatedFlameCanvas tier={activeTierIdx} lit={heroLit} size={114} />
          <div style={{ fontSize: 14, fontWeight: 700, color: '#ff9a1f' }}>
            {heroTierName}{previewTierIdx !== null ? ' · Pratinjau' : ''}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 64, fontWeight: 800, lineHeight: 0.96 }}>{streakDays}</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{isId ? 'hari beruntun' : 'day streak'}</div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            {isId ? `Terpanjang ${longest} hari` : `Longest ${longest} days`}
          </div>
          <div style={{ width: '100%', maxWidth: 320, height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${Math.max(4, tier.pct)}%`, height: '100%', background: 'linear-gradient(90deg, #ff511c, #ffd13b)' }} />
          </div>
          <p className="setting-desc" style={{ maxWidth: 340 }}>
            {streakDays > 0
              ? 'Dengarkan 2 menit hari ini untuk menjaga streak. Jika terputus, dengarkan 15 menit untuk memulihkan streak.'
              : 'Dengarkan 2 menit hari ini untuk memulai streak.'}
          </p>
        </div>

        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn-secondary" onClick={() => setMonthOffset((m) => m - 1)}>&lsaquo;</button>
            <strong style={{ fontSize: 15, textTransform: 'capitalize' }}>{monthLabel}</strong>
            <button type="button" className="btn-secondary" disabled={monthOffset >= 0} onClick={() => setMonthOffset((m) => m + 1)}>&rsaquo;</button>
          </div>
          <div className="calendar-grid-7" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)' }}>
            {['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((d, i) => <span key={i}>{d}</span>)}
          </div>
          <div className="calendar-grid-7">
            {Array.from({ length: firstDow }).map((_, i) => <div key={`e-${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const isAct = activeDaySet.has(iso);
              const isToday = iso === todayIso;
              return (
                <div key={dayNum} className={`calendar-cell${isAct ? ' active' : ''}${isToday ? ' today' : ''}`}>
                  {dayNum}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 className="section-title">{isId ? 'Api kamu (10 tingkatan)' : 'Flame tiers'}</h2>
          <span className="setting-desc">
            {previewTierIdx !== null
              ? 'Klik lagi untuk kembali ke api saat ini'
              : 'Klik tingkatan mana saja untuk pratinjau animasi apinya'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))', gap: 12 }}>
          {STREAK_TIERS.map((t, idx) => {
            const unlocked = streakDays >= t.minDays;
            const isPreviewed = previewTierIdx === idx;
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => setPreviewTierIdx((cur) => (cur === idx ? null : idx))}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  padding: '14px 10px',
                  borderRadius: 18,
                  background: isPreviewed
                    ? 'rgba(59, 149, 210, 0.22)'
                    : unlocked
                      ? 'rgba(255,255,255,0.1)'
                      : 'rgba(255,255,255,0.035)',
                  border: isPreviewed
                    ? '1px solid rgba(116, 192, 245, 0.65)'
                    : unlocked
                      ? '1px solid rgba(255,255,255,0.24)'
                      : '1px solid rgba(255,255,255,0.08)',
                  opacity: unlocked || isPreviewed ? 1 : 0.78,
                }}
              >
                <AnimatedFlameCanvas tier={idx} lit={unlocked || isPreviewed || idx === 0} size={48} animate />
                <strong style={{ fontSize: 13.5 }}>{t.name}</strong>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{t.minDays} hari</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. KILAS BALIK & 12 KARAKTER PENDENGAR PAGE (a/hd, a/i3, a/w00)
   ============================================================================ */
const PERSONAS = [
  { id: 'garuda', name: 'Sang Garuda', traits: ['Teguh', 'Tangguh', 'Berdedikasi'], desc: 'Kamu mendengarkan musik hampir setiap hari.' },
  { id: 'naga', name: 'Sang Naga', traits: ['Kuat', 'Gigih', 'Tak kenal lelah'], desc: 'Kamu sering menemukan lagu baru.' },
  { id: 'owl', name: 'Sang Burung Hantu', traits: ['Tenang', 'Peka', 'Betah malam'], desc: 'Kamu paling sering mendengarkan musik di malam hari.' },
  { id: 'rooster', name: 'Sang Ayam Jago', traits: ['Rajin', 'Ceria', 'Bangun pagi'], desc: 'Kamu paling sering mendengarkan musik di pagi hari.' },
  { id: 'bee', name: 'Sang Lebah', traits: ['Fokus', 'Produktif'], desc: 'Kamu paling sering mendengarkan musik di siang hari.' },
  { id: 'lion', name: 'Sang Singa', traits: ['Setia', 'Berani'], desc: 'Kamu punya lagu andalan yang diputar berulang kali.' },
  { id: 'dolphin', name: 'Sang Lumba-lumba', traits: ['Ceria', 'Dinamis'], desc: 'Pilihan lagumu penuh energi dan beragam.' },
  { id: 'cat', name: 'Sang Kucing', traits: ['Santai', 'Nyaman'], desc: 'Musik menemani momen santaimu kapan saja.' },
];

export function RecapView() {
  const { settings, stats, goBack, playSong } = useApp();
  const isId = settings.language === 'id';
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year' | 'all'>('year');
  const [storyIdx, setStoryIdx] = useState<number | null>(null);

  const periodStats = useMemo(() => {
    const history = stats?.recentHistory ?? [];
    const nowMs = Date.now();
    const cutoffMs =
      period === 'month'
        ? nowMs - 30 * 24 * 3600 * 1000
        : period === 'quarter'
          ? nowMs - 90 * 24 * 3600 * 1000
          : period === 'year'
            ? nowMs - 365 * 24 * 3600 * 1000
            : 0;

    if (period === 'all' || history.length === 0) {
      return {
        totalMin: Math.round((stats?.totalPlayedMs ?? 0) / 60000),
        uniqueSongs: stats?.uniqueSongs ?? 0,
        uniqueArtists: stats?.uniqueArtists ?? 0,
        hourlyPlays: stats?.hourlyPlays ?? Array(24).fill(0),
        topSongs: stats?.topSongs ?? [],
        topArtists: stats?.topArtists ?? [],
      };
    }
    const filtered = history.filter((h) => h.startedAt >= cutoffMs);
    let totalMs = 0;
    const hourlyPlays = Array(24).fill(0);
    const sMap = new Map<string, { song: typeof history[number]['song']; plays: number; playedMs: number }>();
    const aMap = new Map<string, { artist: string; plays: number; playedMs: number; thumbnailUrl: string | null }>();
    for (const ev of filtered) {
      totalMs += ev.playedMs;
      hourlyPlays[new Date(ev.startedAt).getHours()]++;
      const s = sMap.get(ev.song.id);
      if (s) { s.plays++; s.playedMs += ev.playedMs; } else sMap.set(ev.song.id, { song: ev.song, plays: 1, playedMs: ev.playedMs });
      const ar = ev.song.artistNames.split(/[,&]/)[0].trim() || ev.song.artistNames;
      const a = aMap.get(ar);
      if (a) { a.plays++; a.playedMs += ev.playedMs; } else aMap.set(ar, { artist: ar, plays: 1, playedMs: ev.playedMs, thumbnailUrl: ev.song.thumbnailUrl });
    }
    return {
      totalMin: Math.round(totalMs / 60000),
      uniqueSongs: sMap.size,
      uniqueArtists: aMap.size,
      hourlyPlays,
      topSongs: Array.from(sMap.values()).sort((a, b) => b.plays - a.plays),
      topArtists: Array.from(aMap.values()).sort((a, b) => b.plays - a.plays),
    };
  }, [stats, period]);

  const persona = useMemo(() => {
    if (periodStats.uniqueSongs === 0) return PERSONAS[7];
    const h = periodStats.hourlyPlays;
    const night = h.slice(21, 24).reduce((a, b) => a + b, 0) + h.slice(0, 4).reduce((a, b) => a + b, 0);
    const morning = h.slice(5, 11).reduce((a, b) => a + b, 0);
    const day = h.slice(11, 18).reduce((a, b) => a + b, 0);
    if ((stats?.currentStreakDays ?? 0) >= 10) return PERSONAS[0];
    if (night >= morning && night >= day && night > 0) return PERSONAS[2];
    if (morning >= day && morning > 0) return PERSONAS[3];
    if (periodStats.uniqueSongs >= 20) return PERSONAS[1];
    return PERSONAS[4];
  }, [periodStats, stats?.currentStreakDays]);

  const totalMin = periodStats.totalMin;
  const topSong = periodStats.topSongs[0] ?? null;
  const topArtist = periodStats.topArtists[0] ?? null;
  const peakHour = periodStats.hourlyPlays.reduce((best, v, i, arr) => (v > arr[best] ? i : best), 0);
  const periodLabel = period === 'month' ? 'Bulan ini' : period === 'quarter' ? 'Kuartal ini' : period === 'year' ? String(new Date().getFullYear()) : 'Sejak awal';

  // All 8 Recap story slides (Cover, Time, Songs, People, Genre, Character, Moments, End)
  const slides = [
    { kicker: 'Kilas balik AuvaDesk', title: periodLabel, sub: 'Perjalanan musik yang menemanimu.' },
    { kicker: 'Waktu dengar', title: `${totalMin} menit`, sub: `${periodStats.uniqueSongs} lagu unik · ${periodStats.uniqueArtists} artis` },
    { kicker: 'Lagu andalan', title: topSong?.song.title || 'Belum ada', sub: topSong ? `${topSong.song.artistNames} · ${topSong.plays} kali diputar` : 'Putar lagu untuk memulai' },
    { kicker: 'Artis andalan', title: topArtist?.artist || 'Belum ada', sub: topArtist ? `${topArtist.plays} kali diputar` : 'Putar musik favoritmu' },
    { kicker: 'Jam favorit & nuansa', title: `${String(peakHour).padStart(2, '0')}:00`, sub: peakHour >= 21 || peakHour < 5 ? 'Penikmat malam & ballad tenang' : peakHour < 12 ? 'Semangat pagi & pop cerah' : 'Teman fokus & ritme produktif' },
    { kicker: 'Karakter kamu', title: persona.name, sub: `${persona.traits.join(' · ')} · ${persona.desc}` },
    { kicker: 'Streak terjaga', title: `${stats?.longestStreakDays ?? 0} hari`, sub: `Rekor beruntun terpanjang kamu` },
    { kicker: 'Sampai jumpa di nada berikutnya', title: 'AuvaDesk', sub: `${totalMin} menit cerita dalam musik.` },
  ];

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <h1 className="display-title">{isId ? 'Kilas balik' : 'Recap'}</h1>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="tab-bar liquid-glass">
            {([['month', 'Bulan'], ['quarter', 'Kuartal'], ['year', 'Tahun'], ['all', 'Sejak awal']] as const).map(([k, lbl]) => (
              <button key={k} type="button" className={`tab-btn${period === k ? ' active' : ''}`} onClick={() => setPeriod(k)}>
                {lbl}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: 38 }}
            onClick={() => {
              setStoryIdx(0);
              if (topSong) playSong(topSong.song);
            }}
          >
            <IconPlay size={15} /> Putar Kilas balik
          </button>
        </div>
      </div>

      <div className="eq-layout">
        <div className="panel-card" style={{ padding: 28, gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>Karakter kamu</span>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 42, fontWeight: 800, lineHeight: 1.04 }}>{persona.name}</div>
          <div className="preset-chips">
            {persona.traits.map((tr) => <span key={tr} className="preset-chip active">{tr}</span>)}
          </div>
          <p className="page-subtitle" style={{ marginTop: 6 }}>{persona.desc}</p>
        </div>

        <div className="panel-card" style={{ padding: 28, gap: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>Momen utama</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div className="kpi-label">Menit didengar</div>
              <div className="kpi-value">{totalMin}</div>
            </div>
            <div>
              <div className="kpi-label">Hari beruntun</div>
              <div className="kpi-value">{stats?.currentStreakDays ?? 0}</div>
            </div>
            <div>
              <div className="kpi-label">Lagu andalan</div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{topSong?.song.title || '-'}</div>
            </div>
            <div>
              <div className="kpi-label">Artis andalan</div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{topArtist?.artist || '-'}</div>
            </div>
          </div>
        </div>
      </div>

      {storyIdx !== null && (
        <div className="overlay-full" style={{ alignItems: 'center', justifyContent: 'center', padding: 36, background: 'radial-gradient(60% 60% at 50% 40%, rgba(var(--glow-rgb), 0.36), #080a0e)' }}>
          <div style={{ position: 'absolute', top: 24, right: 28, display: 'flex', gap: 10 }}>
            <button type="button" className="btn-secondary" onClick={() => setStoryIdx(null)}>
              <IconClose size={16} /> Tutup
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, width: 'min(480px, 90vw)', marginBottom: 32 }}>
            {slides.map((_, i) => (
              <div key={i} style={{ flex: 1, height: 4, borderRadius: 99, background: i <= storyIdx ? '#ffffff' : 'rgba(255,255,255,0.2)' }} />
            ))}
          </div>
          <div style={{ textAlign: 'center', maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: '#74c0f5' }}>{slides[storyIdx].kicker}</span>
            <h2 className="hero-greeting-title" style={{ fontSize: 'clamp(48px, 6vw, 76px)' }}>{slides[storyIdx].title}</h2>
            <p style={{ fontSize: 18, color: 'rgba(255,255,255,0.82)' }}>{slides[storyIdx].sub}</p>
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 40 }}>
            <button type="button" className="btn-secondary" disabled={storyIdx === 0} onClick={() => setStoryIdx((i) => Math.max(0, (i ?? 0) - 1))}>
              Sebelumnya
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => (storyIdx < slides.length - 1 ? setStoryIdx(storyIdx + 1) : setStoryIdx(null))}
            >
              {storyIdx < slides.length - 1 ? 'Berikutnya' : 'Selesai'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. RIWAYAT PUTAR PAGE (a/oq)
   ============================================================================ */
export function HistoryView() {
  const { settings, updateSettings, stats, refreshStats, goBack, playSong, toggleShuffle, showToast } = useApp();
  const isId = settings.language === 'id';
  const [q, setQ] = useState('');

  const items = useMemo(() => {
    const raw = stats?.recentHistory ?? [];
    const low = q.trim().toLowerCase();
    return low ? raw.filter((it) => `${it.song.title} ${it.song.artistNames}`.toLowerCase().includes(low)) : raw;
  }, [stats, q]);

  const songs = items.map((it) => it.song);

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <h1 className="display-title">{isId ? 'Riwayat' : 'History'}</h1>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="search-bar-wrap liquid-glass" style={{ width: 240 }}>
            <IconSearch size={15} />
            <input type="text" className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari lagu yang pernah diputar" />
          </div>
          {songs.length > 0 && (
            <>
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => playSong(songs[0], songs)}>
                <IconPlay size={14} /> Putar
              </button>
              <button type="button" className="btn-circle-glass" style={{ width: 38, height: 38 }} onClick={() => { toggleShuffle(); playSong(songs[0], songs); }}>
                <IconShuffle size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              if (q.trim()) {
                const res = await window.auva.deleteHistoryMatching(q.trim());
                showToast(`${res.removed} riwayat dihapus.`);
              } else {
                await window.auva.clearHistory();
                showToast('Semua riwayat dihapus.');
              }
              await refreshStats();
            }}
          >
            <IconTrash size={14} /> {q.trim() ? 'Hapus yang cocok' : 'Hapus semua'}
          </button>
        </div>
      </div>

      <div className="settings-group-card">
        <div className="setting-row">
          <div>
            <div className="setting-label">Simpan riwayat putar</div>
            <div className="setting-desc">Lagu yang kamu putar dicatat untuk statistik dan rekomendasi.</div>
          </div>
          <button
            type="button"
            className={`toggle-switch${settings.saveHistory ? ' on' : ''}`}
            onClick={() => updateSettings({ saveHistory: !settings.saveHistory })}
          >
            <span className="toggle-thumb" />
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="state-box">
          <h3 className="state-title">Belum ada lagu yang diputar</h3>
          <p className="state-body">Lagu yang kamu putar tampil di sini.</p>
        </div>
      ) : (
        <div className="track-list">
          {items.map((it) => (
            <TrackRow
              key={it.eventId}
              song={it.song}
              queueContext={songs}
              midText={new Date(it.startedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5. UNDUHAN & CACHE PAGE (a/xz)
   ============================================================================ */
export function DownloadsView() {
  const { settings, downloads, downloadSong, deleteDownload, refreshDownloads, playSong, goBack, setActiveTab, showToast } = useApp();
  const isId = settings.language === 'id';
  const [q, setQ] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'artist' | 'size'>('recent');
  const [storage, setStorage] = useState<StorageStats | null>(null);

  useEffect(() => {
    window.auva.getStorageStats().then(setStorage).catch(() => {});
  }, [downloads.length]);

  const done = downloads.filter((d) => d.state === 'done' && Boolean(d.song));
  const active = downloads.filter((d) => d.state === 'downloading' || d.state === 'error');
  const filteredRaw = q.trim()
    ? done.filter((d) => `${d.song?.title || ''} ${d.song?.artistNames || ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    : done;
  const filtered = [...filteredRaw].sort((a, b) => {
    if (sortBy === 'title') return (a.song?.title || '').localeCompare(b.song?.title || '');
    if (sortBy === 'artist') return (a.song?.artistNames || '').localeCompare(b.song?.artistNames || '');
    if (sortBy === 'size') return (b.totalBytes || b.bytes) - (a.totalBytes || a.bytes);
    return 0;
  });
  const doneSongs = filtered.map((d) => d.song!).filter(Boolean);
  const mb = (b?: number) => `${((b || 0) / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div className="page-stack">
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">{isId ? 'Unduhan' : 'Downloads'}</h1>
            <p className="page-subtitle">Unduhan tetap bisa diputar tanpa internet · {done.length} lagu</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="search-bar-wrap liquid-glass" style={{ width: 220 }}>
            <IconSearch size={15} />
            <input type="text" className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari unduhan" />
          </div>
          <select className="select-input" style={{ height: 38 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as 'recent' | 'title' | 'artist' | 'size')}>
            <option value="recent">Terbaru</option>
            <option value="title">Judul</option>
            <option value="artist">Artis</option>
            <option value="size">Paling besar</option>
          </select>
          {doneSongs.length > 0 && (
            <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => playSong(doneSongs[0], doneSongs)}>
              <IconPlay size={14} /> Putar semua
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={() => setActiveTab('cache')}>
            Cache putar
          </button>
        </div>
      </div>

      {storage && (
        <div className="kpi-strip">
          <div className="kpi-card">
            <div className="kpi-label">Ukuran unduhan</div>
            <div className="kpi-value">{mb(storage.downloadsBytes)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Cache sampul</div>
            <div className="kpi-value">{mb(storage.coversBytes)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Database lokal</div>
            <div className="kpi-value">{mb(storage.dbBytes)}</div>
          </div>
          <div className="kpi-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
            <div className="kpi-label">Folder unduhan</div>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 34 }}
              onClick={async () => {
                const res = await window.auva.pickDownloadFolder();
                if (res.ok) showToast(`Folder diganti: ${res.folder}`);
              }}
            >
              Pindah folder
            </button>
          </div>
        </div>
      )}

      {active.length > 0 && (
        <div className="panel-card">
          <h2 className="section-title">Sedang mengunduh</h2>
          {active.map((d) => {
            const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.bytes / d.totalBytes) * 100)) : 0;
            return (
              <div key={d.songId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{d.song?.title || d.songId}</div>
                  <div className="setting-desc">{d.state === 'error' ? d.error || 'Gagal' : `${pct}%`}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {d.state === 'error' && d.song && (
                    <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={() => d.song && downloadSong(d.song)}>
                      Coba lagi
                    </button>
                  )}
                  <button type="button" className="icon-btn" onClick={() => deleteDownload(d.songId)}><IconClose size={15} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="state-box">
          <IconDownload size={32} />
          <h3 className="state-title">Belum ada unduhan</h3>
          <p className="state-body">Unduh lagu dari menu lainnya (•••) agar bisa diputar tanpa koneksi internet.</p>
        </div>
      ) : (
        <div className="track-list">
          {filtered.map((d, idx) =>
            d.song ? (
              <TrackRow
                key={d.songId}
                song={d.song}
                index={idx}
                queueContext={doneSongs}
                midText={mb(d.totalBytes || d.bytes)}
                trailingExtra={
                  <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); deleteDownload(d.songId); }} title="Hapus unduhan">
                    <IconTrash size={14} />
                  </button>
                }
              />
            ) : null
          )}
        </div>
      )}

      {done.length > 0 && (
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              const r = await window.auva.clearRarelyPlayedDownloads();
              await refreshDownloads();
              showToast(`${r.removed} unduhan jarang diputar dibersihkan.`);
            }}
          >
            Bersihkan yang jarang diputar
          </button>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   6. LAGU DI PERANGKAT / MUSIK LOKAL PAGE (a/wn)
   ============================================================================ */
export function LocalMusicView() {
  const { settings, localSongs, refreshLibrary, playSong, goBack, showToast } = useApp();
  const [subTab, setSubTab] = useState<'songs' | 'folders'>('songs');
  const [scanning, setScanning] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  const folders = settings.localFolders ?? [];

  const handleDropAudio = async (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;
    const droppedSongs: Array<{ path: string; name: string }> = [];
    for (const f of files) {
      const fp = (f as File & { path?: string }).path;
      if (fp && /\.(mp3|flac|m4a|ogg|opus|wav|aac|webm)$/i.test(f.name)) {
        droppedSongs.push({ path: fp, name: f.name });
      }
    }
    if (droppedSongs.length > 0) {
      const first = droppedSongs[0];
      const title = first.name.replace(/\.[^.]+$/, '');
      const songObj = {
        id: `local_drop_${Date.now()}`,
        title,
        artistNames: 'File Lokal',
        artistIds: '',
        albumId: null,
        albumTitle: 'Drop Lokal',
        durationSec: null,
        thumbnailUrl: null,
        explicit: false,
        isVideo: false,
        likedAt: null,
        addedAt: Date.now(),
        source: 'local' as const,
        localPath: first.path,
      };
      await playSong(songObj);
      showToast(`Memutar ${title} (${droppedSongs.length} file diterima).`);
    } else {
      const res = await window.auva.scanLocalFolders();
      await refreshLibrary();
      showToast(`Folder dipindai (${res.addedCount} lagu baru).`);
    }
  };

  return (
    <div
      className="page-stack"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={handleDropAudio}
    >
      {draggingOver && (
        <div className="dropzone-glass" style={{ borderColor: '#74c0f5', background: 'rgba(59, 149, 210, 0.16)' }}>
          <strong>Lepas file audio di sini untuk langsung memutar (MP3, FLAC, M4A, WAV, OPUS)</strong>
        </div>
      )}
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <div>
            <h1 className="display-title">Lagu di perangkat</h1>
            <p className="page-subtitle">Putar musik dari PC ini · {localSongs.length} lagu · {folders.length} folder</p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="tab-bar liquid-glass">
            <button type="button" className={`tab-btn${subTab === 'songs' ? ' active' : ''}`} onClick={() => setSubTab('songs')}>Lagu</button>
            <button type="button" className={`tab-btn${subTab === 'folders' ? ' active' : ''}`} onClick={() => setSubTab('folders')}>Folder musik</button>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: 38 }}
            onClick={async () => {
              const r = await window.auva.pickLocalFolder();
              if (!r.canceled) {
                await refreshLibrary();
                showToast(`${r.addedCount} lagu lokal ditambahkan.`);
              }
            }}
          >
            <IconFolder size={15} /> Pilih folder
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={scanning}
            onClick={async () => {
              setScanning(true);
              try {
                const r = await window.auva.scanLocalFolders();
                await refreshLibrary();
                showToast(`Memindai ${r.totalFiles} file (${r.addedCount} lagu baru).`);
              } finally {
                setScanning(false);
              }
            }}
          >
            <IconRefresh size={15} /> {scanning ? 'Memindai...' : 'Pindai ulang'}
          </button>
        </div>
      </div>

      {subTab === 'folders' ? (
        <div className="settings-group-card">
          {folders.length === 0 ? (
            <div style={{ padding: '24px 0', color: 'var(--ink-muted)' }}>Belum ada folder musik dipilih.</div>
          ) : (
            folders.map((f) => (
              <div key={f} className="setting-row">
                <div>
                  <div className="setting-label">{f}</div>
                  <div className="setting-desc">MP3, FLAC, M4A, OGG, OPUS, WAV</div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.removeLocalFolder(f);
                    await refreshLibrary();
                  }}
                >
                  Hapus
                </button>
              </div>
            ))
          )}
        </div>
      ) : localSongs.length === 0 ? (
        <div className="state-box">
          <IconFolder size={34} />
          <h3 className="state-title">Belum ada lagu di perangkat</h3>
          <p className="state-body">Tambahkan folder musik di komputer ini untuk memutar file MP3, FLAC, M4A, OPUS, atau WAV secara lokal.</p>
        </div>
      ) : (
        <div className="track-list">
          {localSongs.map((s, idx) => (
            <TrackRow key={s.id} song={s} index={idx} queueContext={localSongs} midText={s.albumTitle || 'Lokal'} />
          ))}
        </div>
      )}
    </div>
  );
}
