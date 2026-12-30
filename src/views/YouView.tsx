import React, { useMemo, useState } from 'react';
import type { StatsSnapshot } from '@shared/types';
import { useApp } from '../context/AppContext';
import { formatDurationSummary } from '../utils/format';
import { IconClose, IconFlame, IconSearch, IconTrash } from '../components/Icons';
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
  {
    id: 'garuda',
    nameId: 'Sang Garuda',
    nameEn: 'The Garuda',
    tagId: 'Penjelajah Puncak',
    tagEn: 'High-Altitude Explorer',
    descId: 'Konsisten mendengarkan lintas banyak artis dengan durasi maraton dan streak tinggi.',
    descEn: 'Consistent high-streak listener spanning many artists across long sessions.',
    color: '#d97736',
  },
  {
    id: 'naga',
    nameId: 'Sang Naga',
    nameEn: 'The Dragon',
    tagId: 'Penguasa Energi',
    tagEn: 'Power Listener',
    descId: 'Volume putar harian sangat kuat dan penuh antusiasme di setiap sesi.',
    descEn: 'Intense daily play count with unstoppable momentum every session.',
    color: '#cc4a59',
  },
  {
    id: 'burung_hantu',
    nameId: 'Sang Burung Hantu',
    nameEn: 'The Night Owl',
    tagId: 'Penjaga Tengah Malam',
    tagEn: 'Midnight Guardian',
    descId: 'Musikmu paling hidup saat kota tertidur, antara pukul 22:00 hingga 04:00.',
    descEn: 'Your soundtrack peaks late at night between 22:00 and 04:00.',
    color: '#6366f1',
  },
  {
    id: 'ayam_jago',
    nameId: 'Sang Ayam Jago',
    nameEn: 'The Rooster',
    tagId: 'Pemilik Pagi',
    tagEn: 'Early Riser',
    descId: 'Selalu membuka hari dengan musik segar antara pukul 05:00 sampai 10:00.',
    descEn: 'Starts every morning bright and early with music from 05:00 to 10:00.',
    color: '#eab308',
  },
  {
    id: 'lebah',
    nameId: 'Sang Lebah',
    nameEn: 'The Bee',
    tagId: 'Pekerja Produktif',
    tagEn: 'Daytime Hustler',
    descId: 'Jam kerja dan belajar siang hari selalu ditemani daftar putar yang rapi.',
    descEn: 'Keeps a steady daytime rhythm powering through study and work hours.',
    color: '#f59e0b',
  },
  {
    id: 'gajah',
    nameId: 'Sang Gajah',
    nameEn: 'The Elephant',
    tagId: 'Setia pada Kenangan',
    tagEn: 'Loyal Archivist',
    descId: 'Punya lagu andalan yang diputar berulang kali dan tidak pernah dilupakan.',
    descEn: 'Deeply loyal to timeless favorites replayed again and again.',
    color: '#64748b',
  },
  {
    id: 'singa',
    nameId: 'Sang Singa',
    nameEn: 'The Lion',
    tagId: 'Pemimpin Selera',
    tagEn: 'Tastemaker',
    descId: 'Punya satu artis #1 yang benar-benar mendominasi panggung mendengarmu.',
    descEn: 'Backed by a clear #1 artist ruling the top of your listening chart.',
    color: '#ea580c',
  },
  {
    id: 'rusa',
    nameId: 'Sang Rusa',
    nameEn: 'The Deer',
    tagId: 'Penikmat Senja',
    tagEn: 'Sunset Wanderer',
    descId: 'Sore menjelang senja (16:00 sampai 20:00) adalah waktu emasmu memutar musik.',
    descEn: 'Late afternoon and sunset hours (16:00 to 20:00) are your golden window.',
    color: '#b07d56',
  },
  {
    id: 'lumba',
    nameId: 'Sang Lumba-lumba',
    nameEn: 'The Dolphin',
    tagId: 'Penyelam Variasi',
    tagEn: 'Variety Swimmer',
    descId: 'Selalu lincah berpindah dari satu artis dan suasana ke suasana berikutnya.',
    descEn: 'Effortlessly glides across dozens of distinct artists and moods.',
    color: '#0ea5e9',
  },
  {
    id: 'kupu',
    nameId: 'Sang Kupu-kupu',
    nameEn: 'The Butterfly',
    tagId: 'Pengumpul Lagu Baru',
    tagEn: 'Fresh Discoverer',
    descId: 'Hampir setiap lagu yang diputar selalu berbeda, gemar mencari warna musik baru.',
    descEn: 'Constantly discovers new tracks with very high song variety.',
    color: '#ec4899',
  },
  {
    id: 'kura',
    nameId: 'Sang Kura-kura',
    nameEn: 'The Turtle',
    tagId: 'Penikmat Tenang',
    tagEn: 'Mindful Listener',
    descId: 'Menikmati setiap lagu sampai tuntas tanpa terburu-buru melewati bagian indah.',
    descEn: 'Savors full songs calmly from intro to outro without rushing.',
    color: '#10b981',
  },
  {
    id: 'kucing',
    nameId: 'Sang Kucing',
    nameEn: 'The Cat',
    tagId: 'Santai Sesuai Mood',
    tagEn: 'Mood Connoisseur',
    descId: 'Mendengarkan musik kapan pun mood memanggil, hangat dan bebas aturan.',
    descEn: 'Follows instinct and mood freely whenever the vibe calls.',
    color: '#a855f7',
  },
];

