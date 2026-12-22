export type LanguageCode = 'id' | 'en';
export type ThemeMode = 'dark' | 'light' | 'black';
export type AccentPreset =
  | 'senja'
  | 'matcha'
  | 'ocean'
  | 'sakura'
  | 'kopi'
  | 'ruby'
  | 'gold'
  | 'mono';
export type FontPreset =
  | 'Plus Jakarta Sans'
  | 'Manrope'
  | 'Onest'
  | 'Hanken Grotesk'
  | 'DM Sans'
  | 'Sora'
  | 'Lexend'
  | 'Atkinson Hyperlegible Next'
  | 'Fraunces';
export type AudioQualityTier = 'saver' | 'balanced' | 'clear' | 'hifi';
export type MiniPlayerMaterial = 'frosted' | 'solid';
export type RomanizeMode = 'off' | 'under' | 'instead';
export type TranslationProvider = 'free' | 'openai' | 'gemini' | 'anthropic' | 'xai' | 'deepl' | 'openrouter';
export type NavTab = 'home' | 'search' | 'library' | 'you' | 'eq' | 'studio' | 'social' | 'rilis' | 'routines' | 'settings';
export type RightPanelMode = 'closed' | 'lyrics' | 'queue' | 'chords' | 'tanya';
export type RepeatMode = 'off' | 'all' | 'one';
export type VibeBucket = 'sad' | 'calm' | 'religious' | 'mid' | 'energetic' | 'dj_remix' | 'heavy';
export type MoodMixPreset = 'sad' | 'calm' | 'focus' | 'energetic' | 'night' | 'nostalgia';

export interface Song {
  id: string;
  title: string;
  artistNames: string;
  artistIds: string;
  albumId: string | null;
  albumTitle: string | null;
  durationSec: number | null;
  thumbnailUrl: string | null;
  explicit: boolean;
  isVideo: boolean;
  likedAt: number | null;
  addedAt: number | null;
  source: 'ytmusic' | 'local';
  localPath?: string | null;
  codec?: string | null;
  bitrateBps?: number | null;
  sampleRateHz?: number | null;
  blocked?: boolean;
}

export interface SongMood {
  songId: string;
  energy: number; // 0..1
  pulse: number; // 0..1 beat/onset regularity
  bpm: number; // 55..195
  bassShare: number; // 0..1 low-frequency share
  brightShare: number; // 0..1 high-frequency share
  levelDb: number; // estimated RMS dBFS (-60..0)
  styleTag: VibeBucket;
  updatedAt: number;
}

export interface RadioBatchResult {
  tracks: Song[];
  continuation: string | null;
  relatedBrowseId: string | null;
  lyricsBrowseId: string | null;
  seedVibe: VibeBucket;
}

export interface PersistedQueueState {
  queue: Song[];
  queueIndex: number;
  currentTimeSec: number;
  shuffle: boolean;
  repeat: RepeatMode;
  radioSeedId: string | null;
  radioContinuation: string | null;
  radioRelatedBrowseId: string | null;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  title: string;
  author: string | null;
  thumbnailUrl: string | null;
  remoteId: string | null;
  editable: boolean;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  importedFrom: string | null;
  songCount: number;
}

export interface ShelfItem {
  id: string;
  kind: 'song' | 'playlist' | 'album' | 'artist';
  title: string;
  subtitle: string;
  thumbnailUrl: string | null;
  durationSec?: number | null;
  explicit?: boolean;
  browseId?: string | null;
}

export interface HomeSection {
  id: string;
  title: string;
  kind: 'quick_picks' | 'carousel' | 'charts' | 'moods';
  items: ShelfItem[];
}

export interface HomeFeed {
  sections: HomeSection[];
  moods: { title: string; params: string; browseId: string }[];
  fetchedAt: number;
  offlineFallback: boolean;
  error?: string;
}

export interface SearchResult {
  query: string;
  songs: Song[];
  albums: ShelfItem[];
  artists: ShelfItem[];
  playlists: ShelfItem[];
  error?: string;
}

