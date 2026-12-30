import React, { useEffect, useRef, useState } from 'react';
import { AUTOEQ_PRESETS, EQ_FREQUENCIES } from '@shared/autoeq';
import type {
  EqConfig,
  EqUserPreset,
  LoudnessTargetLufs,
  SleepStopMode,
  SpeakerProfileId,
  StemMode,
} from '@shared/types';
import { audioDsp, SOUND_STYLE_PRESETS, SPEAKER_PROFILES } from '../audio/dspEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';

function formatHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

const DAY_LABELS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function EqView() {
  const {
    settings,
    updateSettings,
    copy,
    isPlaying,
    sleepRemainingSec,
    sleepEndOfTrack,
    setSleepTimerMinutes,
    extendSleepTimer,
    audioOutputs,
    refreshAudioOutputs,
    selectAudioOutput,
    showToast,
  } = useApp();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [comparingDry, setComparingDry] = useState(false);
  const eq = settings.eq;
  const userPresets = settings.userEqPresets ?? [];
  const isId = settings.language === 'id';
  const bedtime = settings.bedtime ?? { enabled: false, timeHHMM: '23:00', days: [0, 1, 2, 3, 4, 5, 6], stopMode: 'fade' as SleepStopMode };

  const patchEq = (patch: Partial<EqConfig>) => {
    updateSettings({ eq: { ...eq, ...patch } });
  };

  const applySoundStyle = (styleId: EqConfig['soundStyle']) => {
    const def = SOUND_STYLE_PRESETS.find((s) => s.id === styleId);
    if (!def) return;
    patchEq({
      enabled: def.id !== 'asli',
      soundStyle: def.id,
      presetId: `style_${def.id}`,
      presetName: isId ? def.nameId : def.nameEn,
      preampDb: def.preampDb,
      bands: [...def.bands],
      bassWarmthDb: def.bassWarmthDb,
      roomWet: def.roomWet,
      playbackRate: def.playbackRate,
      preservesPitch: def.preservesPitch,
    });
  };

  const handleSaveUserPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = presetNameInput.trim();
    if (!name) return;
    const item: EqUserPreset = {
      id: `user_eq_${Date.now()}`,
      name,
      preampDb: eq.preampDb,
      bands: [...eq.bands],
      bassWarmthDb: eq.bassWarmthDb,
      roomWet: eq.roomWet,
      createdAt: Date.now(),
    };
    await updateSettings({
      userEqPresets: [item, ...userPresets],
      eq: { ...eq, enabled: true, presetId: item.id, presetName: item.name },
    });
    setPresetNameInput('');
    showToast(isId ? `Preset "${name}" tersimpan.` : `Saved preset "${name}".`);
  };

  const applyUserPreset = (p: EqUserPreset) => {
    patchEq({
      enabled: true,
      soundStyle: 'asli',
      presetId: p.id,
      presetName: p.name,
      preampDb: p.preampDb,
      bands: [...p.bands],
      ...(p.bassWarmthDb != null ? { bassWarmthDb: p.bassWarmthDb } : {}),
      ...(p.roomWet != null ? { roomWet: p.roomWet } : {}),
    });
  };

  const deleteUserPreset = async (id: string) => {
    await updateSettings({ userEqPresets: userPresets.filter((p) => p.id !== id) });
    showToast(isId ? 'Preset dihapus.' : 'Preset deleted.');
  };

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
      if (isPlaying) rafId = window.requestAnimationFrame(draw);
    };
    draw();
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, settings.accentPreset, settings.themeMode]);

  const applyPreset = (id: string) => {
    const p = AUTOEQ_PRESETS.find((x) => x.id === id);
    if (!p) return;
    patchEq({
      enabled: id !== 'flat',
      soundStyle: 'asli',
      presetId: p.id,
      presetName: p.name,
      preampDb: p.preampDb,
      bands: [...p.bands],
      playbackRate: 1.0,
      preservesPitch: true,
      roomWet: 0,
      bassWarmthDb: 0,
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

  const startDryCompare = () => {
    setComparingDry(true);
    audioDsp.setCompareDryBypass(true);
  };
  const endDryCompare = () => {
    setComparingDry(false);
    audioDsp.setCompareDryBypass(false);
  };

  const tuningPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'tuning');
  const overEarPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'autoeq-over-ear');
  const inEarPresets = AUTOEQ_PRESETS.filter((p) => p.category === 'autoeq-in-ear');

  const stemOptions: Array<{ id: StemMode; label: string }> = [
    { id: 'full', label: isId ? 'Utuh' : 'Full Mix' },
    { id: 'vocal', label: isId ? 'Vokal' : 'Vocals' },
    { id: 'music', label: isId ? 'Musik (Karaoke)' : 'Instrumental' },
    { id: 'no_bass', label: isId ? 'Tanpa bass' : 'No Bass' },
  ];

  const lufsOptions: Array<{ val: LoudnessTargetLufs; label: string }> = [
    { val: -14, label: isId ? 'Penuh (-14 LUFS)' : 'Full (-14 LUFS)' },
    { val: -16, label: isId ? 'Standar (-16 LUFS)' : 'Standard (-16 LUFS)' },
    { val: -20, label: isId ? 'Tenang (-20 LUFS)' : 'Soft (-20 LUFS)' },
    { val: -23, label: isId ? 'Malam (-23 LUFS)' : 'Night (-23 LUFS)' },
  ];

  const stopModes: Array<{ id: SleepStopMode; label: string }> = [
    { id: 'fade', label: isId ? 'Pudar perlahan' : 'Fade slowly' },
    { id: 'finish_fading', label: isId ? 'Pudar di akhir lagu' : 'Fade at song end' },
    { id: 'finish', label: isId ? 'Setelah lagu selesai' : 'After song ends' },
    { id: 'cut', label: isId ? 'Langsung berhenti' : 'Stop immediately' },
  ];

  return (
    <div className="stage-inner">
      <div className="page-header">
        <div>
          <h1 className="display-title">{copy.eq.title}</h1>
          <p className="page-subtitle">{copy.eq.subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={comparingDry ? 'btn-primary' : 'btn-secondary'}
            onMouseDown={startDryCompare}
            onMouseUp={endDryCompare}
            onMouseLeave={endDryCompare}
            onTouchStart={startDryCompare}
            onTouchEnd={endDryCompare}
            title={isId ? 'Tahan untuk membandingkan dengan suara asli tanpa efek' : 'Hold to compare with dry original sound'}
          >
            {comparingDry ? (isId ? 'Mendengar Asli...' : 'Dry Bypass...') : isId ? 'Dengar Asli (Tahan)' : 'Hold: Compare Dry'}
          </button>
          <button type="button" className="btn-secondary" onClick={handleImportAutoEq}>
            {copy.eq.importAutoEq}
          </button>
          <button type="button" className="btn-secondary" onClick={() => applySoundStyle('asli')}>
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12.5, color: 'var(--ink-muted)', flexWrap: 'wrap', gap: 8 }}>
          <span>{copy.eq.spectrumTitle}</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="tanya-meta-chip">{eq.presetName}</span>
            {eq.stemMode && eq.stemMode !== 'full' && (
              <span className="tanya-meta-chip">Stem: {stemOptions.find((s) => s.id === eq.stemMode)?.label}</span>
            )}
          </div>
        </div>
        <canvas ref={canvasRef} className="spectrum-canvas" width={720} height={76} />
      </div>

      {/* 10 Instant Sound Styles ("Gaya Suara") */}
      <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 className="section-title" style={{ fontSize: 17 }}>{isId ? 'Gaya Suara Instan' : 'Instant Sound Styles'}</h2>
            <p className="setting-desc">
              {isId ? 'Bass tebal, Keliling 8D, Lo-fi kaset, Slowed + reverb, Sped up, hingga Nightcore.' : 'One-click audio styles including 8D spatial, Lo-fi tape, Slowed + reverb, Sped up, and Nightcore.'}
            </p>
          </div>
          <div className="preset-chips">
            {stemOptions.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`preset-chip${(eq.stemMode ?? 'full') === st.id ? ' active' : ''}`}
                onClick={() => patchEq({ stemMode: st.id })}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 10 }}>
          {SOUND_STYLE_PRESETS.map((st) => {
            const active = (eq.soundStyle ?? 'asli') === st.id;
            return (
              <button
                key={st.id}
                type="button"
                className={`panel-card`}
                style={{
                  padding: '12px 14px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  background: active ? 'var(--accent-soft)' : 'var(--bg-recessed)',
                }}
                onClick={() => applySoundStyle(st.id)}
              >
                <div style={{ fontWeight: 700, fontSize: 13.5, color: active ? 'var(--accent-text)' : 'var(--ink)' }}>
                  {isId ? st.nameId : st.nameEn}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                  {isId ? st.descId : st.descEn}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6 Speaker & Listening Environment Profiles + Audio Output Device Picker */}
      <div className="eq-layout">
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title" style={{ fontSize: 16 }}>
            {isId ? 'Profil Speaker & Lingkungan' : 'Speaker & Environment Profiles'}
          </h2>
          <div className="preset-chips">
            {SPEAKER_PROFILES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`preset-chip${(eq.speakerProfile ?? 'none') === sp.id ? ' active' : ''}`}
                onClick={() => patchEq({ speakerProfile: sp.id as SpeakerProfileId })}
                title={isId ? sp.descId : sp.descEn}
              >
                {isId ? sp.nameId : sp.nameEn}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            {(() => {
              const cur = SPEAKER_PROFILES.find((s) => s.id === (eq.speakerProfile ?? 'none'));
              return cur ? (isId ? cur.descId : cur.descEn) : '';
            })()}
          </div>
        </section>

        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title" style={{ fontSize: 16 }}>
              {isId ? 'Perangkat Output & Kenyaringan' : 'Output Device & Loudness'}
            </h2>
            <button type="button" className="btn-ghost" onClick={refreshAudioOutputs} style={{ fontSize: 12 }}>
              {isId ? 'Segarkan' : 'Refresh'}
            </button>
          </div>
          <select
            className="text-input"
            value={settings.audioOutputDeviceId || 'default'}
            onChange={(e) => selectAudioOutput(e.target.value)}
            aria-label={isId ? 'Perangkat output audio' : 'Audio output device'}
          >
            <option value="default">{isId ? 'Ikuti Windows (Bawaan)' : 'Follow Windows (Default)'}</option>
            {audioOutputs
              .filter((d) => d.deviceId !== 'default')
              .map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
          </select>
          <div className="preset-chips">
            {lufsOptions.map((opt) => (
              <button
                key={opt.val}
                type="button"
                className={`preset-chip${(eq.loudnessTargetLufs ?? -16) === opt.val ? ' active' : ''}`}
                onClick={() => patchEq({ loudnessNormalize: true, loudnessTargetLufs: opt.val })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>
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

        {/* Room & Pace + Crossfade + Sleep Timer & Bedtime */}
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">{copy.eq.roomAndPace}</h2>

          <div className="setting-row" style={{ padding: '6px 0' }}>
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

          <div className="setting-row" style={{ padding: '6px 0' }}>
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

          <div className="setting-row" style={{ padding: '6px 0' }}>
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

          <div className="setting-row" style={{ padding: '6px 0' }}>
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

          <div className="setting-row" style={{ padding: '6px 0' }}>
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

          {/* Sleep Timer + 4 Stop Modes */}
          <div style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <div className="setting-label" style={{ marginBottom: 8 }}>
              {copy.eq.sleepTimer}
              {sleepRemainingSec !== null && ` (${formatTime(sleepRemainingSec)})`}
            </div>
            <div className="preset-chips" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className={`preset-chip${sleepRemainingSec === null && !sleepEndOfTrack ? ' active' : ''}`}
                onClick={() => setSleepTimerMinutes(null)}
              >
                {copy.eq.sleepOff}
              </button>
              {[15, 30, 45, 60].map((m) => (
                <button key={m} type="button" className="preset-chip" onClick={() => setSleepTimerMinutes(m)}>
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
              {sleepRemainingSec !== null && (
                <>
                  <button type="button" className="preset-chip" onClick={() => extendSleepTimer(5)}>+5m</button>
                  <button type="button" className="preset-chip" onClick={() => extendSleepTimer(15)}>+15m</button>
                </>
              )}
            </div>
            <div className="preset-chips">
              {stopModes.map((sm) => (
                <button
                  key={sm.id}
                  type="button"
                  className={`preset-chip${(settings.sleepStopMode ?? 'fade') === sm.id ? ' active' : ''}`}
                  onClick={() => updateSettings({ sleepStopMode: sm.id, sleepFadeOut: sm.id === 'fade' || sm.id === 'finish_fading' })}
                >
                  {sm.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scheduled Bedtime ("Jam Tidur") */}
          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <div className="setting-label">{isId ? 'Jam Tidur Otomatis' : 'Scheduled Bedtime'}</div>
                <div className="setting-desc">{isId ? 'Hentikan musik otomatis setiap malam' : 'Stop playback automatically at night'}</div>
              </div>
              <button
                type="button"
                className={`toggle-switch${bedtime.enabled ? ' on' : ''}`}
                role="switch"
                aria-checked={bedtime.enabled}
                onClick={() => updateSettings({ bedtime: { ...bedtime, enabled: !bedtime.enabled } })}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            {bedtime.enabled && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="time"
                    className="text-input"
                    style={{ width: 120 }}
                    value={bedtime.timeHHMM}
                    onChange={(e) => updateSettings({ bedtime: { ...bedtime, timeHHMM: e.target.value } })}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={() => {
                      const d = new Date();
                      const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
                      updateSettings({ bedtime: { ...bedtime, skippedDate: bedtime.skippedDate === key ? undefined : key } });
                    }}
                  >
                    {isId ? 'Lewati malam ini' : 'Skip tonight'}
                  </button>
                </div>
                <div className="preset-chips">
                  {(isId ? DAY_LABELS_ID : DAY_LABELS_EN).map((lbl, dayIdx) => {
                    const on = bedtime.days.includes(dayIdx);
                    return (
                      <button
                        key={lbl}
                        type="button"
                        className={`preset-chip${on ? ' active' : ''}`}
                        onClick={() => {
                          const nextDays = on ? bedtime.days.filter((x) => x !== dayIdx) : [...bedtime.days, dayIdx].sort();
                          updateSettings({ bedtime: { ...bedtime, days: nextDays } });
                        }}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Custom User EQ Presets */}
      <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 className="section-title" style={{ fontSize: 16 }}>
          {isId ? 'Preset Buatan Kamu' : 'Your Custom EQ Presets'}
        </h3>
        <form className="form-row" onSubmit={handleSaveUserPreset}>
          <input
            type="text"
            className="text-input"
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder={isId ? 'Nama preset baru (mis. IEM Malam)...' : 'New preset name (e.g. Late Night IEM)...'}
          />
          <button type="submit" className="btn-primary" disabled={!presetNameInput.trim()}>
            {isId ? 'Simpan EQ Ini' : 'Save Current EQ'}
          </button>
        </form>
        {userPresets.length > 0 && (
          <div className="preset-chips">
            {userPresets.map((up) => (
              <div key={up.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  className={`preset-chip${eq.presetId === up.id ? ' active' : ''}`}
                  onClick={() => applyUserPreset(up)}
                >
                  {up.name}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ minHeight: 26, padding: '0 6px', fontSize: 12 }}
                  onClick={() => deleteUserPreset(up.id)}
                  aria-label={`Delete ${up.name}`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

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
