import React, { useEffect, useState } from 'react';
import type { FileImportPreview, PerformanceTier, Song, SystemDiagnosticInfo, TebakScoreEntry } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconBack,
  IconBolt,
  IconCheck,
  IconGamepad,
  IconImport,
  IconLink,
  IconPlay,
} from '../components/Icons';

/* ============================================================================
   7. IMPOR PLAYLIST PAGE (a/gc, a/t2: CSV/M3U/TXT + Spotify + Apple + YT)
   ============================================================================ */
export function ImportPlaylistView() {
  const { settings, refreshLibrary, openPlaylist, openExternalPreview, goBack, showToast } = useApp();
  const isId = settings.language === 'id';
  const [url, setUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [previewingLink, setPreviewingLink] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<FileImportPreview | null>(null);
  const [mapTitleCol, setMapTitleCol] = useState(0);
  const [mapArtistCol, setMapArtistCol] = useState(-1);
  const [mapLinkCol, setMapLinkCol] = useState(-1);
  const [plName, setPlName] = useState('');

  const parseDroppedText = (fileName: string, text: string): FileImportPreview => {
    const ext = fileName.toLowerCase().endsWith('.m3u') || fileName.toLowerCase().endsWith('.m3u8')
      ? 'm3u'
      : fileName.toLowerCase().endsWith('.csv')
        ? 'csv'
        : 'txt';
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (ext === 'csv') {
      const splitCsv = (ln: string) =>
        ln.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim());
      const headers = lines[0] ? splitCsv(lines[0]) : ['Judul', 'Artis'];
      const rows = lines.slice(1).map(splitCsv).filter((r) => r.some(Boolean));
      const low = headers.map((h) => h.toLowerCase());
      const titleCol = Math.max(0, low.findIndex((h) => /title|track|song|judul|name/.test(h)));
      const artistCol = low.findIndex((h) => /artist|artis|singer|author/.test(h));
      const albumCol = low.findIndex((h) => /album/.test(h));
      const linkCol = low.findIndex((h) => /url|link|uri|spotify|youtube/.test(h));
      return {
        ok: rows.length > 0,
        fileName,
        format: 'csv',
        headers,
        rows,
        detectedMapping: { titleCol, artistCol, albumCol, linkCol },
      };
    }
    const rows: string[][] = [];
    for (const ln of lines) {
      if (ln.startsWith('#EXTINF')) {
        const after = ln.split(',').slice(1).join(',').trim();
        const parts = after.split(/\s+-\s+/);
        if (parts.length >= 2) rows.push([parts.slice(1).join(' - '), parts[0]]);
        else if (after) rows.push([after, '']);
      } else if (!ln.startsWith('#')) {
        const parts = ln.split(/\s+-\s+/);
        if (parts.length >= 2) rows.push([parts[0], parts.slice(1).join(' - ')]);
        else rows.push([ln, '']);
      }
    }
    return {
      ok: rows.length > 0,
      fileName,
      format: ext,
      headers: ['Judul', 'Artis'],
      rows,
      detectedMapping: { titleCol: 0, artistCol: 1, albumCol: -1, linkCol: -1 },
    };
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseDroppedText(file.name, String(reader.result || ''));
      if (!parsed.ok) {
        showToast('File kosong atau format belum didukung.');
        return;
      }
      setPreview(parsed);
      setMapTitleCol(parsed.detectedMapping.titleCol);
      setMapArtistCol(parsed.detectedMapping.artistCol);
      setMapLinkCol(parsed.detectedMapping.linkCol);
      setPlName(file.name.replace(/\.[^.]+$/, ''));
      showToast(`File ${file.name} dibaca (${parsed.rows.length} baris).`);
    };
    reader.readAsText(file);
  };

  const handlePreviewLink = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setPreviewingLink(true);
    setStatusMsg(null);
    try {
      const res = await window.auva.importFromLink(trimmed);
      if (res.ok && res.playlist) {
        const songs = await window.auva.getPlaylistSongs(res.playlist.id);
        await refreshLibrary();
        openExternalPreview({
          title: res.playlist.title,
          sourceLabel: res.sourceLabel,
          thumbnailUrl: res.playlist.thumbnailUrl || songs[0]?.thumbnailUrl || null,
          tracks: songs.map((s) => ({ title: s.title, artist: s.artistNames, matched: s })),
        });
      } else {
        setStatusMsg(res.error || 'Tautan tidak bisa dipratinjau.');
      }
    } finally {
      setPreviewingLink(false);
    }
  };

  const handleLinkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setImporting(true);
    setStatusMsg(null);
    try {
      const res = await window.auva.importFromLink(url.trim());
      if (res.ok && res.playlist) {
        setStatusMsg(`${res.sourceLabel}: ${res.importedCount} lagu berhasil diimpor.`);
        setUrl('');
        await refreshLibrary();
        openPlaylist(res.playlist.id);
      } else {
        setStatusMsg(res.error || 'Tautan tidak bisa diimpor.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handlePickFile = async () => {
    const res = await window.auva.pickAndPreviewPlaylistFile();
    if (!res.ok) {
      if (res.error && res.error !== 'Dibatalkan.') showToast(res.error);
      return;
    }
    setPreview(res);
    setMapTitleCol(res.detectedMapping.titleCol);
    setMapArtistCol(res.detectedMapping.artistCol);
    setMapLinkCol(res.detectedMapping.linkCol);
    setPlName(res.fileName.replace(/\.[^.]+$/, ''));
  };

  const handleRunFileImport = async () => {
    if (!preview) return;
    setImporting(true);
    try {
      const rows = preview.rows.map((r) => ({
        title: (r[mapTitleCol] || '').trim(),
        artist: mapArtistCol >= 0 ? (r[mapArtistCol] || '').trim() : undefined,
        link: mapLinkCol >= 0 ? (r[mapLinkCol] || '').trim() : undefined,
      }));
      const res = await window.auva.importMappedPlaylistRows({
        playlistName: plName.trim() || 'Playlist Impor',
        rows,
      });
      if (res.ok && res.playlist) {
        showToast(`${res.matched} lagu ditemukan dan masuk ke Pustaka.`);
        setPreview(null);
        await refreshLibrary();
        openPlaylist(res.playlist.id);
      } else if (res.error) {
        showToast(res.error);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header-left">
        <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
          <IconBack size={18} />
        </button>
        <h1 className="display-title">{isId ? 'Impor playlist' : 'Import playlist'}</h1>
      </div>

      <div className="eq-layout">
        <div className="panel-card">
          <h2 className="section-title">Dari file</h2>
          <p className="setting-desc">CSV (Exportify, TuneMyMusic, Soundiiz), M3U, M3U8, atau TXT.</p>
          <div
            className="dropzone-glass"
            style={draggingFile ? { borderColor: '#74c0f5', background: 'rgba(59, 149, 210, 0.16)' } : undefined}
            role="button"
            tabIndex={0}
            onClick={handlePickFile}
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingFile(true);
            }}
            onDragLeave={() => setDraggingFile(false)}
            onDrop={handleFileDrop}
          >
            <IconImport size={30} />
            <strong>{draggingFile ? 'Lepas file CSV/M3U/TXT di sini' : 'Pilih file atau tarik file ke sini'}</strong>
            <span className="setting-desc">Kolom judul, artis, dan tautan otomatis terdeteksi.</span>
          </div>

          {preview && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                {preview.fileName} ({preview.rows.length} baris)
              </div>
              <input
                type="text"
                className="text-input"
                value={plName}
                onChange={(e) => setPlName(e.target.value)}
                placeholder="Nama playlist"
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <select className="text-input" value={mapTitleCol} onChange={(e) => setMapTitleCol(Number(e.target.value))}>
                  {preview.headers.map((h, i) => <option key={i} value={i}>Judul: {h}</option>)}
                </select>
                <select className="text-input" value={mapArtistCol} onChange={(e) => setMapArtistCol(Number(e.target.value))}>
                  <option value={-1}>Artis: Lewati</option>
                  {preview.headers.map((h, i) => <option key={i} value={i}>Artis: {h}</option>)}
                </select>
                <select className="text-input" value={mapLinkCol} onChange={(e) => setMapLinkCol(Number(e.target.value))}>
                  <option value={-1}>Tautan: Lewati</option>
                  {preview.headers.map((h, i) => <option key={i} value={i}>Tautan: {h}</option>)}
                </select>
              </div>
              <button type="button" className="btn-primary" disabled={importing} onClick={handleRunFileImport}>
                {importing ? 'Mencocokkan lagu...' : 'Impor ke Pustaka'}
              </button>
            </div>
          )}
        </div>

        <div className="panel-card">
          <h2 className="section-title">Dari tautan</h2>
          <p className="setting-desc">Tempel tautan playlist atau album publik dari Spotify, Apple Music, atau YouTube Music.</p>
          <form className="form-row" onSubmit={handleLinkImport}>
            <input
              type="url"
              className="text-input"
              style={{ flex: 1 }}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/... atau music.youtube.com/..."
            />
            <button type="button" className="btn-secondary" style={{ minHeight: 40 }} disabled={previewingLink || importing} onClick={handlePreviewLink}>
              {previewingLink ? 'Memuat...' : 'Pratinjau'}
            </button>
            <button type="submit" className="btn-primary" style={{ minHeight: 40 }} disabled={importing}>
              <IconLink size={15} /> {importing ? 'Membaca...' : 'Impor'}
            </button>
          </form>
          {statusMsg && <div className="banner-warn">{statusMsg}</div>}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   8. PERFORMA PAGE (a/ki, a/xn)
   ============================================================================ */
export function PerformanceView() {
  const { settings, updateSettings, goBack, showToast } = useApp();
  const [sysInfo, setSysInfo] = useState<SystemDiagnosticInfo | null>(null);
  const [benchResult, setBenchResult] = useState<string | null>(null);
  const [benching, setBenching] = useState(false);

  useEffect(() => {
    window.auva?.getSystemInfo().then(setSysInfo).catch(() => {});
  }, []);

  const tier: PerformanceTier = settings.performanceTier || 'clear';

  const run5sBenchmark = () => {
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
        const fps = Math.round((frames * 1000) / (now - start));
        const rec: PerformanceTier = fps >= 54 ? 'clear' : fps >= 36 ? 'balanced' : 'saver';
        setBenchResult(`${fps} FPS rata-rata · Disarankan: ${rec === 'clear' ? 'Jernih' : rec === 'balanced' ? 'Seimbang' : 'Hemat'}`);
        setBenching(false);
        showToast(`Tes selesai: ${fps} FPS`);
      }
    };
    requestAnimationFrame(tick);
  };

  return (
    <div className="page-stack">
      <div className="page-header-left">
        <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
          <IconBack size={18} />
        </button>
        <div>
          <h1 className="display-title">Performa</h1>
          <p className="page-subtitle">Atur kualitas visual dan penggunaan GPU.</p>
        </div>
      </div>

      <div className="perf-tier-grid">
        {(
          [
            ['saver', 'Hemat', 'Matikan blur kaca, efek riak air, dan animasi berat. Paling ringan untuk baterai laptop.'],
            ['balanced', 'Seimbang', 'Kaca bening tanpa animasi berat yang terus berjalan di latar belakang.'],
            ['clear', 'Jernih', 'Liquid glass penuh, pembiasan tepi, efek air, dan transisi halus 60+ FPS.'],
          ] as Array<[PerformanceTier, string, string]>
        ).map(([id, title, desc]) => (
          <button
            key={id}
            type="button"
            className={`perf-tier-card${tier === id ? ' active' : ''}`}
            onClick={() => updateSettings({ performanceTier: id })}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 18 }}>{title}</strong>
              {tier === id && <IconCheck size={17} />}
            </div>
            <p className="setting-desc">{desc}</p>
          </button>
        ))}
      </div>

      <div className="settings-group-card">
        <div className="setting-row">
          <div>
            <div className="setting-label">Hemat otomatis saat baterai &lt; 20%</div>
            <div className="setting-desc">Otomatis beralih ke mode Hemat saat laptop memakai baterai rendah.</div>
          </div>
          <button
            type="button"
            className={`toggle-switch${settings.autoBatterySaver !== false ? ' on' : ''}`}
            onClick={() => updateSettings({ autoBatterySaver: !(settings.autoBatterySaver !== false) })}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <div className="setting-row">
          <div>
            <div className="setting-label">Tes performa 5 detik</div>
            <div className="setting-desc">{benchResult || 'Ukur FPS layar komputer ini untuk rekomendasi mode visual.'}</div>
          </div>
          <button type="button" className="btn-primary" style={{ minHeight: 38 }} disabled={benching} onClick={run5sBenchmark}>
            <IconBolt size={15} /> {benching ? 'Mengukur (5 dtk)...' : 'Mulai tes'}
          </button>
        </div>
      </div>

      {sysInfo && (
        <div className="panel-card">
          <h2 className="section-title">Perangkat ini</h2>
          <div className="setting-desc" style={{ lineHeight: 1.7 }}>
            AuvaDesk v{sysInfo.appVersion} · {sysInfo.platform} {sysInfo.osRelease} ({sysInfo.arch})<br />
            CPU: {sysInfo.cpuModel} ({sysInfo.cpuCores} inti) · RAM: {sysInfo.freeMemMb} / {sysInfo.totalMemMb} MB tersedia<br />
            Layar: {sysInfo.displays.join(', ')}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   9. TEBAK LAGU 1 DETIK PAGE (a/gx, a/hx)
   ============================================================================ */
export function GuessSongView() {
  const { likedSongs, allSongs, playlists, stats, playSong, togglePlay, goBack, showToast } = useApp();
  const [source, setSource] = useState<'all' | 'liked' | 'top' | 'chart' | 'playlist'>('all');
  const [selectedPlId, setSelectedPlId] = useState<string>('');
  const [playlistSongs, setPlaylistSongs] = useState<Song[]>([]);
  const [chartSongs, setChartSongs] = useState<Song[]>([]);
  const [scores, setScores] = useState<TebakScoreEntry[]>([]);
  const [playingGame, setPlayingGame] = useState(false);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [target, setTarget] = useState<Song | null>(null);
  const [choices, setChoices] = useState<Song[]>([]);
  const [feedback, setFeedback] = useState<'idle' | 'right' | 'wrong'>('idle');
  const [roundStartedAt, setRoundStartedAt] = useState(0);
  const [clipSec, setClipSec] = useState<1 | 3 | 10>(1);
  const [challengeInput, setChallengeInput] = useState('');
  const [challengeTargetScore, setChallengeTargetScore] = useState<number | null>(null);
  const [challengeQueue, setChallengeQueue] = useState<Song[] | null>(null);

  useEffect(() => {
    window.auva.getTebakScores().then(setScores).catch(() => {});
  }, []);

  useEffect(() => {
    if (source === 'playlist' && selectedPlId) {
      window.auva.getPlaylistSongs(selectedPlId).then(setPlaylistSongs).catch(() => setPlaylistSongs([]));
    }
    if (source === 'chart' && chartSongs.length === 0) {
      window.auva.searchMusic('top hits indonesia populer').then((r) => setChartSongs(r.songs ?? [])).catch(() => {});
    }
  }, [source, selectedPlId, chartSongs.length]);

  const pool: Song[] =
    source === 'liked'
      ? likedSongs
      : source === 'top'
        ? (stats?.topSongs ?? []).map((x) => x.song)
        : source === 'chart'
          ? chartSongs
          : source === 'playlist'
            ? playlistSongs
            : Array.from(new Map([...likedSongs, ...allSongs].map((s) => [s.id, s])).values());

  const bestScore = scores.reduce((m, s) => Math.max(m, s.score), 0);

  const replayClip = async () => {
    if (!target) return;
    await playSong(target);
    window.setTimeout(() => togglePlay(), clipSec * 1000);
  };

  // Spacebar shortcut for "Dengar lagi" during active game (exact ref behavior!)
  useEffect(() => {
    if (!playingGame) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        replayClip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playingGame, target, clipSec]);

  const createFriendChallenge = async () => {
    if (pool.length < 4) {
      showToast('Butuh minimal 4 lagu untuk membuat tantangan teman.');
      return;
    }
    const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, 10);
    const payload = {
      v: 1,
      clip: clipSec,
      target: bestScore || 750,
      ids: picked.map((s) => ({ id: s.id, t: s.title, a: s.artistNames })),
    };
    const code = `AUVA-${btoa(unescape(encodeURIComponent(JSON.stringify(payload))))}`;
    try {
      await navigator.clipboard.writeText(code);
      showToast('Kode Tantangan teman disalin! Kirim ke temanmu.');
    } catch {
      setChallengeInput(code);
      showToast('Kode Tantangan teman siap disalin.');
    }
  };

  const startFromChallengeCode = async () => {
    const raw = challengeInput.trim();
    if (!raw) return;
    try {
      const b64 = raw.replace(/^AUVA-/, '');
      const parsed = JSON.parse(decodeURIComponent(escape(atob(b64)))) as {
        clip?: 1 | 3 | 10;
        target?: number;
        ids?: Array<{ id: string; t: string; a: string }>;
      };
      if (!parsed.ids || parsed.ids.length < 4) throw new Error('invalid');
      const byId = new Map(allSongs.map((s) => [s.id, s]));
      const songs: Song[] = parsed.ids.map((item) =>
        byId.get(item.id) || {
          id: item.id,
          title: item.t,
          artistNames: item.a,
          artistIds: '',
          albumId: null,
          albumTitle: null,
          durationSec: 200,
          thumbnailUrl: null,
          explicit: false,
          isVideo: false,
          likedAt: null,
          addedAt: null,
          source: 'ytmusic',
        }
      );
      if (parsed.clip) setClipSec(parsed.clip);
      setChallengeTargetScore(parsed.target ?? 750);
      setChallengeQueue(songs);
      setScore(0);
      setStreak(0);
      setPlayingGame(true);
      await setupRound(1, songs);
    } catch {
      showToast('Kode Tantangan teman tidak valid.');
    }
  };

  const setupRound = async (nextRound: number, customList?: Song[] | null) => {
    const activePool = customList && customList.length >= 4 ? customList : challengeQueue && challengeQueue.length >= 4 ? challengeQueue : pool;
    if (activePool.length < 4) {
      showToast('Butuh minimal 4 lagu di koleksi kamu.');
      return;
    }
    const ans =
      customList || challengeQueue
        ? activePool[(nextRound - 1) % activePool.length]
        : [...activePool].sort(() => Math.random() - 0.5)[0];
    const distractors = activePool.filter((s) => s.id !== ans.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const opts = [ans, ...distractors].sort(() => Math.random() - 0.5);
    setTarget(ans);
    setChoices(opts);
    setRound(nextRound);
    setFeedback('idle');
    setRoundStartedAt(Date.now());
    await playSong(ans);
    window.setTimeout(() => togglePlay(), clipSec * 1000);
  };

  const handleAnswer = async (picked: Song) => {
    if (!target || feedback !== 'idle') return;
    const elapsedSec = (Date.now() - roundStartedAt) / 1000;
    const isRight = picked.id === target.id;
    const speedBonus = isRight ? Math.max(0, Math.round((8 - elapsedSec) * 6)) : 0;
    const nextScore = isRight ? score + 100 + speedBonus : score;
    const nextStreak = isRight ? streak + 1 : 0;
    setScore(nextScore);
    setStreak(nextStreak);
    setFeedback(isRight ? 'right' : 'wrong');

    window.setTimeout(async () => {
      if (round >= 10) {
        setPlayingGame(false);
        const saved = await window.auva.saveTebakScore({
          score: nextScore,
          totalRounds: 10,
          bestStreak: nextStreak,
          avgSec: Number(elapsedSec.toFixed(1)),
        });
        setScores(saved);
        showToast(`Permainan selesai! Skor: ${nextScore}`);
      } else {
        setupRound(round + 1);
      }
    }, 1100);
  };

  return (
    <div className="page-stack">
      <div className="page-header-left">
        <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
          <IconBack size={18} />
        </button>
        <div>
          <h1 className="display-title">Tebak Lagu</h1>
          <p className="page-subtitle">Tebak judul lagu dari {clipSec} detik. 10 ronde. Jawaban cepat dapat poin lebih tinggi.</p>
        </div>
      </div>

      {!playingGame ? (
        <div className="eq-layout">
          <div className="panel-card" style={{ gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <IconGamepad size={28} />
              <div>
                <div style={{ fontWeight: 800, fontSize: 18 }}>Koleksiku</div>
                <div className="setting-desc">Skor terbaik: {bestScore} · {pool.length} lagu tersedia</div>
              </div>
            </div>

            <div>
              <div className="setting-desc" style={{ marginBottom: 8 }}>Sumber lagu</div>
              <div className="tab-bar">
                {([['all', 'Semua'], ['top', 'Sering diputar'], ['liked', 'Disukai'], ['chart', 'Tangga lagu'], ['playlist', 'Playlist']] as const).map(([k, lbl]) => (
                  <button key={k} type="button" className={`tab-btn${source === k ? ' active' : ''}`} onClick={() => setSource(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              {source === 'playlist' && (
                <select
                  className="select-input"
                  style={{ marginTop: 10, width: '100%' }}
                  value={selectedPlId}
                  onChange={(e) => setSelectedPlId(e.target.value)}
                >
                  <option value="">Pilih playlist...</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>{pl.title} ({pl.songCount} lagu)</option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <div className="setting-desc" style={{ marginBottom: 8 }}>Durasi potongan</div>
              <div className="tab-bar">
                {([1, 3, 10] as const).map((sec) => (
                  <button key={sec} type="button" className={`tab-btn${clipSec === sec ? ' active' : ''}`} onClick={() => setClipSec(sec)}>
                    {sec} detik
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setChallengeQueue(null);
                  setChallengeTargetScore(null);
                  setScore(0);
                  setStreak(0);
                  setPlayingGame(true);
                  setupRound(1, null);
                }}
              >
                <IconPlay size={16} /> Mulai 10 ronde
              </button>
              <button type="button" className="btn-secondary" onClick={createFriendChallenge}>
                <IconLink size={14} /> Tantangan teman
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="text-input"
                style={{ flex: 1 }}
                value={challengeInput}
                onChange={(e) => setChallengeInput(e.target.value)}
                placeholder="Tempel kode Tantangan teman (AUVA-...)"
              />
              <button type="button" className="btn-secondary" disabled={!challengeInput.trim()} onClick={startFromChallengeCode}>
                Mainkan
              </button>
            </div>
          </div>

          <div className="panel-card">
            <h2 className="section-title">Skor terbaik lokal</h2>
            {scores.length === 0 ? (
              <p className="setting-desc">Belum ada skor tersimpan.</p>
            ) : (
              scores.slice(0, 6).map((sc, i) => (
                <div key={sc.id} className="setting-row" style={{ padding: '10px 0' }}>
                  <span>#{i + 1} · {new Date(sc.playedAt).toLocaleDateString('id-ID')}</span>
                  <strong>{sc.score} poin ({sc.bestStreak} beruntun)</strong>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="panel-card" style={{ maxWidth: 680, padding: 28, gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="tanya-meta-chip">Ronde {round} / 10</span>
            <span style={{ fontWeight: 800, fontSize: 16 }}>Skor: {score} · {streak} beruntun</span>
            <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={() => setPlayingGame(false)}>Keluar</button>
          </div>

          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <h2 className="section-title" style={{ fontSize: 24 }}>Tebak judul lagunya</h2>
            {challengeTargetScore != null && (
              <div className="setting-desc" style={{ marginTop: 4 }}>Target Tantangan teman: {challengeTargetScore} poin</div>
            )}
            <button
              type="button"
              className="btn-secondary"
              style={{ marginTop: 12 }}
              onClick={replayClip}
            >
              <IconPlay size={14} /> Dengar lagi ({clipSec} dtk · Spasi)
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {choices.map((ch) => {
              const isTarget = ch.id === target?.id;
              const style =
                feedback !== 'idle'
                  ? isTarget
                    ? { background: 'rgba(34, 197, 94, 0.28)', borderColor: '#22c55e' }
                    : { opacity: 0.45 }
                  : undefined;
              return (
                <button
                  key={ch.id}
                  type="button"
                  className="panel-card"
                  style={{ padding: 16, textAlign: 'left', gap: 4, ...style }}
                  onClick={() => handleAnswer(ch)}
                >
                  <strong style={{ fontSize: 14.5 }}>{ch.title}</strong>
                  <span className="setting-desc">{ch.artistNames}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   10. AKUN PAGE (a/g: Profil lokal + Google/YouTube Music Chrome OAuth)
   ============================================================================ */
export function AccountView() {
  const {
    settings,
    updateSettings,
    ytAccount,
    signInChromeOAuth,
    signingInChrome,
    signOutGoogle,
    syncYtLibrary,
    syncingYt,
    goBack,
    showToast,
  } = useApp();
  const [nameInput, setNameInput] = useState(settings.profileName || ytAccount.name || '');

  return (
    <div className="page-stack">
      <div className="page-header-left">
        <button type="button" className="circle-back-btn" onClick={goBack} aria-label="Kembali">
          <IconBack size={18} />
        </button>
        <h1 className="display-title">Akun</h1>
      </div>

      <div className="eq-layout">
        <div className="panel-card">
          <h2 className="section-title">Profil AuvaDesk</h2>
          <p className="setting-desc">Semua data profil disimpan lokal di perangkat kamu.</p>
          <form
            className="form-row"
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSettings({ profileName: nameInput.trim() });
              showToast('Nama profil disimpan.');
            }}
          >
            <input type="text" className="text-input" style={{ flex: 1 }} value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="Nama tampilan kamu" />
            <button type="submit" className="btn-primary" style={{ minHeight: 40 }}>Simpan</button>
          </form>
        </div>

        <div className="panel-card">
          <h2 className="section-title">YouTube Music</h2>
          <p className="setting-desc">
            {ytAccount.signedIn
              ? `Terhubung sebagai ${ytAccount.name || 'YouTube Music'} (${ytAccount.handle || 'Google OAuth'}).`
              : 'Masuk lewat Google Chrome untuk mengimpor lagu yang disukai dan playlist YouTube Music secara aman.'}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {ytAccount.signedIn ? (
              <>
                <button type="button" className="btn-primary" style={{ minHeight: 40 }} disabled={syncingYt} onClick={syncYtLibrary}>
                  {syncingYt ? 'Menyinkronkan...' : 'Sinkronkan Pustaka'}
                </button>
                <button type="button" className="btn-secondary" onClick={signOutGoogle}>
                  Putuskan
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary" style={{ minHeight: 40 }} disabled={signingInChrome} onClick={signInChromeOAuth}>
                <IconLink size={15} /> {signingInChrome ? 'Lanjutkan di browser...' : 'Masuk dengan Google'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