export interface StreamInfo {
  songId: string;
  url: string;
  mimeType: string;
  codec: string;
  bitrateBps: number;
  sampleRateHz: number | null;
  loudnessDb: number | null;
  durationSec: number | null;
  source: 'local' | 'innertube';
  expiresAt: number;
  chorusMarks?: number[];
  error?: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  romanized?: string;
  translated?: string;
  isDuetAlt?: boolean;
}

export interface LyricsRecord {
  songId: string;
  source: string;
  synced: LyricLine[];
  plain: string | null;
  timingShiftMs: number;
  fetchedAt: number;
  translationLang?: string | null;
  cachedTranslation?: string[] | null;
  availableSources?: string[];
}

export interface EqUserPreset {
  id: string;
  name: string;
  preampDb: number;
  bands: number[];
  bassWarmthDb?: number;
  roomWet?: number;
  createdAt: number;
}

export interface EqConfig {
  enabled: boolean;
  presetId: string;
  presetName: string;
  preampDb: number;
  bands: number[]; // 10 bands: 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k
  playbackRate: number; // 0.5 - 2.0
  preservesPitch: boolean;
  roomWet: number; // 0 - 0.65
  bassWarmthDb: number; // -6 to +10
  loudnessNormalize: boolean;
}

export interface AppSettings {
  language: LanguageCode;
  themeMode: ThemeMode;
  accentPreset: AccentPreset;
  followCoverColor: boolean;
  coverGlow: boolean;
  fontFamily: FontPreset;
  displayScale: number; // 0.9 - 1.15
  smoothMotion: boolean;
  miniPlayerMaterial: MiniPlayerMaterial;
  chorusMarks: boolean;
  audioQuality: AudioQualityTier;
  crossfadeSec: number; // 0 - 12
  gapless: boolean;
  autoplay: boolean;
  smartShuffle: boolean;
  restoreQueue: boolean;
  queueUnique: boolean;
  queueLocked: boolean;
  sleepFadeOut: boolean;
  hideExplicit: boolean;
  contentCountry: string;
  saveHistory: boolean;
  saveSearches: boolean;
  lyricsFontSize: number; // 16 - 30
  lyricsLineGap: number; // 12 - 28
  lyricsFollowSung: boolean;
  lyricsSoftOthers: boolean;
  lyricsDotsInPauses: boolean;
  romanizeMode: RomanizeMode;
  translationEnabled: boolean;
  translationProvider: TranslationProvider;
  translationTargetLang: string;
  translationApiKey: string;
  translationModel: string;
  translationEndpoint: string;
  tanyaInSearch: boolean;
  localFolders: string[];
  autoCheckUpdates?: boolean;
  profileName?: string;
  profileAvatar?: string;
  userEqPresets?: EqUserPreset[];
  eq: EqConfig;
}

export interface TanyaAction {
  type:
    | 'play_query'
    | 'control'
    | 'set_volume'
    | 'navigate'
    | 'open_setting'
    | 'apply_setting'
    | 'open_lyrics'
    | 'open_chords'
    | 'sync_lyrics'
    | 'create_playlist'
    | 'make_mood_mix'
    | 'save_current'
    | 'download_current'
    | 'start_radio'
    | 'jump_to_reff'
    | 'set_sleep_timer'
    | 'now_playing_info'
    | 'create_routine'
    | 'block_current'
    | 'troubleshoot'
    | 'none';
  payload?: Record<string, unknown>;
}

export interface TanyaFeatureMatch {
  id: string;
  titleId: string;
  titleEn: string;
  pathId: string;
  pathEn: string;
  page: string | null;
  part: string | null;
}

export interface TanyaProblemMatch {
  id: string;
  titleId: string;
  titleEn: string;
  checksId: string[];
  checksEn: string[];
  howId: string;
  howEn: string;
}

