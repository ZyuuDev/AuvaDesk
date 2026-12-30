import React, { useEffect, useRef, useState } from 'react';
import type {
  BedtimeConfig,
  EqUserPreset,
  LoudnessTargetLufs,
  SleepStopMode,
  SoundStylePresetId,
  SpeakerProfileId,
  StemMode,
} from '@shared/types';
import { AUTOEQ_PRESETS, EQ_FREQUENCIES } from '@shared/autoeq';
import {
  audioDsp,
  SOUND_STYLE_PRESETS,
  SPEAKER_PROFILES,
} from '../audio/dspEngine';
import { useApp } from '../context/AppContext';
import { formatTime } from '../utils/format';
import { IconCheck, IconTimer } from '../components/Icons';

const DEFAULT_BEDTIME: BedtimeConfig = {
  enabled: false,
  timeHHMM: '23:00',
  days: [0, 1, 2, 3, 4, 5, 6],
  stopMode: 'fade',
};

const DAY_LABELS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Custom acoustic waveform SVG curves matching ref_12_eq_real.png */
function SoundStyleCurveSvg({ id, active }: { id: SoundStylePresetId; active: boolean }) {
  const stroke = active ? '#111316' : '#eff1f5';
  const muted = active ? 'rgba(17,19,22,0.35)' : 'rgba(239,241,245,0.35)';
  return (
    <svg viewBox="0 0 180 56" width="100%" height="52" fill="none" aria-hidden="true">
      {id === 'asli' && (
        <>
          <line x1="6" y1="28" x2="174" y2="28" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="90" cy="28" r="4.5" fill={stroke} />
        </>
      )}
      {id === 'bass_tebal' && (
        <path d="M6 32 C 26 8, 48 8, 66 28 C 84 48, 106 48, 124 28 C 142 10, 162 12, 174 28" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
      )}
      {id === 'jernih' && (
        <>
          <path d="M6 42 L 62 42 C 76 42, 82 14, 90 14 C 98 14, 104 42, 118 42 L 174 42" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="90" cy="11" r="3" fill={stroke} />
        </>
      )}
      {id === 'lirih' && (
        <>
          <path d="M6 34 Q 26 24, 46 34 T 86 34 T 126 34 T 166 32" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M164 10 A 8 8 0 1 0 172 22 A 6 6 0 1 1 164 10 Z" stroke={stroke} strokeWidth="1.8" />
        </>
      )}
      {id === 'konser' && (
        <>
          <line x1="6" y1="46" x2="174" y2="46" stroke={muted} strokeWidth="1.6" />
          <path d="M64 46 A 26 26 0 0 1 116 46" stroke={stroke} strokeWidth="2" />
          <path d="M48 46 A 42 42 0 0 1 132 46" stroke={stroke} strokeWidth="1.6" opacity="0.7" />
          <path d="M32 46 A 58 58 0 0 1 148 46" stroke={stroke} strokeWidth="1.3" opacity="0.4" />
        </>
      )}
      {id === 'keliling' && (
        <>
          <ellipse cx="90" cy="28" rx="64" ry="18" stroke={muted} strokeWidth="1.8" />
          <circle cx="90" cy="28" r="6" fill={muted} />
          <circle cx="140" cy="39" r="4.5" fill={stroke} />
        </>
      )}
      {id === 'lofi' && (
        <path
          d="M6 32 H18 V24 H30 V18 H44 V26 H58 V36 H72 V42 H88 V34 H102 V22 H118 V16 H134 V28 H148 V38 H162 V32 H174"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinejoin="miter"
        />
      )}
      {id === 'slowed_reverb' && (
        <>
          <path d="M6 30 C 34 8, 60 8, 90 28 C 120 48, 146 46, 174 26" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M16 32 C 44 12, 70 12, 100 30 C 128 48, 152 44, 174 28" stroke={muted} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M26 34 C 54 16, 80 16, 110 32 C 134 46, 156 42, 174 30" stroke={muted} strokeWidth="1.3" strokeLinecap="round" opacity="0.6" />
        </>
      )}
      {id === 'sped_up' && (
        <path
          d="M6 28 Q 16 10, 26 28 T 46 28 T 66 28 T 86 28 T 106 28 T 126 28 T 146 28 T 166 28"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
      {id === 'nightcore' && (
        <path
          d="M6 28 Q 12 12, 18 28 T 30 28 T 42 28 T 54 28 T 66 28 T 78 28 T 90 28 T 102 28 T 114 28 T 126 28 T 138 28 T 150 28 T 162 28 T 174 28"
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function EqView() {
  const {
    settings,
    updateSettings,
    copy,
    setActiveTab,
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
  const eq = settings.eq;
  const isId = settings.language === 'id';

  const [comparingDry, setComparingDry] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [customMin, setCustomMin] = useState('20');
  const [octaveMode, setOctaveMode] = useState<'low' | 'normal' | 'high'>('normal');

  const bedtime: BedtimeConfig = { ...DEFAULT_BEDTIME, ...(settings.bedtime ?? {}) };
  const activeStyle: SoundStylePresetId = eq.soundStyle || 'asli';
  const activeSpeaker: SpeakerProfileId = eq.speakerProfile || 'none';
  const activeStem: StemMode = eq.stemMode || 'full';
  const activeLufs: LoudnessTargetLufs = eq.loudnessTargetLufs ?? -14;
  const userPresets: EqUserPreset[] = settings.userEqPresets ?? [];

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const bins = audioDsp.getSpectrumBars(36);
          const barW = Math.max(4, Math.floor((w - 18) / bins.length) - 3);
          for (let i = 0; i < bins.length; i++) {
            const amp = isPlaying ? bins[i] : 0.06;
            const bh = Math.max(3, Math.round(amp * (h - 14)));
            ctx.fillStyle = '#eff1f5';
            ctx.globalAlpha = isPlaying ? 0.35 + amp * 0.65 : 0.2;
            ctx.beginPath();
            ctx.roundRect(10 + i * (barW + 3), h - bh - 6, barW, bh, 3);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const patchEq = (patch: Partial<typeof eq>) => {
    updateSettings({ eq: { ...eq, ...patch } });
  };

  const applySoundStyle = (styleId: SoundStylePresetId) => {
    const def = SOUND_STYLE_PRESETS.find((p) => p.id === styleId);
    if (!def) return;
    patchEq({
      enabled: styleId !== 'asli' || activeSpeaker !== 'none' || activeStem !== 'full',
      soundStyle: styleId,
      presetId: styleId === 'asli' ? 'flat' : styleId,
      presetName: isId ? def.nameId : def.nameEn,
      bands: [...def.bands],
      roomWet: def.roomWet,
      bassWarmthDb: def.bassWarmthDb,
      playbackRate: def.playbackRate,
      preservesPitch: def.preservesPitch,
    });
  };

  const startCompareDry = () => {
    setComparingDry(true);
    audioDsp.setCompareDryBypass(true);
  };
  const stopCompareDry = () => {
    setComparingDry(false);
    audioDsp.setCompareDryBypass(false);
  };

  const handleImportAutoEq = async () => {
    const res = await window.auva.importAutoEqFile();
    if (res.ok && res.bands) {
      patchEq({
        enabled: true,
        presetId: 'autoeq',
        presetName: res.name || 'AutoEq',
        preampDb: res.preampDb ?? 0,
        bands: res.bands,
      });
      showToast(isId ? `Profil AutoEq dimuat: ${res.name}` : `AutoEq loaded: ${res.name}`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const saveCustomPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPresetName.trim();
    if (!name) return;
    const preset: EqUserPreset = {
      id: `usr_${Date.now()}`,
      name,
      preampDb: eq.preampDb,
      bands: [...eq.bands],
      bassWarmthDb: eq.bassWarmthDb,
      roomWet: eq.roomWet,
      createdAt: Date.now(),
    };
    await updateSettings({ userEqPresets: [preset, ...userPresets.filter((p) => p.name !== name)].slice(0, 20) });
    setNewPresetName('');
    showToast(isId ? `Preset "${name}" disimpan.` : `Preset "${name}" saved.`);
  };

  const toggleBedtimeDay = (dayIdx: number) => {
    const nextDays = bedtime.days.includes(dayIdx)
      ? bedtime.days.filter((d) => d !== dayIdx)
      : [...bedtime.days, dayIdx].sort((a, b) => a - b);
    updateSettings({ bedtime: { ...bedtime, days: nextDays } });
  };

  return (
    <div className="stage-inner">
      {/* Header matching ref_12_eq_real.png: circular '<' + giant 'Suara' */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <button type="button" className="circle-glass-btn" onClick={() => setActiveTab('home')} aria-label="Back">
            &lsaquo;
          </button>
          <h1 className="display-title">{isId ? 'Suara' : 'Sound'}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn-secondary${comparingDry ? ' active' : ''}`}
            onMouseDown={startCompareDry}
            onMouseUp={stopCompareDry}
            onMouseLeave={stopCompareDry}
          >
            {comparingDry ? (isId ? 'Asli Aktif' : 'Dry Active') : isId ? 'Dengar Asli (Tahan)' : 'Hold to Compare'}
          </button>
          <button type="button" className="btn-secondary" onClick={handleImportAutoEq}>
            {copy.eq.importAutoEq}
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

      {/* 1. GAYA SUARA: 2x5 Visual Waveform SVG Cards (exact ref_12_eq_real.png!) */}
      <section>
        <div className="section-header">
          <h2 className="section-title">{isId ? 'Gaya suara' : 'Sound styles'}</h2>
          <div className="tab-bar" role="group" aria-label="Stem Mode">
            {(
              [
                ['full', isId ? 'Utuh' : 'Full'],
                ['vocal', isId ? 'Vokal' : 'Vocals'],
                ['music', isId ? 'Musik (Karaoke)' : 'Karaoke'],
                ['no_bass', isId ? 'Tanpa bass' : 'No bass'],
              ] as Array<[StemMode, string]>
            ).map(([sm, lbl]) => (
              <button
                key={sm}
                type="button"
                className={`tab-btn${activeStem === sm ? ' active' : ''}`}
                style={{ padding: '6px 14px', fontSize: 12.5 }}
                onClick={() => patchEq({ enabled: sm !== 'full' || eq.enabled, stemMode: sm })}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="sound-wave-grid">
          {SOUND_STYLE_PRESETS.map((st) => {
            const isAct = activeStyle === st.id;
            return (
              <button
                key={st.id}
                type="button"
                className={`sound-wave-card${isAct ? ' active' : ''}`}
                onClick={() => applySoundStyle(st.id)}
              >
                <SoundStyleCurveSvg id={st.id} active={isAct} />
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 15 }}>{st.id === 'keliling' ? '8D' : isId ? st.nameId : st.nameEn}</strong>
                    {isAct && <IconCheck size={15} />}
                  </div>
                  <div className="setting-desc" style={{ fontSize: 12, marginTop: 3 }}>
                    {isId ? st.descId : st.descEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Efek & Kecepatan dan nada (2-Column Glass Cards matching ref_12_eq_real.png) */}
      <div className="eq-layout">
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 className="section-title">{isId ? 'Efek' : 'Effects'}</h2>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
              <span>Reverb</span>
              <span style={{ color: 'var(--ink-muted)' }}>{eq.roomWet === 0 ? (isId ? 'Mati' : 'Off') : `${Math.round(eq.roomWet * 100)}%`}</span>
            </div>
            <input
              type="range"
              className="seek-range"
              min={0}
              max={0.65}
              step={0.02}
              value={eq.roomWet}
              onChange={(e) => patchEq({ enabled: true, roomWet: parseFloat(e.target.value) })}
            />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
              <span>Slowed / sped up</span>
              <span style={{ color: 'var(--ink-muted)' }}>{eq.playbackRate === 1 ? 'Normal' : `${eq.playbackRate.toFixed(2)}x`}</span>
            </div>
            <input
              type="range"
              className="seek-range"
              min={0.6}
              max={1.5}
              step={0.02}
              value={eq.playbackRate}
              onChange={(e) => patchEq({ playbackRate: parseFloat(e.target.value), preservesPitch: false })}
            />
            <div className="setting-desc" style={{ marginTop: 8 }}>
              {isId ? 'Mengubah tempo dan nada sekaligus.' : 'Changes tempo and pitch together.'}
            </div>
          </div>
        </section>

        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 className="section-title">{isId ? 'Kecepatan dan nada' : 'Speed and pitch'}</h2>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
              <span>{isId ? 'Kecepatan' : 'Speed'}</span>
              <span style={{ color: 'var(--ink-muted)' }}>{eq.playbackRate.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              className="seek-range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={eq.playbackRate}
              onChange={(e) => patchEq({ playbackRate: parseFloat(e.target.value), preservesPitch: true })}
            />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
              <span>{isId ? 'Kehangatan Bass' : 'Bass Warmth'}</span>
              <span style={{ color: 'var(--ink-muted)' }}>{eq.bassWarmthDb === 0 ? 'Asli' : `${eq.bassWarmthDb > 0 ? '+' : ''}${eq.bassWarmthDb} dB`}</span>
            </div>
            <input
              type="range"
              className="seek-range"
              min={-6}
              max={10}
              step={1}
              value={eq.bassWarmthDb}
              onChange={(e) => patchEq({ enabled: true, bassWarmthDb: parseInt(e.target.value, 10) })}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 13.5 }}>{isId ? 'Oktaf' : 'Octave'}</span>
            <div className="tab-bar">
              {(
                [
                  ['low', isId ? 'Lebih rendah' : 'Lower', 0.84],
                  ['normal', 'Asli', 1.0],
                  ['high', isId ? 'Lebih tinggi' : 'Higher', 1.18],
                ] as const
              ).map(([k, lbl, rate]) => (
                <button
                  key={k}
                  type="button"
                  className={`tab-btn${octaveMode === k ? ' active' : ''}`}
                  style={{ padding: '6px 14px', fontSize: 12.5 }}
                  onClick={() => {
                    setOctaveMode(k);
                    patchEq({ playbackRate: rate, preservesPitch: false });
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 3. Profil Speaker + Perangkat Output & LUFS */}
      <div className="eq-layout">
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="section-title">{isId ? 'Profil Speaker & Lingkungan' : 'Speaker & Environment Profiles'}</h2>
          <div className="preset-chips">
            {SPEAKER_PROFILES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`preset-chip${activeSpeaker === sp.id ? ' active' : ''}`}
                onClick={() => patchEq({ enabled: sp.id !== 'none' || eq.enabled, speakerProfile: sp.id })}
              >
                {isId ? sp.nameId : sp.nameEn}
              </button>
            ))}
          </div>
        </section>

        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">{isId ? 'Perangkat Output & Kenyaringan' : 'Audio Output & Loudness'}</h2>
            <button type="button" className="btn-ghost" onClick={refreshAudioOutputs}>
              {isId ? 'Segarkan' : 'Refresh'}
            </button>
          </div>
          <select
            className="select-input"
            style={{ width: '100%' }}
            value={settings.audioOutputDeviceId || 'default'}
            onChange={(e) => selectAudioOutput(e.target.value)}
          >
            <option value="default">{isId ? 'Ikuti Windows (Bawaan)' : 'Follow Windows (Default)'}</option>
            {audioOutputs.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>{dev.label}</option>
            ))}
          </select>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="setting-label" style={{ fontSize: 13 }}>Target LUFS</span>
            <div className="preset-chips">
              {([-14, -16, -20, -23] as LoudnessTargetLufs[]).map((lufs) => (
                <button
                  key={lufs}
                  type="button"
                  className={`preset-chip${activeLufs === lufs ? ' active' : ''}`}
                  onClick={() => patchEq({ loudnessNormalize: true, loudnessTargetLufs: lufs })}
                >
                  {lufs} LUFS
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 4. 10-Band EQ + Spectrum + Sleep Timer & Jam Tidur */}
      <div className="eq-layout">
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title">10-Band Equalizer</h2>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => patchEq({ enabled: false, presetId: 'flat', presetName: 'Flat', preampDb: 0, bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], soundStyle: 'asli' })}
            >
              Reset Flat
            </button>
          </div>
          <canvas ref={canvasRef} width={520} height={70} className="spectrum-canvas" />
          <div className="eq-sliders">
            {EQ_FREQUENCIES.map((freq, idx) => (
              <div key={freq} className="eq-band-col">
                <span className="eq-db">{eq.bands[idx] > 0 ? `+${eq.bands[idx]}` : eq.bands[idx]}</span>
                <div className="eq-vertical-wrap">
                  <input
                    type="range"
                    className="eq-vertical"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={eq.bands[idx]}
                    onChange={(e) => {
                      const next = [...eq.bands];
                      next[idx] = parseFloat(e.target.value);
                      patchEq({ enabled: true, presetId: 'custom', presetName: 'Custom', bands: next });
                    }}
                  />
                </div>
                <span className="eq-hz">{freq >= 1000 ? `${freq / 1000}k` : freq}</span>
              </div>
            ))}
          </div>
          <div className="preset-chips">
            {AUTOEQ_PRESETS.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`preset-chip${eq.presetId === p.id ? ' active' : ''}`}
                onClick={() => patchEq({ enabled: p.id !== 'flat', presetId: p.id, presetName: p.name, preampDb: p.preampDb, bands: [...p.bands] })}
              >
                {p.name}
              </button>
            ))}
          </div>
          <form className="form-row" onSubmit={saveCustomPreset}>
            <input
              type="text"
              className="text-input"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder={isId ? 'Simpan preset kustom...' : 'Save custom preset...'}
            />
            <button type="submit" className="btn-secondary" disabled={!newPresetName.trim()}>
              {isId ? 'Simpan' : 'Save'}
            </button>
          </form>
        </section>

        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <IconTimer size={18} /> {copy.eq.sleepTimer}
            </h2>
            {(sleepRemainingSec !== null || sleepEndOfTrack) && (
              <span className="tanya-meta-chip">{sleepEndOfTrack ? 'Akhir lagu' : formatTime(sleepRemainingSec)}</span>
            )}
          </div>
          <div className="preset-chips">
            {[10, 15, 30, 45, 60].map((m) => (
              <button key={m} type="button" className="preset-chip" onClick={() => setSleepTimerMinutes(m)}>
                {m}m
              </button>
            ))}
            <button type="button" className={`preset-chip${sleepEndOfTrack ? ' active' : ''}`} onClick={() => setSleepTimerMinutes('end')}>
              {isId ? 'Akhir lagu' : 'End of track'}
            </button>
            {(sleepRemainingSec !== null || sleepEndOfTrack) && (
              <>
                <button type="button" className="preset-chip" onClick={() => extendSleepTimer(5)}>+5m</button>
                <button type="button" className="preset-chip" onClick={() => extendSleepTimer(15)}>+15m</button>
                <button type="button" className="preset-chip" onClick={() => setSleepTimerMinutes(null)}>Off</button>
              </>
            )}
          </div>

          <div className="form-row">
            <input type="number" className="text-input" style={{ maxWidth: 110 }} min={1} max={240} value={customMin} onChange={(e) => setCustomMin(e.target.value)} />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const n = parseInt(customMin, 10);
                if (n > 0) setSleepTimerMinutes(n);
              }}
            >
              {isId ? 'Set Menit' : 'Set Min'}
            </button>
            <select
              className="select-input"
              value={settings.sleepStopMode || 'fade'}
              onChange={(e) => updateSettings({ sleepStopMode: e.target.value as SleepStopMode })}
            >
              <option value="fade">{isId ? 'Mengecil pelan' : 'Fade out'}</option>
              <option value="finish">{isId ? 'Tunggu lagu habis' : 'Finish track'}</option>
              <option value="cut">{isId ? 'Berhenti langsung' : 'Cut immediately'}</option>
            </select>
          </div>

          {/* Jam Tidur Terjadwal */}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="setting-label">{isId ? 'Jam Tidur Terjadwal' : 'Scheduled Bedtime'}</span>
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
            <div className="form-row">
              <input
                type="time"
                className="text-input"
                style={{ maxWidth: 140 }}
                value={bedtime.timeHHMM}
                onChange={(e) => updateSettings({ bedtime: { ...bedtime, timeHHMM: e.target.value } })}
              />
              <div className="preset-chips">
                {(isId ? DAY_LABELS_ID : DAY_LABELS_EN).map((lbl, idx) => (
                  <button
                    key={lbl}
                    type="button"
                    className={`preset-chip${bedtime.days.includes(idx) ? ' active' : ''}`}
                    style={{ padding: '4px 9px', fontSize: 11.5 }}
                    onClick={() => toggleBedtimeDay(idx)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