function computeListenerPersona(stats: StatsSnapshot): PersonaDef {
  const total = Math.max(1, stats.totalPlays);
  const nightPlays = [22, 23, 0, 1, 2, 3, 4].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const morningPlays = [5, 6, 7, 8, 9, 10].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const workPlays = [11, 12, 13, 14, 15].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);
  const sunsetPlays = [16, 17, 18, 19, 20].reduce((a, h) => a + (stats.hourlyPlays[h] || 0), 0);

  const uniqueRatio = stats.uniqueSongs / total;
  const topSongShare = (stats.topSongs[0]?.plays ?? 0) / total;
  const topArtistShare = (stats.topArtists[0]?.plays ?? 0) / total;
  const avgMinPerPlay = stats.totalPlayedMs / 60000 / total;

  if (stats.currentStreakDays >= 14 && stats.uniqueArtists >= 15) return PERSONAS[0]; // Garuda
  if (stats.totalPlays >= 120) return PERSONAS[1]; // Naga
  if (nightPlays / total >= 0.35) return PERSONAS[2]; // Burung Hantu
  if (morningPlays / total >= 0.35) return PERSONAS[3]; // Ayam Jago
  if (sunsetPlays / total >= 0.35) return PERSONAS[7]; // Rusa
  if (workPlays / total >= 0.35) return PERSONAS[4]; // Lebah
  if (topSongShare >= 0.25 && stats.totalPlays >= 8) return PERSONAS[5]; // Gajah
  if (topArtistShare >= 0.32 && stats.totalPlays >= 8) return PERSONAS[6]; // Singa
  if (stats.uniqueArtists >= 12) return PERSONAS[8]; // Lumba-lumba
  if (uniqueRatio >= 0.85 && stats.totalPlays >= 6) return PERSONAS[9]; // Kupu-kupu
  if (avgMinPerPlay >= 3.2) return PERSONAS[10]; // Kura-kura
  return PERSONAS[11]; // Kucing
}

type RecapRange = 'month' | 'quarter' | 'year' | 'all';