export interface TanyaResult {
  query: string;
  intent: string;
  confidence: number;
  topIntents: { intent: string; prob: number }[];
  replyId: string;
  replyEn: string;
  action: TanyaAction;
  featureMatches: TanyaFeatureMatch[];
  problemMatch: TanyaProblemMatch | null;
  inferenceMs: number;
}

export interface PlayHistoryItem {
  eventId: number;
  song: Song;
  startedAt: number;
  playedMs: number;
}

export interface StatsSnapshot {
  totalPlays: number;
  totalPlayedMs: number;
  uniqueSongs: number;
  uniqueArtists: number;
  likedCount: number;
  playlistCount: number;
  localCount: number;
  currentStreakDays: number;
  longestStreakDays: number;
  topSongs: { song: Song; plays: number; playedMs: number }[];
  topArtists: { artist: string; plays: number; playedMs: number; thumbnailUrl: string | null }[];
  hourlyPlays: number[]; // 24 hours
  dailyPlays: { day: string; plays: number; minutes: number }[]; // last 14 days
  recentHistory: PlayHistoryItem[];
}

export interface LicenseComponent {
  id: string;
  name: string;
  group: string;
  licence: string;
  detail: string;
}

export interface ImportResult {
  ok: boolean;
  playlist?: Playlist;
  importedCount: number;
  sourceLabel: string;
  error?: string;
}

export interface YtAccountInfo {
  signedIn: boolean;
  name: string | null;
  handle: string | null;
  photoUrl: string | null;
  authMode?: 'chrome_oauth' | 'yt_session' | null;
  oauthConfigured?: boolean;
}

export interface ChromeSignInResult {
  ok: boolean;
  account: YtAccountInfo;
  needsClientId?: boolean;
  error?: string;
}

export interface PublishConfig {
  googleOAuthClientId: string;
  googleOAuthClientSecret: string;
  githubOwner: string;
  githubRepo: string;
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'dev-mode';
  currentVersion: string;
  latestVersion: string | null;
  releaseNotes: string | null;
  progressPct: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
  error: string | null;
  checkedAt: number | null;
  isPackaged: boolean;
  repoConfigured: boolean;
}

export interface YtSyncResult {
  ok: boolean;
  likedAdded: number;
  playlistsAdded: number;
  error?: string;
}

export interface DownloadItem {
  songId: string;
  song?: Song;
  state: 'downloading' | 'done' | 'error';
  bytes: number;
  totalBytes: number;
  filePath: string | null;
  mimeType: string | null;
  error: string | null;
  createdAt: number;
  doneAt: number | null;
}

export interface LiveChatMessage {
  id: string;
  sender: string;
  text: string;
  at: number;
}

export interface LiveRoomState {
  role: 'idle' | 'host' | 'guest';
  roomCode: string;
  joinUrl: string;
  hostName: string;
  members: string[];
  currentSong: Song | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAt: number;
  messages: LiveChatMessage[];
}

export interface NewReleaseItem {
  id: string;
  browseId: string;
  title: string;
  artist: string;
  year: string;
  thumbnailUrl: string | null;
  fromLibraryArtist: boolean;
}

export interface RoutineRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: 'time' | 'on_open';
  timeHHMM: string; // e.g. "07:00"
  action: 'play_playlist' | 'play_liked' | 'play_query';
  targetId: string; // playlistId or query string
  volumePct: number;
  lastRunDay?: string;
}

export interface TebakScoreEntry {
  id: string;
  score: number;
  totalRounds: number;
  bestStreak: number;
  avgSec: number;
  playedAt: number;
}

export interface ChordSegment {
  startMs: number;
  endMs: number;
  chord: string;
  confidence: number;
}

export interface ChordAnalysisResult {
  songId: string;
  keyLabel: string;
  bpm: number;
  segments: ChordSegment[];
  chorusRatios: number[];
  analyzedAt: number;
}

export interface ChordSheet {
  songId: string;
  keyLabel: string;
  capo: number;
  transpose: number;
  content: string;
  updatedAt: number;
}

export interface IslandPayload {
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  isPlaying: boolean;
  progress: number; // 0..1
  accentHex: string;
}

