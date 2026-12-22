import React, { useState } from 'react';
import type { Playlist, RoutineRule } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconClock, IconPlay } from '../components/Icons';

function parseNaturalRoutine(sentence: string, playlists: Playlist[], isId: boolean): RoutineRule | null {
  const text = sentence.trim();
  if (!text) return null;
  const low = text.toLowerCase();

  // Extract time HH:MM or HH.MM or "jam 7"
  let trigger: 'time' | 'on_open' = 'time';
  let timeHHMM = '07:00';
  const timeMatch = low.match(/\b(\d{1,2})[:.](\d{2})\b/);
  const jamOnlyMatch = low.match(/\b(?:jam|pukul|at)\s+(\d{1,2})\b/);
  if (/(saat dibuka|on open|waktu buka|pas buka)/i.test(low)) {
    trigger = 'on_open';
  } else if (timeMatch) {
    const hh = Math.min(23, parseInt(timeMatch[1], 10));
    const mm = Math.min(59, parseInt(timeMatch[2], 10));
    timeHHMM = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  } else if (jamOnlyMatch) {
    const hh = Math.min(23, parseInt(jamOnlyMatch[1], 10));
    timeHHMM = `${String(hh).padStart(2, '0')}:00`;
  }

  // Extract volume percentage
  let volumePct = 65;
  const volMatch = low.match(/(?:volume|vol)\s*(\d{1,3})\s*%?/i) || low.match(/(\d{1,3})\s*%/);
  if (volMatch) {
    volumePct = Math.max(10, Math.min(100, parseInt(volMatch[1], 10)));
  }

  // Extract target action
  let action: RoutineRule['action'] = 'play_liked';
  let targetId = '';
  let labelTarget = isId ? 'Lagu Disukai' : 'Liked Songs';

  const matchedPl = playlists.find((pl) => low.includes(pl.title.toLowerCase()));
  if (matchedPl) {
    action = 'play_playlist';
    targetId = matchedPl.id;
    labelTarget = matchedPl.title;
  } else if (/(lagu disukai|favorit|liked)/i.test(low)) {
    action = 'play_liked';
  } else {
    const queryMatch = text.match(/(?:putar|play|stel|dengar)\s+(?:lagu\s+)?(.+?)(?:\s+(?:volume|vol|di|jam|pukul|at|\d{1,3}%)|$)/i);
    if (queryMatch && queryMatch[1].trim().length >= 2) {
      action = 'play_query';
      targetId = queryMatch[1].trim();
      labelTarget = targetId;
    }
  }

  const name =
    trigger === 'on_open'
      ? `${isId ? 'Saat Dibuka' : 'On Open'}: ${labelTarget}`
      : `${isId ? 'Musik' : 'Routine'} ${timeHHMM}: ${labelTarget}`;

  return {
    id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    enabled: true,
    trigger,
    timeHHMM,
    action,
    targetId,
    volumePct,
  };
}

