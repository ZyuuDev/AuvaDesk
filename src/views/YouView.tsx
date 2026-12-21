import React from 'react';
import { useApp } from '../context/AppContext';
import { formatDurationSummary } from '../utils/format';
import { IconFlame, IconTrash } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

export function YouView() {
  const { settings, copy, stats, refreshStats, setOverlay, showToast } = useApp();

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

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.you.title}</h1>
          <p className="page-subtitle">{copy.you.subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn-primary" onClick={() => setOverlay('recap')}>
            <IconFlame size={15} /> {copy.you.recapBtn}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              await window.auva.clearHistory();
              await refreshStats();
              showToast(settings.language === 'id' ? 'Riwayat putar dihapus.' : 'Listening history cleared.');
            }}
          >
            <IconTrash size={14} /> {copy.you.clearHistory}
          </button>
        </div>
      </div>

      {/* Real SQLite KPIs (Zero fake data per R-17) */}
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

      {/* 24-Hour Listening Clock */}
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

      {/* Recent Play History */}
      <section className="panel-card">
        <div className="section-header">
          <h2 className="section-title">{copy.you.history}</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {stats.recentHistory.slice(0, 15).map((item) => (
            <TrackRow
              key={item.eventId}
              song={item.song}
              queueContext={stats.recentHistory.map((h) => h.song)}
              trailingExtra={
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                  {new Date(item.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}
