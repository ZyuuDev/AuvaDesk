import React, { useEffect, useState } from 'react';
import type {
  AccentPreset,
  IslandConfig,
  IslandSkin,
  IslandSlot,
  MiniPlayerConfig,
  MiniPlayerShape,
  MiniPlayerSkin,
  RomanizeScripts,
  ThemeMode,
  TranslationProvider,
} from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconBack,
  IconBolt,
  IconBox,
  IconChevronRight,
  IconClose,
  IconContrast,
  IconCopy,
  IconDisk,
  IconGlobe,
  IconHome,
  IconImport,
  IconInfo,
  IconIsland,
  IconLyrics,
  IconMini,
  IconPlay,
  IconSearch,
  IconShield,
  IconUser,
  IconWave,
  IconWindow,
} from '../components/Icons';

const DEFAULT_ISLAND: IslandConfig = {
  skin: 'glass',
  leftSlot: 'cover',
  rightSlot: 'eq',
  coverShape: 'circle',
  visualizer: 'bars',
  progressStyle: 'edge',
  lyricsMode: 'line',
  wheelAction: 'volume',
  idleMode: 'clock',
  notchCurve: true,
  marqueeTitle: true,
  edgeGlow: true,
  hideFromCapture: false,
  openOn: 'hover',
  hotkey: 'Ctrl+Alt+I',
  position: 'center',
};

const DEFAULT_MINI: MiniPlayerConfig = {
  shape: 'card',
  skin: 'glass',
  coverShape: 'square',
  tilt3d: true,
  snapEdge: true,
  lockPosition: false,
  alwaysOnTop: true,
  autoDimSec: 0,
  wheelAction: 'volume',
  hideFromCapture: false,
  showLyricsInTitle: false,
};

const DEFAULT_SCRIPTS: RomanizeScripts = {
  korean: true,
  japanese: true,
  chinese: true,
  thai: true,
  cyrillic: true,
  devanagari: true,
  greek: true,
  arabic: true,
};

const ACCENTS: Array<{ id: AccentPreset; hex: string; name: string }> = [
  { id: 'ocean', hex: '#3b95d2', name: 'Biru' },
  { id: 'matcha', hex: '#22c55e', name: 'Hijau' },
  { id: 'gold', hex: '#eab308', name: 'Kuning' },
  { id: 'senja', hex: '#f97316', name: 'Jingga' },
  { id: 'ruby', hex: '#ef4444', name: 'Merah' },
  { id: 'sakura', hex: '#ec4899', name: 'Merah muda' },
  { id: 'kopi', hex: '#a855f7', name: 'Ungu' },
  { id: 'mono', hex: '#94a3b8', name: 'Abu-abu' },
];

