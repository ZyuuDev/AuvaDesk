import React, { useEffect, useMemo, useState } from 'react';
import type {
  AccentPreset,
  AudioQualityTier,
  FontPreset,
  IslandConfig,
  IslandSkin,
  IslandSlot,
  LicenseComponent,
  LoudnessTargetLufs,
  MiniPlayerConfig,
  MiniPlayerShape,
  MiniPlayerSkin,
  PerformanceTier,
  RomanizeMode,
  RomanizeScripts,
  SleepStopMode,
  StorageStats,
  SystemDiagnosticInfo,
  ThemeMode,
  TranslationProvider,
} from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconArrowDown, IconArrowUp, IconSearch } from '../components/Icons';

const ACCENT_SWATCHES: Array<{ id: AccentPreset; label: string; hex: string }> = [
  { id: 'senja', label: 'Senja', hex: '#d97736' },
  { id: 'matcha', label: 'Matcha', hex: '#55966a' },
  { id: 'ocean', label: 'Ocean', hex: '#318bad' },
  { id: 'sakura', label: 'Sakura', hex: '#cf677d' },
  { id: 'kopi', label: 'Kopi', hex: '#b07d56' },
  { id: 'ruby', label: 'Ruby', hex: '#cc4a59' },
  { id: 'gold', label: 'Gold', hex: '#c49a3d' },
  { id: 'mono', label: 'Mono', hex: '#71717a' },
];

const BUNDLED_FONTS: FontPreset[] = [
  'Plus Jakarta Sans',
  'Manrope',
  'Onest',
  'Hanken Grotesk',
  'DM Sans',
  'Sora',
  'Lexend',
  'Atkinson Hyperlegible Next',
  'Fraunces',
];

const DEFAULT_LYRICS_PROVIDERS = [
  'BetterLyrics',
  'lrc.red',
  'BiniLyrics',
  'Unison',
  'LrcLib',
  'Paxsenix',
  'KuGou',
  'File',
];

const DEFAULT_ROMANIZE_SCRIPTS: RomanizeScripts = {
  korean: true,
  japanese: true,
  chinese: true,
  thai: true,
  cyrillic: true,
  devanagari: true,
  greek: true,
  arabic: true,
};

