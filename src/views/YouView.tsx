import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import {
  IconBolt,
  IconChevronRight,
  IconClock,
  IconGamepad,
  IconImport,
  IconLink,
  IconNote,
  IconPlay,
  IconSettings,
  IconStar,
  IconWave,
} from '../components/Icons';
import { AnimatedFlameCanvas, tierIndexFromDays } from '../components/CanvasVisuals';

// Exact 10-tier thresholds from decompiled a.tv: [0, 1, 7, 14, 30, 61, 91, 183, 365, 730]
export const STREAK_TIERS = [
  { name: 'Redup', minDays: 0, nextDays: 1, nextName: 'Lilin' },
  { name: 'Lilin', minDays: 1, nextDays: 7, nextName: 'Pelita' },
  { name: 'Pelita', minDays: 7, nextDays: 14, nextName: 'Obor' },
  { name: 'Obor', minDays: 14, nextDays: 30, nextName: 'Api unggun' },
  { name: 'Api unggun', minDays: 30, nextDays: 61, nextName: 'Suar' },
  { name: 'Suar', minDays: 61, nextDays: 91, nextName: 'Api las' },
  { name: 'Api las', minDays: 91, nextDays: 183, nextName: 'Komet' },
  { name: 'Komet', minDays: 183, nextDays: 365, nextName: 'Matahari' },
  { name: 'Matahari', minDays: 365, nextDays: 730, nextName: 'Galaksi' },
  { name: 'Galaksi', minDays: 730, nextDays: 730, nextName: 'Galaksi' },
];

export function getStreakTier(days: number) {
  let cur = STREAK_TIERS[0];
  for (const t of STREAK_TIERS) {
    if (days >= t.minDays) cur = t;
  }
  const remain = Math.max(0, cur.nextDays - days);
  const span = Math.max(1, cur.nextDays - cur.minDays);
  const pct = cur.minDays === cur.nextDays ? 100 : Math.min(100, Math.round(((days - cur.minDays) / span) * 100));
  return { ...cur, remain, pct };
}

