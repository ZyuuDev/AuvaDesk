import React, { useEffect, useState } from 'react';
import type {
  AccentPreset,
  AudioQualityTier,
  FontPreset,
  LicenseComponent,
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
    setActiveTab,
    settingsSection,
    setSettingsSection,
    refreshLibrary,
    refreshStats,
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
  } = useApp();
  const [licenses, setLicenses] = useState<LicenseComponent[]>([]);
  const [profileNameInput, setProfileNameInput] = useState(settings.profileName || '');

  const isId = settings.language === 'id';

  useEffect(() => {
    setProfileNameInput(settings.profileName || '');
  }, [settings.profileName]);

  useEffect(() => {
    if (settingsSection === 'about' && licenses.length === 0 && window.auva) {
      window.auva.getLicenses().then(setLicenses);
    }
  }, [settingsSection, licenses.length]);

  const sections = [
    { id: 'account', label: isId ? 'Profil & Pembaruan' : 'Profile & Updates' },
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
              {/* 1. Zero-Login Local Profile (works immediately out of the box, no account or OAuth needed) */}
              <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {settings.profileAvatar ? (
                    <img
                      src={settings.profileAvatar}
                      alt=""
                      style={{ width: 46, height: 46, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }}
                    />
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
                        flexShrink: 0,
                      }}
                    >
                      {(profileNameInput.trim()[0] || 'A').toUpperCase()}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="setting-label">
                      {isId ? 'Profil Lokal (Langsung Pakai Tanpa Login)' : 'Local Profile (No Sign-In Needed)'}
                    </div>
                    <div className="setting-desc">
                      {isId
                        ? 'Semua fitur streaming, lirik, chord, unduhan offline, dan studio bisa langsung dipakai tanpa login. Atur nama & foto lokal untuk Dengar Bersama dan Titik Temu.'
                        : 'All streaming, lyrics, chords, offline downloads, and studio tools work immediately without an account. Set a local display name & avatar for Listen Together and Taste Blend.'}
                    </div>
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
                  <input
                    type="text"
                    className="text-input"
                    value={profileNameInput}
                    onChange={(e) => setProfileNameInput(e.target.value)}
                    placeholder={isId ? 'Nama tampilan kamu (misal: Fairuz)' : 'Your display name'}
                  />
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
                  {settings.profileAvatar && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => updateSettings({ profileAvatar: '' })}
                    >
                      {isId ? 'Hapus Foto' : 'Clear Photo'}
                    </button>
                  )}
                  <button type="submit" className="btn-primary">
                    {isId ? 'Simpan Profil' : 'Save Profile'}
                  </button>
                </form>
              </div>

              {/* 2. Optional Google Chrome 1-Click Sync (shown seamlessly when OAuth is bundled, else direct playlist link import) */}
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
                          : ytAccount.oauthConfigured
                            ? isId
                              ? 'Sinkronisasi Akun Google (Chrome)'
                              : 'Google Account Sync (Chrome)'
                            : isId
                              ? 'Impor Playlist YouTube & YT Music'
                              : 'Import YouTube & YT Music Playlists'}
                      </span>
                      {ytAccount.signedIn && <span className="tanya-meta-chip">Chrome OAuth</span>}
                    </div>
                    <div className="setting-desc">
                      {ytAccount.signedIn
                        ? ytAccount.handle || (isId ? 'Terhubung aman lewat browser Chrome' : 'Connected securely via Chrome browser')
                        : ytAccount.oauthConfigured
                          ? isId
                            ? 'Opsional. Membuka Chrome utama kamu agar cukup 1 klik pilih akun untuk menarik Lagu Disukai & Playlist.'
                            : 'Optional. Opens your Chrome browser for 1-click Google account sync of Liked Songs & Playlists.'
                          : isId
                            ? 'Tidak perlu login atau isi OAuth. Tempel tautan playlist atau album YouTube Music langsung di Pustaka > Impor.'
                            : 'No sign-in or OAuth needed. Paste any YouTube or YouTube Music playlist link directly in Library > Import.'}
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
                  ) : ytAccount.oauthConfigured ? (
                    <button type="button" className="btn-primary" disabled={signingInChrome} onClick={signInChromeOAuth}>
                      {signingInChrome
                        ? isId
                          ? 'Menunggu Chrome...'
                          : 'Waiting for Chrome...'
                        : isId
                          ? 'Masuk lewat Chrome'
                          : 'Sign in via Chrome'}
                    </button>
                  ) : (
                    <button type="button" className="btn-secondary" onClick={() => setActiveTab('library')}>
                      {isId ? 'Buka Impor Playlist' : 'Open Playlist Import'}
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Auto-Updater (Delta updates without re-downloading .exe) */}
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

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Autoplay Radio Pintar (Mood & Ritme)' : 'Smart Mood & Rhythm Autoplay'}</div>
                  <div className="setting-desc">
                    {isId
                      ? 'Melanjutkan musik otomatis yang ritme & mood-nya cocok tanpa nyasar ke DJ/remix saat lagu sedih.'
                      : 'Automatically continues with rhythm & mood-matched tracks without jarring DJ/remix clashes.'}
                  </div>
                </div>
                <Toggle
                  checked={settings.autoplay !== false}
                  label="Smart Autoplay"
                  onChange={(v) => updateSettings({ autoplay: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Smart Shuffle (Jaga Alur Mood)' : 'Smart Shuffle (Mood-Aware)'}</div>
                  <div className="setting-desc">
                    {isId
                      ? 'Mengacak antrean sambil menjaga transisi energi/BPM halus dan menghindari artis sama berurutan.'
                      : 'Shuffles smoothly by energy/BPM while avoiding back-to-back repeats from the same artist.'}
                  </div>
                </div>
                <Toggle
                  checked={settings.smartShuffle !== false}
                  label="Smart Shuffle"
                  onChange={(v) => updateSettings({ smartShuffle: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Pulihkan antrean saat aplikasi dibuka' : 'Restore queue on startup'}</div>
                  <div className="setting-desc">
                    {isId ? 'Menyimpan daftar putar dan lagu terakhir saat AuvaDesk ditutup.' : 'Remembers your queue and last song across restarts.'}
                  </div>
                </div>
                <Toggle
                  checked={settings.restoreQueue !== false}
                  label="Restore queue"
                  onChange={(v) => updateSettings({ restoreQueue: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Cegah lagu duplikat di antrean' : 'Keep queue unique'}</div>
                </div>
                <Toggle
                  checked={settings.queueUnique !== false}
                  label="Queue unique"
                  onChange={(v) => updateSettings({ queueUnique: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Fade-out halus pada Timer Tidur' : 'Gentle fade-out on Sleep Timer'}</div>
                  <div className="setting-desc">
                    {isId ? 'Menurunkan volume perlahan 10 detik terakhir sebelum musik berhenti.' : 'Gradually fades volume over the final 10 seconds before pausing.'}
                  </div>
                </div>
                <Toggle
                  checked={settings.sleepFadeOut !== false}
                  label="Sleep timer fade out"
                  onChange={(v) => updateSettings({ sleepFadeOut: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Sembunyikan lagu eksplisit' : 'Hide explicit tracks'}</div>
                </div>
                <Toggle
                  checked={Boolean(settings.hideExplicit)}
                  label="Hide explicit"
                  onChange={(v) => updateSettings({ hideExplicit: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Negara katalog musik' : 'Music catalog country'}</div>
                </div>
                <select
                  className="select-input"
                  value={settings.contentCountry || 'ID'}
                  onChange={(e) => updateSettings({ contentCountry: e.target.value })}
                  aria-label="Content country"
                >
                  <option value="ID">Indonesia (ID)</option>
                  <option value="US">United States (US)</option>
                  <option value="JP">Japan (JP)</option>
                  <option value="KR">South Korea (KR)</option>
                  <option value="GB">United Kingdom (GB)</option>
                  <option value="MY">Malaysia (MY)</option>
                  <option value="SG">Singapore (SG)</option>
                </select>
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
                <div>
                  <div className="setting-label">{isId ? 'Titik jeda saat instrumental' : 'Dots during instrumental pauses'}</div>
                </div>
                <Toggle
                  checked={settings.lyricsDotsInPauses !== false}
                  label="Instrumental dots"
                  onChange={(v) => updateSettings({ lyricsDotsInPauses: v })}
                />
              </div>

              <div className="setting-row">
                <div>
                  <div className="setting-label">{isId ? 'Terjemahkan lirik otomatis saat ganti lagu' : 'Auto-translate lyrics on track change'}</div>
                </div>
                <Toggle
                  checked={Boolean(settings.translationEnabled)}
                  label="Auto translate lyrics"
                  onChange={(v) => updateSettings({ translationEnabled: v })}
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
                  <option value="anthropic">Anthropic Claude (API Key)</option>
                  <option value="xai">xAI Grok (API Key)</option>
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
                <h2 className="section-title">AuvaDesk v{updateState.currentVersion}</h2>
                <p className="page-subtitle">{copy.settings.aboutDesc}</p>
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.auva.openExternal('https://github.com/ZyuuDev/AuvaDesk')}
                  >
                    github.com/ZyuuDev/AuvaDesk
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
