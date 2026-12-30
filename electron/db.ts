import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import type {
  AppSettings,
  ChordAnalysisResult,
  ChordSheet,
  DownloadItem,
  LyricsRecord,
  PersistedQueueState,
  PlayHistoryItem,
  Playlist,
  RoutineRule,
  Song,
  SongMood,
  StatsSnapshot,
  TebakScoreEntry,
  VibeBucket,
} from '../shared/types';

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'id',
  themeMode: 'dark',
  accentPreset: 'senja',
  customAccentHex: '#d97736',
  followCoverColor: true,
  coverGlow: true,
  liquidGlass: true,
  glassBlurPx: 18,
  glassRefraction: true,
  glassWaterRipple: true,
  boldText: false,
  performanceTier: 'clear',
  autoBatterySaver: true,
  idleScreensaverMin: 0,
  fontFamily: 'Plus Jakarta Sans',
  displayScale: 1.0,
  smoothMotion: true,
  miniPlayerMaterial: 'frosted',
  chorusMarks: true,
  audioQuality: 'clear',
  audioOutputDeviceId: 'default',
  pauseOnHeadphoneUnplug: true,
  crossfadeSec: 0,
  gapless: true,
  autoplay: true,
  smartShuffle: true,
  restoreQueue: true,
  queueUnique: true,
  queueLocked: false,
  sleepFadeOut: true,
  sleepStopMode: 'fade',
  bedtime: {
    enabled: false,
    timeHHMM: '23:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    stopMode: 'fade',
  },
  hideExplicit: false,
  contentCountry: 'ID',
  saveHistory: true,
  saveSearches: true,
  lyricsFontSize: 21,
  lyricsLineGap: 18,
  lyricsAlign: 'left',
  lyricsFollowSung: true,
  lyricsSoftOthers: true,
  lyricsDotsInPauses: true,
  lyricsProvidersOrder: ['File', 'BetterLyrics', 'LrcLib', 'lrc.red', 'BiniLyrics', 'Unison', 'Paxsenix', 'KuGou'],
  romanizeMode: 'under',
  romanizeScripts: {
    korean: true,
    japanese: true,
    chinese: true,
    thai: true,
    cyrillic: true,
    devanagari: true,
    greek: true,
    arabic: true,
  },
  translationEnabled: false,
  translationProvider: 'free',
  translationDisplayMode: 'under',
  autoTranslateForeign: false,
  translationTargetLang: 'id',
  translationApiKey: '',
  translationModel: 'gpt-4o-mini',
  translationEndpoint: '',
  chordInstrument: 'guitar',
  chordLeftHanded: false,
  chordSimplifyMode: 'original',
  chordKeyLabels: 'numbers',
  chordSyncPitch: false,
  chordScrollSpeed: 1.0,
  tanyaInSearch: true,
  localFolders: [],
  autoCheckUpdates: true,
  autoDownloadLiked: false,
  downloadCopyFormat: 'm4a',
  closeToTray: false,
  startWithWindows: false,
  globalMediaKeys: true,
  homeShelfOrder: [
    'recent',
    'quick_picks',
    'stations',
    'most_played',
    'time_vibe',
    'mood_mix',
    'unfinished',
    'pinned',
    'new_releases',
    'discover',
  ],
  hiddenHomeShelves: [],
  islandConfig: {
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
    hotkey: 'CommandOrControl+Alt+I',
    position: 'center',
  },
  miniPlayerConfig: {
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
  },
  stageConfig: {
    lyricStyle: 'stack3d',
    showClock: true,
    showQueueLeft: true,
    showLyricsRight: true,
    edgeGlow: true,
    glowStrength: 0.75,
    darkenBg: 0.45,
    liquidGlass: true,
    followCursor: true,
    backdropMode: 'coverflow3d',
  },
  profileName: '',
  profileAvatar: '',
  userEqPresets: [],
  eq: {
    enabled: false,
    presetId: 'flat',
    presetName: 'Flat (Original)',
    preampDb: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    playbackRate: 1.0,
    preservesPitch: true,
    roomWet: 0,
    bassWarmthDb: 0,
    loudnessNormalize: true,
    soundStyle: 'asli',
    speakerProfile: 'none',
    stemMode: 'full',
    loudnessTargetLufs: -16,
  },
};

// AuvaDesk local SQLite schema (library, playlists, play history, lyrics cache, downloads, settings)
const AUVADESK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS song (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  artistNames TEXT NOT NULL,
  artistIds TEXT NOT NULL,
  albumId TEXT,
  albumTitle TEXT,
  durationSec INTEGER,
  thumbnailUrl TEXT,
  explicit INTEGER NOT NULL DEFAULT 0,
  isVideo INTEGER NOT NULL DEFAULT 0,
  likedAt INTEGER,
  addedAt INTEGER,
  source TEXT NOT NULL DEFAULT 'ytmusic',
  localPath TEXT
);