export interface AuvaBridge {
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  isMaximized: () => Promise<boolean>;
  onMaximizeChange: (cb: (maximized: boolean) => void) => () => void;

  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;

  getHomeFeed: (country?: string, lang?: string) => Promise<HomeFeed>;
  getMoodCollection: (
    browseId: string,
    params?: string
  ) => Promise<{ title: string; subtitle: string; thumbnailUrl: string | null; songs: Song[]; playlists: ShelfItem[] }>;
  buildMoodMix: (mood: MoodMixPreset, artistHint?: string) => Promise<{ title: string; songs: Song[] }>;
  searchMusic: (query: string) => Promise<SearchResult>;
  getSearchSuggestions: (query: string) => Promise<string[]>;
  getRadioTracks: (songId: string) => Promise<Song[]>;
  getSmartRadio: (opts: {
    seedSong: Song;
    continuation?: string | null;
    excludeIds?: string[];
  }) => Promise<RadioBatchResult>;
  getCollectionTracks: (browseId: string) => Promise<{ title: string; subtitle: string; thumbnailUrl: string | null; songs: Song[] }>;
  resolveStream: (songId: string, quality: AudioQualityTier) => Promise<StreamInfo>;

  // MoodBook & Smart Shuffle & Blocked tracks
  saveSongMood: (mood: SongMood, artistNames?: string) => Promise<void>;
  getSongMood: (songId: string) => Promise<SongMood | null>;
  getSmartShuffleOrder: (songs: Song[], currentIndex: number) => Promise<Song[]>;
  toggleBlockSong: (songId: string) => Promise<{ blocked: boolean }>;
  getBlockedSongIds: () => Promise<string[]>;
  getQueueState: () => Promise<PersistedQueueState | null>;
  saveQueueState: (state: PersistedQueueState) => Promise<void>;

  // Multi-provider Lyrics with provider pick & cached translation
  getLyrics: (song: Song, preferredSource?: string | null) => Promise<LyricsRecord | null>;
  saveLyricsShift: (songId: string, shiftMs: number) => Promise<void>;
  translateLyrics: (
    lines: string[],
    opts: {
      provider: TranslationProvider;
      targetLang: string;
      apiKey?: string;
      model?: string;
      endpoint?: string;
      songId?: string;
    }
  ) => Promise<{ ok: boolean; lines: string[]; error?: string }>;
  romanizeLines: (lines: string[]) => Promise<string[]>;

  askTanya: (query: string, lang: LanguageCode) => Promise<TanyaResult>;
  getCatalogFeatures: (query?: string) => Promise<TanyaFeatureMatch[]>;

