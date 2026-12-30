import React, { useMemo, useState } from 'react';
import type { StatsSnapshot } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatDurationSummary, formatTime } from '../utils/format';
import {
  IconClose,
  IconDownload,
  IconFlame,
  IconNote,
  IconSearch,
  IconSettings,
  IconTrash,
  IconWave,
} from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

interface PersonaDef {
  id: string;
  nameId: string;
  nameEn: string;
  tagId: string;
  tagEn: string;
  descId: string;
  descEn: string;
  color: string;
}

const PERSONAS: PersonaDef[] = [
  { id: 'garuda', nameId: 'Sang Garuda', nameEn: 'The Garuda', tagId: 'Penjelajah Puncak', tagEn: 'High-Altitude Explorer', descId: 'Konsisten mendengarkan lintas banyak artis dengan durasi maraton dan streak tinggi.', descEn: 'Consistent high-streak listener spanning many artists.', color: '#fa5441' },
  { id: 'naga', nameId: 'Sang Naga', nameEn: 'The Dragon', tagId: 'Penguasa Energi', tagEn: 'Power Listener', descId: 'Volume putar harian sangat kuat dan penuh antusiasme di setiap sesi.', descEn: 'Intense daily play count with unstoppable momentum.', color: '#e04f5f' },
  { id: 'burung_hantu', nameId: 'Sang Burung Hantu', nameEn: 'The Night Owl', tagId: 'Penjaga Tengah Malam', tagEn: 'Midnight Guardian', descId: 'Musikmu paling hidup saat kota tertidur, antara pukul 22:00 hingga 04:00.', descEn: 'Your soundtrack peaks late at night between 22:00 and 04:00.', color: '#6366f1' },
  { id: 'ayam_jago', nameId: 'Sang Ayam Jago', nameEn: 'The Rooster', tagId: 'Pemilik Pagi', tagEn: 'Early Riser', descId: 'Selalu membuka hari dengan musik segar antara pukul 05:00 sampai 10:00.', descEn: 'Starts every morning bright and early with music.', color: '#eab308' },
  { id: 'lebah', nameId: 'Sang Lebah', nameEn: 'The Bee', tagId: 'Pekerja Produktif', tagEn: 'Daytime Hustler', descId: 'Jam kerja dan belajar siang hari selalu ditemani daftar putar yang rapi.', descEn: 'Keeps a steady daytime rhythm powering through work hours.', color: '#f59e0b' },
  { id: 'gajah', nameId: 'Sang Gajah', nameEn: 'The Elephant', tagId: 'Setia pada Kenangan', tagEn: 'Loyal Archivist', descId: 'Punya lagu andalan yang diputar berulang kali dan tidak pernah dilupakan.', descEn: 'Deeply loyal to timeless favorites replayed again and again.', color: '#64748b' },
  { id: 'singa', nameId: 'Sang Singa', nameEn: 'The Lion', tagId: 'Pemimpin Selera', tagEn: 'Tastemaker', descId: 'Punya satu artis #1 yang benar-benar mendominasi panggung mendengarmu.', descEn: 'Backed by a clear #1 artist ruling your listening chart.', color: '#ea580c' },
  { id: 'rusa', nameId: 'Sang Rusa', nameEn: 'The Deer', tagId: 'Penikmat Senja', tagEn: 'Sunset Wanderer', descId: 'Sore menjelang senja (16:00 sampai 20:00) adalah waktu emasmu memutar musik.', descEn: 'Late afternoon and sunset hours are your golden window.', color: '#b07d56' },
  { id: 'lumba', nameId: 'Sang Lumba-lumba', nameEn: 'The Dolphin', tagId: 'Penyelam Variasi', tagEn: 'Variety Swimmer', descId: 'Selalu lincah berpindah dari satu artis dan suasana ke suasana berikutnya.', descEn: 'Effortlessly glides across dozens of distinct artists.', color: '#3b95d2' },
  { id: 'kupu', nameId: 'Sang Kupu-kupu', nameEn: 'The Butterfly', tagId: 'Pengumpul Lagu Baru', tagEn: 'Fresh Discoverer', descId: 'Hampir setiap lagu yang diputar selalu berbeda, gemar mencari warna musik baru.', descEn: 'Constantly discovers new tracks with high song variety.', color: '#ec4899' },
  { id: 'kura', nameId: 'Sang Kura-kura', nameEn: 'The Turtle', tagId: 'Penikmat Tenang', tagEn: 'Mindful Listener', descId: 'Menikmati setiap lagu sampai tuntas tanpa terburu-buru melewati bagian indah.', descEn: 'Savors full songs calmly from intro to outro.', color: '#10b981' },
  { id: 'kucing', nameId: 'Sang Kucing', nameEn: 'The Cat', tagId: 'Santai Sesuai Mood', tagEn: 'Mood Connoisseur', descId: 'Mendengarkan musik kapan pun mood memanggil, hangat dan bebas aturan.', descEn: 'Follows instinct and mood freely whenever the vibe calls.', color: '#a855f7' },
];