export function YouView() {
  const {
    settings,
    stats,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    syncYtLibrary,
    syncingYt,
    playSong,
    setActiveTab,
  } = useApp();

  const isId = settings.language === 'id';
  const streakDays = stats?.currentStreakDays ?? 0;
  const tier = getStreakTier(streakDays);

  // Build Mon..Sun 7-day minutes matching ref_10_kamu_real.png ("S S R K J S M")
  const weekData = useMemo(() => {
    const labels = ['S', 'S', 'R', 'K', 'J', 'S', 'M'];
    const todayJs = new Date().getDay(); // 0=Sun..6=Sat
    const todayMonIdx = todayJs === 0 ? 6 : todayJs - 1;
    const daily = stats?.dailyPlays ?? [];
    const byDate = new Map(daily.map((d) => [d.day, d.minutes]));
    const now = new Date();
    const arr = labels.map((lbl, idx) => {
      const diff = idx - todayMonIdx;
      const dt = new Date(now);
      dt.setDate(now.getDate() + diff);
      const iso = dt.toISOString().slice(0, 10);
      return { label: lbl, minutes: byDate.get(iso) ?? 0, isToday: idx === todayMonIdx };
    });
    const totalWeekMin = arr.reduce((a, b) => a + b.minutes, 0);
    const todayMin = arr[todayMonIdx]?.minutes ?? 0;
    const maxMin = Math.max(10, ...arr.map((x) => x.minutes));
    return { arr, totalWeekMin, todayMin, maxMin };
  }, [stats]);

  const top3 = (stats?.topSongs ?? []).slice(0, 3);
  const displayName = ytAccount.name || settings.profileName || (isId ? 'Pengguna AuvaDesk' : 'AuvaDesk User');
  const displayHandle = ytAccount.handle || `@${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'auvadesk'}`;
  const avatarInitial = displayName.trim()[0]?.toUpperCase() || 'A';
  const perfLabel =
    settings.performanceTier === 'saver'
      ? 'Hemat'
      : settings.performanceTier === 'balanced'
        ? 'Seimbang'
        : 'Otomatis';

  return (
    <div className="page-stack">
      {/* CLEAN HEADER MATCHING ref_10_kamu_real.png: ONLY 'Kamu' */}
      <h1 className="display-title">{isId ? 'Kamu' : 'You'}</h1>

      {/* TOP ROW: Akun AuvaDesk + YouTube Music */}
      <div className="you-top-row">
        <button
          type="button"
          className="panel-card"
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '20px 22px' }}
          onClick={() => setActiveTab('account')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
            <div className="topbar-avatar-btn" style={{ width: 58, height: 58, fontSize: 24, flexShrink: 0 }}>
              {ytAccount.photoUrl || settings.profileAvatar ? (
                <img src={ytAccount.photoUrl || settings.profileAvatar} alt="" />
              ) : (
                avatarInitial
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#74c0f5' }}>Akun AuvaDesk</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {displayName}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{displayHandle}</div>
            </div>
          </div>
          <IconChevronRight size={18} />
        </button>

        <div className="panel-card" style={{ padding: '20px 22px', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: '#ff1f3d',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                }}
              >
                <IconPlay size={10} />
              </span>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 800 }}>YouTube Music</span>
            </div>
            <p className="setting-desc" style={{ marginTop: 6 }}>
              {ytAccount.signedIn
                ? (isId ? `Terhubung sebagai ${ytAccount.name || 'YouTube Music'}.` : `Connected as ${ytAccount.name}.`)
                : (isId ? 'Lagu yang disukai, playlist, dan rekomendasi.' : 'Liked songs, playlists, and recommendations.')}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            {ytAccount.signedIn ? (
              <button type="button" className="btn-primary" style={{ minHeight: 38, padding: '0 18px', fontSize: 13.5 }} disabled={syncingYt} onClick={syncYtLibrary}>
                {syncingYt ? (isId ? 'Menyinkronkan...' : 'Syncing...') : (isId ? 'Sinkronkan Pustaka' : 'Sync Library')}
              </button>
            ) : (
              <button type="button" className="btn-primary" style={{ minHeight: 38, padding: '0 18px', fontSize: 13.5 }} disabled={signingInChrome} onClick={signInChromeOAuth}>
                <IconLink size={15} /> {signingInChrome ? (isId ? 'Membuka browser...' : 'Opening browser...') : (isId ? 'Hubungkan' : 'Connect')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* MIDDLE 3-CARD BENTO ROW (exact ref_10_kamu_real.png!) */}
      <div className="you-bento-row">
        {/* Card 1: Glowing 3D Flame Streak -> opens Streak Calendar page */}
        <button
          type="button"
          className="panel-card"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 18, textAlign: 'left' }}
          onClick={() => setActiveTab('streak')}
        >
          <AnimatedFlameCanvas tier={tierIndexFromDays(streakDays)} lit={streakDays > 0} size={74} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-muted)' }}>{tier.name}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 48, fontWeight: 800, lineHeight: 1.0, letterSpacing: '-0.03em' }}>
              {streakDays}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>{isId ? 'hari beruntun' : 'day streak'}</div>
            <div style={{ height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: 12 }}>
              <div style={{ width: `${Math.max(4, tier.pct)}%`, height: '100%', background: 'linear-gradient(90deg, #ff6b2b, #ffbe3b)', borderRadius: 99 }} />
            </div>
            <div className="setting-desc" style={{ marginTop: 6, fontSize: 11.5 }}>
              {tier.remain > 0
                ? `${tier.remain} hari lagi menuju ${tier.nextName}`
                : 'Semua api terbuka'}
            </div>
          </div>
        </button>

        {/* Card 2: Minggu ini 7-Day Bar Chart -> opens Statistik page */}
        <button
          type="button"
          className="panel-card"
          style={{ textAlign: 'left', gap: 6 }}
          onClick={() => setActiveTab('stats')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>
              <IconClock size={14} /> {isId ? 'Minggu ini' : 'This week'}
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              {isId ? `Hari ini ${weekData.todayMin} menit` : `Today ${weekData.todayMin} min`} &rsaquo;
            </span>
          </div>

          <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em' }}>
            {weekData.totalWeekMin} {isId ? 'menit' : 'min'}
          </div>

          <div className="week-bars-grid" style={{ width: '100%' }}>
            {weekData.arr.map((d, idx) => {
              const hPct = d.minutes > 0 ? Math.max(18, Math.round((d.minutes / weekData.maxMin) * 100)) : d.isToday ? 14 : 0;
              return (
                <div key={idx} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div className="week-bar-slot">
                    {hPct > 0 && <div className={`week-bar-fill${d.isToday ? ' today' : ''}`} style={{ height: `${hPct}%` }} />}
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: d.isToday ? 800 : 600, color: d.isToday ? 'var(--ink)' : 'var(--ink-muted)' }}>
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </button>

        {/* Card 3: Paling sering, 28 hari -> opens Statistik page */}
        <div className="panel-card" style={{ gap: 10 }}>
          <button
            type="button"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}
            onClick={() => setActiveTab('stats')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>
              <IconStar size={14} filled /> {isId ? 'Paling sering, 28 hari' : 'Most played, 28 days'}
            </span>
            <IconChevronRight size={15} />
          </button>

          {top3.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
              {isId ? 'Belum ada lagu yang kamu dengar.' : 'No songs played yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {top3.map((item, idx) => (
                <div
                  key={item.song.id}
                  style={{ display: 'grid', gridTemplateColumns: '18px 40px 1fr auto', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '4px 6px', borderRadius: 10 }}
                  onClick={() => playSong(item.song, top3.map((x) => x.song))}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-muted)' }}>{idx + 1}</span>
                  {item.song.thumbnailUrl ? (
                    <img src={item.song.thumbnailUrl} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={16} /></div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.song.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.song.artistNames}</div>
                  </div>
                  <span className="track-dur">{item.song.durationSec != null ? formatTime(item.song.durationSec) : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM GROUPED ACTION LIST MATCHING ref_10_kamu_real.png! */}
      <div className="grouped-action-list">
        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('guess')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconGamepad size={19} /> {isId ? 'Tebak Lagu' : 'Guess the Song'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {isId ? 'Tebak judul lagu dari 1 detik' : 'Guess the song from 1 second'} <IconChevronRight size={15} />
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('settings')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconSettings size={19} /> {isId ? 'Pengaturan' : 'Settings'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {isId ? 'Tampilan, pemutaran, lirik, penyimpanan, dan lainnya' : 'Display, playback, lyrics, storage, and more'} <IconChevronRight size={15} />
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('eq')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconWave size={19} /> {isId ? 'Suara' : 'Sound'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {!settings.eq.presetName || settings.eq.presetName === 'Flat (Original)' ? 'Asli' : settings.eq.presetName} <IconChevronRight size={15} />
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('performance')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconBolt size={19} /> {isId ? 'Performa' : 'Performance'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {perfLabel} <IconChevronRight size={15} />
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('import')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconImport size={19} /> {isId ? 'Impor playlist' : 'Import playlist'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {isId ? 'Tautan, file, atau Spotify' : 'Links, files, or Spotify'} <IconChevronRight size={15} />
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('recap')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontWeight: 700, fontSize: 14.5 }}>
            <IconStar size={19} /> {isId ? 'Kilas balik' : 'Recap'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-muted)' }}>
            {isId ? 'Karakter pendengar & momen kamu' : 'Listener persona & highlights'} <IconChevronRight size={15} />
          </span>
        </button>
      </div>
    </div>
  );
}
