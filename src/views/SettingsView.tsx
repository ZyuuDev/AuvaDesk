import React, { useEffect, useState } from 'react';
import type {
  AccentPreset,
  AudioQualityTier,
  FontPreset,
  LicenseComponent,
  PublishConfig,
  RomanizeMode,
  ThemeMode,
  TranslationProvider,
} from '@shared/types';
import { useApp } from '../context/AppContext';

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

export function SettingsView() {
  const {
    settings,
    updateSettings,
    copy,
    settingsSection,
    setSettingsSection,
    refreshLibrary,
    refreshStats,
    showToast,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    signInGoogle,
    signOutGoogle,
    syncYtLibrary,
    syncingYt,
    updateState,
    checkForUpdates,
    downloadUpdate,
    installUpdateNow,
    islandOpen,
    toggleDesktopIsland,
  } = useApp();
  const [licenses, setLicenses] = useState<LicenseComponent[]>([]);
  const [showPublishCfg, setShowPublishCfg] = useState(false);
  const [pubCfg, setPubCfg] = useState<PublishConfig>({
    googleOAuthClientId: '',
    googleOAuthClientSecret: '',
    githubOwner: '',
    githubRepo: 'AuvaDesk',
  });
  const [savingPub, setSavingPub] = useState(false);

  const isId = settings.language === 'id';

  useEffect(() => {
    if (settingsSection === 'account' && window.auva) {
      window.auva.getPublishConfig().then(setPubCfg).catch(() => {});
    }
    if (settingsSection === 'about' && licenses.length === 0 && window.auva) {
      window.auva.getLicenses().then(setLicenses);
    }
  }, [settingsSection, licenses.length]);

  const sections = [
    { id: 'account', label: isId ? 'Akun, Chrome & Update' : 'Account & Updates' },
    { id: 'general', label: copy.settings.secGeneral },
    { id: 'look', label: copy.settings.secLook },
    { id: 'sound', label: copy.settings.secSound },
    { id: 'lyrics', label: copy.settings.secLyrics },
    { id: 'data', label: copy.settings.secData },
    { id: 'about', label: copy.settings.secAbout },
  ];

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
      <div className="page-header">
        <h1 className="display-title">{copy.settings.title}</h1>
      </div>

      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`nav-item${settingsSection === s.id ? ' active' : ''}`}
              onClick={() => setSettingsSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>

        <div className="panel-card">
          {settingsSection === 'account' && (
            <>
              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 240 }}>
                  {ytAccount.photoUrl && (
                    <img src={ytAccount.photoUrl} alt="" style={{ width: 42, height: 42, borderRadius: 999, objectFit: 'cover' }} />
                  )}
                  <div>
                    <div className="setting-label" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span>
                        {ytAccount.signedIn
                          ? ytAccount.name || 'Akun Google'
                          : isId
                            ? 'Akun Google / YouTube (Browser Chrome)'
                            : 'Google / YouTube Account (Chrome Browser)'}
                      </span>
                      {ytAccount.signedIn && (
                        <span className="tanya-meta-chip">
                          {ytAccount.authMode === 'chrome_oauth'
                            ? isId
                              ? 'Chrome OAuth 2.0'
                              : 'Chrome OAuth 2.0'
                            : isId
                              ? 'Sesi YT Music'
                              : 'YT Music Session'}
                        </span>
                      )}
                    </div>
                    <div className="setting-desc">
                      {ytAccount.signedIn
                        ? ytAccount.handle || (isId ? 'Sesi aman aktif di perangkat ini' : 'Active secure session on this device')
                        : isId
                          ? 'Membuka tab resmi di browser Chrome utama kamu (OAuth 2.0 + PKCE) agar cukup 1 klik pilih akun tanpa ketik ulang sandi.'
                          : 'Opens a tab in your main Chrome browser (OAuth 2.0 + PKCE) so you pick your existing Google account in 1 click without retyping passwords.'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {ytAccount.signedIn ? (
                    <>
                      <button type="button" className="btn-primary" disabled={syncingYt} onClick={syncYtLibrary}>
                        {syncingYt
                          ? isId
                            ? 'Menyinkronkan...'
                            : 'Syncing...'
                          : isId
                            ? 'Sinkronkan Pustaka'
                            : 'Sync Library'}
                      </button>
                      <button type="button" className="btn-secondary" onClick={signOutGoogle}>
                        {isId ? 'Keluar' : 'Sign out'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn-primary" disabled={signingInChrome} onClick={signInChromeOAuth}>
                        {signingInChrome
                          ? isId
                            ? 'Menunggu Chrome...'
                            : 'Waiting for Chrome...'
                          : isId
                            ? 'Masuk lewat Chrome'
                            : 'Sign in via Chrome'}
                      </button>
                      <button type="button" className="btn-secondary" onClick={signInGoogle}>
                        {isId ? 'Jendela YT Music' : 'YT Music Window'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Auto-Updater (Delta updates without re-downloading .exe) */}
              <div className="setting-row" style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="setting-label" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>{isId ? 'Pembaruan Otomatis (Auto-Update)' : 'Automatic Updates (Delta)'}</span>
                    <span className="tanya-meta-chip">v{updateState.currentVersion}</span>
                    {updateState.status === 'downloaded' && (
                      <span className="tanya-meta-chip" style={{ color: '#34d399', borderColor: '#34d399' }}>
                        {isId ? `v${updateState.latestVersion} siap dipasang` : `v${updateState.latestVersion} ready`}
                      </span>
                    )}
                    {updateState.status === 'not-available' && (
                      <span className="tanya-meta-chip">{isId ? 'Sudah terbaru' : 'Up to date'}</span>
                    )}
                    {updateState.status === 'dev-mode' && (
                      <span className="tanya-meta-chip">{isId ? 'Mode Dev' : 'Dev Mode'}</span>
                    )}
                  </div>
                  <div className="setting-desc">
                    {updateState.status === 'downloading'
                      ? isId
                        ? `Mengunduh pembaruan delta v${updateState.latestVersion}: ${updateState.progressPct}% (${Math.round(updateState.bytesPerSecond / 1024)} KB/s)`
                        : `Downloading delta update v${updateState.latestVersion}: ${updateState.progressPct}% (${Math.round(updateState.bytesPerSecond / 1024)} KB/s)`
                      : updateState.status === 'dev-mode'
                        ? isId
                          ? 'Mode pengembangan. Auto-update delta (.blockmap) aktif otomatis pada installer hasil npm run dist yang dirilis di GitHub Releases.'
                          : 'Development mode. Delta auto-updates (.blockmap) run automatically in packaged npm run dist installers published to GitHub Releases.'
                        : updateState.error
                          ? updateState.error
                          : isId
                            ? 'Pengguna tidak perlu unduh ulang installer .exe. Pembaruan delta (.blockmap) diunduh otomatis di latar belakang dan dipasang saat aplikasi dimulai ulang.'
                            : 'Users never need to re-download the .exe manually. Delta updates (.blockmap) download in the background and install on restart.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {updateState.status === 'available' && updateState.isPackaged && (
                    <button type="button" className="btn-primary" onClick={downloadUpdate}>
                      {isId ? 'Unduh Pembaruan' : 'Download Update'}
                    </button>
                  )}
                  {updateState.status === 'downloaded' && (
                    <button type="button" className="btn-primary" onClick={installUpdateNow}>
                      {isId ? 'Mulai Ulang & Pasang' : 'Restart & Install'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={updateState.status === 'checking' || updateState.status === 'downloading'}
                    onClick={checkForUpdates}
                  >
                    {updateState.status === 'checking'
                      ? isId
                        ? 'Memeriksa...'
                        : 'Checking...'
                      : isId
                        ? 'Periksa Pembaruan'
                        : 'Check for Updates'}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">
                    {isId ? 'Periksa & unduh pembaruan otomatis' : 'Automatically check & download updates'}
                  </div>
                  <div className="setting-desc">
                    {isId
                      ? 'Mengecek rilis baru tiap kali AuvaDesk dibuka dan memasang pembaruan saat aplikasi ditutup.'
                      : 'Checks for new releases at launch and installs downloaded updates automatically on exit.'}
                  </div>
                </div>
                <Toggle
                  checked={settings.autoCheckUpdates !== false}
                  label={isId ? 'Pembaruan otomatis' : 'Auto check updates'}
                  onChange={(v) => updateSettings({ autoCheckUpdates: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">Desktop Island</div>
                  <div className="setting-desc">
                    {isId
                      ? 'Pemutar mini melayang selalu di atas layar Windows.'
                      : 'Always-on-top floating mini-player pill on Windows desktop.'}
                  </div>
                </div>
                <Toggle checked={islandOpen} label="Desktop Island" onChange={() => toggleDesktopIsland()} />
              </div>

              {/* Developer / Publish Config (Chrome OAuth Client ID + GitHub Release Repo) */}
              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div className="setting-label">
                      {isId ? 'Konfigurasi Publikasi (Chrome OAuth & GitHub Releases)' : 'Publish Setup (Chrome OAuth & GitHub Releases)'}
                    </div>
                    <div className="setting-desc">
                      {isId
                        ? `Status Chrome OAuth: ${ytAccount.oauthConfigured ? 'Terpasang' : 'Belum diisi'} · Repo Auto-Update: ${updateState.repoConfigured ? `${pubCfg.githubOwner}/${pubCfg.githubRepo}` : 'Belum diisi'}`
                        : `Chrome OAuth: ${ytAccount.oauthConfigured ? 'Configured' : 'Not set'} · Auto-Update Repo: ${updateState.repoConfigured ? `${pubCfg.githubOwner}/${pubCfg.githubRepo}` : 'Not set'}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowPublishCfg((s) => !s)}
                  >
                    {showPublishCfg ? (isId ? 'Tutup Konfigurasi' : 'Hide Setup') : isId ? 'Atur OAuth & Repo' : 'Configure OAuth & Repo'}
                  </button>
                </div>

                {showPublishCfg && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSavingPub(true);
                      try {
                        const saved = await window.auva.savePublishConfig(pubCfg);
                        setPubCfg(saved);
                        showToast(
                          isId
                            ? 'Konfigurasi lokal tersimpan! Untuk rilis publik, salin nilai yang sama ke resources/publish-config.json.'
                            : 'Local config saved! For public builds, put the same values in resources/publish-config.json.'
                        );
                      } finally {
                        setSavingPub(false);
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      padding: 14,
                      borderRadius: 'var(--radius-ctrl)',
                      background: 'var(--bg-recessed)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <label className="setting-label" style={{ display: 'block', marginBottom: 4, fontSize: 12.5 }}>
                        Google OAuth Client ID (Desktop App)
                      </label>
                      <input
                        type="text"
                        className="text-input"
                        style={{ width: '100%' }}
                        value={pubCfg.googleOAuthClientId}
                        onChange={(e) => setPubCfg((p) => ({ ...p, googleOAuthClientId: e.target.value }))}
                        placeholder="1234567890-xxxx.apps.googleusercontent.com"
                      />
                    </div>
                    <div>
                      <label className="setting-label" style={{ display: 'block', marginBottom: 4, fontSize: 12.5 }}>
                        Google OAuth Client Secret ({isId ? 'opsional untuk Desktop Client' : 'optional for Desktop Client'})
                      </label>
                      <input
                        type="password"
                        className="text-input"
                        style={{ width: '100%' }}
                        value={pubCfg.googleOAuthClientSecret}
                        onChange={(e) => setPubCfg((p) => ({ ...p, googleOAuthClientSecret: e.target.value }))}
                        placeholder="GOCSPX-..."
                      />
                    </div>
                    <div className="form-row">
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <label className="setting-label" style={{ display: 'block', marginBottom: 4, fontSize: 12.5 }}>
                          GitHub Owner / Username
                        </label>
                        <input
                          type="text"
                          className="text-input"
                          style={{ width: '100%', minWidth: 0 }}
                          value={pubCfg.githubOwner}
                          onChange={(e) => setPubCfg((p) => ({ ...p, githubOwner: e.target.value }))}
                          placeholder="username-github-kamu"
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <label className="setting-label" style={{ display: 'block', marginBottom: 4, fontSize: 12.5 }}>
                          GitHub Repository
                        </label>
                        <input
                          type="text"
                          className="text-input"
                          style={{ width: '100%', minWidth: 0 }}
                          value={pubCfg.githubRepo}
                          onChange={(e) => setPubCfg((p) => ({ ...p, githubRepo: e.target.value }))}
                          placeholder="AuvaDesk"
                        />
                      </div>
                    </div>
                    <div className="form-row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => window.auva.openExternal('https://console.cloud.google.com/apis/credentials')}
                      >
                        {isId ? 'Buka Google Cloud Console' : 'Open Google Cloud Console'}
                      </button>
                      <button type="submit" className="btn-primary" disabled={savingPub}>
                        {savingPub ? (isId ? 'Menyimpan...' : 'Saving...') : isId ? 'Simpan Konfigurasi' : 'Save Config'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}

          {settingsSection === 'general' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.language}</div>
                </div>
                <div className="tab-bar">
                  <button
                    type="button"
                    className={`tab-btn${settings.language === 'id' ? ' active' : ''}`}
                    onClick={() => updateSettings({ language: 'id' })}
                  >
                    Bahasa Indonesia
                  </button>
                  <button
                    type="button"
                    className={`tab-btn${settings.language === 'en' ? ' active' : ''}`}
                    onClick={() => updateSettings({ language: 'en' })}
                  >
                    English
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.tanyaInSearch}</div>
                  <div className="setting-desc">{copy.search.tanyaBannerSub}</div>
                </div>
                <Toggle
                  checked={settings.tanyaInSearch}
                  label={copy.settings.tanyaInSearch}
                  onChange={(v) => updateSettings({ tanyaInSearch: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.saveHistory}</div>
                <Toggle
                  checked={settings.saveHistory}
                  label={copy.settings.saveHistory}
                  onChange={(v) => updateSettings({ saveHistory: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.saveSearches}</div>
                <Toggle
                  checked={settings.saveSearches}
                  label={copy.settings.saveSearches}
                  onChange={(v) => updateSettings({ saveSearches: v })}
                />
              </div>
            </>
          )}

          {settingsSection === 'look' && (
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
                    <button
                      key={mode}
                      type="button"
                      className={`tab-btn${settings.themeMode === mode ? ' active' : ''}`}
                      onClick={() => updateSettings({ themeMode: mode })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.settings.accentColor}</div>
                </div>
                <div className="swatch-row">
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
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.followCover}</div>
                <Toggle
                  checked={settings.followCoverColor}
                  label={copy.settings.followCover}
                  onChange={(v) => updateSettings({ followCoverColor: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.coverGlow}</div>
                <Toggle
                  checked={settings.coverGlow}
                  label={copy.settings.coverGlow}
                  onChange={(v) => updateSettings({ coverGlow: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.typeface}</div>
                <select
                  className="select-input"
                  value={settings.fontFamily}
                  onChange={(e) => updateSettings({ fontFamily: e.target.value as FontPreset })}
                  aria-label={copy.settings.typeface}
                >
                  {BUNDLED_FONTS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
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
                  aria-label={copy.settings.displayScale}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.miniMaterial}</div>
                <div className="tab-bar">
                  <button
                    type="button"
                    className={`tab-btn${settings.miniPlayerMaterial === 'frosted' ? ' active' : ''}`}
                    onClick={() => updateSettings({ miniPlayerMaterial: 'frosted' })}
                  >
                    {copy.settings.materialFrosted}
                  </button>
                  <button
                    type="button"
                    className={`tab-btn${settings.miniPlayerMaterial === 'solid' ? ' active' : ''}`}
                    onClick={() => updateSettings({ miniPlayerMaterial: 'solid' })}
                  >
                    {copy.settings.materialSolid}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.chorusMarks}</div>
                <Toggle
                  checked={settings.chorusMarks}
                  label={copy.settings.chorusMarks}
                  onChange={(v) => updateSettings({ chorusMarks: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.smoothMotion}</div>
                <Toggle
                  checked={settings.smoothMotion}
                  label={copy.settings.smoothMotion}
                  onChange={(v) => updateSettings({ smoothMotion: v })}
                />
              </div>
            </>
          )}

          {settingsSection === 'sound' && (
            <>
              <div className="setting-row">
                <div className="setting-label">{copy.settings.audioQuality}</div>
                <select
                  className="select-input"
                  value={settings.audioQuality}
                  onChange={(e) => updateSettings({ audioQuality: e.target.value as AudioQualityTier })}
                  aria-label={copy.settings.audioQuality}
                >
                  <option value="saver">Hemat / Saver (~64 kbps)</option>
                  <option value="balanced">Seimbang / Balanced (~128 kbps)</option>
                  <option value="clear">Jernih / Clear (Opus Best)</option>
                  <option value="hifi">Hi-Fi (Max Stream + Local Lossless)</option>
                </select>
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
                  aria-label={copy.settings.crossfade}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.eq.loudness}</div>
                <Toggle
                  checked={settings.eq.loudnessNormalize}
                  label={copy.eq.loudness}
                  onChange={(v) => updateSettings({ eq: { ...settings.eq, loudnessNormalize: v } })}
                />
              </div>
            </>
          )}

          {settingsSection === 'lyrics' && (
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
                  aria-label={copy.settings.lyricsSize}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.lyricsSoft}</div>
                <Toggle
                  checked={settings.lyricsSoftOthers}
                  label={copy.settings.lyricsSoft}
                  onChange={(v) => updateSettings({ lyricsSoftOthers: v })}
                />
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
                    <button
                      key={m}
                      type="button"
                      className={`tab-btn${settings.romanizeMode === m ? ' active' : ''}`}
                      onClick={() => updateSettings({ romanizeMode: m })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.translateProvider}</div>
                <select
                  className="select-input"
                  value={settings.translationProvider}
                  onChange={(e) => updateSettings({ translationProvider: e.target.value as TranslationProvider })}
                  aria-label={copy.settings.translateProvider}
                >
                  <option value="free">Gratis / Free (Google Translate)</option>
                  <option value="gemini">Google Gemini (API Key)</option>
                  <option value="openai">OpenAI (API Key)</option>
                  <option value="deepl">DeepL (API Key)</option>
                  <option value="openrouter">OpenRouter (API Key)</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.settings.translateTarget}</div>
                <select
                  className="select-input"
                  value={settings.translationTargetLang}
                  onChange={(e) => updateSettings({ translationTargetLang: e.target.value })}
                  aria-label={copy.settings.translateTarget}
                >
                  <option value="id">Bahasa Indonesia (id)</option>
                  <option value="en">English (en)</option>
                  <option value="ja">Japanese (ja)</option>
                  <option value="ko">Korean (ko)</option>
                  <option value="ms">Bahasa Melayu (ms)</option>
                </select>
              </div>

              {settings.translationProvider !== 'free' && (
                <>
                  <div className="setting-row">
                    <div className="setting-label">{copy.settings.translateKey}</div>
                    <input
                      type="password"
                      className="text-input"
                      style={{ maxWidth: 260 }}
                      value={settings.translationApiKey}
                      onChange={(e) => updateSettings({ translationApiKey: e.target.value })}
                      placeholder="sk-..."
                    />
                  </div>
                  <div className="setting-row">
                    <div className="setting-label">{copy.settings.translateModel}</div>
                    <input
                      type="text"
                      className="text-input"
                      style={{ maxWidth: 260 }}
                      value={settings.translationModel}
                      onChange={(e) => updateSettings({ translationModel: e.target.value })}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {settingsSection === 'data' && (
            <>
              <div className="setting-row">
                <div>
                  <div className="setting-label">{copy.library.backupTitle}</div>
                  <div className="setting-desc">{copy.library.backupSub}</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      const res = await window.auva.exportBackup();
                      if (res.ok) showToast(`Tersimpan di ${res.path}`);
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
                        showToast(`Pulih: ${res.restoredSongs} lagu, ${res.restoredPlaylists} playlist.`);
                      }
                    }}
                  >
                    {copy.library.restoreBackup}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">{copy.you.clearHistory}</div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    await window.auva.clearHistory();
                    await refreshStats();
                    showToast(settings.language === 'id' ? 'Riwayat putar dihapus.' : 'History deleted.');
                  }}
                >
                  {copy.you.clearHistory}
                </button>
              </div>
            </>
          )}

          {settingsSection === 'about' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h2 className="section-title">AuvaDesk v1.0.0</h2>
                <p className="page-subtitle">{copy.settings.aboutDesc}</p>
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.auva.openExternal('https://github.com/zyuudev/AuvaDesk')}
                  >
                    github.com/zyuudev/AuvaDesk
                  </button>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <h3 className="section-title" style={{ fontSize: 15, marginBottom: 10 }}>
                  {copy.settings.openLicences} ({licenses.length})
                </h3>
                <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {licenses.map((lic) => (
                    <div
                      key={lic.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-recessed)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{lic.name}</span>
                      <span className="tanya-meta-chip">{lic.licence}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