function computeListenerPersona(stats: StatsSnapshot | null): PersonaDef {
  if (!stats || stats.totalPlays === 0) return PERSONAS[11];
  const total = Math.max(1, stats.totalPlays);
  const nightPlays = [22, 23, 0, 1, 2, 3, 4].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const morningPlays = [5, 6, 7, 8, 9, 10].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const workPlays = [11, 12, 13, 14, 15].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const sunsetPlays = [16, 17, 18, 19, 20].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const uniqueRatio = stats.uniqueSongs / total;
  const topSongShare = (stats.topSongs[0]?.plays ?? 0) / total;
  const topArtistShare = (stats.topArtists[0]?.plays ?? 0) / total;
  const avgMinPerPlay = stats.totalPlayedMs / 60000 / total;

  if (stats.currentStreakDays >= 14 && stats.uniqueArtists >= 15) return PERSONAS[0];
  if (stats.totalPlays >= 120) return PERSONAS[1];
  if (nightPlays / total >= 0.35) return PERSONAS[2];
  if (morningPlays / total >= 0.35) return PERSONAS[3];
  if (sunsetPlays / total >= 0.35) return PERSONAS[7];
  if (workPlays / total >= 0.35) return PERSONAS[4];
  if (topSongShare >= 0.25 && stats.totalPlays >= 8) return PERSONAS[5];
  if (topArtistShare >= 0.32 && stats.totalPlays >= 8) return PERSONAS[6];
  if (stats.uniqueArtists >= 12) return PERSONAS[8];
  if (uniqueRatio >= 0.85 && stats.totalPlays >= 6) return PERSONAS[9];
  if (avgMinPerPlay >= 3.2) return PERSONAS[10];
  return PERSONAS[11];
}