const DEFAULT_ISLAND_CONFIG: IslandConfig = {
  skin: 'glass',
  leftSlot: 'cover',
  rightSlot: 'eq',
  coverShape: 'vinyl',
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

const DEFAULT_MINI_CONFIG: MiniPlayerConfig = {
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
  showLyricsInTitle: true,
};

const HOME_SHELVES_META = [
  { id: 'spotlight', idLabel: 'Sorotan & Baru Didengar', enLabel: 'Spotlight & Recently Played' },
  { id: 'stations', idLabel: 'Stasiun Instan (Akrab / Campur / Baru)', enLabel: 'Instant Stations (Familiar / Mix / Fresh)' },
  { id: 'time_of_day', idLabel: 'Lagu Jam Segini', enLabel: 'Songs For This Hour' },
  { id: 'mood_mixes', idLabel: 'Racik Suasana Instan', enLabel: 'Instant Mood Mixes' },
  { id: 'most_played', idLabel: 'Paling Sering Diputar', enLabel: 'Most Played' },
  { id: 'pinned', idLabel: 'Playlist Disematkan', enLabel: 'Pinned Playlists' },
  { id: 'moods', idLabel: 'Suasana & Aliran YouTube Music', enLabel: 'YouTube Music Moods & Genres' },
  { id: 'quick_picks', idLabel: 'Pilihan Cepat', enLabel: 'Quick Picks' },
  { id: 'charts', idLabel: 'Tangga Lagu & Album', enLabel: 'Charts & Albums' },
  { id: 'local', idLabel: 'Musik Lokal', enLabel: 'Local Music' },
];

type SecId =
  | 'look'
  | 'home'
  | 'lyrics'
  | 'island'
  | 'mini'
  | 'playback'
  | 'content'
  | 'privacy'
  | 'windows'
  | 'storage'
  | 'backup'
  | 'account';

interface SearchIndexEntry {
  section: SecId;
  idTitle: string;
  enTitle: string;
  keywords: string;
}

const SETTINGS_SEARCH_INDEX: SearchIndexEntry[] = [
  { section: 'look', idTitle: 'Tema Gelap / Hitam OLED / Terang', enTitle: 'Theme Dark / Black / Light', keywords: 'tema theme dark black light oled' },
  { section: 'look', idTitle: 'Warna Aksen & Custom HEX', enTitle: 'Accent Color & Custom HEX', keywords: 'warna aksen accent hex color sampul cover' },
  { section: 'look', idTitle: 'Liquid Glass (Kaca Cair & Blur)', enTitle: 'Liquid Glass Blur & Refraction', keywords: 'liquid glass kaca blur refraksi riak' },
  { section: 'look', idTitle: 'Tebalkan Tulisan (Bold Text)', enTitle: 'Bold Text Accessibility', keywords: 'tebal bold font huruf tulisan' },
  { section: 'look', idTitle: 'Tier Performa & Benchmark 5 Detik', enTitle: 'Performance Tier & 5s Benchmark', keywords: 'performa hemat seimbang jernih baterai fps benchmark' },
  { section: 'look', idTitle: 'Layar Santai (Screensaver Jam)', enTitle: 'Idle Screensaver Clock', keywords: 'layar santai screensaver diam jam idle' },
  { section: 'home', idTitle: 'Atur Urutan & Visibilitas Rak Beranda', enTitle: 'Customize Home Shelves', keywords: 'beranda home rak shelf urutan stasiun' },
  { section: 'lyrics', idTitle: 'Urutan Prioritas 9 Sumber Lirik', enTitle: 'Lyrics 9-Provider Priority', keywords: 'lirik provider betterlyrics lrclib paxsenix kugou lrc.red' },
  { section: 'lyrics', idTitle: 'Romanisasi 8 Aksara (Korea, Jepang, Mandarin, Arab, dll)', enTitle: '8-Script Romanization', keywords: 'romanisasi romanize korea jepang kanji pinyin arab thai sirilik' },
  { section: 'lyrics', idTitle: 'Terjemahan Lirik (Google, Gemini, Claude, Grok, DeepL)', enTitle: 'Lyrics Translation & 11 Languages', keywords: 'terjemah translate jawa sunda deepl claude grok gemini openai' },
  { section: 'island', idTitle: 'Dynamic Island Pro (6 Skin, Visualizer, Notch)', enTitle: 'Dynamic Island Pro', keywords: 'island pulau notch vinyl visualizer skin tangkapan layar' },
  { section: 'mini', idTitle: 'Pemutar Mini Melayang (5 Bentuk & Tilt 3D)', enTitle: 'Floating Mini Player', keywords: 'mini player pemutar mini melayang tilt 3d selalu di atas' },
  { section: 'playback', idTitle: 'Kualitas Audio & Output Perangkat Windows', enTitle: 'Audio Quality & Output Device', keywords: 'audio kualitas hifi opus output speaker headphone device' },
  { section: 'playback', idTitle: 'Jeda Saat Headphone Dicabut', enTitle: 'Pause on Headphone Unplug', keywords: 'headphone headset cabut unplug jeda pause' },
  { section: 'playback', idTitle: 'Normalisasi Volume LUFS (-14/-16/-20/-23)', enTitle: 'LUFS Loudness Normalization', keywords: 'lufs loudness normalisasi volume crossfade gapless' },
  { section: 'playback', idTitle: 'Autoplay Radio Pintar & Smart Shuffle', enTitle: 'Smart Autoplay & Shuffle', keywords: 'autoplay radio shuffle antrean queue duplikat kunci' },
  { section: 'playback', idTitle: 'Unduh Otomatis Saat Disukai & Format Salinan', enTitle: 'Auto-Download Liked & Copy Format', keywords: 'unduh download otomatis suka liked m4a opus' },
  { section: 'content', idTitle: 'Bahasa Aplikasi, Negara Katalog & Filter Eksplisit', enTitle: 'Language, Country & Explicit Filter', keywords: 'bahasa indonesia english negara katalog eksplisit tanya auva' },
  { section: 'privacy', idTitle: 'Riwayat Putar & Pencarian', enTitle: 'Play & Search History Privacy', keywords: 'privasi riwayat history hapus pencarian' },
  { section: 'windows', idTitle: 'System Tray, Mulai Bersama Windows & Tombol Media', enTitle: 'System Tray, Startup & Media Keys', keywords: 'windows tray startup mulai otomatis tombol media hotkey' },
  { section: 'storage', idTitle: 'Folder Unduhan & Bersihkan Cache 30 Hari', enTitle: 'Download Folder & Cache Cleanup', keywords: 'penyimpanan storage folder unduhan cache ukuran db' },
  { section: 'backup', idTitle: 'Cadangkan, Pulihkan & Batalkan Pemulihan', enTitle: 'Backup, Restore & Undo Restore', keywords: 'cadangan backup ekspor pulihkan restore undo' },
  { section: 'account', idTitle: 'Profil Lokal, Login Chrome OAuth, Auto-Update & Info PC', enTitle: 'Profile, Chrome OAuth, Auto-Update & PC Diagnostics', keywords: 'profil akun google chrome oauth update pembaruan info pc lisensi' },
];

function formatBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SettingsView() {
  const {
    settings,
    updateSettings,
    copy,
    setActiveTab,
    settingsSection,
    setSettingsSection,
    refreshLibrary,
    refreshStats,
    refreshDownloads,
    showToast,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    signOutGoogle,
    syncYtLibrary,
    syncingYt,
    updateState,
    checkForUpdates,
    downloadUpdate,
    installUpdateNow,
    islandOpen,
    toggleDesktopIsland,
    miniPlayerOpen,
    toggleMiniPlayer,
    audioOutputs,
    selectAudioOutput,
  } = useApp();

  const isId = settings.language === 'id';
  const [searchQuery, setSearchQuery] = useState('');
  const [licenses, setLicenses] = useState<LicenseComponent[]>([]);
  const [profileNameInput, setProfileNameInput] = useState(settings.profileName || '');
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [sysInfo, setSysInfo] = useState<SystemDiagnosticInfo | null>(null);
  const [benchResult, setBenchResult] = useState<string | null>(null);
  const [benching, setBenching] = useState(false);

  // Normalize legacy section IDs from Tanya Auva into the 12 sections
  const activeSec: SecId = useMemo(() => {
    const alias: Record<string, SecId> = {
      general: 'content',
      sound: 'playback',
      data: 'storage',
      about: 'account',
    };
    const mapped = alias[settingsSection] || settingsSection;
    const valid: SecId[] = ['look', 'home', 'lyrics', 'island', 'mini', 'playback', 'content', 'privacy', 'windows', 'storage', 'backup', 'account'];
    return valid.includes(mapped as SecId) ? (mapped as SecId) : 'look';
  }, [settingsSection]);

  useEffect(() => {
    setProfileNameInput(settings.profileName || '');
  }, [settings.profileName]);

  useEffect(() => {
    if (activeSec === 'account' && window.auva) {
      if (licenses.length === 0) window.auva.getLicenses().then(setLicenses).catch(() => {});
      if (!sysInfo) window.auva.getSystemInfo().then(setSysInfo).catch(() => {});
    }
    if (activeSec === 'storage' && window.auva) {
      window.auva.getStorageStats().then(setStorageStats).catch(() => {});
    }
  }, [activeSec, licenses.length, sysInfo]);

  const sections: Array<{ id: SecId; label: string }> = [
    { id: 'look', label: isId ? 'Tampilan' : 'Appearance' },
    { id: 'home', label: isId ? 'Beranda' : 'Home' },
    { id: 'lyrics', label: isId ? 'Lirik' : 'Lyrics' },
    { id: 'island', label: 'Dynamic Island' },
    { id: 'mini', label: isId ? 'Pemutar mini' : 'Mini Player' },
    { id: 'playback', label: isId ? 'Pemutaran' : 'Playback' },
    { id: 'content', label: isId ? 'Konten' : 'Content' },
    { id: 'privacy', label: isId ? 'Privasi dan riwayat' : 'Privacy & History' },
    { id: 'windows', label: isId ? 'Jendela dan Windows' : 'Window & Windows' },
    { id: 'storage', label: isId ? 'Penyimpanan' : 'Storage' },
    { id: 'backup', label: isId ? 'Cadangan' : 'Backup' },
    { id: 'account', label: isId ? 'Akun & Tentang' : 'Account & About' },
  ];

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter(
      (item) =>
        item.idTitle.toLowerCase().includes(q) ||
        item.enTitle.toLowerCase().includes(q) ||
        item.keywords.includes(q)
    );
  }, [searchQuery]);

  const islandCfg: IslandConfig = { ...DEFAULT_ISLAND_CONFIG, ...(settings.islandConfig ?? {}) };
  const miniCfg: MiniPlayerConfig = { ...DEFAULT_MINI_CONFIG, ...(settings.miniPlayerConfig ?? {}) };
  const romanScripts: RomanizeScripts = { ...DEFAULT_ROMANIZE_SCRIPTS, ...(settings.romanizeScripts ?? {}) };
  const providersOrder = settings.lyricsProvidersOrder?.length ? settings.lyricsProvidersOrder : DEFAULT_LYRICS_PROVIDERS;
  const shelfOrder = settings.homeShelfOrder?.length ? settings.homeShelfOrder : HOME_SHELVES_META.map((s) => s.id);
  const hiddenShelves = settings.hiddenHomeShelves ?? [];

  const patchIsland = (p: Partial<IslandConfig>) => updateSettings({ islandConfig: { ...islandCfg, ...p } });
  const patchMini = (p: Partial<MiniPlayerConfig>) => updateSettings({ miniPlayerConfig: { ...miniCfg, ...p } });

  const moveProvider = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= providersOrder.length) return;
    const next = [...providersOrder];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    updateSettings({ lyricsProvidersOrder: next });
  };

  const moveShelf = (id: string, dir: -1 | 1) => {
    const idx = shelfOrder.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= shelfOrder.length) return;
    const next = [...shelfOrder];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    updateSettings({ homeShelfOrder: next });
  };

  const toggleShelfHidden = (id: string) => {
    const next = hiddenShelves.includes(id) ? hiddenShelves.filter((x) => x !== id) : [...hiddenShelves, id];
    updateSettings({ hiddenHomeShelves: next });
  };

  const run5SecBenchmark = () => {
    if (benching) return;
    setBenching(true);
    setBenchResult(null);
    let frames = 0;
    const start = performance.now();
    const tick = (now: number) => {
      frames++;
      if (now - start < 5000) {
        requestAnimationFrame(tick);
      } else {
        const fps = Math.round(frames / ((now - start) / 1000));
        const recommended: PerformanceTier = fps >= 55 ? 'clear' : fps >= 35 ? 'balanced' : 'saver';
        updateSettings({ performanceTier: recommended });
        setBenchResult(
          isId
            ? `Hasil 5 detik: ~${fps} FPS. Disarankan mode "${recommended === 'clear' ? 'Jernih' : recommended === 'balanced' ? 'Seimbang' : 'Hemat'}" (otomatis diterapkan).`
            : `5-second result: ~${fps} FPS. Applied "${recommended}" tier automatically.`
        );
        setBenching(false);
      }
    };
    requestAnimationFrame(tick);
  };

  const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button
      type="button"
      className={`toggle-switch${checked ? ' on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-thumb" />
    </button>
  );

  return (
    <div className="stage-inner">
      {/* Global Search-in-Settings Quick Results */}
      {searchQuery.trim() && (
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#74c0f5' }}>
            {isId ? `Hasil pencarian (${searchHits.length})` : `Matching settings (${searchHits.length})`}
          </div>
          {searchHits.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
              {isId ? 'Tidak ada pengaturan yang cocok.' : 'No matching settings found.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {searchHits.map((hit, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSettingsSection(hit.section);
                    setSearchQuery('');
                  }}
                >
                  <span>{isId ? hit.idTitle : hit.enTitle}</span>
                  <span className="tanya-meta-chip">{sections.find((s) => s.id === hit.section)?.label}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="settings-grid">
        <nav className="settings-nav-card settings-nav" aria-label="Settings sections">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 6px 10px' }}>
            <button type="button" className="circle-glass-btn" style={{ width: 32, height: 32 }} onClick={() => setActiveTab('home')} aria-label="Back">
              &lsaquo;
            </button>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
              {copy.settings.title}
            </strong>
          </div>

          <div className="search-bar-wrap" style={{ marginBottom: 8 }}>
            <IconSearch size={14} />
            <input
              type="text"
              className="search-input"
              style={{ fontSize: 13, minHeight: 28 }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isId ? 'Cari di pengaturan' : 'Search settings'}
              aria-label={isId ? 'Cari di pengaturan' : 'Search settings'}
            />
          </div>

          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`settings-nav-item${activeSec === s.id ? ' active' : ''}`}
              onClick={() => setSettingsSection(s.id)}
            >
              <span>{s.label}</span>
            </button>
          ))}

          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '6px 8px' }} />
          <button type="button" className="settings-nav-item" onClick={() => setActiveTab('eq')}>
            <span>{isId ? 'Suara' : 'Sound'}</span>
            <span>&rsaquo;</span>
          </button>
          <button type="button" className="settings-nav-item" onClick={() => setActiveTab('library')}>
            <span>{isId ? 'Impor playlist' : 'Import playlist'}</span>
            <span>&rsaquo;</span>
          </button>
        </nav>

        <div className="panel-card">
          {/* 1. TAMPILAN */}
          {activeSec === 'look' && (
            <>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.themeMode}</div>
                <div className="tab-bar">
                  {(
                    [
                      ['dark', copy.settings.modeDark],
                      ['black', copy.settings.modeBlack],
                      ['light', copy.settings.modeLight],
                    ] as Array<[ThemeMode, string]>
                  ).map(([mode, label]) => (
                    <button key={mode} type="button" className={`tab-btn${settings.themeMode === mode ? ' active' : ''}`} onClick={() => updateSettings({ themeMode: mode })}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.accentColor}</div>
                  <div className="setting-desc">{isId ? 'Pilih warna bawaan atau warna HEX kustom.' : 'Pick a preset swatch or custom HEX.'}</div>
                </div>
                <div className="swatch-row" style={{ alignItems: 'center' }}>
                  {ACCENT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`swatch-btn${settings.accentPreset === sw.id ? ' active' : ''}`}
                      style={{ background: sw.hex }}
                      title={sw.label}
                      aria-label={sw.label}
                      onClick={() => updateSettings({ accentPreset: sw.id })}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.customAccentHex || '#d97736'}
                    title={isId ? 'Warna HEX kustom' : 'Custom HEX accent'}
                    aria-label="Custom HEX accent"
                    onChange={(e) => updateSettings({ accentPreset: 'custom', customAccentHex: e.target.value, followCoverColor: false })}
                    style={{ width: 30, height: 30, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.followCover}</div>
                <Toggle checked={settings.followCoverColor} label={copy.settings.followCover} onChange={(v) => updateSettings({ followCoverColor: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.coverGlow}</div>
                <Toggle checked={settings.coverGlow} label={copy.settings.coverGlow} onChange={(v) => updateSettings({ coverGlow: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Liquid Glass ({isId ? 'Kaca Cair' : 'Glassmorphism'})</div>
                  <div className="setting-desc">{isId ? 'Efek kaca transparan dengan refraksi lembut pada kartu & panel.' : 'Translucent glass surfaces with soft refraction.'}</div>
                </div>
                <Toggle checked={Boolean(settings.liquidGlass)} label="Liquid Glass" onChange={(v) => updateSettings({ liquidGlass: v })} />
              </div>

              {settings.liquidGlass && (
                <div className="setting-row">
                  <div>
                    <div className="setting-label">{isId ? 'Kekuatan Blur Kaca' : 'Glass Blur Radius'}</div>
                    <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{settings.glassBlurPx ?? 18} px</div>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={36}
                    step={2}
                    value={settings.glassBlurPx ?? 18}
                    onChange={(e) => updateSettings({ glassBlurPx: parseInt(e.target.value, 10) })}
                    style={{ width: 140, accentColor: 'var(--accent)' }}
                  />
                </div>
              )}

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Tebalkan Tulisan (Bold Text)' : 'Bold Text'}</div>
                  <div className="setting-desc">{isId ? 'Membuat teks antarmuka lebih tegas dan mudah dibaca.' : 'Increases text weight across the interface.'}</div>
                </div>
                <Toggle checked={Boolean(settings.boldText)} label="Bold Text" onChange={(v) => updateSettings({ boldText: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Tier Performa Grafis' : 'Graphics Performance Tier'}</div>
                  <div className="setting-desc">{isId ? 'Hemat mematikan blur & animasi berat untuk laptop ringan.' : 'Saver disables blur & heavy motion for low-power laptops.'}</div>
                </div>
                <div className="tab-bar">
                  {(
                    [
                      ['saver', isId ? 'Hemat' : 'Saver'],
                      ['balanced', isId ? 'Seimbang' : 'Balanced'],
                      ['clear', isId ? 'Jernih' : 'Clear'],
                    ] as Array<[PerformanceTier, string]>
                  ).map(([tier, lbl]) => (
                    <button key={tier} type="button" className={`tab-btn${(settings.performanceTier || 'clear') === tier ? ' active' : ''}`} onClick={() => updateSettings({ performanceTier: tier })}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="setting-label">{isId ? 'Hemat Otomatis Saat Baterai & Tes 5 Detik' : 'Auto Battery Saver & 5s Benchmark'}</div>
                  {benchResult && <div className="setting-desc" style={{ color: 'var(--accent-text)' }}>{benchResult}</div>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Toggle checked={settings.autoBatterySaver !== false} label="Auto Battery Saver" onChange={(v) => updateSettings({ autoBatterySaver: v })} />
                  <button type="button" className="btn-secondary" disabled={benching} onClick={run5SecBenchmark}>
                    {benching ? (isId ? 'Mengukur 5 detik...' : 'Testing 5s...') : isId ? 'Tes 5 Detik' : '5s Benchmark'}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Layar Santai Otomatis (Idle Screensaver)' : 'Auto Idle Screensaver'}</div>
                  <div className="setting-desc">{isId ? 'Tampilkan jam & lirik besar saat tidak ada aktivitas sementara musik diputar.' : 'Show full-screen clock & live lyric when idle while playing.'}</div>
                </div>
                <select
                  className="select-input"
                  value={settings.idleScreensaverMin ?? 0}
                  onChange={(e) => updateSettings({ idleScreensaverMin: parseInt(e.target.value, 10) })}
                >
                  <option value={0}>{isId ? 'Mati' : 'Off'}</option>
                  <option value={1}>1 {isId ? 'menit' : 'min'}</option>
                  <option value={3}>3 {isId ? 'menit' : 'min'}</option>
                  <option value={5}>5 {isId ? 'menit' : 'min'}</option>
                  <option value={10}>10 {isId ? 'menit' : 'min'}</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.typeface}</div>
                <select className="select-input" value={settings.fontFamily} onChange={(e) => updateSettings({ fontFamily: e.target.value as FontPreset })}>
                  {BUNDLED_FONTS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.displayScale}</div>
                  <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{Math.round(settings.displayScale * 100)}%</div>
                </div>
                <input
                  type="range"
                  min={0.9}
                  max={1.15}
                  step={0.05}
                  value={settings.displayScale}
                  onChange={(e) => updateSettings({ displayScale: parseFloat(e.target.value) })}
                  style={{ width: 130, accentColor: 'var(--accent)' }}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.chorusMarks}</div>
                <Toggle checked={settings.chorusMarks} label={copy.settings.chorusMarks} onChange={(v) => updateSettings({ chorusMarks: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.smoothMotion}</div>
                <Toggle checked={settings.smoothMotion} label={copy.settings.smoothMotion} onChange={(v) => updateSettings({ smoothMotion: v })} />
              </div>
            </>
          )}

          {/* 2. BERANDA */}
          {activeSec === 'home' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 className="section-title">{isId ? 'Atur Rak Beranda' : 'Customize Home Shelves'}</h2>
                  <p className="setting-desc">{isId ? 'Ubah urutan atau sembunyikan bagian tertentu di halaman Beranda.' : 'Reorder or hide shelves on the Home screen.'}</p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => updateSettings({ homeShelfOrder: HOME_SHELVES_META.map((s) => s.id), hiddenHomeShelves: [] })}
                >
                  {isId ? 'Reset Default' : 'Reset Default'}
                </button>
              </div>
              {shelfOrder.map((id, idx) => {
                const meta = HOME_SHELVES_META.find((m) => m.id === id);
                if (!meta) return null;
                const hidden = hiddenShelves.includes(id);
                return (
                  <div key={id} className="setting-row" style={{ padding: '10px 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="tanya-meta-chip">#{idx + 1}</span>
                      <span className="setting-label" style={{ opacity: hidden ? 0.5 : 1 }}>
                        {isId ? meta.idLabel : meta.enLabel}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button type="button" className="icon-btn" disabled={idx === 0} onClick={() => moveShelf(id, -1)} aria-label="Move up">
                        <IconArrowUp size={15} />
                      </button>
                      <button type="button" className="icon-btn" disabled={idx === shelfOrder.length - 1} onClick={() => moveShelf(id, 1)} aria-label="Move down">
                        <IconArrowDown size={15} />
                      </button>
                      <Toggle checked={!hidden} label={meta.idLabel} onChange={() => toggleShelfHidden(id)} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. LIRIK */}
          {activeSec === 'lyrics' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.lyricsSize}</div>
                  <div className="setting-desc" style={{ fontFamily: 'var(--font-mono)' }}>{settings.lyricsFontSize} px</div>
                </div>
                <input
                  type="range"
                  min={16}
                  max={30}
                  step={1}
                  value={settings.lyricsFontSize}
                  onChange={(e) => updateSettings({ lyricsFontSize: parseInt(e.target.value, 10) })}
                  style={{ width: 130, accentColor: 'var(--accent)' }}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Perataan teks lirik' : 'Lyrics alignment'}</div>
                <div className="tab-bar">
                  <button type="button" className={`tab-btn${(settings.lyricsAlign || 'left') === 'left' ? ' active' : ''}`} onClick={() => updateSettings({ lyricsAlign: 'left' })}>
                    {isId ? 'Kiri' : 'Left'}
                  </button>
                  <button type="button" className={`tab-btn${settings.lyricsAlign === 'center' ? ' active' : ''}`} onClick={() => updateSettings({ lyricsAlign: 'center' })}>
                    {isId ? 'Tengah' : 'Center'}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.lyricsSoft}</div>
                <Toggle checked={settings.lyricsSoftOthers} label={copy.settings.lyricsSoft} onChange={(v) => updateSettings({ lyricsSoftOthers: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Titik jeda saat instrumental' : 'Dots during instrumental pauses'}</div>
                <Toggle checked={settings.lyricsDotsInPauses !== false} label="Instrumental dots" onChange={(v) => updateSettings({ lyricsDotsInPauses: v })} />
              </div>

              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div className="setting-label">{isId ? 'Prioritas Sumber Lirik (8 Sumber Aktif)' : 'Lyrics Provider Priority'}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {providersOrder.map((prov, idx) => (
                    <div
                      key={prov}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '6px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-recessed)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <span style={{ fontSize: 13 }}>
                        <strong style={{ marginRight: 8, color: 'var(--accent-text)' }}>#{idx + 1}</strong>
                        {prov}
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} disabled={idx === 0} onClick={() => moveProvider(idx, -1)}>
                          <IconArrowUp size={13} />
                        </button>
                        <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} disabled={idx === providersOrder.length - 1} onClick={() => moveProvider(idx, 1)}>
                          <IconArrowDown size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.romanizeMode}</div>
                <div className="tab-bar">
                  {(
                    [
                      ['off', copy.settings.romanOff],
                      ['under', copy.settings.romanUnder],
                      ['instead', copy.settings.romanInstead],
                    ] as Array<[RomanizeMode, string]>
                  ).map(([m, label]) => (
                    <button key={m} type="button" className={`tab-btn${settings.romanizeMode === m ? ' active' : ''}`} onClick={() => updateSettings({ romanizeMode: m })}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div className="setting-label">{isId ? 'Aksara yang Diromanisasi (8 Aksara)' : 'Scripts to Romanize (8 Scripts)'}</div>
                <div className="preset-chips">
                  {(
                    [
                      ['korean', 'Korea (Hangul)'],
                      ['japanese', 'Jepang (Kana)'],
                      ['chinese', 'Mandarin (Han)'],
                      ['thai', 'Thailand'],
                      ['cyrillic', 'Sirilik'],
                      ['devanagari', 'Devanagari'],
                      ['greek', 'Yunani'],
                      ['arabic', 'Arab'],
                    ] as Array<[keyof RomanizeScripts, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`preset-chip${romanScripts[k] ? ' active' : ''}`}
                      onClick={() => updateSettings({ romanizeScripts: { ...romanScripts, [k]: !romanScripts[k] } })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Terjemahkan lirik otomatis' : 'Auto-translate lyrics'}</div>
                <Toggle checked={Boolean(settings.translationEnabled)} label="Auto translate" onChange={(v) => updateSettings({ translationEnabled: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Posisi terjemahan' : 'Translation display'}</div>
                <div className="tab-bar">
                  <button type="button" className={`tab-btn${(settings.translationDisplayMode || 'under') === 'under' ? ' active' : ''}`} onClick={() => updateSettings({ translationDisplayMode: 'under' })}>
                    {isId ? 'Di bawah asli' : 'Under original'}
                  </button>
                  <button type="button" className={`tab-btn${settings.translationDisplayMode === 'replace' ? ' active' : ''}`} onClick={() => updateSettings({ translationDisplayMode: 'replace' })}>
                    {isId ? 'Ganti baris asli' : 'Replace original'}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.translateProvider}</div>
                <select className="select-input" value={settings.translationProvider} onChange={(e) => updateSettings({ translationProvider: e.target.value as TranslationProvider })}>
                  <option value="free">Gratis / Free (Google Translate)</option>
                  <option value="gemini">Google Gemini (API Key)</option>
                  <option value="openai">OpenAI (API Key)</option>
                  <option value="anthropic">Anthropic Claude (API Key)</option>
                  <option value="xai">xAI Grok (API Key)</option>
                  <option value="deepl">DeepL (API Key)</option>
                  <option value="openrouter">OpenRouter (API Key)</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.translateTarget}</div>
                <select className="select-input" value={settings.translationTargetLang} onChange={(e) => updateSettings({ translationTargetLang: e.target.value })}>
                  <option value="id">Bahasa Indonesia (id)</option>
                  <option value="en">English (en)</option>
                  <option value="jv">Basa Jawa (jv)</option>
                  <option value="su">Basa Sunda (su)</option>
                  <option value="ms">Bahasa Melayu (ms)</option>
                  <option value="ja">Japanese (ja)</option>
                  <option value="ko">Korean (ko)</option>
                  <option value="zh-CN">Chinese (zh-CN)</option>
                  <option value="ar">Arabic (ar)</option>
                  <option value="es">Spanish (es)</option>
                  <option value="fr">French (fr)</option>
                </select>
              </div>

              {settings.translationProvider !== 'free' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">{copy.settings.translateKey}</div>
                    <input type="password" className="text-input" style={{ maxWidth: 260 }} value={settings.translationApiKey} onChange={(e) => updateSettings({ translationApiKey: e.target.value })} placeholder="sk-..." />
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">{copy.settings.translateModel}</div>
                    <input type="text" className="text-input" style={{ maxWidth: 260 }} value={settings.translationModel} onChange={(e) => updateSettings({ translationModel: e.target.value })} />
                  </div>
                </>
              )}
            </>
          )}

          {/* 4. DYNAMIC ISLAND */}
          {activeSec === 'island' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">Dynamic Island Pro ({isId ? 'Pintasan: Ctrl+Alt+I' : 'Shortcut: Ctrl+Alt+I'})</div>
                  <div className="setting-desc">{isId ? 'Pil pemutar melayang selalu di atas layar Windows dengan lirik & spektrum.' : 'Always-on-top desktop pill with live lyrics & spectrum.'}</div>
                </div>
                <Toggle checked={islandOpen} label="Dynamic Island" onChange={() => toggleDesktopIsland()} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Skin Pulau (6 gaya)' : 'Island Skin'}</div>
                <select className="select-input" value={islandCfg.skin} onChange={(e) => patchIsland({ skin: e.target.value as IslandSkin })}>
                  <option value="glass">Glass (Kaca)</option>
                  <option value="black">Hitam OLED</option>
                  <option value="cover">Warna Sampul</option>
                  <option value="blur_cover">Blur Sampul</option>
                  <option value="light">Terang</option>
                  <option value="theme">Ikuti Tema</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Bentuk Sampul' : 'Cover Shape'}</div>
                <div className="tab-bar">
                  {(['square', 'circle', 'vinyl'] as const).map((sh) => (
                    <button key={sh} type="button" className={`tab-btn${islandCfg.coverShape === sh ? ' active' : ''}`} onClick={() => patchIsland({ coverShape: sh })}>
                      {sh === 'square' ? 'Kotak' : sh === 'circle' ? 'Bulat' : 'Vinyl'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">Visualizer</div>
                <div className="tab-bar">
                  {(['bars', 'wave', 'dots', 'off'] as const).map((v) => (
                    <button key={v} type="button" className={`tab-btn${islandCfg.visualizer === v ? ' active' : ''}`} onClick={() => patchIsland({ visualizer: v })}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Aksi Roda Mouse' : 'Mouse Wheel Action'}</div>
                <select className="select-input" value={islandCfg.wheelAction} onChange={(e) => patchIsland({ wheelAction: e.target.value as IslandConfig['wheelAction'] })}>
                  <option value="volume">Volume</option>
                  <option value="track">{isId ? 'Ganti lagu' : 'Change track'}</option>
                  <option value="seek">{isId ? 'Lompat +/- 5 detik' : 'Seek +/- 5s'}</option>
                  <option value="none">{isId ? 'Mati' : 'Off'}</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Lirik di Pulau' : 'Lyrics in Island'}</div>
                <div className="tab-bar">
                  {(['off', 'line', 'word'] as const).map((m) => (
                    <button key={m} type="button" className={`tab-btn${islandCfg.lyricsMode === m ? ' active' : ''}`} onClick={() => patchIsland({ lyricsMode: m })}>
                      {m === 'off' ? 'Mati' : m === 'line' ? 'Baris' : 'Kata'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Lekuk Notch & Cahaya Tepi' : 'Notch Curve & Edge Glow'}</div>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <Toggle checked={islandCfg.notchCurve} label="Notch curve" onChange={(v) => patchIsland({ notchCurve: v })} />
                  <Toggle checked={islandCfg.edgeGlow} label="Edge glow" onChange={(v) => patchIsland({ edgeGlow: v })} />
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Sembunyikan dari Tangkapan Layar / Rekam Layar' : 'Hide from Screen Capture'}</div>
                  <div className="setting-desc">{isId ? 'Mencegah Dynamic Island terekam di OBS/Discord/Screenshot.' : 'Prevents Island from appearing in OBS/screen share.'}</div>
                </div>
                <Toggle checked={islandCfg.hideFromCapture} label="Hide from capture" onChange={(v) => patchIsland({ hideFromCapture: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Slot Kiri / Kanan' : 'Left / Right Slots'}</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="select-input" value={islandCfg.leftSlot} onChange={(e) => patchIsland({ leftSlot: e.target.value as IslandSlot })}>
                    <option value="cover">Cover</option>
                    <option value="eq">EQ</option>
                    <option value="clock">Jam</option>
                    <option value="empty">Kosong</option>
                  </select>
                  <select className="select-input" value={islandCfg.rightSlot} onChange={(e) => patchIsland({ rightSlot: e.target.value as IslandSlot })}>
                    <option value="eq">EQ</option>
                    <option value="time">Waktu</option>
                    <option value="clock">Jam</option>
                    <option value="empty">Kosong</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {/* 5. PEMUTAR MINI */}
          {activeSec === 'mini' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Pemutar Mini Melayang (Ctrl+Alt+M)' : 'Floating Mini Player (Ctrl+Alt+M)'}</div>
                  <div className="setting-desc">{isId ? 'Jendela kecil tersendiri dengan sampul, lirik, dan kontrol sentuh.' : 'Dedicated floating card window with cover, lyrics & quick controls.'}</div>
                </div>
                <Toggle checked={miniPlayerOpen} label="Floating Mini Player" onChange={() => toggleMiniPlayer()} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Bentuk Pemutar (5 bentuk)' : 'Mini Player Shape'}</div>
                <select className="select-input" value={miniCfg.shape} onChange={(e) => patchMini({ shape: e.target.value as MiniPlayerShape })}>
                  <option value="card">Kartu (Card)</option>
                  <option value="compact">Ringkas (Compact)</option>
                  <option value="lyrics">Lirik (Lyrics)</option>
                  <option value="cover">Sampul (Cover)</option>
                  <option value="pill">Pil (Pill)</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Skin Pemutar Mini' : 'Mini Player Skin'}</div>
                <select className="select-input" value={miniCfg.skin} onChange={(e) => patchMini({ skin: e.target.value as MiniPlayerSkin })}>
                  <option value="glass">Glass</option>
                  <option value="blur_cover">Blur Sampul</option>
                  <option value="cover">Sampul</option>
                  <option value="black">Hitam OLED</option>
                  <option value="theme">Tema</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Selalu di Atas Jendela Lain' : 'Always on Top'}</div>
                <Toggle checked={miniCfg.alwaysOnTop} label="Always on top" onChange={(v) => patchMini({ alwaysOnTop: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Efek Miring 3D & Sembunyikan dari Rekam Layar' : '3D Tilt & Hide From Capture'}</div>
                <div style={{ display: 'flex', gap: 14 }}>
                  <Toggle checked={miniCfg.tilt3d} label="Tilt 3D" onChange={(v) => patchMini({ tilt3d: v })} />
                  <Toggle checked={miniCfg.hideFromCapture} label="Hide from capture" onChange={(v) => patchMini({ hideFromCapture: v })} />
                </div>
              </div>
            </>
          )}

          {/* 6. PEMUTARAN */}
          {activeSec === 'playback' && (
            <>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.audioQuality}</div>
                <select className="select-input" value={settings.audioQuality} onChange={(e) => updateSettings({ audioQuality: e.target.value as AudioQualityTier })}>
                  <option value="saver">Hemat / Saver (~64 kbps)</option>
                  <option value="balanced">Seimbang / Balanced (~128 kbps)</option>
                  <option value="clear">Jernih / Clear (Opus Best)</option>
                  <option value="hifi">Hi-Fi (Max Stream + Local Lossless)</option>
                </select>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Perangkat Output Audio Windows' : 'Windows Audio Output Device'}</div>
                </div>
                <select
                  className="select-input"
                  style={{ maxWidth: 260 }}
                  value={settings.audioOutputDeviceId || 'default'}
                  onChange={(e) => selectAudioOutput(e.target.value)}
                >
                  <option value="default">{isId ? 'Ikuti Windows (Default)' : 'Follow Windows (Default)'}</option>
                  {audioOutputs.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>{dev.label}</option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Jeda otomatis saat headphone dicabut' : 'Auto-pause when headphones unplug'}</div>
                </div>
                <Toggle checked={settings.pauseOnHeadphoneUnplug !== false} label="Headphone unplug pause" onChange={(v) => updateSettings({ pauseOnHeadphoneUnplug: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.crossfade}</div>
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
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Normalisasi Loudness & Target LUFS' : 'Loudness Normalization & LUFS'}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <select
                    className="select-input"
                    value={settings.eq.loudnessTargetLufs ?? -14}
                    onChange={(e) => updateSettings({ eq: { ...settings.eq, loudnessTargetLufs: parseInt(e.target.value, 10) as LoudnessTargetLufs } })}
                  >
                    <option value={-14}>-14 LUFS (Kencang)</option>
                    <option value={-16}>-16 LUFS (Seimbang)</option>
                    <option value={-20}>-20 LUFS (Bioskop)</option>
                    <option value={-23}>-23 LUFS (Broadcast)</option>
                  </select>
                  <Toggle checked={settings.eq.loudnessNormalize} label="Loudness Normalize" onChange={(v) => updateSettings({ eq: { ...settings.eq, loudnessNormalize: v } })} />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Mode Berhenti Timer Tidur' : 'Sleep Timer Stop Mode'}</div>
                <select
                  className="select-input"
                  value={settings.sleepStopMode || 'fade'}
                  onChange={(e) => updateSettings({ sleepStopMode: e.target.value as SleepStopMode })}
                >
                  <option value="fade">{isId ? 'Mengecil pelan (Fade out)' : 'Fade out'}</option>
                  <option value="finish_fading">{isId ? 'Tunggu lagu habis + mengecil' : 'Finish track fading'}</option>
                  <option value="finish">{isId ? 'Tunggu lagu habis' : 'Finish current track'}</option>
                  <option value="cut">{isId ? 'Berhenti langsung' : 'Cut immediately'}</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Autoplay Radio Pintar & Smart Shuffle' : 'Smart Autoplay & Shuffle'}</div>
                <div style={{ display: 'flex', gap: 14 }}>
                  <Toggle checked={settings.autoplay !== false} label="Smart Autoplay" onChange={(v) => updateSettings({ autoplay: v })} />
                  <Toggle checked={settings.smartShuffle !== false} label="Smart Shuffle" onChange={(v) => updateSettings({ smartShuffle: v })} />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Pulihkan antrean & cegah duplikat' : 'Restore queue & keep unique'}</div>
                <div style={{ display: 'flex', gap: 14 }}>
                  <Toggle checked={settings.restoreQueue !== false} label="Restore queue" onChange={(v) => updateSettings({ restoreQueue: v })} />
                  <Toggle checked={settings.queueUnique !== false} label="Queue unique" onChange={(v) => updateSettings({ queueUnique: v })} />
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Unduh offline otomatis saat lagu disukai' : 'Auto-download liked songs'}</div>
                </div>
                <Toggle checked={Boolean(settings.autoDownloadLiked)} label="Auto download liked" onChange={(v) => updateSettings({ autoDownloadLiked: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Format Salinan Audio Offline' : 'Audio Copy Export Format'}</div>
                <div className="tab-bar">
                  <button type="button" className={`tab-btn${(settings.downloadCopyFormat || 'm4a') === 'm4a' ? ' active' : ''}`} onClick={() => updateSettings({ downloadCopyFormat: 'm4a' })}>
                    .M4A (AAC)
                  </button>
                  <button type="button" className={`tab-btn${settings.downloadCopyFormat === 'opus' ? ' active' : ''}`} onClick={() => updateSettings({ downloadCopyFormat: 'opus' })}>
                    .OPUS
                  </button>
                </div>
              </div>
            </>
          )}

          {/* 7. KONTEN */}
          {activeSec === 'content' && (
            <>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.language}</div>
                <div className="tab-bar">
                  <button type="button" className={`tab-btn${settings.language === 'id' ? ' active' : ''}`} onClick={() => updateSettings({ language: 'id' })}>
                    Bahasa Indonesia
                  </button>
                  <button type="button" className={`tab-btn${settings.language === 'en' ? ' active' : ''}`} onClick={() => updateSettings({ language: 'en' })}>
                    English
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Negara katalog musik' : 'Music catalog country'}</div>
                <select className="select-input" value={settings.contentCountry || 'ID'} onChange={(e) => updateSettings({ contentCountry: e.target.value })}>
                  <option value="ID">Indonesia (ID)</option>
                  <option value="US">United States (US)</option>
                  <option value="JP">Japan (JP)</option>
                  <option value="KR">South Korea (KR)</option>
                  <option value="GB">United Kingdom (GB)</option>
                  <option value="MY">Malaysia (MY)</option>
                  <option value="SG">Singapore (SG)</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{isId ? 'Sembunyikan lagu eksplisit' : 'Hide explicit tracks'}</div>
                <Toggle checked={Boolean(settings.hideExplicit)} label="Hide explicit" onChange={(v) => updateSettings({ hideExplicit: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.tanyaInSearch}</div>
                  <div className="setting-desc">{copy.search.tanyaBannerSub}</div>
                </div>
                <Toggle checked={settings.tanyaInSearch} label={copy.settings.tanyaInSearch} onChange={(v) => updateSettings({ tanyaInSearch: v })} />
              </div>
            </>
          )}

          {/* 8. PRIVASI & RIWAYAT */}
          {activeSec === 'privacy' && (
            <>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.saveHistory}</div>
                <Toggle checked={settings.saveHistory} label={copy.settings.saveHistory} onChange={(v) => updateSettings({ saveHistory: v })} />
              </div>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.saveSearches}</div>
                <Toggle checked={settings.saveSearches} label={copy.settings.saveSearches} onChange={(v) => updateSettings({ saveSearches: v })} />
              </div>
              <div className="setting-row">
                <div className="setting-label">{isId ? 'Hapus riwayat pencarian' : 'Clear search history'}</div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.clearSearchHistory();
                    await refreshLibrary();
                    showToast(isId ? 'Riwayat pencarian dihapus.' : 'Search history cleared.');
                  }}
                >
                  {isId ? 'Hapus Pencarian' : 'Clear Searches'}
                </button>
              </div>
              <div className="setting-row">
                <div className="setting-label">{copy.you.clearHistory}</div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.clearHistory();
                    await refreshStats();
                    showToast(isId ? 'Riwayat putar dihapus.' : 'Play history cleared.');
                  }}
                >
                  {copy.you.clearHistory}
                </button>
              </div>
            </>
          )}

          {/* 9. JENDELA & WINDOWS */}
          {activeSec === 'windows' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Perkecil ke System Tray saat ditutup' : 'Minimize to System Tray on close'}</div>
                  <div className="setting-desc">{isId ? 'Musik tetap berjalan di latar belakang di ikon tray Windows.' : 'Keeps playing in the Windows notification tray when closed.'}</div>
                </div>
                <Toggle checked={settings.closeToTray !== false} label="Close to tray" onChange={(v) => updateSettings({ closeToTray: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Mulai otomatis bersama Windows' : 'Start automatically with Windows'}</div>
                  <div className="setting-desc">{isId ? 'Membuka AuvaDesk otomatis saat PC dinyalakan.' : 'Launches AuvaDesk automatically at Windows sign-in.'}</div>
                </div>
                <Toggle checked={Boolean(settings.startWithWindows)} label="Start with Windows" onChange={(v) => updateSettings({ startWithWindows: v })} />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Tombol Media Global Keyboard' : 'Global Keyboard Media Keys'}</div>
                  <div className="setting-desc">{isId ? 'Aktifkan Play/Pause, Next, Previous, Ctrl+Alt+I (Island), dan Ctrl+Alt+M (Mini) dari aplikasi mana pun.' : 'Enable Play/Pause, Next, Prev, Ctrl+Alt+I, and Ctrl+Alt+M globally.'}</div>
                </div>
                <Toggle checked={settings.globalMediaKeys !== false} label="Global media keys" onChange={(v) => updateSettings({ globalMediaKeys: v })} />
              </div>
            </>
          )}

          {/* 10. PENYIMPANAN */}
          {activeSec === 'storage' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 className="section-title">{isId ? 'Penyimpanan Lokal & Cache' : 'Local Storage & Cache'}</h2>
              <div className="kpi-strip" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="kpi-card">
                  <div className="kpi-label">{isId ? 'Lagu Offline' : 'Offline Tracks'}</div>
                  <div className="kpi-value" style={{ fontSize: 22 }}>{storageStats ? `${storageStats.downloadsCount} (${formatBytes(storageStats.downloadsBytes)})` : '...'}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Database SQLite</div>
                  <div className="kpi-value" style={{ fontSize: 22 }}>{storageStats ? formatBytes(storageStats.dbBytes) : '...'}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">{isId ? 'Folder Unduhan' : 'Downloads Folder'}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', wordBreak: 'break-all' }}>{storageStats?.downloadsDir || '...'}</div>
                </div>
              </div>

              <div className="form-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const res = await window.auva.pickDownloadFolder();
                    if (res.ok) {
                      const st = await window.auva.getStorageStats();
                      setStorageStats(st);
                      showToast(isId ? `Folder unduhan diubah: ${res.folder}` : `Downloads folder updated: ${res.folder}`);
                    }
                  }}
                >
                  {isId ? 'Ganti Folder Unduhan' : 'Change Download Folder'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const r = await window.auva.clearRarelyPlayedDownloads();
                    await refreshDownloads();
                    setStorageStats(await window.auva.getStorageStats());
                    showToast(isId ? `Membersihkan ${r.removed} file jarang diputar (>30 hari).` : `Cleared ${r.removed} old offline tracks.`);
                  }}
                >
                  {isId ? 'Bersihkan Jarang Diputar (>30 hari)' : 'Clear Unused (>30 days)'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.deleteAllDownloads();
                    await refreshDownloads();
                    setStorageStats(await window.auva.getStorageStats());
                    showToast(isId ? 'Semua unduhan offline dihapus.' : 'All offline downloads cleared.');
                  }}
                >
                  {isId ? 'Hapus Semua Unduhan' : 'Delete All Downloads'}
                </button>
              </div>
            </div>
          )}

          {/* 11. CADANGAN */}
          {activeSec === 'backup' && (
            <>
              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="setting-label">{copy.library.backupTitle}</div>
                  <div className="setting-desc">{copy.library.backupSub}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const res = await window.auva.exportBackup();
                      if (res.ok) showToast(isId ? `Cadangan disimpan di ${res.path}` : `Saved to ${res.path}`);
                    }}
                  >
                    {copy.library.exportBackup}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      const res = await window.auva.restoreBackup();
                      if (res.ok) {
                        await Promise.all([refreshLibrary(), refreshStats()]);
                        showToast(isId ? `Pulih: ${res.restoredSongs} lagu, ${res.restoredPlaylists} playlist.` : `Restored ${res.restoredSongs} songs.`);
                      }
                    }}
                  >
                    {copy.library.restoreBackup}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      const res = await window.auva.undoLastRestore();
                      if (res.ok) {
                        await Promise.all([refreshLibrary(), refreshStats()]);
                        showToast(isId ? 'Pemulihan terakhir berhasil dibatalkan.' : 'Last restore undone.');
                      } else if (res.error) showToast(res.error);
                    }}
                  >
                    {isId ? 'Batalkan Pemulihan Terakhir' : 'Undo Last Restore'}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* 12. PROFIL, AKUN, AUTO-UPDATE & INFO PC */}
          {activeSec === 'account' && (
            <>
              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {settings.profileAvatar ? (
                    <img src={settings.profileAvatar} alt="" style={{ width: 46, height: 46, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 999,
                        background: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: 18,
                      }}
                    >
                      {(profileNameInput.trim()[0] || 'A').toUpperCase()}
                    </div>
                  )}
                  <div style={{ flex: 1 }}>
                    <div className="setting-label">{isId ? 'Profil Lokal (Tanpa Login Wajib)' : 'Local Profile (Zero-Login)'}</div>
                    <div className="setting-desc">{isId ? 'Semua fitur berjalan langsung tanpa akun. Atur nama & foto lokal kamu.' : 'Works out of the box with no login required.'}</div>
                  </div>
                </div>
                <form
                  className="form-row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await updateSettings({ profileName: profileNameInput.trim() });
                    showToast(isId ? 'Profil lokal tersimpan.' : 'Local profile saved.');
                  }}
                >
                  <input type="text" className="text-input" value={profileNameInput} onChange={(e) => setProfileNameInput(e.target.value)} placeholder={isId ? 'Nama tampilan kamu' : 'Your display name'} />
                  <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                    {isId ? 'Pilih Foto' : 'Pick Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            updateSettings({ profileAvatar: reader.result });
                            showToast(isId ? 'Foto profil diperbarui.' : 'Profile photo updated.');
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <button type="submit" className="btn-primary">{isId ? 'Simpan Profil' : 'Save Profile'}</button>
                </form>
              </div>

              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 240 }}>
                  {ytAccount.photoUrl && <img src={ytAccount.photoUrl} alt="" style={{ width: 42, height: 42, borderRadius: 999, objectFit: 'cover' }} />}
                  <div>
                    <div className="setting-label">
                      {ytAccount.signedIn
                        ? ytAccount.name || 'Akun Google'
                        : ytAccount.oauthConfigured
                          ? isId ? 'Sinkronisasi Akun Google (Chrome)' : 'Google Account Sync (Chrome)'
                          : isId ? 'Impor Playlist YouTube & YT Music' : 'Import YouTube Playlists'}
                    </div>
                    <div className="setting-desc">
                      {ytAccount.signedIn
                        ? ytAccount.handle || (isId ? 'Terhubung lewat Chrome' : 'Connected via Chrome')
                        : ytAccount.oauthConfigured
                          ? isId ? 'Opsional. 1 klik masuk lewat browser Chrome untuk menarik Lagu Disukai & Playlist.' : 'Optional 1-click Chrome OAuth sync.'
                          : isId ? 'Tempel tautan playlist langsung di Pustaka > Impor tanpa login.' : 'Paste playlist URLs in Library > Import.'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {ytAccount.signedIn ? (
                    <>
                      <button type="button" className="btn-primary" disabled={syncingYt} onClick={syncYtLibrary}>
                        {syncingYt ? (isId ? 'Menyinkronkan...' : 'Syncing...') : isId ? 'Sinkronkan Pustaka' : 'Sync Library'}
                      </button>
                      <button type="button" className="btn-secondary" onClick={signOutGoogle}>{isId ? 'Keluar' : 'Sign out'}</button>
                    </>
                  ) : ytAccount.oauthConfigured ? (
                    <button type="button" className="btn-primary" disabled={signingInChrome} onClick={signInChromeOAuth}>
                      {signingInChrome ? (isId ? 'Menunggu Chrome...' : 'Waiting...') : isId ? 'Masuk lewat Chrome' : 'Sign in via Chrome'}
                    </button>
                  ) : (
                    <button type="button" className="btn-secondary" onClick={() => setActiveTab('library')}>
                      {isId ? 'Buka Impor Playlist' : 'Open Playlist Import'}
                    </button>
                  )}
                </div>
              </div>

              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="setting-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{isId ? 'Pembaruan Otomatis (Delta Auto-Update)' : 'Automatic Delta Updates'}</span>
                    <span className="tanya-meta-chip">v{updateState.currentVersion}</span>
                  </div>
                  <div className="setting-desc">
                    {updateState.status === 'downloading'
                      ? `${updateState.progressPct}%`
                      : updateState.error || (isId ? 'Pembaruan delta (.blockmap) otomatis tanpa unduh ulang installer .exe.' : 'Automatic background delta updates.')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {updateState.status === 'available' && updateState.isPackaged && (
                    <button type="button" className="btn-primary" onClick={downloadUpdate}>{isId ? 'Unduh' : 'Download'}</button>
                  )}
                  {updateState.status === 'downloaded' && (
                    <button type="button" className="btn-primary" onClick={installUpdateNow}>{isId ? 'Pasang Sekarang' : 'Install Now'}</button>
                  )}
                  <button type="button" className="btn-secondary" onClick={checkForUpdates}>
                    {isId ? 'Periksa Pembaruan' : 'Check for Updates'}
                  </button>
                </div>
              </div>

              {/* Info PC Diagnostics */}
              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="setting-label">{isId ? 'Info PC & Diagnostik Sistem' : 'PC Info & System Diagnostics'}</div>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 30 }}
                    onClick={() => {
                      if (!sysInfo) return;
                      const txt = `AuvaDesk v${sysInfo.appVersion} | ${sysInfo.platform} ${sysInfo.osRelease} (${sysInfo.arch}) | CPU: ${sysInfo.cpuModel} (${sysInfo.cpuCores} cores) | RAM: ${sysInfo.freeMemMb}/${sysInfo.totalMemMb} MB | Displays: ${sysInfo.displays.join(', ')}`;
                      navigator.clipboard.writeText(txt);
                      showToast(isId ? 'Info PC disalin ke papan klip!' : 'PC Info copied to clipboard!');
                    }}
                  >
                    {isId ? 'Salin Info PC' : 'Copy PC Info'}
                  </button>
                </div>
                {sysInfo && (
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)', background: 'var(--bg-recessed)', padding: 10, borderRadius: 8 }}>
                    AuvaDesk v{sysInfo.appVersion} ({sysInfo.isPackaged ? 'Release' : 'Dev'}) · {sysInfo.platform} {sysInfo.osRelease} ({sysInfo.arch})<br />
                    CPU: {sysInfo.cpuModel} ({sysInfo.cpuCores} threads) · RAM: {sysInfo.freeMemMb} / {sysInfo.totalMemMb} MB free<br />
                    Display: {sysInfo.displays.join(' | ')}
                  </div>
                )}
              </div>

              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="setting-label">AuvaDesk · Open Source ({licenses.length})</span>
                  <button type="button" className="btn-secondary" style={{ minHeight: 30 }} onClick={() => window.auva.openExternal('https://github.com/ZyuuDev/AuvaDesk')}>
                    github.com/ZyuuDev/AuvaDesk
                  </button>
                </div>
                <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {licenses.map((lic) => (
                    <div
                      key={lic.id}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-recessed)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{lic.name}</span>
                      <span className="tanya-meta-chip">{lic.licence}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
