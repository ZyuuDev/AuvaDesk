import React, { useEffect, useRef, useState } from 'react';
import type {
  EqUserPreset,
  LoudnessTargetLufs,
  SoundStylePresetId,
  SpeakerProfileId,
  StemMode,
} from '@shared/types';
import { AUTOEQ_PRESETS, EQ_FREQUENCIES } from '@shared/autoeq';
import { audioDsp, SOUND_STYLE_PRESETS, SPEAKER_PROFILES } from '../audio/dspEngine';
import { useApp } from '../context/AppContext';
import { IconBack, IconCheck } from '../components/Icons';
import { SoundWaveCanvas } from '../components/CanvasVisuals';

export function EqView() {
  const {
    settings,
    updateSettings,
    goBack,
    isPlaying,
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
  const [showAdvancedEq, setShowAdvancedEq] = useState(false);
  const [hoveredStyle, setHoveredStyle] = useState<SoundStylePresetId | null>(null);

  const activeStyle: SoundStylePresetId = eq.soundStyle || 'asli';
  const activeSpeaker: SpeakerProfileId = eq.speakerProfile || 'none';
  const activeStem: StemMode = eq.stemMode || 'full';
  const activeLufs: LoudnessTargetLufs = eq.loudnessTargetLufs ?? -14;
  const pitchSemi = eq.pitchSemitones ?? 0;
  const userPresets: EqUserPreset[] = settings.userEqPresets ?? [];

  useEffect(() => {
    if (!showAdvancedEq) return;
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
  }, [isPlaying, showAdvancedEq]);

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
      pitchSemitones: 0,
    });
  };

  const resetAllSound = () => {
    patchEq({
      enabled: false,
      soundStyle: 'asli',
      speakerProfile: 'none',
      stemMode: 'full',
      presetId: 'flat',
      presetName: 'Asli',
      preampDb: 0,
      bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      roomWet: 0,
      bassWarmthDb: 0,
      playbackRate: 1.0,
      pitchSemitones: 0,
      preservesPitch: true,
    });
    showToast(isId ? 'Semua pengaturan suara diatur ulang.' : 'All sound settings reset.');
  };

  const isModified =
    activeStyle !== 'asli' ||
    activeSpeaker !== 'none' ||
    activeStem !== 'full' ||
    eq.roomWet > 0.01 ||
    Math.abs(eq.playbackRate - 1) > 0.01 ||
    pitchSemi !== 0;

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

  const reverbPct = Math.round((eq.roomWet / 0.65) * 100);
  const varispeedPct = ((eq.playbackRate - 0.65) / (1.5 - 0.65)) * 100;
  const speedPct = ((eq.playbackRate - 0.6) / (1.5 - 0.6)) * 100;
  const pitchPct = ((pitchSemi + 6) / 12) * 100;

  return (
    <div className="page-stack">
      {/* CLEAN HEADER MATCHING ref_12_eq_real.png: circular '<' + giant 'Suara' */}
      <div className="page-header-row">
        <div className="page-header-left">
          <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
            <IconBack size={18} />
          </button>
          <h1 className="display-title">{isId ? 'Suara' : 'Sound'}</h1>
        </div>

        {isModified && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className={`btn-secondary${comparingDry ? ' active' : ''}`}
              onPointerDown={() => {
                setComparingDry(true);
                audioDsp.setCompareDryBypass(true);
              }}
              onPointerUp={() => {
                setComparingDry(false);
                audioDsp.setCompareDryBypass(false);
              }}
              onPointerLeave={() => {
                if (comparingDry) {
                  setComparingDry(false);
                  audioDsp.setCompareDryBypass(false);
                }
              }}
              title={isId ? 'Tahan untuk membandingkan' : 'Hold to compare'}
            >
              {comparingDry ? (isId ? 'ASLI' : 'DRY') : (isId ? 'Dengar asli' : 'Hold to compare')}
            </button>
            <button type="button" className="btn-secondary" onClick={resetAllSound}>
              {isId ? 'Atur ulang semua' : 'Reset all'}
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: GAYA SUARA (exact 2x5 wide edge-to-edge SVG waveform cards!) */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="section-title">{isId ? 'Gaya suara' : 'Sound style'}</h2>
        <div className="sound-wave-grid">
          {SOUND_STYLE_PRESETS.map((st) => {
            const active = activeStyle === st.id;
            return (
              <button
                key={st.id}
                type="button"
                className={`sound-wave-card${active ? ' active' : ''}`}
                onClick={() => applySoundStyle(st.id)}
                onMouseEnter={() => setHoveredStyle(st.id)}
                onMouseLeave={() => setHoveredStyle((cur) => (cur === st.id ? null : cur))}
              >
                <div className="sound-wave-svg-wrap">
                  <SoundWaveCanvas id={st.id} active={active} hovered={hoveredStyle === st.id} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.2 }}>
                      {isId ? st.nameId : st.nameEn}
                    </div>
                    <div className="setting-desc" style={{ marginTop: 3, fontSize: 11.5, lineHeight: 1.3 }}>
                      {isId ? st.descId : st.descEn}
                    </div>
                  </div>
                  {active && <IconCheck size={16} />}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: EXACT 2-COLUMN EFEK + KECEPATAN DAN NADA WITH THUMB-LESS WHITE BAR SLIDERS */}
      <section className="eq-layout">
        <div className="panel-card">
          <h2 className="section-title">{isId ? 'Efek' : 'Effects'}</h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600 }}>
              <span>Reverb</span>
              <span style={{ color: 'var(--ink-muted)' }}>
                {eq.roomWet <= 0.01 ? (isId ? 'Mati' : 'Off') : `${reverbPct}%`}
              </span>
            </div>
            <div className="bar-slider-wrap thick">
              <div className="bar-slider-track">
                <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, reverbPct))}%` }} />
              </div>
              <input
                type="range"
                className="bar-slider-input"
                min={0}
                max={0.65}
                step={0.02}
                value={eq.roomWet}
                onChange={(e) => patchEq({ enabled: true, roomWet: parseFloat(e.target.value) })}
                aria-label="Reverb"
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600 }}>
              <span>Slowed / sped up</span>
              <span style={{ color: 'var(--ink-muted)' }}>
                {Math.abs(eq.playbackRate - 1) < 0.01 && eq.preservesPitch
                  ? 'Normal'
                  : `${eq.playbackRate > 1 ? '+' : ''}${Math.round((eq.playbackRate - 1) * 100)}%`}
              </span>
            </div>
            <div className="bar-slider-wrap thick">
              <div className="bar-slider-track">
                <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, varispeedPct))}%` }} />
              </div>
              <input
                type="range"
                className="bar-slider-input"
                min={0.65}
                max={1.5}
                step={0.02}
                value={eq.playbackRate}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  patchEq({ enabled: true, playbackRate: v, preservesPitch: Math.abs(v - 1) < 0.01 });
                }}
                aria-label="Slowed or sped up"
              />
            </div>
            <div className="setting-desc">
              {isId ? 'Mengubah tempo dan nada sekaligus.' : 'Changes tempo and pitch together.'}
            </div>
          </div>
        </div>

        <div className="panel-card">
          <h2 className="section-title">{isId ? 'Kecepatan dan nada' : 'Speed & pitch'}</h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600 }}>
              <span>{isId ? 'Kecepatan' : 'Speed'}</span>
              <span style={{ color: 'var(--ink-muted)' }}>{eq.playbackRate.toFixed(1).replace('.', ',')}×</span>
            </div>
            <div className="bar-slider-wrap thick">
              <div className="bar-slider-track">
                <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, speedPct))}%` }} />
              </div>
              <input
                type="range"
                className="bar-slider-input"
                min={0.6}
                max={1.5}
                step={0.05}
                value={eq.playbackRate}
                onChange={(e) => patchEq({ playbackRate: parseFloat(e.target.value), preservesPitch: true })}
                aria-label="Kecepatan"
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600 }}>
              <span>{isId ? 'Nada' : 'Pitch'}</span>
              <span style={{ color: 'var(--ink-muted)' }}>
                {pitchSemi === 0 ? 'Asli' : `${pitchSemi > 0 ? '+' : ''}${pitchSemi} semiton`}
              </span>
            </div>
            <div className="bar-slider-wrap thick">
              <div className="bar-slider-track">
                <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, pitchPct))}%` }} />
              </div>
              <input
                type="range"
                className="bar-slider-input"
                min={-6}
                max={6}
                step={1}
                value={pitchSemi}
                onChange={(e) => {
                  const st = parseInt(e.target.value, 10);
                  const rateFromSemi = Number(Math.pow(2, st / 12).toFixed(3));
                  patchEq({
                    enabled: true,
                    pitchSemitones: st,
                    playbackRate: st === 0 ? 1.0 : rateFromSemi,
                    preservesPitch: st === 0,
                  });
                }}
                aria-label="Nada"
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{isId ? 'Oktaf' : 'Octave'}</span>
            <div className="tab-bar">
              {(
                [
                  [-4, isId ? 'Lebih rendah' : 'Lower'],
                  [0, isId ? 'Asli' : 'Original'],
                  [4, isId ? 'Lebih tinggi' : 'Higher'],
                ] as Array<[number, string]>
              ).map(([semi, lbl]) => {
                const active = (semi === 0 && pitchSemi === 0) || (semi < 0 && pitchSemi < 0) || (semi > 0 && pitchSemi > 0);
                return (
                  <button
                    key={semi}
                    type="button"
                    className={`tab-btn${active ? ' active' : ''}`}
                    onClick={() => {
                      const rate = semi === 0 ? 1.0 : Number(Math.pow(2, semi / 12).toFixed(3));
                      patchEq({ enabled: semi !== 0, pitchSemitones: semi, playbackRate: rate, preservesPitch: semi === 0 });
                    }}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: PROFIL PERANGKAT, STEM & NORMALISASI */}
      <section className="eq-layout">
        <div className="panel-card">
          <h2 className="section-title">{isId ? 'Profil lingkungan & speaker' : 'Speaker & environment'}</h2>
          <div className="preset-chips">
            {SPEAKER_PROFILES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`preset-chip${activeSpeaker === sp.id ? ' active' : ''}`}
                onClick={() => patchEq({ enabled: sp.id !== 'none' || activeStyle !== 'asli', speakerProfile: sp.id })}
                title={isId ? sp.descId : sp.descEn}
              >
                {isId ? sp.nameId : sp.nameEn}
              </button>
            ))}
          </div>

          <div className="setting-row" style={{ paddingBottom: 0 }}>
            <div>
              <div className="setting-label">{isId ? 'Pemisah stem langsung' : 'Live stem isolation'}</div>
              <div className="setting-desc">{isId ? 'Pisahkan vokal, karaoke, atau kurangi bass.' : 'Isolate vocals, karaoke, or cut bass.'}</div>
            </div>
            <div className="tab-bar">
              {(
                [
                  ['full', 'Utuh'],
                  ['vocal', 'Vokal'],
                  ['music', 'Musik'],
                  ['no_bass', 'Tanpa bass'],
                ] as Array<[StemMode, string]>
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  className={`tab-btn${activeStem === m ? ' active' : ''}`}
                  onClick={() => patchEq({ enabled: m !== 'full' || activeStyle !== 'asli', stemMode: m })}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="panel-card">
          <h2 className="section-title">{isId ? 'Kenyaringan & keluaran suara' : 'Loudness & output device'}</h2>

          <div className="preset-chips">
            {(
              [
                [-14, 'Penuh (-14 LUFS)'],
                [-16, 'Standar (-16 LUFS)'],
                [-20, 'Tenang (-20 LUFS)'],
                [-23, 'Malam (-23 LUFS)'],
              ] as Array<[LoudnessTargetLufs, string]>
            ).map(([lufs, lbl]) => (
              <button
                key={lufs}
                type="button"
                className={`preset-chip${activeLufs === lufs ? ' active' : ''}`}
                onClick={() => patchEq({ loudnessNormalize: true, loudnessTargetLufs: lufs })}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">{isId ? 'Perangkat output audio' : 'Audio output device'}</div>
              <div className="setting-desc">{isId ? 'Arahkan suara ke speaker atau headphone tertentu.' : 'Route audio to a specific device.'}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                className="text-input"
                style={{ height: 34, maxWidth: 210 }}
                value={settings.audioOutputDeviceId || 'default'}
                onFocus={refreshAudioOutputs}
                onChange={(e) => selectAudioOutput(e.target.value)}
              >
                <option value="default">Ikuti Windows (Default)</option>
                {audioOutputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="setting-row" style={{ paddingBottom: 0 }}>
            <div>
              <div className="setting-label">{isId ? 'Jeda saat headphone dicabut' : 'Pause when headphones disconnect'}</div>
              <div className="setting-desc">{isId ? 'Otomatis menjeda lagu saat kabel atau Bluetooth terputus.' : 'Auto-pause on audio output removal.'}</div>
            </div>
            <button
              type="button"
              className={`toggle-switch${settings.pauseOnHeadphoneUnplug !== false ? ' on' : ''}`}
              onClick={() => updateSettings({ pauseOnHeadphoneUnplug: !(settings.pauseOnHeadphoneUnplug !== false) })}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 4: EQUALIZER 10-BAND & AUTOEQ (clean collapsible studio panel) */}
      <section className="panel-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="section-title">Equalizer 10-Band &amp; AutoEq</h2>
            <p className="setting-desc">{eq.presetName || 'Datar'}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={handleImportAutoEq}>
              {isId ? 'Impor AutoEq (.txt)' : 'Import AutoEq (.txt)'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setShowAdvancedEq((v) => !v)}>
              {showAdvancedEq ? (isId ? 'Sembunyikan' : 'Hide') : (isId ? 'Buka 10-Band EQ' : 'Open 10-Band EQ')}
            </button>
            <button
              type="button"
              className={`toggle-switch${eq.enabled ? ' on' : ''}`}
              onClick={() => patchEq({ enabled: !eq.enabled })}
              aria-label="Aktifkan EQ"
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </div>

        {showAdvancedEq && (
          <>
            <canvas ref={canvasRef} className="spectrum-canvas" width={720} height={68} />

            <div className="preset-chips">
              {AUTOEQ_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`preset-chip${eq.presetId === p.id ? ' active' : ''}`}
                  onClick={() =>
                    patchEq({
                      enabled: true,
                      presetId: p.id,
                      presetName: p.name,
                      preampDb: p.preampDb,
                      bands: [...p.bands],
                    })
                  }
                >
                  {p.name}
                </button>
              ))}
              {userPresets.map((up) => (
                <button
                  key={up.id}
                  type="button"
                  className={`preset-chip${eq.presetId === up.id ? ' active' : ''}`}
                  onClick={() =>
                    patchEq({
                      enabled: true,
                      presetId: up.id,
                      presetName: up.name,
                      preampDb: up.preampDb,
                      bands: [...up.bands],
                    })
                  }
                >
                  {up.name}
                </button>
              ))}
            </div>

            <div className="eq-sliders">
              {EQ_FREQUENCIES.map((hz, idx) => (
                <div key={hz} className="eq-band-col">
                  <span className="eq-db">
                    {eq.bands[idx] > 0 ? '+' : ''}
                    {eq.bands[idx].toFixed(1)}
                  </span>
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
                        patchEq({ enabled: true, presetId: 'custom', presetName: 'Kustom', bands: next });
                      }}
                    />
                  </div>
                  <span className="eq-hz">{hz >= 1000 ? `${hz / 1000}k` : hz}</span>
                </div>
              ))}
            </div>

            <form className="form-row" onSubmit={saveCustomPreset}>
              <input
                type="text"
                className="text-input"
                style={{ flex: 1 }}
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder={isId ? 'Simpan kurva sebagai preset baru...' : 'Save curve as preset...'}
              />
              <button type="submit" className="btn-secondary">
                {isId ? 'Simpan preset' : 'Save preset'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