export function SettingsView() {
  const {
    settings,
    updateSettings,
    settingsSection,
    setSettingsSection,
    setActiveTab,
    goBack,
    setOverlay,
    currentSong,
    updateState,
    checkForUpdates,
    downloadUpdate,
    installUpdateNow,
    islandOpen,
    toggleDesktopIsland,
    miniPlayerOpen,
    toggleMiniPlayer,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [searchQ, setSearchQ] = useState('');
  const [islandTab, setIslandTab] = useState<'gaya' | 'isi' | 'laku'>('gaya');
  const [miniTab, setMiniTab] = useState<'gaya' | 'isi' | 'laku'>('gaya');
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [licensesList, setLicensesList] = useState<Array<{ id: string; name: string; group: string; licence: string; detail: string }>>([]);
  const [sysInfo, setSysInfo] = useState<Awaited<ReturnType<typeof window.auva.getSystemInfo>> | null>(null);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof window.auva.getStorageStats>> | null>(null);

  const islandCfg: IslandConfig = { ...DEFAULT_ISLAND, ...(settings.islandConfig ?? {}) };
  const miniCfg: MiniPlayerConfig = { ...DEFAULT_MINI, ...(settings.miniPlayerConfig ?? {}) };
  const scriptsCfg: RomanizeScripts = { ...DEFAULT_SCRIPTS, ...(settings.romanizeScripts ?? {}) };

  useEffect(() => {
    if (!recordingHotkey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingHotkey(false);
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      const mainKey = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (parts.length === 0) {
        showToast('Gunakan minimal satu tombol pengubah (Ctrl / Alt / Shift).');
        return;
      }
      parts.push(mainKey);
      const combo = parts.join('+');
      updateSettings({ islandConfig: { ...islandCfg, hotkey: combo } });
      setRecordingHotkey(false);
      showToast(`Pintasan Dynamic Island diatur ke ${combo}.`);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingHotkey, islandCfg, updateSettings, showToast]);

  useEffect(() => {
    if (settingsSection === 'about') window.auva?.getSystemInfo().then(setSysInfo).catch(() => {});
    if (settingsSection === 'storage') window.auva?.getStorageStats().then(setStorage).catch(() => {});
  }, [settingsSection]);

  const validSections = new Set([
    'look',
    'home',
    'lyrics',
    'island',
    'mini',
    'play',
    'content',
    'privacy',
    'windows',
    'storage',
    'backup',
    'about',
  ]);
  const activeSec = validSections.has(settingsSection) ? settingsSection : 'look';

  const navGroups: Array<Array<{ id: string; label: string; icon: React.ReactNode; route?: 'eq' | 'performance' | 'account' | 'import' }>> = [
    [
      { id: 'look', label: 'Tampilan', icon: <IconContrast size={16} /> },
      { id: 'home', label: 'Beranda', icon: <IconHome size={16} /> },
      { id: 'lyrics', label: 'Lirik', icon: <IconLyrics size={16} /> },
      { id: 'island', label: 'Dynamic Island', icon: <IconIsland size={16} /> },
      { id: 'mini', label: 'Pemutar mini', icon: <IconMini size={16} /> },
    ],
    [
      { id: 'play', label: 'Pemutaran', icon: <IconPlay size={15} /> },
      { id: 'sound_link', label: 'Suara', icon: <IconWave size={16} />, route: 'eq' },
      { id: 'perf_link', label: 'Performa', icon: <IconBolt size={16} />, route: 'performance' },
    ],
    [
      { id: 'content', label: 'Konten', icon: <IconGlobe size={16} /> },
      { id: 'privacy', label: 'Privasi dan riwayat', icon: <IconShield size={16} /> },
    ],
    [
      { id: 'windows', label: 'Jendela dan Windows', icon: <IconWindow size={16} /> },
      { id: 'storage', label: 'Penyimpanan', icon: <IconDisk size={16} /> },
      { id: 'backup', label: 'Cadangan', icon: <IconBox size={16} /> },
    ],
    [
      { id: 'account_link', label: 'Akun', icon: <IconUser size={16} />, route: 'account' },
      { id: 'import_link', label: 'Impor playlist', icon: <IconImport size={16} />, route: 'import' },
      { id: 'about', label: 'Tentang', icon: <IconInfo size={16} /> },
    ],
  ];

  const waterMode = settings.glassWaterMode || (settings.glassWaterRipple === false ? 'off' : 'strong');
  const blurPct = (((settings.glassBlurPx ?? 26) - 6) / 34) * 100;
  const mb = (b?: number) => `${((b || 0) / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div className="settings-grid">
      {/* LEFT FLOATING LIQUID GLASS SIDEBAR WITH EXACT GROUP DIVIDERS & ICONS (ref_11_pengaturan_real.png!) */}
      <aside className="settings-nav-card liquid-glass">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 6px 10px' }}>
          <button type="button" className="circle-back-btn" style={{ width: 32, height: 32 }} onClick={goBack} aria-label="Kembali">
            <IconBack size={16} />
          </button>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 800 }}>Pengaturan</span>
        </div>

        <div className="search-bar-wrap" style={{ marginBottom: 8 }}>
          <IconSearch size={14} />
          <input
            type="text"
            className="search-input"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Cari di pengaturan"
          />
          {searchQ && (
            <button type="button" className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setSearchQ('')}>
              <IconClose size={12} />
            </button>
          )}
        </div>

        {navGroups.map((group, gi) => {
          const visible = searchQ.trim()
            ? group.filter((it) => it.label.toLowerCase().includes(searchQ.trim().toLowerCase()))
            : group;
          if (visible.length === 0) return null;
          return (
            <React.Fragment key={gi}>
              {gi > 0 && !searchQ.trim() && <div className="settings-nav-divider" />}
              {visible.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`settings-nav-item${!item.route && activeSec === item.id ? ' active' : ''}`}
                  onClick={() => (item.route ? setActiveTab(item.route) : setSettingsSection(item.id))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 11 }}>
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.route && <IconChevronRight size={14} />}
                </button>
              ))}
            </React.Fragment>
          );
        })}
      </aside>

      {/* RIGHT PANE: SEPARATE ROUNDED FROSTED GLASS GROUP CARDS (ref_11_pengaturan_real.png!) */}
      <div className="settings-groups-col">
        {/* 1. TAMPILAN */}
        {activeSec === 'look' && (
          <>
            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Tema</div>
                  <div className="setting-desc">Gelap, Terang, atau Hitam pekat OLED.</div>
                </div>
                <div className="tab-bar">
                  {(
                    [
                      ['dark', 'Gelap'],
                      ['light', 'Terang'],
                      ['black', 'OLED'],
                    ] as Array<[ThemeMode, string]>
                  ).map(([m, lbl]) => (
                    <button key={m} type="button" className={`tab-btn${settings.themeMode === m ? ' active' : ''}`} onClick={() => updateSettings({ themeMode: m })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Warna aksen</div>
                  <div className="setting-desc">Ikuti sampul atau pilih warna kustom.</div>
                </div>
                <div className="swatch-row">
                  {ACCENTS.map((ac) => (
                    <button
                      key={ac.id}
                      type="button"
                      className={`swatch-btn${!settings.followCoverColor && settings.accentPreset === ac.id ? ' active' : ''}`}
                      style={{ background: ac.hex }}
                      title={ac.name}
                      onClick={() => updateSettings({ followCoverColor: false, accentPreset: ac.id })}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.customAccentHex || '#3b95d2'}
                    onChange={(e) => updateSettings({ followCoverColor: false, accentPreset: 'custom', customAccentHex: e.target.value })}
                    title="Kode warna kustom"
                    style={{ width: 28, height: 28, borderRadius: 99, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </div>
              </div>
            </div>

            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Liquid glass</div>
                  <div className="setting-desc">Panel kaca transparan dengan pembiasan lembut.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.liquidGlass !== false ? ' on' : ''}`}
                  onClick={() => updateSettings({ liquidGlass: !(settings.liquidGlass !== false) })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div style={{ minWidth: 160 }}>
                  <div className="setting-label">Blur kaca</div>
                  <div className="setting-desc">{settings.glassBlurPx ?? 26} px</div>
                </div>
                <div style={{ width: 200 }}>
                  <div className="bar-slider-wrap thick">
                    <div className="bar-slider-track">
                      <div className="bar-slider-fill" style={{ width: `${Math.max(0, Math.min(100, blurPct))}%` }} />
                    </div>
                    <input
                      type="range"
                      className="bar-slider-input"
                      min={6}
                      max={40}
                      value={settings.glassBlurPx ?? 26}
                      onChange={(e) => updateSettings({ glassBlurPx: parseInt(e.target.value, 10) })}
                    />
                  </div>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Pembiasan kaca</div>
                  <div className="setting-desc">Tepi lensa bercahaya yang menangkap warna di belakang panel.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.glassRefraction !== false ? ' on' : ''}`}
                  onClick={() => updateSettings({ glassRefraction: !(settings.glassRefraction !== false) })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Efek air</div>
                  <div className="setting-desc">Kaca beriak saat disentuh.</div>
                </div>
                <div className="tab-bar">
                  {(
                    [
                      ['off', 'Mati'],
                      ['soft', 'Halus'],
                      ['strong', 'Kuat'],
                    ] as const
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      className={`tab-btn${waterMode === m ? ' active' : ''}`}
                      onClick={() => updateSettings({ glassWaterMode: m, glassWaterRipple: m !== 'off' })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Warna dari sampul</div>
                  <div className="setting-desc">Latar mengikuti sampul lagu.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.followCoverColor ? ' on' : ''}`}
                  onClick={() => updateSettings({ followCoverColor: !settings.followCoverColor, coverGlow: !settings.followCoverColor })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Sampul bergerak</div>
                  <div className="setting-desc">Animasi halus latar sampul di Mode Panggung dan Layar Santai.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.movingCover !== false ? ' on' : ''}`}
                  onClick={() => updateSettings({ movingCover: !(settings.movingCover !== false) })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Ukuran tampilan</div>
                </div>
                <div className="tab-bar">
                  {(
                    [
                      [0.92, 'Kecil'],
                      [1.0, 'Normal'],
                      [1.08, 'Besar'],
                      [1.15, 'Lebih besar'],
                    ] as Array<[number, string]>
                  ).map(([sc, lbl]) => (
                    <button
                      key={lbl}
                      type="button"
                      className={`tab-btn${Math.abs(settings.displayScale - sc) < 0.03 ? ' active' : ''}`}
                      onClick={() => updateSettings({ displayScale: sc })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Teks tebal</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.boldText ? ' on' : ''}`}
                  onClick={() => updateSettings({ boldText: !settings.boldText })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Halaman pembuka</div>
                </div>
                <div className="tab-bar">
                  {(
                    [
                      ['home', 'Beranda'],
                      ['search', 'Cari'],
                      ['library', 'Pustaka'],
                      ['social', 'Dengar Bersama'],
                    ] as const
                  ).map(([pg, lbl]) => (
                    <button
                      key={pg}
                      type="button"
                      className={`tab-btn${(settings.startupPage || 'home') === pg ? ' active' : ''}`}
                      onClick={() => updateSettings({ startupPage: pg })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <button type="button" className="setting-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setOverlay('stage')}>
                <div>
                  <div className="setting-label">Mode Panggung</div>
                  <div className="setting-desc">Sampul 3D dan lirik di layar penuh. Tekan P.</div>
                </div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-muted)', fontSize: 13.5, fontWeight: 600 }}>
                  Buka <IconChevronRight size={15} />
                </span>
              </button>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Layar Santai</div>
                  <div className="setting-desc">Tampil saat musik diputar dan PC tidak dipakai.</div>
                </div>
                <div className="tab-bar">
                  {([0, 5, 10, 20] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`tab-btn${(settings.idleScreensaverMin ?? 0) === m ? ' active' : ''}`}
                      onClick={() => updateSettings({ idleScreensaverMin: m })}
                    >
                      {m === 0 ? 'Mati' : `${m} menit`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* 2. BERANDA */}
        {activeSec === 'home' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Tanda Reff pada lirik</div>
                <div className="setting-desc">Deteksi otomatis bagian chorus lagu dari lirik tersinkron.</div>
              </div>
              <button
                type="button"
                className={`toggle-switch${settings.chorusMarks ? ' on' : ''}`}
                onClick={() => updateSettings({ chorusMarks: !settings.chorusMarks })}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Atur urutan &amp; sembunyikan rak Beranda</div>
                <div className="setting-desc">Buka halaman "Semua rak" untuk mengatur urutan &amp; visibilitas rak.</div>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setActiveTab('shelves')}>
                Buka Semua rak
              </button>
            </div>
          </div>
        )}

        {/* 3. LIRIK */}
        {activeSec === 'lyrics' && (
          <>
            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Ikuti baris yang dinyanyikan</div>
                  <div className="setting-desc">Gulir otomatis ke baris lirik aktif.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.lyricsFollowSung ? ' on' : ''}`}
                  onClick={() => updateSettings({ lyricsFollowSung: !settings.lyricsFollowSung })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Ukuran teks lirik</div>
                  <div className="setting-desc">{settings.lyricsFontSize ?? 21} px</div>
                </div>
                <div style={{ width: 180 }}>
                  <div className="bar-slider-wrap thick">
                    <div className="bar-slider-track">
                      <div className="bar-slider-fill" style={{ width: `${(((settings.lyricsFontSize ?? 21) - 16) / 14) * 100}%` }} />
                    </div>
                    <input
                      type="range"
                      className="bar-slider-input"
                      min={16}
                      max={30}
                      value={settings.lyricsFontSize ?? 21}
                      onChange={(e) => updateSettings({ lyricsFontSize: parseInt(e.target.value, 10) })}
                    />
                  </div>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Jarak antar baris lirik</div>
                  <div className="setting-desc">{settings.lyricsLineGap ?? 18} px</div>
                </div>
                <div style={{ width: 180 }}>
                  <div className="bar-slider-wrap thick">
                    <div className="bar-slider-track">
                      <div className="bar-slider-fill" style={{ width: `${(((settings.lyricsLineGap ?? 18) - 12) / 16) * 100}%` }} />
                    </div>
                    <input
                      type="range"
                      className="bar-slider-input"
                      min={12}
                      max={28}
                      value={settings.lyricsLineGap ?? 18}
                      onChange={(e) => updateSettings({ lyricsLineGap: parseInt(e.target.value, 10) })}
                    />
                  </div>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Perataan lirik</div>
                </div>
                <div className="tab-bar">
                  {([['left', 'Rata kiri'], ['center', 'Rata tengah']] as const).map(([al, lbl]) => (
                    <button key={al} type="button" className={`tab-btn${(settings.lyricsAlign || 'left') === al ? ' active' : ''}`} onClick={() => updateSettings({ lyricsAlign: al })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Romanisasi aksara non-Latin</div>
                  <div className="setting-desc">Ubah Hangul, Jepang, Mandarin, Thai, Arab, Kiril, Hindi, Yunani ke huruf Latin.</div>
                </div>
                <div className="tab-bar">
                  {([['off', 'Mati'], ['under', 'Di bawah'], ['instead', 'Ganti']] as const).map(([m, lbl]) => (
                    <button key={m} type="button" className={`tab-btn${settings.romanizeMode === m ? ' active' : ''}`} onClick={() => updateSettings({ romanizeMode: m })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
                <div className="setting-label">Aksara aktif (8 aksara)</div>
                <div className="preset-chips">
                  {(
                    [
                      ['korean', 'Korea'],
                      ['japanese', 'Jepang'],
                      ['chinese', 'Mandarin'],
                      ['thai', 'Thai'],
                      ['cyrillic', 'Kiril'],
                      ['devanagari', 'Hindi'],
                      ['greek', 'Yunani'],
                      ['arabic', 'Arab'],
                    ] as Array<[keyof RomanizeScripts, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`preset-chip${scriptsCfg[k] ? ' active' : ''}`}
                      onClick={() => updateSettings({ romanizeScripts: { ...scriptsCfg, [k]: !scriptsCfg[k] } })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label">Terjemahan otomatis</div>
                  <div className="setting-desc">Terjemahkan lirik semua lagu secara otomatis.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.translationEnabled ? ' on' : ''}`}
                  onClick={() => updateSettings({ translationEnabled: !settings.translationEnabled })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Otomatis untuk lagu bahasa asing</div>
                  <div className="setting-desc">Aktif otomatis saat lirik berbahasa asing (Inggris, Jepang, Korea, dll.).</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.autoTranslateForeign ? ' on' : ''}`}
                  onClick={() => updateSettings({ autoTranslateForeign: !settings.autoTranslateForeign })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Tampilan terjemahan</div>
                </div>
                <div className="tab-bar">
                  {([['under', 'Di bawah asli'], ['replace', 'Ganti teks asli']] as const).map(([dm, lbl]) => (
                    <button key={dm} type="button" className={`tab-btn${(settings.translationDisplayMode || 'under') === dm ? ' active' : ''}`} onClick={() => updateSettings({ translationDisplayMode: dm })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Chord: Samakan nada lagu saat transpose</div>
                  <div className="setting-desc">Otomatis ubah nada audio saat tombol transpose chord ditekan.</div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch${settings.chordSyncPitch ? ' on' : ''}`}
                  onClick={() => updateSettings({ chordSyncPitch: !settings.chordSyncPitch })}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Chord: Kecepatan gulir otomatis</div>
                  <div className="setting-desc">{(settings.chordScrollSpeed ?? 1).toFixed(1)}×</div>
                </div>
                <div style={{ width: 160 }}>
                  <div className="bar-slider-wrap thick">
                    <div className="bar-slider-track">
                      <div className="bar-slider-fill" style={{ width: `${(((settings.chordScrollSpeed ?? 1) - 0.4) / 2.1) * 100}%` }} />
                    </div>
                    <input
                      type="range"
                      className="bar-slider-input"
                      min={0.4}
                      max={2.5}
                      step={0.1}
                      value={settings.chordScrollSpeed ?? 1}
                      onChange={(e) => updateSettings({ chordScrollSpeed: parseFloat(e.target.value) })}
                    />
                  </div>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">Bahasa tujuan</div>
                <select
                  className="text-input"
                  style={{ height: 34, width: 170 }}
                  value={settings.translationTargetLang}
                  onChange={(e) => updateSettings({ translationTargetLang: e.target.value })}
                >
                  <option value="id">Indonesia</option>
                  <option value="jw">Jawa</option>
                  <option value="su">Sunda</option>
                  <option value="en">Inggris</option>
                  <option value="ko">Korea</option>
                  <option value="ja">Jepang</option>
                  <option value="zh-CN">Mandarin</option>
                  <option value="ar">Arab</option>
                  <option value="hi">Hindi</option>
                  <option value="th">Thai</option>
                  <option value="es">Spanyol</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">Penyedia terjemahan</div>
                <select
                  className="text-input"
                  style={{ height: 34, width: 170 }}
                  value={settings.translationProvider}
                  onChange={(e) => updateSettings({ translationProvider: e.target.value as TranslationProvider })}
                >
                  <option value="free">Gratis (Google)</option>
                  <option value="gemini">Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="xai">xAI Grok</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="deepl">DeepL</option>
                </select>
              </div>

              {settings.translationProvider !== 'free' && (
                <div className="setting-row">
                  <div className="setting-label">API Key</div>
                  <input
                    type="password"
                    className="text-input"
                    style={{ width: 240 }}
                    value={settings.translationApiKey}
                    onChange={(e) => updateSettings({ translationApiKey: e.target.value })}
                    placeholder="Tempel API Key..."
                  />
                </div>
              )}
            </div>
          </>
        )}

        {/* 4. DYNAMIC ISLAND (exact a/ip with LIVE Contoh Dynamic Island preview!) */}
        {activeSec === 'island' && (
          <>
            <div className="island-preview-stage">
              <div
                className="liquid-glass"
                style={{
                  padding: '8px 18px',
                  borderRadius: 999,
                  minWidth: 270,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  background: islandCfg.skin === 'black' ? '#050608' : islandCfg.skin === 'light' ? 'rgba(255,255,255,0.88)' : undefined,
                  color: islandCfg.skin === 'light' ? '#15181b' : '#ffffff',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {currentSong?.thumbnailUrl ? (
                    <img
                      src={currentSong.thumbnailUrl}
                      alt=""
                      style={{ width: 28, height: 28, borderRadius: islandCfg.coverShape === 'square' ? 7 : 99, objectFit: 'cover' }}
                    />
                  ) : (
                    <span style={{ width: 26, height: 26, borderRadius: 99, background: 'rgba(255,255,255,0.16)' }} />
                  )}
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                    {currentSong ? currentSong.title.slice(0, 22) : 'Contoh Dynamic Island'}
                  </div>
                </div>
                <IconWave size={16} />
              </div>
              <button type="button" className="btn-primary" style={{ minHeight: 36, fontSize: 13 }} onClick={toggleDesktopIsland}>
                {islandOpen ? 'Sembunyikan Dynamic Island' : 'Tampilkan Dynamic Island'}
              </button>
            </div>

            <div className="tab-bar liquid-glass" style={{ alignSelf: 'flex-start' }}>
              {([['gaya', 'Gaya'], ['isi', 'Isi'], ['laku', 'Perilaku']] as const).map(([k, lbl]) => (
                <button key={k} type="button" className={`tab-btn${islandTab === k ? ' active' : ''}`} onClick={() => setIslandTab(k)}>
                  {lbl}
                </button>
              ))}
            </div>

            <div className="settings-group-card">
              {islandTab === 'gaya' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">Tampilan kulit (Skin)</div>
                    <div className="preset-chips">
                      {(['glass', 'black', 'cover', 'blur_cover', 'light', 'theme'] as IslandSkin[]).map((sk) => (
                        <button
                          key={sk}
                          type="button"
                          className={`preset-chip${islandCfg.skin === sk ? ' active' : ''}`}
                          onClick={() => updateSettings({ islandConfig: { ...islandCfg, skin: sk } })}
                        >
                          {sk === 'glass' ? 'Kaca' : sk === 'black' ? 'Hitam' : sk === 'cover' ? 'Warna sampul' : sk === 'blur_cover' ? 'Sampul buram' : sk === 'light' ? 'Terang' : 'Ikuti tema'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">Bentuk sampul</div>
                    <div className="tab-bar">
                      {(['square', 'circle', 'vinyl'] as const).map((sh) => (
                        <button key={sh} type="button" className={`tab-btn${islandCfg.coverShape === sh ? ' active' : ''}`} onClick={() => updateSettings({ islandConfig: { ...islandCfg, coverShape: sh } })}>
                          {sh === 'square' ? 'Kotak' : sh === 'circle' ? 'Bulat' : 'Piringan hitam'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {islandTab === 'isi' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">Slot kiri / kanan</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select className="text-input" style={{ height: 34 }} value={islandCfg.leftSlot} onChange={(e) => updateSettings({ islandConfig: { ...islandCfg, leftSlot: e.target.value as IslandSlot } })}>
                        {(['cover', 'eq', 'title', 'time', 'clock', 'play', 'empty'] as IslandSlot[]).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <select className="text-input" style={{ height: 34 }} value={islandCfg.rightSlot} onChange={(e) => updateSettings({ islandConfig: { ...islandCfg, rightSlot: e.target.value as IslandSlot } })}>
                        {(['eq', 'cover', 'artist', 'remaining', 'clock', 'play', 'empty'] as IslandSlot[]).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">Lirik live di pil</div>
                    <div className="tab-bar">
                      {(['off', 'line', 'word'] as const).map((lm) => (
                        <button key={lm} type="button" className={`tab-btn${islandCfg.lyricsMode === lm ? ' active' : ''}`} onClick={() => updateSettings({ islandConfig: { ...islandCfg, lyricsMode: lm } })}>
                          {lm === 'off' ? 'Mati' : lm === 'line' ? 'Per baris' : 'Per kata'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {islandTab === 'laku' && (
                <>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Pintasan global</div>
                      <div className="setting-desc">
                        {recordingHotkey
                          ? 'Tekan kombinasi tombol baru... (Esc untuk batal)'
                          : `Tekan ${islandCfg.hotkey} dari aplikasi mana saja.`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <button
                        type="button"
                        className={recordingHotkey ? 'btn-primary' : 'btn-secondary'}
                        style={{ minHeight: 34, fontSize: 12.5 }}
                        onClick={() => setRecordingHotkey((v) => !v)}
                      >
                        {recordingHotkey ? 'Tekan kombinasi tombol...' : islandCfg.hotkey}
                      </button>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">Sembunyikan saat rekaman layar</div>
                    <button
                      type="button"
                      className={`toggle-switch${islandCfg.hideFromCapture ? ' on' : ''}`}
                      onClick={() => updateSettings({ islandConfig: { ...islandCfg, hideFromCapture: !islandCfg.hideFromCapture } })}
                    >
                      <span className="toggle-thumb" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {/* 5. PEMUTAR MINI (exact a/qj with live Contoh pemutar mini!) */}
        {activeSec === 'mini' && (
          <>
            <div className="island-preview-stage" style={{ justifyContent: 'center' }}>
              <div
                className="liquid-glass"
                style={{
                  padding: '14px 18px',
                  borderRadius: miniCfg.shape === 'pill' ? 999 : 22,
                  minWidth: 260,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                }}
              >
                {currentSong?.thumbnailUrl ? (
                  <img src={currentSong.thumbnailUrl} alt="" style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: 46, height: 46, borderRadius: 12, background: 'rgba(255,255,255,0.12)' }} />
                )}
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{currentSong ? currentSong.title.slice(0, 22) : 'Contoh pemutar mini'}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{currentSong?.artistNames || 'AuvaDesk'}</div>
                </div>
              </div>
              <button type="button" className="btn-primary" style={{ minHeight: 36, fontSize: 13 }} onClick={toggleMiniPlayer}>
                {miniPlayerOpen ? 'Tutup Pemutar mini' : 'Buka Pemutar mini (Ctrl+Alt+M)'}
              </button>
            </div>

            <div className="tab-bar liquid-glass" style={{ alignSelf: 'flex-start' }}>
              {([['gaya', 'Gaya'], ['isi', 'Isi'], ['laku', 'Perilaku']] as const).map(([k, lbl]) => (
                <button key={k} type="button" className={`tab-btn${miniTab === k ? ' active' : ''}`} onClick={() => setMiniTab(k)}>
                  {lbl}
                </button>
              ))}
            </div>

            <div className="settings-group-card">
              {miniTab === 'gaya' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">Bentuk kartu</div>
                    <div className="tab-bar">
                      {(['card', 'compact', 'lyrics', 'cover', 'pill'] as MiniPlayerShape[]).map((sh) => (
                        <button key={sh} type="button" className={`tab-btn${miniCfg.shape === sh ? ' active' : ''}`} onClick={() => updateSettings({ miniPlayerConfig: { ...miniCfg, shape: sh } })}>
                          {sh === 'card' ? 'Kartu' : sh === 'compact' ? 'Ringkas' : sh === 'lyrics' ? 'Lirik' : sh === 'cover' ? 'Sampul' : 'Pil'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">Gaya latar</div>
                    <div className="preset-chips">
                      {(['glass', 'blur_cover', 'cover', 'black', 'theme'] as MiniPlayerSkin[]).map((sk) => (
                        <button key={sk} type="button" className={`preset-chip${miniCfg.skin === sk ? ' active' : ''}`} onClick={() => updateSettings({ miniPlayerConfig: { ...miniCfg, skin: sk } })}>
                          {sk === 'glass' ? 'Kaca' : sk === 'blur_cover' ? 'Sampul buram' : sk === 'cover' ? 'Sampul' : sk === 'black' ? 'Hitam' : 'Tema'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {miniTab === 'isi' && (
                <div className="setting-row">
                  <div className="setting-label">Efek miring 3D mengikuti mouse</div>
                  <button
                    type="button"
                    className={`toggle-switch${miniCfg.tilt3d ? ' on' : ''}`}
                    onClick={() => updateSettings({ miniPlayerConfig: { ...miniCfg, tilt3d: !miniCfg.tilt3d } })}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>
              )}
              {miniTab === 'laku' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">Selalu di atas jendela lain</div>
                    <button
                      type="button"
                      className={`toggle-switch${miniCfg.alwaysOnTop ? ' on' : ''}`}
                      onClick={() => updateSettings({ miniPlayerConfig: { ...miniCfg, alwaysOnTop: !miniCfg.alwaysOnTop } })}
                    >
                      <span className="toggle-thumb" />
                    </button>
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">Tempel otomatis ke tepi layar</div>
                    <button
                      type="button"
                      className={`toggle-switch${miniCfg.snapEdge ? ' on' : ''}`}
                      onClick={() => updateSettings({ miniPlayerConfig: { ...miniCfg, snapEdge: !miniCfg.snapEdge } })}
                    >
                      <span className="toggle-thumb" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {/* 6. PEMUTARAN */}
        {activeSec === 'play' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Kualitas audio</div>
                <div className="setting-desc">Hemat (~50 kbps), Normal (~70 kbps), atau Tinggi (hingga 160 kbps).</div>
              </div>
              <div className="tab-bar">
                {([['saver', 'Hemat'], ['balanced', 'Normal'], ['clear', 'Tinggi']] as const).map(([q, lbl]) => (
                  <button key={q} type="button" className={`tab-btn${settings.audioQuality === q ? ' active' : ''}`} onClick={() => updateSettings({ audioQuality: q })}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Pudar antar lagu (Crossfade)</div>
                <div className="setting-desc">{settings.crossfadeSec === 0 ? 'Mati' : `${settings.crossfadeSec} detik`}</div>
              </div>
              <div style={{ width: 180 }}>
                <div className="bar-slider-wrap thick">
                  <div className="bar-slider-track">
                    <div className="bar-slider-fill" style={{ width: `${(settings.crossfadeSec / 12) * 100}%` }} />
                  </div>
                  <input type="range" className="bar-slider-input" min={0} max={12} value={settings.crossfadeSec} onChange={(e) => updateSettings({ crossfadeSec: parseInt(e.target.value, 10) })} />
                </div>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Lanjut otomatis</div>
                <div className="setting-desc">Putar lagu serupa setelah antrean habis.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.autoplay ? ' on' : ''}`} onClick={() => updateSettings({ autoplay: !settings.autoplay })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Acak pintar</div>
                <div className="setting-desc">Mencegah artis yang sama muncul berurutan.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.smartShuffle ? ' on' : ''}`} onClick={() => updateSettings({ smartShuffle: !settings.smartShuffle })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Lanjutkan antrean terakhir saat dibuka</div>
              </div>
              <button type="button" className={`toggle-switch${settings.restoreQueue ? ' on' : ''}`} onClick={() => updateSettings({ restoreQueue: !settings.restoreQueue })}>
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>
        )}

        {/* 7. KONTEN */}
        {activeSec === 'content' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div className="setting-label">Bahasa antarmuka</div>
              <div className="tab-bar">
                <button type="button" className={`tab-btn${settings.language === 'id' ? ' active' : ''}`} onClick={() => updateSettings({ language: 'id' })}>Indonesia</button>
                <button type="button" className={`tab-btn${settings.language === 'en' ? ' active' : ''}`} onClick={() => updateSettings({ language: 'en' })}>English</button>
              </div>
            </div>
            <div className="setting-row">
              <div className="setting-label">Negara rekomendasi</div>
              <select className="text-input" style={{ height: 34, width: 160 }} value={settings.contentCountry} onChange={(e) => updateSettings({ contentCountry: e.target.value })}>
                <option value="ID">Indonesia</option>
                <option value="US">Amerika Serikat</option>
                <option value="JP">Jepang</option>
                <option value="KR">Korea Selatan</option>
                <option value="GB">Inggris</option>
              </select>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Sembunyikan konten eksplisit</div>
              </div>
              <button type="button" className={`toggle-switch${settings.hideExplicit ? ' on' : ''}`} onClick={() => updateSettings({ hideExplicit: !settings.hideExplicit })}>
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>
        )}

        {/* 8. PRIVASI DAN RIWAYAT */}
        {activeSec === 'privacy' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Simpan riwayat putar</div>
                <div className="setting-desc">Dipakai untuk Statistik, Streak, dan Kilas balik.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.saveHistory ? ' on' : ''}`} onClick={() => updateSettings({ saveHistory: !settings.saveHistory })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-label">Simpan riwayat pencarian</div>
              <button type="button" className={`toggle-switch${settings.saveSearches ? ' on' : ''}`} onClick={() => updateSettings({ saveSearches: !settings.saveSearches })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Kelola riwayat putar</div>
                <div className="setting-desc">Cari dan hapus riwayat putar secara selektif.</div>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setActiveTab('history')}>
                Buka Riwayat
              </button>
            </div>
          </div>
        )}

        {/* 9. JENDELA DAN WINDOWS */}
        {activeSec === 'windows' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Tetap putar di System Tray saat ditutup</div>
                <div className="setting-desc">Tombol × mengecilkan aplikasi ke baki sistem Windows.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.closeToTray ? ' on' : ''}`} onClick={() => updateSettings({ closeToTray: !settings.closeToTray })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Mulai bersama Windows</div>
                <div className="setting-desc">Buka AuvaDesk otomatis saat PC menyala.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.startWithWindows ? ' on' : ''}`} onClick={() => updateSettings({ startWithWindows: !settings.startWithWindows })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Tombol media global</div>
                <div className="setting-desc">Gunakan tombol Play/Pause/Next/Prev di keyboard dari aplikasi lain.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.globalMediaKeys !== false ? ' on' : ''}`} onClick={() => updateSettings({ globalMediaKeys: !(settings.globalMediaKeys !== false) })}>
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>
        )}

        {/* 10. PENYIMPANAN */}
        {activeSec === 'storage' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Unduh otomatis lagu yang disukai</div>
                <div className="setting-desc">Lagu yang kamu tekan suka otomatis disimpan untuk diputar offline.</div>
              </div>
              <button type="button" className={`toggle-switch${settings.autoDownloadLiked ? ' on' : ''}`} onClick={() => updateSettings({ autoDownloadLiked: !settings.autoDownloadLiked })}>
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Format simpan salinan ke PC</div>
                <div className="setting-desc">Paling kompatibel (.m4a) atau audio asli (.opus).</div>
              </div>
              <div className="tab-bar">
                <button type="button" className={`tab-btn${(settings.downloadCopyFormat || 'm4a') === 'm4a' ? ' active' : ''}`} onClick={() => updateSettings({ downloadCopyFormat: 'm4a' })}>.m4a</button>
                <button type="button" className={`tab-btn${settings.downloadCopyFormat === 'opus' ? ' active' : ''}`} onClick={() => updateSettings({ downloadCopyFormat: 'opus' })}>.opus</button>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Kelola Unduhan &amp; Cache</div>
                <div className="setting-desc">
                  {storage ? `Unduhan: ${mb(storage.downloadsBytes)} · Sampul: ${mb(storage.coversBytes)} · DB: ${mb(storage.dbBytes)}` : 'Lihat daftar unduhan & pindahkan folder.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-secondary" onClick={() => setActiveTab('cache')}>
                  Cache putar
                </button>
                <button type="button" className="btn-secondary" onClick={() => setActiveTab('downloads')}>
                  Buka Unduhan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 11. CADANGAN */}
        {activeSec === 'backup' && (
          <div className="settings-group-card">
            <div className="setting-row">
              <div>
                <div className="setting-label">Simpan cadangan ke file</div>
                <div className="setting-desc">Ekspor seluruh lagu disukai, playlist, riwayat, dan pengaturan.</div>
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: 38 }}
                onClick={async () => {
                  const res = await window.auva.exportBackup();
                  if (res.ok) showToast(`Cadangan tersimpan: ${res.path}`);
                }}
              >
                Simpan cadangan
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">Pulihkan dari cadangan</div>
                <div className="setting-desc">Impor kembali file cadangan AuvaDesk sebelumnya.</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const res = await window.auva.restoreBackup();
                    if (res.ok) showToast(`Dipulihkan: ${res.restoredSongs} lagu, ${res.restoredPlaylists} playlist.`);
                    else if (res.error) showToast(res.error);
                  }}
                >
                  Pilih cadangan
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const res = await window.auva.undoLastRestore();
                    if (res.ok) showToast('Data sebelum pemulihan dikembalikan.');
                    else if (res.error) showToast(res.error);
                  }}
                >
                  Kembalikan sebelumnya
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 12. TENTANG (a/mx) */}
        {activeSec === 'about' && (
          <>
            <div className="settings-group-card">
              <div className="setting-row">
                <div>
                  <div className="setting-label" style={{ fontSize: 18 }}>AuvaDesk</div>
                  <div className="setting-desc">Versi {updateState.currentVersion} untuk Windows · oleh Arrasyd Nanda Fairuz (ZyuuDev)</div>
                </div>
                <span className="tanya-meta-chip">v{updateState.currentVersion}</span>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Pembaruan otomatis</div>
                  <div className="setting-desc">
                    {updateState.status === 'available'
                      ? `Versi ${updateState.latestVersion} tersedia.`
                      : updateState.status === 'downloaded'
                        ? `Versi ${updateState.latestVersion} siap dipasang.`
                        : 'Cek dan pasang pembaruan delta langsung dari dalam aplikasi.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {updateState.status === 'available' && (
                    <button type="button" className="btn-primary" style={{ minHeight: 36 }} onClick={downloadUpdate}>Unduh</button>
                  )}
                  {updateState.status === 'downloaded' && (
                    <button type="button" className="btn-primary" style={{ minHeight: 36 }} onClick={installUpdateNow}>Pasang &amp; Mulai Ulang</button>
                  )}
                  <button type="button" className="btn-secondary" onClick={checkForUpdates}>
                    Periksa Pembaruan
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Lisensi sumber terbuka</div>
                  <div className="setting-desc">Daftar komponen &amp; pustaka open-source yang digunakan AuvaDesk.</div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const list = await window.auva.getLicenses();
                    setLicensesList(list);
                    setLicensesOpen(true);
                  }}
                >
                  Lihat lisensi
                </button>
              </div>
            </div>

            {licensesOpen && (
              <div className="modal-backdrop" onClick={() => setLicensesOpen(false)}>
                <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Lisensi sumber terbuka">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 className="section-title">Lisensi sumber terbuka ({licensesList.length})</h3>
                    <button type="button" className="icon-btn" onClick={() => setLicensesOpen(false)}><IconClose size={18} /></button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {licensesList.map((lic) => (
                      <div key={lic.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ fontSize: 13.5 }}>{lic.name}</strong>
                          <span className="tanya-meta-chip">{lic.licence}</span>
                        </div>
                        <div className="setting-desc" style={{ marginTop: 3 }}>{lic.group} · {lic.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {sysInfo && (
              <div className="settings-group-card">
                <div className="setting-row">
                  <div>
                    <div className="setting-label">Info PC</div>
                    <div className="setting-desc">
                      AuvaDesk v{sysInfo.appVersion} ({sysInfo.isPackaged ? 'Release' : 'Dev'}) · {sysInfo.platform} {sysInfo.osRelease} ({sysInfo.arch})<br />
                      {sysInfo.cpuModel} ({sysInfo.cpuCores} inti) · RAM {sysInfo.freeMemMb}/{sysInfo.totalMemMb} MB
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const txt = `AuvaDesk v${sysInfo.appVersion} | ${sysInfo.platform} ${sysInfo.osRelease} (${sysInfo.arch}) | CPU: ${sysInfo.cpuModel} (${sysInfo.cpuCores} cores) | RAM: ${sysInfo.freeMemMb}/${sysInfo.totalMemMb} MB`;
                      navigator.clipboard.writeText(txt).then(() => showToast('Info PC disalin.'));
                    }}
                  >
                    <IconCopy size={14} /> Salin
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