export function YouView() {
  const { settings, copy, stats, refreshStats, toggleMute, muted, showToast } = useApp();
  const isId = settings.language === 'id';

  const [historyFilter, setHistoryFilter] = useState('');
  const [showAllPersonas, setShowAllPersonas] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [storyRange, setStoryRange] = useState<RecapRange>('all');
  const [storySlide, setStorySlide] = useState(0);

  const persona = useMemo(() => (stats ? computeListenerPersona(stats) : PERSONAS[11]), [stats]);

  const filteredHistory = useMemo(() => {
    if (!stats?.recentHistory) return [];
    const q = historyFilter.trim().toLowerCase();
    if (!q) return stats.recentHistory;
    return stats.recentHistory.filter(
      (h) => h.song.title.toLowerCase().includes(q) || h.song.artistNames.toLowerCase().includes(q)
    );
  }, [stats?.recentHistory, historyFilter]);

  // 28-day heatmap array
  const heatmapDays = useMemo(() => {
    const map = new Map<string, number>();
    (stats?.dailyPlays ?? []).forEach((d) => map.set(d.day, d.plays));
    const arr: Array<{ key: string; label: string; plays: number }> = [];
    const now = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      arr.push({ key, label: String(d.getDate()), plays: map.get(key) ?? 0 });
    }
    return arr;
  }, [stats?.dailyPlays]);

  const streakTier = useMemo(() => {
    const s = stats?.currentStreakDays ?? 0;
    if (s >= 30) return isId ? 'Api Abadi (30+ hari)' : 'Eternal Flame (30+ d)';
    if (s >= 14) return isId ? 'Api Menyala (14+ hari)' : 'Blazing Streak (14+ d)';
    if (s >= 7) return isId ? 'Api Hangat (7+ hari)' : 'Warm Streak (7+ d)';
    if (s >= 1) return isId ? 'Api Pemula' : 'Spark';
    return isId ? 'Putar 15 menit hari ini untuk mulai streak' : 'Listen 15 min today to ignite streak';
  }, [stats?.currentStreakDays, isId]);

  const rangeLabel: Record<RecapRange, string> = {
    month: isId ? 'Bulan Ini' : 'This Month',
    quarter: isId ? 'Kuartal' : 'Quarter',
    year: isId ? `Tahun ${new Date().getFullYear()}` : `Year ${new Date().getFullYear()}`,
    all: isId ? 'Sejak Awal' : 'All Time',
  };

  const exportRecapCard = async (copyOnly = false) => {
    if (!stats) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0d0d12';
    ctx.fillRect(0, 0, 1080, 1350);
    const grad = ctx.createRadialGradient(280, 260, 40, 540, 620, 960);
    grad.addColorStop(0, `${persona.color}66`);
    grad.addColorStop(1, 'rgba(13, 13, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.fillStyle = persona.color;
    ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`AUVADESK KILAS BALIK · ${rangeLabel[storyRange].toUpperCase()}`, 84, 128);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 84px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(isId ? persona.nameId : persona.nameEn, 84, 240);

    ctx.fillStyle = 'rgba(245,245,247,0.78)';
    ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(isId ? persona.tagId : persona.tagEn, 84, 294);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formatDurationSummary(stats.totalPlayedMs, settings.language), 84, 460);

    ctx.fillStyle = 'rgba(245,245,247,0.74)';
    ctx.font = '500 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${stats.totalPlays} ${copy.you.plays} · ${stats.uniqueSongs} ${copy.library.songsUnit} · ${stats.currentStreakDays} ${copy.you.days} streak`,
      84,
      524
    );

    let y = 660;
    if (stats.topArtists[0]) {
      ctx.fillStyle = 'rgba(245,245,247,0.58)';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${copy.you.topArtists} #1`, 84, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(stats.topArtists[0].artist.slice(0, 28), 84, y + 66);
      y += 170;
    }

    if (stats.topSongs[0]) {
      ctx.fillStyle = 'rgba(245,245,247,0.58)';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${copy.you.topSongs} #1`, 84, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(stats.topSongs[0].song.title.slice(0, 32), 84, y + 58);
      ctx.fillStyle = 'rgba(245,245,247,0.72)';
      ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(stats.topSongs[0].song.artistNames.slice(0, 42), 84, y + 106);
    }

    ctx.fillStyle = 'rgba(245,245,247,0.48)';
    ctx.font = '500 24px "Red Hat Mono", monospace';
    ctx.fillText('AuvaDesk Desktop · 12 Listener Personas', 84, 1265);

    if (copyOnly) {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          showToast(isId ? 'Kartu Kilas Balik disalin ke papan klip!' : 'Recap card copied!');
        } catch {
          showToast(isId ? 'Gunakan Simpan PNG.' : 'Use Save PNG instead.');
        }
      });
      return;
    }

    const dataBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    const res = await window.auva.saveExportFile({
      defaultName: `AuvaDesk-KilasBalik-${storyRange}.png`,
      dataBase64,
      kind: 'png',
    });
    if (res.ok) showToast(isId ? `Kilas Balik tersimpan di ${res.path}` : `Recap saved to ${res.path}`);
  };

  if (!stats || stats.totalPlays === 0) {
    return (
      <div className="stage-inner">
        <div className="page-header">
          <div>
            <h1 className="display-title">{copy.you.title}</h1>
            <p className="page-subtitle">{copy.you.subtitle}</p>
          </div>
        </div>
        <div className="state-box">
          <h2 className="state-title">{copy.you.totalPlays}: 0</h2>
          <p className="state-body">{copy.you.emptyStats}</p>
        </div>
      </div>
    );
  }

  const maxHour = Math.max(1, ...stats.hourlyPlays);
  const maxHeat = Math.max(1, ...heatmapDays.map((d) => d.plays));

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.you.title}</h1>
          <p className="page-subtitle">{copy.you.subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setStorySlide(0);
              setStoryOpen(true);
            }}
          >
            <IconFlame size={15} /> {isId ? 'Kilas Balik Story' : 'Story Recap'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              await window.auva.clearHistory();
              await refreshStats();
              showToast(isId ? 'Riwayat putar dihapus.' : 'Listening history cleared.');
            }}
          >
            <IconTrash size={14} /> {copy.you.clearHistory}
          </button>
        </div>
      </div>

      {/* Listener Persona Hero Card (12 Personas) */}
      <section
        className="panel-card"
        style={{
          background: `linear-gradient(135deg, ${persona.color}28, var(--surface) 72%)`,
          borderColor: `${persona.color}66`,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: persona.color, letterSpacing: '0.04em' }}>
              {isId ? 'KARAKTER PENDENGARMU (1 DARI 12)' : 'YOUR LISTENER PERSONA (1 OF 12)'}
            </div>
            <h2 className="display-title" style={{ fontSize: 30, marginTop: 4 }}>
              {isId ? persona.nameId : persona.nameEn}
            </h2>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)', marginTop: 2 }}>
              {isId ? persona.tagId : persona.tagEn}
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--ink-muted)', maxWidth: 580 }}>
              {isId ? persona.descId : persona.descEn}
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
            <span className="streak-chip">
              <IconFlame size={15} /> {streakTier}
            </span>
            <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={() => setShowAllPersonas((v) => !v)}>
              {showAllPersonas ? (isId ? 'Tutup Daftar 12 Karakter' : 'Hide All 12 Personas') : isId ? 'Lihat Semua 12 Karakter' : 'View All 12 Personas'}
            </button>
          </div>
        </div>

        {showAllPersonas && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            {PERSONAS.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-ctrl)',
                  background: p.id === persona.id ? `${p.color}24` : 'var(--bg-recessed)',
                  border: `1px solid ${p.id === persona.id ? p.color : 'var(--border)'}`,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13, color: p.id === persona.id ? p.color : 'var(--ink)' }}>
                  {isId ? p.nameId : p.nameEn}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{isId ? p.tagId : p.tagEn}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real SQLite KPIs */}
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">{copy.you.totalPlays}</div>
          <div className="kpi-value">{stats.totalPlays}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{copy.you.listenTime}</div>
          <div className="kpi-value">{formatDurationSummary(stats.totalPlayedMs, settings.language)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{copy.you.streak}</div>
          <div className="kpi-value">
            {stats.currentStreakDays} {copy.you.days}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{copy.you.uniqueArtists}</div>
          <div className="kpi-value">{stats.uniqueArtists}</div>
        </div>
      </div>

      {/* 24-Hour Clock + 28-Day Heatmap */}
      <div className="eq-layout">
        <section className="panel-card">
          <h2 className="section-title">{copy.you.listeningClock}</h2>
          <div className="clock-chart">
            {stats.hourlyPlays.map((count, hr) => (
              <div key={hr} className="clock-bar-col" title={`${String(hr).padStart(2, '0')}:00 · ${count} ${copy.you.plays}`}>
                <div className="clock-bar" style={{ height: `${Math.max(4, Math.round((count / maxHour) * 86))}px`, opacity: count > 0 ? 1 : 0.22 }} />
                <span className="clock-hour">{hr % 3 === 0 ? String(hr).padStart(2, '0') : ''}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel-card">
          <div className="section-header" style={{ marginBottom: 10 }}>
            <h2 className="section-title">{isId ? 'Aktivitas 28 Hari Terakhir' : '28-Day Activity Heatmap'}</h2>
            <span className="tanya-meta-chip">
              {isId ? `Rekor: ${stats.longestStreakDays} hari` : `Best: ${stats.longestStreakDays}d`}
            </span>
          </div>
          <div className="heatmap-grid">
            {heatmapDays.map((d) => {
              const intensity = d.plays === 0 ? 0 : Math.max(0.25, d.plays / maxHeat);
              return (
                <div
                  key={d.key}
                  className="heatmap-cell"
                  title={`${d.key}: ${d.plays} ${copy.you.plays}`}
                  style={{
                    background: intensity > 0 ? `rgba(var(--glow-rgb), ${intensity.toFixed(2)})` : undefined,
                    color: intensity > 0.55 ? '#ffffff' : undefined,
                  }}
                >
                  {d.label}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Top Songs + Top Artists */}
      <div className="eq-layout">
        <section className="panel-card">
          <div className="section-header">
            <h2 className="section-title">{copy.you.topSongs}</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {stats.topSongs.map(({ song, plays }) => (
              <TrackRow
                key={song.id}
                song={song}
                queueContext={stats.topSongs.map((t) => t.song)}
                trailingExtra={
                  <span className="tanya-meta-chip">
                    {plays} {copy.you.plays}
                  </span>
                }
              />
            ))}
          </div>
        </section>

        <section className="panel-card">
          <div className="section-header">
            <h2 className="section-title">{copy.you.topArtists}</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {stats.topArtists.map((a, idx) => (
              <div key={a.artist} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span className="tanya-meta-chip">#{idx + 1}</span>
                  <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.artist}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)', flexShrink: 0 }}>
                  {a.plays} {copy.you.plays} · {formatDurationSummary(a.playedMs, settings.language)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Searchable Play History with Selective Delete */}
      <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-header" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
          <h2 className="section-title">{copy.you.history} ({filteredHistory.length})</h2>
          <div className="form-row">
            <div className="search-bar-wrap" style={{ padding: '2px 8px' }}>
              <IconSearch size={14} />
              <input
                type="text"
                className="search-input"
                style={{ fontSize: 12.5, minHeight: 28, width: 190 }}
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                placeholder={isId ? 'Cari lagu/artis di riwayat...' : 'Filter history...'}
              />
            </div>
            {historyFilter.trim() && (
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 32 }}
                onClick={async () => {
                  const res = await window.auva.deleteHistoryMatching(historyFilter.trim());
                  await refreshStats();
                  showToast(isId ? `Menghapus ${res.removed} entri riwayat yang cocok.` : `Deleted ${res.removed} matching entries.`);
                  setHistoryFilter('');
                }}
              >
                <IconTrash size={13} /> {isId ? 'Hapus yang cocok' : 'Delete matching'}
              </button>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {filteredHistory.slice(0, 25).map((item) => (
            <TrackRow
              key={item.eventId}
              song={item.song}
              queueContext={filteredHistory.map((h) => h.song)}
              trailingExtra={
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                  {new Date(item.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              }
            />
          ))}
        </div>
      </section>

      {/* Interactive Story-Style Kilas Balik Modal */}
      {storyOpen && (
        <div className="modal-backdrop" onClick={() => setStoryOpen(false)}>
          <div className="modal-box" style={{ width: 'min(540px, 94vw)' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Kilas Balik Story">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div className="preset-chips">
                {(['month', 'quarter', 'year', 'all'] as RecapRange[]).map((r) => (
                  <button key={r} type="button" className={`preset-chip${storyRange === r ? ' active' : ''}`} onClick={() => setStoryRange(r)}>
                    {rangeLabel[r]}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" className="btn-ghost" onClick={toggleMute} title="Mute/Unmute (M)">
                  {muted ? (isId ? 'Suara Mati' : 'Muted') : isId ? 'Musik Latar' : 'BGM On'}
                </button>
                <button type="button" className="icon-btn" onClick={() => setStoryOpen(false)} aria-label="Close">
                  <IconClose size={18} />
                </button>
              </div>
            </div>

            {/* 4 Story Progress Bars */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {[0, 1, 2, 3].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStorySlide(idx)}
                  style={{
                    height: 5,
                    borderRadius: 99,
                    background: idx <= storySlide ? persona.color : 'var(--border-strong)',
                  }}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>

            {/* Slide Body */}
            <div
              className="panel-card"
              style={{
                minHeight: 270,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 12,
                background: `radial-gradient(circle at 20% 20%, ${persona.color}36, var(--bg-recessed) 78%)`,
              }}
            >
              {storySlide === 0 && (
                <>
                  <div style={{ fontSize: 12, fontWeight: 700, color: persona.color }}>1/4 · {rangeLabel[storyRange].toUpperCase()}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 44 }}>{formatDurationSummary(stats.totalPlayedMs, settings.language)}</div>
                  <div style={{ fontSize: 14, color: 'var(--ink-muted)' }}>
                    {stats.totalPlays} {copy.you.plays} · {stats.uniqueSongs} {copy.library.songsUnit} · {stats.uniqueArtists} {copy.you.uniqueArtists}
                  </div>
                </>
              )}
              {storySlide === 1 && (
                <>
                  <div style={{ fontSize: 12, fontWeight: 700, color: persona.color }}>2/4 · {isId ? 'KARAKTER KAMU' : 'YOUR PERSONA'}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 38 }}>{isId ? persona.nameId : persona.nameEn}</div>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>{isId ? persona.tagId : persona.tagEn}</div>
                  <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>{isId ? persona.descId : persona.descEn}</div>
                </>
              )}
              {storySlide === 2 && (
                <>
                  <div style={{ fontSize: 12, fontWeight: 700, color: persona.color }}>3/4 · {isId ? 'JUARA PUTAR' : 'TOP PICKS'}</div>
                  {stats.topArtists[0] && (
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{copy.you.topArtists} #1</div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 28 }}>{stats.topArtists[0].artist}</div>
                    </div>
                  )}
                  {stats.topSongs[0] && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{copy.you.topSongs} #1</div>
                      <div style={{ fontWeight: 700, fontSize: 18 }}>{stats.topSongs[0].song.title}</div>
                      <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{stats.topSongs[0].song.artistNames}</div>
                    </div>
                  )}
                </>
              )}
              {storySlide === 3 && (
                <>
                  <div style={{ fontSize: 12, fontWeight: 700, color: persona.color }}>4/4 · {isId ? 'SIAP DIBAGIKAN' : 'READY TO SHARE'}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 28 }}>{isId ? 'Bagikan Kilas Balik AuvaDesk' : 'Share Your AuvaDesk Recap'}</div>
                  <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>
                    {isId
                      ? 'Simpan kartu resolusi tinggi 1080x1350 PNG atau langsung salin gambar ke papan klip.'
                      : 'Export a crisp 1080x1350 PNG card or copy straight to your clipboard.'}
                  </div>
                  <div className="form-row" style={{ marginTop: 6 }}>
                    <button type="button" className="btn-primary" onClick={() => exportRecapCard(false)}>
                      {isId ? 'Simpan PNG' : 'Save PNG'}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => exportRecapCard(true)}>
                      {isId ? 'Salin Gambar' : 'Copy Image'}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn-secondary" disabled={storySlide === 0} onClick={() => setStorySlide((s) => Math.max(0, s - 1))}>
                &larr; {isId ? 'Sebelumnya' : 'Prev'}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => (storySlide < 3 ? setStorySlide((s) => s + 1) : setStoryOpen(false))}
              >
                {storySlide < 3 ? (isId ? 'Lanjut' : 'Next') : isId ? 'Tutup' : 'Close'} &rarr;
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