CREATE TABLE IF NOT EXISTS song_remote (
  songId TEXT NOT NULL PRIMARY KEY,
  uploadEntityId TEXT,
  uploadedAt INTEGER,
  libraryAddToken TEXT,
  libraryRemoveToken TEXT,
  episode INTEGER NOT NULL DEFAULT 0,
  laterAt INTEGER,
  laterSetVideoId TEXT,
  positionMs INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS album (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  artistNames TEXT NOT NULL,
  artistIds TEXT NOT NULL,
  year INTEGER,
  thumbnailUrl TEXT,
  playlistId TEXT,
  songCount INTEGER,
  savedAt INTEGER,
  updatedAt INTEGER NOT NULL,
  uploaded INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS album_track (
  albumId TEXT NOT NULL,
  position INTEGER NOT NULL,
  songId TEXT NOT NULL,
  PRIMARY KEY (albumId, position)
);

CREATE TABLE IF NOT EXISTS artist (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  thumbnailUrl TEXT,
  isChannel INTEGER NOT NULL DEFAULT 0,
  followedAt INTEGER,
  updatedAt INTEGER NOT NULL,
  podcastChannel INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS artist_extra (
  artistId TEXT NOT NULL PRIMARY KEY,
  channelId TEXT,
  podcastChannel INTEGER NOT NULL DEFAULT 0,
  pageJson TEXT,
  pageAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT,
  thumbnailUrl TEXT,
  remoteId TEXT,
  editable INTEGER NOT NULL DEFAULT 1,
  pinned INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  importedFrom TEXT,
  listedSongCount INTEGER
);

CREATE TABLE IF NOT EXISTS playlist_entry (
  playlistId TEXT NOT NULL,
  position INTEGER NOT NULL,
  songId TEXT NOT NULL,
  setVideoId TEXT,
  addedAt INTEGER NOT NULL,
  PRIMARY KEY (playlistId, position)
);

CREATE TABLE IF NOT EXISTS playlist_remote (
  playlistId TEXT NOT NULL PRIMARY KEY,
  remoteCount INTEGER,
  syncedAt INTEGER NOT NULL,
  editingUntil INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lyrics (
  songId TEXT NOT NULL PRIMARY KEY,
  source TEXT NOT NULL,
  synced TEXT,
  plain TEXT,
  timingShiftMs INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  fetchedAt INTEGER NOT NULL,
  translation TEXT,
  translationLang TEXT,
  translationKind TEXT,
  romanize INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lyrics_pick (
  songId TEXT NOT NULL PRIMARY KEY,
  source TEXT NOT NULL,
  pickedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lyrics_previous (
  songId TEXT NOT NULL PRIMARY KEY,
  text TEXT NOT NULL,
  source TEXT NOT NULL,
  savedAt INTEGER NOT NULL,
  handMade INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS play_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  songId TEXT NOT NULL,
  startedAt INTEGER NOT NULL,
  playedMs INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS play_removal (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  songId TEXT NOT NULL,
  day INTEGER NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_song (
  songId TEXT NOT NULL PRIMARY KEY,
  cachedAt INTEGER NOT NULL,
  bytes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS download (
  songId TEXT NOT NULL PRIMARY KEY,
  state TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  totalBytes INTEGER NOT NULL,
  itag INTEGER,
  createdAt INTEGER NOT NULL,
  error TEXT,
  doneAt INTEGER,
  filePath TEXT,
  mimeType TEXT
);

CREATE TABLE IF NOT EXISTS heard_stream (
  songId TEXT NOT NULL PRIMARY KEY,
  loudDb REAL,
  codecs TEXT NOT NULL,
  bps INTEGER NOT NULL,
  hz INTEGER,
  variant INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER
);

CREATE TABLE IF NOT EXISTS local_file (
  songId TEXT NOT NULL PRIMARY KEY,
  mediaId INTEGER NOT NULL DEFAULT 0,
  uri TEXT NOT NULL,
  folder TEXT NOT NULL,
  fileName TEXT NOT NULL,
  volume TEXT NOT NULL DEFAULT 'local',
  dateModified INTEGER NOT NULL,
  durationSec INTEGER NOT NULL,
  sizeBytes INTEGER NOT NULL,
  missingSince INTEGER
);

CREATE TABLE IF NOT EXISTS related_song (
  songId TEXT NOT NULL,
  relatedId TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (songId, relatedId)
);

CREATE TABLE IF NOT EXISTS saved_show (
  showId TEXT NOT NULL PRIMARY KEY,
  savedAt INTEGER,
  name TEXT NOT NULL,
  host TEXT,
  art TEXT,
  hostChannel TEXT,
  episodes INTEGER,
  checkedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS search_query (
  query TEXT NOT NULL PRIMARY KEY,
  usedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shortcut (
  ref TEXT NOT NULL PRIMARY KEY,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  caption TEXT,
  art TEXT,
  marks INTEGER NOT NULL DEFAULT 0,
  place INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT NOT NULL PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS song_mood (
  songId TEXT NOT NULL PRIMARY KEY,
  energy REAL NOT NULL,
  pulse REAL NOT NULL,
  bpm REAL NOT NULL,
  bassShare REAL NOT NULL,
  brightShare REAL NOT NULL,
  levelDb REAL NOT NULL,
  styleTag TEXT NOT NULL DEFAULT 'mid',
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS artist_mood (
  artistKey TEXT NOT NULL PRIMARY KEY,
  energy REAL NOT NULL,
  pulse REAL NOT NULL,
  bpm REAL NOT NULL,
  sampleCount INTEGER NOT NULL DEFAULT 1,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS blocked_song (
  songId TEXT NOT NULL PRIMARY KEY,
  blockedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chord_analysis (
  songId TEXT NOT NULL PRIMARY KEY,
  keyLabel TEXT NOT NULL,
  bpm REAL NOT NULL,
  segmentsJson TEXT NOT NULL,
  chorusJson TEXT NOT NULL,
  analyzedAt INTEGER NOT NULL
);
`;

export class AuvaStore {
  private db!: Database;
  private dbPath: string;
  private saveTimer: NodeJS.Timeout | null = null;
  private mediaBaseUrl = '';

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, 'auvadesk.db');
  }

  setMediaBaseUrl(url: string): void {
    this.mediaBaseUrl = url;
  }

  private normalizeLocalCoverUrl(url: string | null): string | null {
    if (!url || !this.mediaBaseUrl) return url;
    const match = url.match(/^http:\/\/127\.0\.0\.1:\d+\/[^/]+\/cover\/(.+)$/);
    if (!match) return url;
    return `${this.mediaBaseUrl}/cover/${match[1]}`;
  }

  async init(): Promise<void> {
    let wasmBinary: Buffer | undefined;
    const wasmFile = 'sql-wasm.wasm';
    const candidates = [
      path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', wasmFile),
      path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', wasmFile),
      ...(process.resourcesPath
        ? [path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', wasmFile)]
        : []),
    ];
    try {
      candidates.unshift(require.resolve('sql.js/dist/sql-wasm.wasm'));
    } catch {
      // Fallback to explicit candidate paths
    }
    for (const c of candidates) {
      try {
        if (fs.existsSync(c)) {
          wasmBinary = fs.readFileSync(c);
          break;
        }
      } catch {
        // Try next candidate
      }
    }

    const SQL = await initSqlJs({
      ...(wasmBinary ? { wasmBinary: new Uint8Array(wasmBinary).buffer } : {}),
      locateFile: (file: string) => {
        for (const c of candidates) {
          const target = path.join(path.dirname(c), file);
          if (fs.existsSync(target)) return target;
        }
        return file;
      },
    });

    if (fs.existsSync(this.dbPath)) {
      try {
        const buf = fs.readFileSync(this.dbPath);
        this.db = new SQL.Database(buf);
        // Verify database integrity with a quick schema check
        this.db.run('SELECT name FROM sqlite_master LIMIT 1');
      } catch {
        // Recover cleanly if database file was truncated/corrupted instead of blocking app startup
        const backupPath = `${this.dbPath}.corrupt.${Date.now()}`;
        try {
          fs.renameSync(this.dbPath, backupPath);
        } catch {}
        this.db = new SQL.Database();
      }
    } else {
      this.db = new SQL.Database();
    }

    this.db.run(AUVADESK_SCHEMA_SQL);
    this.persistNow();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistNow(), 250);
  }

  persistNow(): void {
    if (!this.db) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      const buf = Buffer.from(this.db.export());
      const tmpPath = `${this.dbPath}.tmp`;
      fs.writeFileSync(tmpPath, buf);
      try {
        fs.renameSync(tmpPath, this.dbPath);
      } catch {
        // Fallback when Windows antivirus briefly locks rename target
        fs.writeFileSync(this.dbPath, buf);
        try {
          fs.unlinkSync(tmpPath);
        } catch {}
      }
    } catch (err) {
      console.error('[AuvaStore] Failed to persist database:', err);
    }
  }

  private queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql);
    stmt.bind(params as never[]);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | null {
    const rows = this.queryAll<T>(sql, params);
    return rows[0] ?? null;
  }

  private exec(sql: string, params: unknown[] = []): void {
    this.db.run(sql, params as never[]);
    this.scheduleSave();
  }

  // ---- Settings ----
  getSettings(): AppSettings {
    const row = this.queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['main']);
    if (!row) return { ...DEFAULT_SETTINGS, eq: { ...DEFAULT_SETTINGS.eq } };
    try {
      const parsed = JSON.parse(row.value) as Partial<AppSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        eq: {
          ...DEFAULT_SETTINGS.eq,
          ...(parsed.eq ?? {}),
          bands:
            Array.isArray(parsed.eq?.bands) && parsed.eq.bands.length === 10
              ? parsed.eq.bands
              : [...DEFAULT_SETTINGS.eq.bands],
        },
        localFolders: Array.isArray(parsed.localFolders) ? parsed.localFolders : [],
        userEqPresets: Array.isArray(parsed.userEqPresets) ? parsed.userEqPresets : [],
      };
    } catch {
      return { ...DEFAULT_SETTINGS, eq: { ...DEFAULT_SETTINGS.eq } };
    }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const next: AppSettings = {
      ...current,
      ...patch,
      eq: patch.eq ? { ...current.eq, ...patch.eq } : current.eq,
    };
    this.exec('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['main', JSON.stringify(next)]);
    return next;
  }

  // ---- Songs ----
  private rowToSong(r: Record<string, unknown>): Song {
    return {
      id: String(r.id),
      title: String(r.title),
      artistNames: String(r.artistNames ?? ''),
      artistIds: String(r.artistIds ?? ''),
      albumId: r.albumId ? String(r.albumId) : null,
      albumTitle: r.albumTitle ? String(r.albumTitle) : null,
      durationSec: r.durationSec != null ? Number(r.durationSec) : null,
      thumbnailUrl: this.normalizeLocalCoverUrl(r.thumbnailUrl ? String(r.thumbnailUrl) : null),
      explicit: Boolean(r.explicit),
      isVideo: Boolean(r.isVideo),
      likedAt: r.likedAt != null ? Number(r.likedAt) : null,
      addedAt: r.addedAt != null ? Number(r.addedAt) : null,
      source: r.source === 'local' ? 'local' : 'ytmusic',
      localPath: r.localPath ? String(r.localPath) : null,
      codec: r.codecs ? String(r.codecs) : null,
      bitrateBps: r.bps != null ? Number(r.bps) : null,
      sampleRateHz: r.hz != null ? Number(r.hz) : null,
    };
  }

  upsertSong(song: Song): void {
    const existing = this.queryOne<{ likedAt: number | null; addedAt: number | null }>(
      'SELECT likedAt, addedAt FROM song WHERE id = ?',
      [song.id]
    );
    const likedAt = existing?.likedAt ?? song.likedAt ?? null;
    const addedAt = existing?.addedAt ?? song.addedAt ?? Date.now();
    this.exec(
      `INSERT OR REPLACE INTO song
       (id, title, artistNames, artistIds, albumId, albumTitle, durationSec, thumbnailUrl, explicit, isVideo, likedAt, addedAt, source, localPath)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        song.id,
        song.title,
        song.artistNames,
        song.artistIds ?? '',
        song.albumId ?? null,
        song.albumTitle ?? null,
        song.durationSec ?? null,
        song.thumbnailUrl ?? null,
        song.explicit ? 1 : 0,
        song.isVideo ? 1 : 0,
        likedAt,
        addedAt,
        song.source ?? 'ytmusic',
        song.localPath ?? null,
      ]
    );
  }

  getSongById(songId: string): Song | null {
    const row = this.queryOne<Record<string, unknown>>(
      `SELECT s.*, h.codecs, h.bps, h.hz FROM song s LEFT JOIN heard_stream h ON s.id = h.songId WHERE s.id = ?`,
      [songId]
    );
    return row ? this.rowToSong(row) : null;
  }

  toggleLikeSong(song: Song): { liked: boolean; likedAt: number | null } {
    this.upsertSong(song);
    const row = this.queryOne<{ likedAt: number | null }>('SELECT likedAt FROM song WHERE id = ?', [song.id]);
    const nextLikedAt = row?.likedAt ? null : Date.now();
    this.exec('UPDATE song SET likedAt = ? WHERE id = ?', [nextLikedAt, song.id]);
    return { liked: nextLikedAt !== null, likedAt: nextLikedAt };
  }

  saveHeardStream(songId: string, loudDb: number | null, codecs: string, bps: number, hz: number | null): void {
    this.exec(
      `INSERT OR REPLACE INTO heard_stream (songId, loudDb, codecs, bps, hz, variant, bytes) VALUES (?, ?, ?, ?, ?, 0, NULL)`,
      [songId, loudDb, codecs, bps, hz]
    );
  }

  upsertLocalFile(
    song: Song,
    meta: { uri: string; folder: string; fileName: string; dateModified: number; durationSec: number; sizeBytes: number }
  ): void {
    this.upsertSong({ ...song, source: 'local', localPath: meta.uri });
    this.exec(
      `INSERT OR REPLACE INTO local_file (songId, mediaId, uri, folder, fileName, volume, dateModified, durationSec, sizeBytes, missingSince)
       VALUES (?, 0, ?, ?, ?, 'local', ?, ?, ?, NULL)`,
      [song.id, meta.uri, meta.folder, meta.fileName, meta.dateModified, meta.durationSec, meta.sizeBytes]
    );
  }

  removeLocalFolderEntries(folder: string): void {
    const rows = this.queryAll<{ songId: string }>('SELECT songId FROM local_file WHERE folder = ?', [folder]);
    this.exec('DELETE FROM local_file WHERE folder = ?', [folder]);
    for (const r of rows) {
      this.exec("DELETE FROM song WHERE id = ? AND source = 'local' AND likedAt IS NULL", [r.songId]);
    }
  }

  // ---- Playlists ----
  getPlaylists(): Playlist[] {
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT p.*, (SELECT COUNT(*) FROM playlist_entry pe WHERE pe.playlistId = p.id) AS actualCount
       FROM playlist p
       ORDER BY p.pinned DESC, p.updatedAt DESC`
    );
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      author: r.author ? String(r.author) : null,
      thumbnailUrl: this.normalizeLocalCoverUrl(r.thumbnailUrl ? String(r.thumbnailUrl) : null),
      remoteId: r.remoteId ? String(r.remoteId) : null,
      editable: Boolean(r.editable),
      pinned: Boolean(r.pinned),
      createdAt: Number(r.createdAt),
      updatedAt: Number(r.updatedAt),
      importedFrom: r.importedFrom ? String(r.importedFrom) : null,
      songCount: Number(r.actualCount ?? r.listedSongCount ?? 0),
    }));
  }

  createPlaylist(title: string, songs: Song[] = [], importedFrom: string | null = null): Playlist {
    const now = Date.now();
    const id = `pl_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const thumb = songs[0]?.thumbnailUrl ?? null;
    this.exec(
      `INSERT INTO playlist (id, title, author, thumbnailUrl, remoteId, editable, pinned, createdAt, updatedAt, importedFrom, listedSongCount)
       VALUES (?, ?, 'Kamu', ?, NULL, 1, 0, ?, ?, ?, ?)`,
      [id, title.trim() || 'Playlist Baru', thumb, now, now, importedFrom, songs.length]
    );
    songs.forEach((song, idx) => {
      this.upsertSong(song);
      this.exec(
        `INSERT OR REPLACE INTO playlist_entry (playlistId, position, songId, setVideoId, addedAt) VALUES (?, ?, ?, NULL, ?)`,
        [id, idx, song.id, now]
      );
    });
    return {
      id,
      title: title.trim() || 'Playlist Baru',
      author: 'Kamu',
      thumbnailUrl: thumb,
      remoteId: null,
      editable: true,
      pinned: false,
      createdAt: now,
      updatedAt: now,
      importedFrom,
      songCount: songs.length,
    };
  }

  deletePlaylist(playlistId: string): void {
    this.exec('DELETE FROM playlist_entry WHERE playlistId = ?', [playlistId]);
    this.exec('DELETE FROM playlist WHERE id = ?', [playlistId]);
  }

  renamePlaylist(playlistId: string, title: string): void {
    this.exec('UPDATE playlist SET title = ?, updatedAt = ? WHERE id = ?', [title.trim(), Date.now(), playlistId]);
  }

  togglePinPlaylist(playlistId: string): boolean {
    const row = this.queryOne<{ pinned: number }>('SELECT pinned FROM playlist WHERE id = ?', [playlistId]);
    const next = row?.pinned ? 0 : 1;
    this.exec('UPDATE playlist SET pinned = ?, updatedAt = ? WHERE id = ?', [next, Date.now(), playlistId]);
    return Boolean(next);
  }

  getPlaylistSongs(playlistId: string): Song[] {
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT s.*, h.codecs, h.bps, h.hz
       FROM playlist_entry pe
       JOIN song s ON pe.songId = s.id
       LEFT JOIN heard_stream h ON s.id = h.songId
       WHERE pe.playlistId = ?
       ORDER BY pe.position ASC`,
      [playlistId]
    );
    return rows.map((r) => this.rowToSong(r));
  }

  addSongToPlaylist(playlistId: string, song: Song): void {
    this.upsertSong(song);
    const exists = this.queryOne<{ c: number }>(
      'SELECT COUNT(*) AS c FROM playlist_entry WHERE playlistId = ? AND songId = ?',
      [playlistId, song.id]
    );
    if (exists && Number(exists.c) > 0) return;
    const maxPos = this.queryOne<{ m: number | null }>(
      'SELECT MAX(position) AS m FROM playlist_entry WHERE playlistId = ?',
      [playlistId]
    );
    const pos = maxPos?.m != null ? Number(maxPos.m) + 1 : 0;
    const now = Date.now();
    this.exec(
      'INSERT INTO playlist_entry (playlistId, position, songId, setVideoId, addedAt) VALUES (?, ?, ?, NULL, ?)',
      [playlistId, pos, song.id, now]
    );
    this.exec(
      'UPDATE playlist SET updatedAt = ?, thumbnailUrl = COALESCE(thumbnailUrl, ?) WHERE id = ?',
      [now, song.thumbnailUrl ?? null, playlistId]
    );
  }

  removeSongFromPlaylist(playlistId: string, songId: string): void {
    this.exec('DELETE FROM playlist_entry WHERE playlistId = ? AND songId = ?', [playlistId, songId]);
    this.exec('UPDATE playlist SET updatedAt = ? WHERE id = ?', [Date.now(), playlistId]);
  }

  // ---- Library overview & Searches ----
  addSearchQuery(query: string): void {
    const q = query.trim();
    if (!q) return;
    const settings = this.getSettings();
    if (!settings.saveSearches) return;
    this.exec('INSERT OR REPLACE INTO search_query (query, usedAt) VALUES (?, ?)', [q, Date.now()]);
  }

  clearSearchHistory(): void {
    this.exec('DELETE FROM search_query');
  }

  getLibraryOverview(): {
    liked: Song[];
    playlists: Playlist[];
    local: Song[];
    allSongs: Song[];
    recentSearches: string[];
  } {
    const liked = this.queryAll<Record<string, unknown>>(
      `SELECT s.*, h.codecs, h.bps, h.hz FROM song s LEFT JOIN heard_stream h ON s.id = h.songId WHERE s.likedAt IS NOT NULL ORDER BY s.likedAt DESC`
    ).map((r) => this.rowToSong(r));

    const local = this.queryAll<Record<string, unknown>>(
      `SELECT s.*, h.codecs, h.bps, h.hz FROM song s LEFT JOIN heard_stream h ON s.id = h.songId WHERE s.source = 'local' ORDER BY s.title COLLATE NOCASE ASC`
    ).map((r) => this.rowToSong(r));

    const allSongs = this.queryAll<Record<string, unknown>>(
      `SELECT s.*, h.codecs, h.bps, h.hz FROM song s LEFT JOIN heard_stream h ON s.id = h.songId ORDER BY COALESCE(s.addedAt, 0) DESC LIMIT 400`
    ).map((r) => this.rowToSong(r));

    const recentSearches = this.queryAll<{ query: string }>(
      'SELECT query FROM search_query ORDER BY usedAt DESC LIMIT 12'
    ).map((r) => r.query);

    return {
      liked,
      playlists: this.getPlaylists(),
      local,
      allSongs,
      recentSearches,
    };
  }

  // ---- Lyrics cache ----
  getCachedLyrics(songId: string): LyricsRecord | null {
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM lyrics WHERE songId = ?', [songId]);
    if (!row) return null;
    try {
      let cachedTranslation: string[] | null = null;
      if (row.translation) {
        try {
          const parsedTr = JSON.parse(String(row.translation));
          if (Array.isArray(parsedTr)) cachedTranslation = parsedTr.map(String);
        } catch {
          cachedTranslation = String(row.translation).split('\n');
        }
      }
      return {
        songId: String(row.songId),
        source: String(row.source),
        synced: row.synced ? JSON.parse(String(row.synced)) : [],
        plain: row.plain ? String(row.plain) : null,
        timingShiftMs: Number(row.timingShiftMs ?? 0),
        fetchedAt: Number(row.fetchedAt ?? 0),
        translationLang: row.translationLang ? String(row.translationLang) : null,
        cachedTranslation,
      };
    } catch {
      return null;
    }
  }

  saveLyrics(record: LyricsRecord): void {
    const existing = this.queryOne<{ translation: string | null; translationLang: string | null }>(
      'SELECT translation, translationLang FROM lyrics WHERE songId = ?',
      [record.songId]
    );
    this.exec(
      `INSERT OR REPLACE INTO lyrics (songId, source, synced, plain, timingShiftMs, pinned, fetchedAt, translation, translationLang, translationKind, romanize)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, 0)`,
      [
        record.songId,
        record.source,
        JSON.stringify(record.synced ?? []),
        record.plain ?? null,
        record.timingShiftMs ?? 0,
        record.fetchedAt ?? Date.now(),
        record.cachedTranslation ? JSON.stringify(record.cachedTranslation) : existing?.translation ?? null,
        record.translationLang ?? existing?.translationLang ?? null,
      ]
    );
  }

  saveLyricsTranslation(songId: string, lang: string, lines: string[]): void {
    this.exec('UPDATE lyrics SET translation = ?, translationLang = ? WHERE songId = ?', [
      JSON.stringify(lines),
      lang,
      songId,
    ]);
  }

  saveLyricsPick(songId: string, source: string): void {
    this.exec('INSERT OR REPLACE INTO lyrics_pick (songId, source, pickedAt) VALUES (?, ?, ?)', [
      songId,
      source,
      Date.now(),
    ]);
  }

  getLyricsPick(songId: string): string | null {
    const row = this.queryOne<{ source: string }>('SELECT source FROM lyrics_pick WHERE songId = ?', [songId]);
    return row?.source ?? null;
  }

  updateLyricsShift(songId: string, shiftMs: number): void {
    this.exec('UPDATE lyrics SET timingShiftMs = ? WHERE songId = ?', [Math.round(shiftMs), songId]);
  }

  // ---- MoodBook, MixBook (related_song), Blocked Songs, Queue Persistence, Chord Analysis ----
  saveSongMood(mood: SongMood, artistNames?: string): void {
    const now = mood.updatedAt || Date.now();
    this.exec(
      `INSERT OR REPLACE INTO song_mood (songId, energy, pulse, bpm, bassShare, brightShare, levelDb, styleTag, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mood.songId,
        mood.energy,
        mood.pulse,
        mood.bpm,
        mood.bassShare,
        mood.brightShare,
        mood.levelDb,
        mood.styleTag,
        now,
      ]
    );
    const artistKey = (artistNames || '')
      .split(/[,&•·]|feat\.|ft\./i)[0]
      .trim()
      .toLowerCase();
    if (artistKey) {
      const existing = this.queryOne<{ energy: number; pulse: number; bpm: number; sampleCount: number }>(
        'SELECT energy, pulse, bpm, sampleCount FROM artist_mood WHERE artistKey = ?',
        [artistKey]
      );
      if (existing) {
        const n = Math.min(20, Number(existing.sampleCount || 1));
        const nextEnergy = (Number(existing.energy) * n + mood.energy) / (n + 1);
        const nextPulse = (Number(existing.pulse) * n + mood.pulse) / (n + 1);
        const nextBpm = (Number(existing.bpm) * n + mood.bpm) / (n + 1);
        this.exec(
          `INSERT OR REPLACE INTO artist_mood (artistKey, energy, pulse, bpm, sampleCount, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [artistKey, nextEnergy, nextPulse, nextBpm, n + 1, now]
        );
      } else {
        this.exec(
          `INSERT OR REPLACE INTO artist_mood (artistKey, energy, pulse, bpm, sampleCount, updatedAt)
           VALUES (?, ?, ?, ?, 1, ?)`,
          [artistKey, mood.energy, mood.pulse, mood.bpm, now]
        );
      }
    }
  }

  getSongMood(songId: string): SongMood | null {
    const r = this.queryOne<Record<string, unknown>>('SELECT * FROM song_mood WHERE songId = ?', [songId]);
    if (!r) return null;
    return {
      songId: String(r.songId),
      energy: Number(r.energy),
      pulse: Number(r.pulse),
      bpm: Number(r.bpm),
      bassShare: Number(r.bassShare),
      brightShare: Number(r.brightShare),
      levelDb: Number(r.levelDb),
      styleTag: (String(r.styleTag) as VibeBucket) || 'mid',
      updatedAt: Number(r.updatedAt),
    };
  }

  getArtistMood(artistKey: string): { energy: number; pulse: number; bpm: number; sampleCount: number } | null {
    const r = this.queryOne<Record<string, unknown>>('SELECT * FROM artist_mood WHERE artistKey = ?', [
      artistKey.toLowerCase(),
    ]);
    if (!r) return null;
    return {
      energy: Number(r.energy),
      pulse: Number(r.pulse),
      bpm: Number(r.bpm),
      sampleCount: Number(r.sampleCount || 1),
    };
  }

  saveRelatedSongs(songId: string, relatedIds: string[]): void {
    if (!songId || relatedIds.length === 0) return;
    this.exec('DELETE FROM related_song WHERE songId = ?', [songId]);
    relatedIds.slice(0, 30).forEach((relId, idx) => {
      if (!relId || relId === songId) return;
      this.exec(
        'INSERT OR REPLACE INTO related_song (songId, relatedId, position) VALUES (?, ?, ?)',
        [songId, relId, idx]
      );
    });
  }

  getRelatedSongIds(songId: string): string[] {
    const rows = this.queryAll<{ relatedId: string }>(
      'SELECT relatedId FROM related_song WHERE songId = ? ORDER BY position ASC',
      [songId]
    );
    return rows.map((r) => String(r.relatedId));
  }

  // AuvaDesk MixBook neighbourEnergyOf: infer energy/pulse/bpm from connected songs in related_song graph
  getNeighbourMood(songId: string): { energy: number; pulse: number; bpm: number } | null {
    const rows = this.queryAll<{ energy: number; pulse: number; bpm: number }>(
      `SELECT m.energy, m.pulse, m.bpm
       FROM song_mood m
       WHERE m.songId IN (
         SELECT relatedId FROM related_song WHERE songId = ?
         UNION
         SELECT songId FROM related_song WHERE relatedId = ?
       )
       LIMIT 16`,
      [songId, songId]
    );
    if (rows.length === 0) return null;
    let e = 0;
    let p = 0;
    let b = 0;
    for (const r of rows) {
      e += Number(r.energy);
      p += Number(r.pulse);
      b += Number(r.bpm);
    }
    return { energy: e / rows.length, pulse: p / rows.length, bpm: b / rows.length };
  }

  toggleBlockSong(songId: string): { blocked: boolean } {
    const exists = this.queryOne<{ songId: string }>('SELECT songId FROM blocked_song WHERE songId = ?', [songId]);
    if (exists) {
      this.exec('DELETE FROM blocked_song WHERE songId = ?', [songId]);
      return { blocked: false };
    }
    this.exec('INSERT OR REPLACE INTO blocked_song (songId, blockedAt) VALUES (?, ?)', [songId, Date.now()]);
    return { blocked: true };
  }

  getBlockedSongIds(): string[] {
    return this.queryAll<{ songId: string }>('SELECT songId FROM blocked_song').map((r) => String(r.songId));
  }

  getQueueState(): PersistedQueueState | null {
    const row = this.queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['queue_state']);
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value) as PersistedQueueState;
      if (!Array.isArray(parsed.queue)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveQueueState(state: PersistedQueueState): void {
    const trimmed: PersistedQueueState = {
      ...state,
      queue: state.queue.slice(0, 120),
      updatedAt: Date.now(),
    };
    this.exec('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [
      'queue_state',
      JSON.stringify(trimmed),
    ]);
  }

  getChordAnalysis(songId: string): ChordAnalysisResult | null {
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM chord_analysis WHERE songId = ?', [songId]);
    if (!row) return null;
    try {
      return {
        songId: String(row.songId),
        keyLabel: String(row.keyLabel),
        bpm: Number(row.bpm),
        segments: JSON.parse(String(row.segmentsJson || '[]')),
        chorusRatios: JSON.parse(String(row.chorusJson || '[]')),
        analyzedAt: Number(row.analyzedAt || 0),
      };
    } catch {
      return null;
    }
  }

  saveChordAnalysis(analysis: ChordAnalysisResult): void {
    this.exec(
      `INSERT OR REPLACE INTO chord_analysis (songId, keyLabel, bpm, segmentsJson, chorusJson, analyzedAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        analysis.songId,
        analysis.keyLabel,
        analysis.bpm,
        JSON.stringify(analysis.segments),
        JSON.stringify(analysis.chorusRatios),
        analysis.analyzedAt || Date.now(),
      ]
    );
  }

  // ---- Play events & Real Stats ----
  recordPlayEvent(song: Song, playedMs: number): void {
    this.upsertSong(song);
    const settings = this.getSettings();
    if (!settings.saveHistory) return;
    if (playedMs < 3000) return;
    this.exec('INSERT INTO play_event (songId, startedAt, playedMs) VALUES (?, ?, ?)', [
      song.id,
      Date.now(),
      Math.round(playedMs),
    ]);
  }

  clearHistory(): void {
    this.exec('DELETE FROM play_event');
  }

  getStats(): StatsSnapshot {
    const events = this.queryAll<{ id: number; songId: string; startedAt: number; playedMs: number }>(
      'SELECT id, songId, startedAt, playedMs FROM play_event ORDER BY startedAt DESC'
    );

    const songsMap = new Map<string, Song>();
    const allSongRows = this.queryAll<Record<string, unknown>>(
      'SELECT s.*, h.codecs, h.bps, h.hz FROM song s LEFT JOIN heard_stream h ON s.id = h.songId'
    );
    for (const r of allSongRows) {
      const s = this.rowToSong(r);
      songsMap.set(s.id, s);
    }

    let totalPlayedMs = 0;
    const songAgg = new Map<string, { plays: number; playedMs: number }>();
    const artistAgg = new Map<string, { plays: number; playedMs: number; thumb: string | null }>();
    const hourlyPlays = new Array<number>(24).fill(0);
    const dayMap = new Map<string, { plays: number; ms: number }>();
    const daySet = new Set<string>();

    for (const ev of events) {
      const ms = Number(ev.playedMs) || 0;
      totalPlayedMs += ms;
      const curS = songAgg.get(ev.songId) ?? { plays: 0, playedMs: 0 };
      curS.plays += 1;
      curS.playedMs += ms;
      songAgg.set(ev.songId, curS);

      const song = songsMap.get(ev.songId);
      if (song) {
        const primaryArtist = song.artistNames.split(/[,&•]/)[0]?.trim() || song.artistNames || 'Unknown';
        const curA = artistAgg.get(primaryArtist) ?? { plays: 0, playedMs: 0, thumb: song.thumbnailUrl };
        curA.plays += 1;
        curA.playedMs += ms;
        if (!curA.thumb && song.thumbnailUrl) curA.thumb = song.thumbnailUrl;
        artistAgg.set(primaryArtist, curA);
      }

      const d = new Date(Number(ev.startedAt));
      hourlyPlays[d.getHours()] += 1;
      const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      daySet.add(dayKey);
      const curD = dayMap.get(dayKey) ?? { plays: 0, ms: 0 };
      curD.plays += 1;
      curD.ms += ms;
      dayMap.set(dayKey, curD);
    }

    // Compute exact current & longest streak days
    const { currentStreak, longestStreak } = computeStreaks(daySet);

    const topSongs = Array.from(songAgg.entries())
      .map(([songId, agg]) => ({ song: songsMap.get(songId)!, plays: agg.plays, playedMs: agg.playedMs }))
      .filter((x) => Boolean(x.song))
      .sort((a, b) => b.plays - a.plays || b.playedMs - a.playedMs)
      .slice(0, 10);

    const topArtists = Array.from(artistAgg.entries())
      .map(([artist, agg]) => ({ artist, plays: agg.plays, playedMs: agg.playedMs, thumbnailUrl: agg.thumb }))
      .sort((a, b) => b.plays - a.plays || b.playedMs - a.playedMs)
      .slice(0, 8);

    const dailyPlays: { day: string; plays: number; minutes: number }[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const agg = dayMap.get(key);
      dailyPlays.push({
        day: key.slice(5),
        plays: agg?.plays ?? 0,
        minutes: Math.round((agg?.ms ?? 0) / 60000),
      });
    }

    const recentHistory: PlayHistoryItem[] = events
      .slice(0, 40)
      .map((ev) => ({
        eventId: ev.id,
        song: songsMap.get(ev.songId)!,
        startedAt: Number(ev.startedAt),
        playedMs: Number(ev.playedMs),
      }))
      .filter((x) => Boolean(x.song));

    const likedCount = Number(
      this.queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM song WHERE likedAt IS NOT NULL')?.c ?? 0
    );
    const playlistCount = Number(this.queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM playlist')?.c ?? 0);
    const localCount = Number(
      this.queryOne<{ c: number }>("SELECT COUNT(*) AS c FROM song WHERE source = 'local'")?.c ?? 0
    );

    return {
      totalPlays: events.length,
      totalPlayedMs,
      uniqueSongs: songAgg.size,
      uniqueArtists: artistAgg.size,
      likedCount,
      playlistCount,
      localCount,
      currentStreakDays: currentStreak,
      longestStreakDays: longestStreak,
      topSongs,
      topArtists,
      hourlyPlays,
      dailyPlays,
      recentHistory,
    };
  }

  // ---- Offline Downloads (download table) ----
  saveDownloadRecord(item: DownloadItem): void {
    this.exec(
      `INSERT OR REPLACE INTO download (songId, state, bytes, totalBytes, itag, createdAt, error, doneAt, filePath, mimeType)
       VALUES (?, ?, ?, ?, 251, ?, ?, ?, ?, ?)`,
      [
        item.songId,
        item.state,
        item.bytes,
        item.totalBytes,
        item.createdAt,
        item.error ?? null,
        item.doneAt ?? null,
        item.filePath ?? null,
        item.mimeType ?? null,
      ]
    );
  }

  getDownloadBySongId(songId: string): DownloadItem | null {
    const r = this.queryOne<Record<string, unknown>>('SELECT * FROM download WHERE songId = ?', [songId]);
    if (!r) return null;
    const song = this.getSongById(songId) ?? undefined;
    return {
      songId: String(r.songId),
      song,
      state: (String(r.state) as DownloadItem['state']) || 'done',
      bytes: Number(r.bytes ?? 0),
      totalBytes: Number(r.totalBytes ?? 0),
      filePath: r.filePath ? String(r.filePath) : null,
      mimeType: r.mimeType ? String(r.mimeType) : null,
      error: r.error ? String(r.error) : null,
      createdAt: Number(r.createdAt ?? 0),
      doneAt: r.doneAt != null ? Number(r.doneAt) : null,
    };
  }

  getAllDownloads(): DownloadItem[] {
    const rows = this.queryAll<Record<string, unknown>>('SELECT * FROM download ORDER BY createdAt DESC');
    return rows.map((r) => ({
      songId: String(r.songId),
      song: this.getSongById(String(r.songId)) ?? undefined,
      state: (String(r.state) as DownloadItem['state']) || 'done',
      bytes: Number(r.bytes ?? 0),
      totalBytes: Number(r.totalBytes ?? 0),
      filePath: r.filePath ? String(r.filePath) : null,
      mimeType: r.mimeType ? String(r.mimeType) : null,
      error: r.error ? String(r.error) : null,
      createdAt: Number(r.createdAt ?? 0),
      doneAt: r.doneAt != null ? Number(r.doneAt) : null,
    }));
  }

  deleteDownloadRecord(songId: string): void {
    this.exec('DELETE FROM download WHERE songId = ?', [songId]);
  }

  clearAllDownloads(): void {
    this.exec('DELETE FROM download');
  }

  // ---- Routines, Tebak Lagu scores & Chords (persisted in SQLite app_settings kv) ----
  getRoutines(): RoutineRule[] {
    const row = this.queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['routines']);
    if (!row) return [];
    try {
      return JSON.parse(row.value) as RoutineRule[];
    } catch {
      return [];
    }
  }

  saveRoutines(rules: RoutineRule[]): RoutineRule[] {
    this.exec('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['routines', JSON.stringify(rules)]);
    return rules;
  }

  getTebakScores(): TebakScoreEntry[] {
    const row = this.queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', ['tebak_scores']);
    if (!row) return [];
    try {
      return JSON.parse(row.value) as TebakScoreEntry[];
    } catch {
      return [];
    }
  }

  addTebakScore(entry: Omit<TebakScoreEntry, 'id' | 'playedAt'>): TebakScoreEntry[] {
    const next: TebakScoreEntry = {
      ...entry,
      id: `tb_${Date.now()}`,
      playedAt: Date.now(),
    };
    const list = [next, ...this.getTebakScores()].slice(0, 30);
    this.exec('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['tebak_scores', JSON.stringify(list)]);
    return list;
  }

  getChordSheet(songId: string): ChordSheet | null {
    const row = this.queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [`chord:${songId}`]);
    if (!row) return null;
    try {
      return JSON.parse(row.value) as ChordSheet;
    } catch {
      return null;
    }
  }

  saveChordSheet(sheet: ChordSheet): void {
    this.exec('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [
      `chord:${sheet.songId}`,
      JSON.stringify({ ...sheet, updatedAt: Date.now() }),
    ]);
  }

  // ---- Backup & Restore ----
  exportBackupData(): Record<string, unknown> {
    return {
      format: 'auvadesk-backup-v1',
      sourceApp: 'AuvaDesk-2.1.0',
      exportedAt: Date.now(),
      settings: this.getSettings(),
      songs: this.queryAll('SELECT * FROM song'),
      playlists: this.queryAll('SELECT * FROM playlist'),
      playlistEntries: this.queryAll('SELECT * FROM playlist_entry'),
      playEvents: this.queryAll('SELECT * FROM play_event'),
      searchQueries: this.queryAll('SELECT * FROM search_query'),
    };
  }

  restoreBackupData(payload: Record<string, unknown>): { restoredSongs: number; restoredPlaylists: number } {
    if (payload.format !== 'auvadesk-backup-v1') {
      throw new Error('File ini bukan cadangan AuvaDesk yang valid.');
    }
    if (payload.settings && typeof payload.settings === 'object') {
      this.updateSettings(payload.settings as Partial<AppSettings>);
    }
    let restoredSongs = 0;
    if (Array.isArray(payload.songs)) {
      for (const s of payload.songs as Record<string, unknown>[]) {
        if (!s.id || !s.title) continue;
        this.upsertSong(this.rowToSong(s));
        restoredSongs++;
      }
    }
    let restoredPlaylists = 0;
    if (Array.isArray(payload.playlists)) {
      for (const p of payload.playlists as Record<string, unknown>[]) {
        if (!p.id || !p.title) continue;
        this.exec(
          `INSERT OR REPLACE INTO playlist (id, title, author, thumbnailUrl, remoteId, editable, pinned, createdAt, updatedAt, importedFrom, listedSongCount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(p.id),
            String(p.title),
            p.author ?? 'Kamu',
            p.thumbnailUrl ?? null,
            p.remoteId ?? null,
            p.editable ? 1 : 0,
            p.pinned ? 1 : 0,
            Number(p.createdAt ?? Date.now()),
            Number(p.updatedAt ?? Date.now()),
            p.importedFrom ?? null,
            p.listedSongCount ?? 0,
          ]
        );
        restoredPlaylists++;
      }
    }
    if (Array.isArray(payload.playlistEntries)) {
      for (const pe of payload.playlistEntries as Record<string, unknown>[]) {
        if (!pe.playlistId || !pe.songId) continue;
        this.exec(
          `INSERT OR REPLACE INTO playlist_entry (playlistId, position, songId, setVideoId, addedAt) VALUES (?, ?, ?, ?, ?)`,
          [
            String(pe.playlistId),
            Number(pe.position ?? 0),
            String(pe.songId),
            pe.setVideoId ?? null,
            Number(pe.addedAt ?? Date.now()),
          ]
        );
      }
    }
    this.persistNow();
    return { restoredSongs, restoredPlaylists };
  }

  setPlaylistCover(playlistId: string, dataUrl: string | null): void {
    this.exec('UPDATE playlist SET thumbnailUrl = ?, updatedAt = ? WHERE id = ?', [dataUrl, Date.now(), playlistId]);
  }

  deleteHistoryMatching(query: string): number {
    const clean = query.trim().toLowerCase();
    if (!clean) return 0;
    const rows = this.queryAll<{ id: number; title: string; artistNames: string }>(
      `SELECT pe.id, s.title, s.artistNames FROM play_event pe LEFT JOIN song s ON s.id = pe.songId`
    );
    let removed = 0;
    for (const r of rows) {
      if (`${r.title || ''} ${r.artistNames || ''}`.toLowerCase().includes(clean)) {
        this.exec('DELETE FROM play_event WHERE id = ?', [r.id]);
        removed++;
      }
    }
    return removed;
  }

  getDbSizeBytes(): number {
    try {
      return fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath).size : 0;
    } catch {
      return 0;
    }
  }
}

function computeStreaks(daySet: Set<string>): { currentStreak: number; longestStreak: number } {
  if (daySet.size === 0) return { currentStreak: 0, longestStreak: 0 };
  const sortedDays = Array.from(daySet).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = Date.parse(sortedDays[i - 1] + 'T00:00:00Z');
    const curr = Date.parse(sortedDays[i] + 'T00:00:00Z');
    if (Math.round((curr - prev) / 86400000) === 1) {
      run++;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const now = new Date();
  const fmt = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  let current = 0;
  let startOffset = daySet.has(fmt(0)) ? 0 : daySet.has(fmt(1)) ? 1 : -1;
  if (startOffset >= 0) {
    while (daySet.has(fmt(startOffset + current))) {
      current++;
    }
  }
  return { currentStreak: current, longestStreak: longest };
}