export function YouView() {
  const {
    settings,
    copy,
    stats,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    syncYtLibrary,
    syncingYt,
    playSong,
    refreshStats,
    setActiveTab,
    setSettingsSection,
    toggleMute,
    muted,
    showToast,
  } = useApp();
  const isId = settings.language === 'id';

  const [historyFilter, setHistoryFilter] = useState('');
  const [storyOpen, setStoryOpen] = useState(false);
  const [storySlide, setStorySlide] = useState(0);
  const [showPersonas, setShowPersonas] = useState(false);

  const persona = useMemo(() => computeListenerPersona(stats), [stats]);

  const userName = ytAccount.name || settings.profileName?.trim() || 'Pengguna AuvaDesk';
  const userHandle = ytAccount.handle || (settings.profileName ? `@${settings.profileName.toLowerCase().replace(/\s+/g, '')}` : '@auvadesk');
  const avatarInitial = userName[0]?.toUpperCase() || 'A';
  const avatarPhoto = ytAccount.photoUrl || settings.profileAvatar || null;

  // Build 7-day bar chart (Senin..Minggu matching ref_10_kamu_real.png!)
  const weekDays = useMemo(() => {
    const labels = ['S', 'S', 'R', 'K', 'J', 'S', 'M'];
    const map = new Map<string, number>();
    (stats?.dailyPlays ?? []).forEach((d) => map.set(d.day, d.minutes));
    const now = new Date();
    const todayDow = (now.getDay() + 6) % 7; // 0=Mon..6=Sun
    return labels.map((lbl, idx) => {
      const diff = idx - todayDow;
      const d = new Date(now.getTime() + diff * 86400_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { lbl, mins: map.get(key) ?? 0, isToday: idx === todayDow };
    });
  }, [stats?.dailyPlays]);

  const weekTotalMin = weekDays.reduce((a, b) => a + b.mins, 0);
  const todayMin = weekDays.find((d) => d.isToday)?.mins ?? 0;
  const maxWeekMin = Math.max(15, ...weekDays.map((d) => d.mins));
  const streak = stats?.currentStreakDays ?? 0;
  const nextMilestone = streak < 7 ? 7 : streak < 14 ? 14 : streak < 30 ? 30 : 60;
  const streakTitle = streak >= 30 ? 'Api unggun' : streak >= 14 ? 'Obor' : streak >= 7 ? 'Bara' : 'Percikan';

  const filteredHistory = useMemo(() => {
    if (!stats?.recentHistory) return [];
    const q = historyFilter.trim().toLowerCase();
    if (!q) return stats.recentHistory;
    return stats.recentHistory.filter((h) => `${h.song.title} ${h.song.artistNames}`.toLowerCase().includes(q));
  }, [stats?.recentHistory, historyFilter]);

  return (
    <div className="stage-inner">
      <div className="page-header">
        <h1 className="display-title">{isId ? 'Kamu' : 'You'}</h1>
        <button type="button" className="btn-secondary" onClick={() => { setStorySlide(0); setStoryOpen(true); }}>
          <IconFlame size={15} /> {isId ? 'Kilas Balik Story' : 'Story Recap'}
        </button>
      </div>

      {/* ROW 1: Profile Card + YouTube Music Connect Card (exact ref_10_kamu_real.png!) */}
      <div className="you-top-row">
        <button
          type="button"
          className="panel-card"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, textAlign: 'left' }}
          onClick={() => {
            setSettingsSection('account');
            setActiveTab('settings');
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
            <div className="topbar-avatar-btn" style={{ width: 58, height: 58, fontSize: 24 }}>
              {avatarPhoto ? <img src={avatarPhoto} alt="" /> : avatarInitial}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#74c0f5' }}>Akun AuvaDesk</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {userName}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{userHandle}</div>
            </div>
          </div>
          <span style={{ color: 'var(--ink-muted)', fontSize: 20 }}>&rsaquo;</span>
        </button>

        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 22, height: 22, borderRadius: 999, background: '#fa5441', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 11 }}>&#9654;</span>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>YouTube Music</strong>
            </div>
            <div className="setting-desc" style={{ marginTop: 4 }}>
              {ytAccount.signedIn
                ? isId ? `Terhubung sebagai ${ytAccount.name || 'Akun Google'}` : `Connected as ${ytAccount.name}`
                : isId ? 'Lagu yang disukai, playlist, dan rekomendasi.' : 'Liked songs, playlists, and recommendations.'}
            </div>
          </div>
          <div>
            {ytAccount.signedIn ? (
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} disabled={syncingYt} onClick={syncYtLibrary}>
                {syncingYt ? (isId ? 'Menyinkronkan...' : 'Syncing...') : isId ? 'Sinkronkan Pustaka' : 'Sync Library'}
              </button>
            ) : ytAccount.oauthConfigured ? (
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} disabled={signingInChrome} onClick={signInChromeOAuth}>
                {signingInChrome ? (isId ? 'Membuka Chrome...' : 'Opening...') : isId ? 'Hubungkan' : 'Connect'}
              </button>
            ) : (
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => setActiveTab('library')}>
                {isId ? 'Impor Playlist' : 'Import Playlist'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ROW 2: 3 BENTO CARDS (Streak Obor | Minggu Ini 7-Day Bars | Paling Sering Top 3) (exact ref_10_kamu_real.png!) */}
      <div className="you-bento-row">
        {/* Card 1: Glowing Fire Streak */}
        <div className="panel-card" style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 999,
              background: 'radial-gradient(circle, rgba(255,140,40,0.45), rgba(250,84,65,0.12) 65%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ff7a2f',
              flexShrink: 0,
            }}
          >
            <IconFlame size={44} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>{streakTitle}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 44, fontWeight: 800, lineHeight: 1 }}>
              {streak}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 2 }}>{isId ? 'hari beruntun' : 'day streak'}</div>
            <div style={{ height: 5, borderRadius: 99, background: 'rgba(255,255,255,0.12)', marginTop: 10, overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(100, Math.max(8, (streak / nextMilestone) * 100))}%`, height: '100%', background: '#ff7a2f', borderRadius: 99 }} />
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 5 }}>
              {Math.max(1, nextMilestone - streak)} {isId ? 'hari lagi menuju tingkat berikutnya' : 'days to next tier'}
            </div>
          </div>
        </div>

        {/* Card 2: Minggu Ini 7-Day Capsule Bar Chart */}
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>{isId ? 'Minggu ini' : 'This week'}</span>
            <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              {isId ? `Hari ini ${todayMin} menit` : `Today ${todayMin} min`} &rsaquo;
            </span>
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 800, marginTop: 6 }}>
            {weekTotalMin} {isId ? 'menit' : 'min'}
          </div>
          <div className="week-bars-grid">
            {weekDays.map((d, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%' }}>
                <div className="week-bar-slot" style={{ width: '100%' }} title={`${d.mins} min`}>
                  <div
                    className={`week-bar-fill${d.isToday ? ' today' : ''}`}
                    style={{ height: `${d.mins > 0 ? Math.max(16, Math.round((d.mins / maxWeekMin) * 100)) : d.isToday ? 14 : 0}%` }}
                  />
                </div>
                <span style={{ fontSize: 11.5, fontWeight: d.isToday ? 800 : 600, color: d.isToday ? '#ffffff' : 'var(--ink-muted)' }}>
                  {d.lbl}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Card 3: Paling Sering, 28 Hari */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#74c0f5' }}>{isId ? 'Paling sering, 28 hari' : 'Most played, 28d'}</span>
            <span style={{ color: 'var(--ink-muted)' }}>&rsaquo;</span>
          </div>
          {!stats || stats.topSongs.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 12 }}>
              {isId ? 'Putar lagu untuk melihat daftar paling sering.' : 'Play songs to see your top list.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {stats.topSongs.slice(0, 3).map(({ song }, idx) => (
                <button
                  key={song.id}
                  type="button"
                  style={{ display: 'grid', gridTemplateColumns: '18px 38px 1fr auto', alignItems: 'center', gap: 10, textAlign: 'left', padding: '4px 0' }}
                  onClick={() => playSong(song, stats.topSongs.map((t) => t.song))}
                >
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, color: 'var(--ink-muted)' }}>{idx + 1}</span>
                  {song.thumbnailUrl ? (
                    <img src={song.thumbnailUrl} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 38, height: 38, borderRadius: 8, background: 'rgba(255,255,255,0.08)' }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{song.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{song.artistNames}</div>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>{formatTime(song.durationSec)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ROW 3: GROUPED ACTION SHORTCUTS LIST (exact ref_10_kamu_real.png!) */}
      <div className="grouped-action-list">
        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('social')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontWeight: 700 }}>
            <IconNote size={17} /> {isId ? 'Tebak Lagu' : 'Guess the Song'}
          </span>
          <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            {isId ? 'Tebak judul lagu dari 1 detik' : 'Guess song title in 1 second'} &rsaquo;
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => { setSettingsSection('look'); setActiveTab('settings'); }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontWeight: 700 }}>
            <IconSettings size={17} /> {isId ? 'Pengaturan' : 'Settings'}
          </span>
          <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            {isId ? 'Tampilan, pemutaran, lirik, penyimpanan, dan lainnya' : 'Appearance, playback, lyrics, storage'} &rsaquo;
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('eq')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontWeight: 700 }}>
            <IconWave size={17} /> {isId ? 'Suara' : 'Sound'}
          </span>
          <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            {settings.eq.presetName || 'Asli'} &rsaquo;
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setActiveTab('library')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontWeight: 700 }}>
            <IconDownload size={17} /> {isId ? 'Impor playlist' : 'Import playlist'}
          </span>
          <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            {isId ? 'Tautan, file, atau Spotify' : 'Link, CSV/M3U file, or Spotify'} &rsaquo;
          </span>
        </button>

        <button type="button" className="grouped-action-row" onClick={() => setShowPersonas((v) => !v)}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontWeight: 700 }}>
            <IconFlame size={17} /> {isId ? 'Karakter Pendengar (12 Persona)' : 'Listener Persona (12 Personas)'}
          </span>
          <span style={{ color: '#74c0f5', fontWeight: 700, fontSize: 13 }}>
            {isId ? persona.nameId : persona.nameEn} &rsaquo;
          </span>
        </button>
      </div>

      {/* Expandable 12 Personas Drawer */}
      {showPersonas && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: persona.color }}>{isId ? 'KARAKTER KAMU' : 'YOUR PERSONA'}</div>
              <h2 className="section-title" style={{ fontSize: 24 }}>{isId ? persona.nameId : persona.nameEn} · {isId ? persona.tagId : persona.tagEn}</h2>
              <p className="setting-desc">{isId ? persona.descId : persona.descEn}</p>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 8 }}>
            {PERSONAS.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 14,
                  background: p.id === persona.id ? `${p.color}28` : 'rgba(255,255,255,0.05)',
                  border: `1px solid ${p.id === persona.id ? p.color : 'rgba(255,255,255,0.08)'}`,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>{isId ? p.nameId : p.nameEn}</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{isId ? p.tagId : p.tagEn}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Searchable Play History */}
      {stats && stats.recentHistory.length > 0 && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h2 className="section-title">{copy.you.history} ({filteredHistory.length})</h2>
            <div className="form-row">
              <div className="search-bar-wrap">
                <IconSearch size={14} />
                <input
                  type="text"
                  className="search-input"
                  style={{ width: 170 }}
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder={isId ? 'Filter riwayat...' : 'Filter history...'}
                />
              </div>
              {historyFilter.trim() && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 34 }}
                  onClick={async () => {
                    const r = await window.auva.deleteHistoryMatching(historyFilter.trim());
                    await refreshStats();
                    setHistoryFilter('');
                    showToast(isId ? `Menghapus ${r.removed} riwayat.` : `Deleted ${r.removed}.`);
                  }}
                >
                  <IconTrash size={13} /> {isId ? 'Hapus cocok' : 'Delete matching'}
                </button>
              )}
            </div>
          </div>
          {filteredHistory.slice(0, 12).map((item) => (
            <TrackRow key={item.eventId} song={item.song} queueContext={filteredHistory.map((h) => h.song)} />
          ))}
        </section>
      )}

      {/* Story Recap Modal */}
      {storyOpen && (
        <div className="modal-backdrop" onClick={() => setStoryOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Kilas Balik Story">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>Kilas Balik {new Date().getFullYear()}</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-ghost" onClick={toggleMute}>{muted ? 'Muted' : 'BGM'}</button>
                <button type="button" className="icon-btn" onClick={() => setStoryOpen(false)}><IconClose size={16} /></button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {[0, 1, 2].map((i) => (
                <button key={i} type="button" onClick={() => setStorySlide(i)} style={{ height: 4, borderRadius: 99, background: i <= storySlide ? '#ffffff' : 'rgba(255,255,255,0.2)' }} />
              ))}
            </div>
            <div className="panel-card" style={{ minHeight: 220, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
              {storySlide === 0 && (
                <>
                  <div style={{ fontSize: 12, color: '#74c0f5', fontWeight: 700 }}>TOTAL WAKTU</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 42, fontWeight: 800 }}>
                    {formatDurationSummary(stats?.totalPlayedMs ?? 0, settings.language)}
                  </div>
                  <div style={{ color: 'var(--ink-muted)' }}>{stats?.totalPlays ?? 0} putar · {streak} hari beruntun</div>
                </>
              )}
              {storySlide === 1 && (
                <>
                  <div style={{ fontSize: 12, color: persona.color, fontWeight: 700 }}>KARAKTER PENDENGAR</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 36, fontWeight: 800 }}>{isId ? persona.nameId : persona.nameEn}</div>
                  <div style={{ color: 'var(--ink-muted)' }}>{isId ? persona.descId : persona.descEn}</div>
                </>
              )}
              {storySlide === 2 && (
                <>
                  <div style={{ fontSize: 12, color: '#74c0f5', fontWeight: 700 }}>JUARA PUTAR</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800 }}>{stats?.topArtists?.[0]?.artist || 'AuvaDesk'}</div>
                  <div style={{ color: 'var(--ink-muted)' }}>{stats?.topSongs?.[0]?.song.title || ''}</div>
                </>
              )}
            </div>
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn-secondary" disabled={storySlide === 0} onClick={() => setStorySlide((s) => s - 1)}>&larr;</button>
              <button type="button" className="btn-primary" style={{ minHeight: 38 }} onClick={() => (storySlide < 2 ? setStorySlide((s) => s + 1) : setStoryOpen(false))}>
                {storySlide < 2 ? (isId ? 'Lanjut' : 'Next') : isId ? 'Selesai' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
