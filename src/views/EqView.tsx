import React, { useEffect, useRef } from 'react';
import { AUTOEQ_PRESETS, EQ_FREQUENCIES } from '@shared/autoeq';
import type { EqConfig } from '@shared/types';
import { audioDsp } from '../audio/dspEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';

function formatHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

export function EqView() {
  const {
    settings,
    updateSettings,
    copy,
    isPlaying,
    sleepRemainingSec,
    sleepEndOfTrack,
    setSleepTimerMinutes,
    showToast,
  } = useApp();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const eq = settings.eq;

  const patchEq = (patch: Partial<EqConfig>) => {
    updateSettings({ eq: { ...eq, ...patch } });
  };

  // Real-time Web Audio spectrum canvas
  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const bars = audioDsp.getSpectrumBars(36);
          const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
          const barW = (w - 24) / bars.length;
          ctx.fillStyle = accent;
          for (let i = 0; i < bars.length; i++) {
            const amp = Math.max(0.05, bars[i]);
            const bh = amp * (h - 16);
            const x = 12 + i * barW + 2;
            const y = h - 8 - bh;
            ctx.globalAlpha = 0.35 + amp * 0.65;
            ctx.fillRect(x, y, Math.max(3, barW - 4), bh);
          }
          ctx.globalAlpha = 1;
        }
      }
      if (isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };
    draw();
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, settings.accentPreset, settings.themeMode]);

  const applyPreset = (id: string) => {
    const p = AUTOEQ_PRESETS.find((x) => x.id === id);
    if (!p) return;
    patchEq({
      enabled: id !== 'flat',
      presetId: p.id,
      presetName: p.name,
      preampDb: p.preampDb,
      bands: [...p.bands],
    });
  };

  const handleImportAutoEq = async () => {
    const res = await window.auva.importAutoEqFile();
    if (res.ok && res.bands) {
      patchEq({
        enabled: true,
        presetId: `custom_${Date.now()}`,
        presetName: res.name || 'Imported AutoEq',
        preampDb: res.preampDb ?? 0,
        bands: res.bands,
      });
      showToast(`Profil AutoEq dimuat: ${res.name}`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const tuningPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'tuning');
  const overEarPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'autoeq-over-ear');
  const inEarPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'autoeq-in-ear');

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.eq.title}</h1>
          <p className="page-subtitle">{copy.eq.subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={handleImportAutoEq}>
            {copy.eq.importAutoEq}
          </button>
          <button type="button" className="btn-secondary" onClick={() => applyPreset('flat')}>
            {copy.eq.resetFlat}
          </button>
          <button
            type="button"
            className={`toggle-switch${eq.enabled ? ' on' : ''}`}
            role="switch"
            aria-checked={eq.enabled}
            aria-label={copy.eq.enableEq}
            onClick={() => patchEq({ enabled: !eq.enabled })}
          >
            <span className="toggle-thumb" />
          </button>
        </div>
      </div>

      {/* Live Web Audio Spectrum */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12.5, color: 'var(--ink-muted)' }}>
          <span>{copy.eq.spectrumTitle}</span>
          <span className="tanya-meta-chip">{eq.presetName}</span>
        </div>
        <canvas ref={canvasRef} className="spectrum-canvas" width={720} height={76} />
      </div>

      <div className="eq-layout">
        {/* 10-Band Parametric Equalizer */}
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 className="section-title">10-Band Parametric EQ</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5, color: 'var(--ink-muted)' }}>
              <span>
                {copy.eq.preamp}: <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink)' }}>{eq.preampDb >= 0 ? '+' : ''}{eq.preampDb.toFixed(1)} dB</strong>
              </span>
              <input
                type="range"
                min={-12}
                max={6}
                step={0.5}
                value={eq.preampDb}
                onChange={(e) => patchEq({ preampDb: parseFloat(e.target.value), enabled: true })}
                style={{ width: 110, accentColor: 'var(--accent)' }}
                aria-label={copy.eq.preamp}
              />
            </label>
          </div>

          <div className="eq-sliders">
            {EQ_FREQUENCIES.map((hz, i) => {
              const db = eq.bands[i] ?? 0;
              return (
                <div key={hz} className="eq-band-col">
                  <span className="eq-db">{db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}</span>
                  <div className="eq-vertical-wrap">
                    <input
                      type="range"
                      className="eq-vertical"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={db}
                      aria-label={`${hz} Hz gain`}
                      onChange={(e) => {
                        const nextBands = [...eq.bands];
                        nextBands[i] = parseFloat(e.target.value);
                        patchEq({
                          enabled: true,
                          presetId: 'custom',
                          presetName: 'Custom',
                          bands: nextBands,
                        });
                      }}
                    />
                  </div>
                  <span className="eq-hz">{formatHz(hz)}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Room & Pace + Crossfade + Sleep Timer */}
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="section-title">{copy.eq.roomAndPace}</h2>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div>
              <div className="setting-label">{copy.eq.speed}</div>
              <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{eq.playbackRate.toFixed(2)}x</div>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.75}
              step={0.05}
              value={eq.playbackRate}
              onChange={(e) => patchEq({ playbackRate: parseFloat(e.target.value) })}
              style={{ width: 130, accentColor: 'var(--accent)' }}
              aria-label={copy.eq.speed}
            />
          </div>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div className="setting-label">{copy.eq.preservePitch}</div>
            <button
              type="button"
              className={`toggle-switch${eq.preservesPitch ? ' on' : ''}`}
              role="switch"
              aria-checked={eq.preservesPitch}
              aria-label={copy.eq.preservePitch}
              onClick={() => patchEq({ preservesPitch: !eq.preservesPitch })}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div>
              <div className="setting-label">{copy.eq.roomAmbience}</div>
              <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{Math.round(eq.roomWet * 100)}%</div>
            </div>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.05}
              value={eq.roomWet}
              onChange={(e) => patchEq({ roomWet: parseFloat(e.target.value) })}
              style={{ width: 130, accentColor: 'var(--accent)' }}
              aria-label={copy.eq.roomAmbience}
            />
          </div>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div>
              <div className="setting-label">{copy.eq.bassWarmth}</div>
              <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{eq.bassWarmthDb >= 0 ? '+' : ''}{eq.bassWarmthDb.toFixed(1)} dB</div>
            </div>
            <input
              type="range"
              min={-6}
              max={10}
              step={0.5}
              value={eq.bassWarmthDb}
              onChange={(e) => patchEq({ bassWarmthDb: parseFloat(e.target.value) })}
              style={{ width: 130, accentColor: 'var(--accent)' }}
              aria-label={copy.eq.bassWarmth}
            />
          </div>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div className="setting-label">{copy.eq.loudness}</div>
            <button
              type="button"
              className={`toggle-switch${eq.loudnessNormalize ? ' on' : ''}`}
              role="switch"
              aria-checked={eq.loudnessNormalize}
              aria-label={copy.eq.loudness}
              onClick={() => patchEq({ loudnessNormalize: !eq.loudnessNormalize })}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="setting-row" style={{ padding: '8px 0' }}>
            <div>
              <div className="setting-label">{copy.eq.crossfade}</div>
              <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{settings.crossfadeSec} s</div>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={settings.crossfadeSec}
              onChange={(e) => updateSettings({ crossfadeSec: parseInt(e.target.value, 10) })}
              style={{ width: 130, accentColor: 'var(--accent)' }}
              aria-label={copy.eq.crossfade}
            />
          </div>

          <div style={{ paddingTop: 6 }}>
            <div className="setting-label" style={{ marginBottom: 8 }}>
              {copy.eq.sleepTimer}
              {sleepRemainingSec !== null && ` (${formatTime(sleepRemainingSec)})`}
            </div>
            <div className="preset-chips">
              <button
                type="button"
                className={`preset-chip${sleepRemainingSec === null && !sleepEndOfTrack ? ' active' : ''}`}
                onClick={() => setSleepTimerMinutes(null)}
              >
                {copy.eq.sleepOff}
              </button>
              {[15, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="preset-chip"
                  onClick={() => setSleepTimerMinutes(m)}
                >
                  {m}m
                </button>
              ))}
              <button
                type="button"
                className={`preset-chip${sleepEndOfTrack ? ' active' : ''}`}
                onClick={() => setSleepTimerMinutes('end')}
              >
                {copy.eq.sleepEndSong}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* AutoEq Presets */}
      <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h3 className="section-title" style={{ fontSize: 16, marginBottom: 10 }}>{copy.eq.presetsTuning}</h3>
          <div className="preset-chips">
            {tuningPresets.map((p) => (
              <button key={p.id} type="button" className={`preset-chip${eq.presetId === p.id ? ' active' : ''}`} onClick={() => applyPreset(p.id)} title={p.notes}>
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="section-title" style={{ fontSize: 16, marginBottom: 10 }}>{copy.eq.presetsOverEar}</h3>
          <div className="preset-chips">
            {overEarPresets.map((p) => (
              <button key={p.id} type="button" className={`preset-chip${eq.presetId === p.id ? ' active' : ''}`} onClick={() => applyPreset(p.id)} title={p.notes}>
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="section-title" style={{ fontSize: 16, marginBottom: 10 }}>{copy.eq.presetsInEar}</h3>
          <div className="preset-chips">
            {inEarPresets.map((p) => (
              <button key={p.id} type="button" className={`preset-chip${eq.presetId === p.id ? ' active' : ''}`} onClick={() => applyPreset(p.id)} title={p.notes}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