  getLibraryOverview: () => Promise<{
    liked: Song[];
    playlists: Playlist[];
    local: Song[];
    allSongs: Song[];
    recentSearches: string[];
  }>;
  toggleLikeSong: (song: Song) => Promise<{ liked: boolean; likedAt: number | null }>;
  upsertSong: (song: Song) => Promise<void>;
  createPlaylist: (title: string, songs?: Song[]) => Promise<Playlist>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, title: string) => Promise<void>;
  togglePinPlaylist: (playlistId: string) => Promise<boolean>;
  getPlaylistSongs: (playlistId: string) => Promise<Song[]>;
  addSongToPlaylist: (playlistId: string, song: Song) => Promise<void>;
  removeSongFromPlaylist: (playlistId: string, songId: string) => Promise<void>;

  pickLocalFolder: () => Promise<{ canceled: boolean; addedCount: number; folder?: string }>;
  scanLocalFolders: () => Promise<{ totalFiles: number; addedCount: number }>;
  removeLocalFolder: (folder: string) => Promise<void>;

  recordPlayEvent: (song: Song, playedMs: number) => Promise<void>;
  getStats: () => Promise<StatsSnapshot>;
  clearHistory: () => Promise<void>;
  clearSearchHistory: () => Promise<void>;

  importFromLink: (url: string) => Promise<ImportResult>;
  exportBackup: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  restoreBackup: () => Promise<{ ok: boolean; restoredSongs?: number; restoredPlaylists?: number; error?: string }>;
  importAutoEqFile: () => Promise<{ ok: boolean; name?: string; preampDb?: number; bands?: number[]; error?: string }>;

  getLicenses: () => Promise<LicenseComponent[]>;
  openExternal: (url: string) => Promise<void>;

  getYtAccount: () => Promise<YtAccountInfo>;
  signInChromeOAuth: () => Promise<ChromeSignInResult>;
  signInGoogle: () => Promise<YtAccountInfo>;
  signOutGoogle: () => Promise<YtAccountInfo>;
  onYtAccountChanged: (cb: (info: YtAccountInfo) => void) => () => void;
  syncYtLibrary: () => Promise<YtSyncResult>;
  getPublishConfig: () => Promise<PublishConfig>;
  savePublishConfig: (cfg: Partial<PublishConfig>) => Promise<PublishConfig>;

  // Auto-Updater (electron-updater delta updates)
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: () => Promise<UpdateState>;
  downloadUpdate: () => Promise<UpdateState>;
  installUpdateNow: () => Promise<void>;
  onUpdateStateChanged: (cb: (state: UpdateState) => void) => () => void;

  prefetchTrack: (songId: string) => Promise<void>;
  onStreamUpgraded: (cb: (songId: string) => void) => () => void;

  // Offline Downloads
  listDownloads: () => Promise<DownloadItem[]>;
  downloadSong: (song: Song) => Promise<DownloadItem>;
  deleteDownload: (songId: string) => Promise<void>;
  deleteAllDownloads: () => Promise<void>;
  onDownloadProgress: (cb: (item: DownloadItem) => void) => () => void;

  // Live Room (Dengar Bersama LAN)
  getLiveState: () => Promise<LiveRoomState>;
  hostLiveRoom: (hostName: string, currentSong: Song | null, isPlaying: boolean, positionSec: number) => Promise<LiveRoomState>;
  joinLiveRoom: (joinUrl: string, guestName: string) => Promise<{ ok: boolean; state?: LiveRoomState; error?: string }>;
  leaveLiveRoom: () => Promise<LiveRoomState>;
  updateLivePlayback: (song: Song | null, isPlaying: boolean, positionSec: number) => Promise<void>;
  sendLiveChat: (text: string) => Promise<void>;
  onLiveStateChanged: (cb: (state: LiveRoomState) => void) => () => void;

  // New Releases (Kabar Rilis)
  getNewReleases: () => Promise<NewReleaseItem[]>;

  // Routines, Tebak Lagu scores & Chords (real audio chord analysis + editable sheet)
  getRoutines: () => Promise<RoutineRule[]>;
  saveRoutines: (rules: RoutineRule[]) => Promise<RoutineRule[]>;
  getTebakScores: () => Promise<TebakScoreEntry[]>;
  saveTebakScore: (entry: Omit<TebakScoreEntry, 'id' | 'playedAt'>) => Promise<TebakScoreEntry[]>;
  getChordSheet: (songId: string) => Promise<ChordSheet | null>;
  saveChordSheet: (sheet: ChordSheet) => Promise<void>;
  getChordAnalysis: (songId: string) => Promise<ChordAnalysisResult | null>;
  saveChordAnalysis: (analysis: ChordAnalysisResult) => Promise<void>;

  // Desktop Island floating mini-window
  toggleDesktopIsland: () => Promise<boolean>;
  isDesktopIslandOpen: () => Promise<boolean>;
  updateDesktopIsland: (payload: IslandPayload) => Promise<void>;
  onIslandCommand: (cb: (cmd: 'toggle' | 'next' | 'prev' | 'focus') => void) => () => void;

  // Creative Exports (PNG / WebM / MP4)
  saveExportFile: (opts: {
    defaultName: string;
    dataBase64: string;
    kind: 'png' | 'webm' | 'mp4';
  }) => Promise<{ ok: boolean; path?: string; error?: string }>;
}