export function RoutinesView() {
  const {
    settings,
    routines,
    saveRoutines,
    playlists,
    likedSongs,
    playSong,
    playSongWithRadio,
    setVolumePct,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';

  const [sentence, setSentence] = useState('');
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<'time' | 'on_open'>('time');
  const [timeHHMM, setTimeHHMM] = useState('07:00');
  const [action, setAction] = useState<RoutineRule['action']>('play_query');
  const [targetPlaylistId, setTargetPlaylistId] = useState(playlists[0]?.id ?? '');
  const [targetQuery, setTargetQuery] = useState(isId ? 'akustik pagi santai' : 'morning acoustic');
  const [volumePct, setRoutineVolumePct] = useState(65);

  const handleQuickSentence = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseNaturalRoutine(sentence, playlists, isId);
    if (!parsed) return;
    await saveRoutines([parsed, ...routines]);
    setSentence('');
    showToast(isId ? `Rutinitas "${parsed.name}" ditambahkan.` : `Routine "${parsed.name}" added.`);
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rule: RoutineRule = {
      id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name:
        name.trim() ||
        (trigger === 'time'
          ? `${isId ? 'Musik Pagi' : 'Morning Music'} ${timeHHMM}`
          : isId
            ? 'Mulai Otomatis'
            : 'Auto Start'),
      enabled: true,
      trigger,
      timeHHMM,
      action,
      targetId: action === 'play_playlist' ? targetPlaylistId : action === 'play_query' ? targetQuery.trim() : '',
      volumePct,
    };
    await saveRoutines([rule, ...routines]);
    setName('');
    showToast(isId ? `Rutinitas "${rule.name}" disimpan.` : `Routine "${rule.name}" saved.`);
  };

  const toggleRule = async (id: string) => {
    const next = routines.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    await saveRoutines(next);
  };

  const deleteRule = async (id: string) => {
    await saveRoutines(routines.filter((r) => r.id !== id));
    showToast(isId ? 'Rutinitas dihapus.' : 'Routine deleted.');
  };

  const runNow = async (rule: RoutineRule) => {
    setVolumePct(rule.volumePct);
    if (rule.action === 'play_liked') {
      if (likedSongs[0]) {
        await playSong(likedSongs[0], likedSongs);
        showToast(isId ? `Menjalankan: ${rule.name}` : `Running: ${rule.name}`);
      } else {
        showToast(isId ? 'Belum ada lagu disukai di Pustaka.' : 'No liked songs in Library yet.');
      }
    } else if (rule.action === 'play_playlist' && rule.targetId) {
      const songs = await window.auva.getPlaylistSongs(rule.targetId);
      if (songs[0]) {
        await playSong(songs[0], songs);
        showToast(isId ? `Menjalankan: ${rule.name}` : `Running: ${rule.name}`);
      } else {
        showToast(isId ? 'Playlist target masih kosong.' : 'Target playlist is empty.');
      }
    } else if (rule.action === 'play_query' && rule.targetId) {
      const sr = await window.auva.searchMusic(rule.targetId);
      if (sr.songs[0]) {
        await playSongWithRadio(sr.songs[0]);
        showToast(isId ? `Menjalankan: ${rule.name}` : `Running: ${rule.name}`);
      } else {
        showToast(isId ? 'Lagu tidak ditemukan untuk pencarian rutinitas ini.' : 'No songs found for this routine query.');
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <header className="page-header">
        <div>
          <h1 className="display-title">{isId ? 'Rutinitas & Musik Pagi' : 'Routines & Morning Music'}</h1>
          <p className="page-subtitle">
            {isId
              ? 'Jadwalkan musik otomatis pada jam tertentu atau buat langsung dari satu kalimat.'
              : 'Schedule automatic music at a chosen time or build a routine from a single sentence.'}
          </p>
        </div>
      </header>

      {/* Natural Language Quick Creator */}
      <section className="tanya-card">
        <div className="tanya-title-row">
          <IconClock size={18} />
          <span>{isId ? 'Buat Rutinitas dari Kalimat' : 'Create Routine From a Sentence'}</span>
        </div>
        <p className="setting-desc" style={{ fontSize: 13, margin: 0 }}>
          {isId
            ? 'Contoh: "Jam 07:00 putar lagu tulus volume 65%" atau "Jam 22:00 putar lagu hujan santai volume 35%".'
            : 'Example: "At 07:00 play acoustic morning volume 65%" or "At 22:00 play lo-fi rain volume 35%".'}
        </p>
        <form className="form-row" onSubmit={handleQuickSentence}>
          <input
            type="text"
            className="text-input"
            value={sentence}
            onChange={(e) => setSentence(e.target.value)}
            placeholder={isId ? 'Jam 07:00 putar lagu tulus volume 65%' : 'At 07:00 play morning acoustic volume 65%'}
          />
          <button type="submit" className="btn-primary" disabled={!sentence.trim()}>
            {isId ? 'Buat Rutinitas' : 'Create Routine'}
          </button>
        </form>
      </section>

      <div className="eq-layout">
        {/* Manual Builder */}
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="section-title">{isId ? 'Pengaturan Rutinitas Baru' : 'New Routine Builder'}</h2>
          <form onSubmit={handleManualCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                {isId ? 'Nama Rutinitas' : 'Routine Name'}
              </label>
              <input
                type="text"
                className="text-input"
                style={{ width: '100%' }}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isId ? 'Musik Pagi Fokus' : 'Morning Focus Music'}
              />
            </div>

            <div className="form-row">
              <div style={{ flex: 1, minWidth: 140 }}>
                <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                  {isId ? 'Pemicu' : 'Trigger'}
                </label>
                <select
                  className="select-input"
                  style={{ width: '100%' }}
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value as 'time' | 'on_open')}
                >
                  <option value="time">{isId ? 'Jam Tertentu (Harian)' : 'Daily Time'}</option>
                  <option value="on_open">{isId ? 'Saat AuvaDesk Dibuka' : 'When AuvaDesk Opens'}</option>
                </select>
              </div>
              {trigger === 'time' && (
                <div style={{ width: 130 }}>
                  <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                    {isId ? 'Jam' : 'Time'}
                  </label>
                  <input
                    type="time"
                    className="text-input"
                    style={{ width: '100%', minWidth: 0 }}
                    value={timeHHMM}
                    onChange={(e) => setTimeHHMM(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                {isId ? 'Aksi Pemutaran' : 'Playback Action'}
              </label>
              <select
                className="select-input"
                style={{ width: '100%' }}
                value={action}
                onChange={(e) => setAction(e.target.value as RoutineRule['action'])}
              >
                <option value="play_query">{isId ? 'Putar dari Pencarian Lagu' : 'Play From Search Query'}</option>
                <option value="play_liked">{isId ? 'Putar Lagu Disukai' : 'Play Liked Songs'}</option>
                {playlists.length > 0 && (
                  <option value="play_playlist">{isId ? 'Putar Playlist Tertentu' : 'Play Specific Playlist'}</option>
                )}
              </select>
            </div>

            {action === 'play_query' && (
              <div>
                <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                  {isId ? 'Kata Kunci Lagu / Mood' : 'Song / Mood Query'}
                </label>
                <input
                  type="text"
                  className="text-input"
                  style={{ width: '100%' }}
                  value={targetQuery}
                  onChange={(e) => setTargetQuery(e.target.value)}
                />
              </div>
            )}

            {action === 'play_playlist' && playlists.length > 0 && (
              <div>
                <label className="setting-label" style={{ display: 'block', marginBottom: 6 }}>
                  Playlist
                </label>
                <select
                  className="select-input"
                  style={{ width: '100%' }}
                  value={targetPlaylistId}
                  onChange={(e) => setTargetPlaylistId(e.target.value)}
                >
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.title} ({pl.songCount})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="setting-label">{isId ? 'Volume Target' : 'Target Volume'}</span>
                <span className="time-code">{volumePct}%</span>
              </div>
              <input
                type="range"
                className="seek-range"
                min={10}
                max={100}
                value={volumePct}
                onChange={(e) => setRoutineVolumePct(parseInt(e.target.value, 10))}
              />
            </div>

            <button type="submit" className="btn-primary">
              {isId ? 'Simpan Rutinitas' : 'Save Routine'}
            </button>
          </form>
        </section>

        {/* Active Routines List */}
        <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-head">
            <h2 className="section-title">{isId ? 'Daftar Rutinitas Tersimpan' : 'Saved Routines'}</h2>
            <span className="tanya-meta-chip">{routines.length}</span>
          </div>

          {routines.length === 0 ? (
            <div className="state-box" style={{ background: 'var(--bg-recessed)' }}>
              <IconClock size={28} />
              <h3 className="state-title">{isId ? 'Belum Ada Rutinitas' : 'No Routines Yet'}</h3>
              <p className="state-body">
                {isId
                  ? 'Ketik kalimat cepat di atas atau isi formulir di samping untuk membuat Musik Pagi otomatis.'
                  : 'Type a quick sentence above or use the form beside to schedule your automatic Morning Music.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {routines.map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    padding: 14,
                    borderRadius: 'var(--radius-ctrl)',
                    background: 'var(--bg-recessed)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{rule.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {rule.trigger === 'time' ? `${isId ? 'Setiap hari' : 'Daily'} ${rule.timeHHMM}` : isId ? 'Saat dibuka' : 'On open'} · Vol {rule.volumePct}%
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      className={`toggle-switch${rule.enabled ? ' on' : ''}`}
                      onClick={() => toggleRule(rule.id)}
                      aria-label={rule.name}
                    >
                      <span className="toggle-thumb" />
                    </button>
                  </div>
                  <div className="form-row">
                    <button type="button" className="btn-secondary" onClick={() => runNow(rule)}>
                      <IconPlay size={13} /> {isId ? 'Uji Sekarang' : 'Run Now'}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => deleteRule(rule.id)}>
                      {isId ? 'Hapus' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
