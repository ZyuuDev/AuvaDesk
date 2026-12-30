import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getCopy } from '@shared/i18n';
import type {
  AppSettings,
  AuvaBridge,
  ChordAnalysisResult,
  DownloadItem,
  HomeFeed,
  LiveRoomState,
  LyricLine,
  LyricsRecord,
  MoodMixPreset,
  NavTab,
  Playlist,
  RepeatMode,
  RightPanelMode,
  RoutineRule,
  ShelfItem,
  Song,
  SongMood,
  StatsSnapshot,
  StreamInfo,
  TanyaResult,
  UpdateState,
  YtAccountInfo,
} from '@shared/types';
import { analyzeAudioChordsAndStructure, LiveMoodAccumulator } from '../audio/audioAnalyzer';
import { audioDsp } from '../audio/dspEngine';
import { extractCoverPalette } from '../utils/coverPalette';

function detectChorusRatiosClient(synced: LyricLine[], durationSec: number): number[] {
  if (!synced || synced.length < 8) return [];
  const lastMs = synced[synced.length - 1]?.timeMs ?? 0;
  const totalMs = durationSec > 30 ? durationSec * 1000 : Math.max(lastMs + 8000, 1);
  if (totalMs < 45000) return [];
  const norm = synced.map((l) =>
    l.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  const blockMap = new Map<string, number[]>();
  for (let i = 0; i < norm.length - 1; i++) {
    const a = norm[i];
    const b = norm[i + 1];
    if (a.length < 6 || b.length < 6) continue;
    const key = `${a} || ${b}`;
    const list = blockMap.get(key) ?? [];
    const ms = synced[i].timeMs;
    if (list.length === 0 || ms - list[list.length - 1] >= 18000) {
      list.push(ms);
      blockMap.set(key, list);
    }
  }
  let bestTimes: number[] = [];
  let bestScore = 0;
  for (const [key, times] of blockMap.entries()) {
    if (times.length < 2) continue;
    const valid = times.filter((t) => t / totalMs >= 0.12 && t / totalMs <= 0.92);
    if (valid.length < 2) continue;
    const score = valid.length * 10 + Math.min(20, key.length / 4);
    if (score > bestScore) {
      bestScore = score;
      bestTimes = valid;
    }
  }
  const ratios: number[] = [];
  for (const ms of bestTimes.sort((a, b) => a - b)) {
    const r = Math.max(0.08, Math.min(0.94, ms / totalMs));
    if (ratios.every((prev) => Math.abs(prev - r) >= 0.1)) {
      ratios.push(Number(r.toFixed(4)));
    }
  }
  return ratios.slice(0, 4);
}

declare global {
  interface Window {
    auva: AuvaBridge;
  }
}

export type StageOverlay = 'none' | 'expanded' | 'stage' | 'ambient' | 'night' | 'screensaver' | 'recap';

export interface DetailArtistTarget {
  name: string;
  id?: string | null;
  thumbnailUrl?: string | null;
}

export interface DetailAlbumTarget {
  title: string;
  artist: string;
  id?: string | null;
  thumbnailUrl?: string | null;
  songs?: Song[];
}

export interface SongContextMenuState {
  song: Song;
  x: number;
  y: number;
}

export interface LyricCardModalState {
  song: Song;
  lines?: string[];
}

export interface CollectionGridTarget {
  title: string;
  songs?: Song[];
  items?: ShelfItem[];
}

export interface ExternalPreviewTrack {
  title: string;
  artist: string;
  matched: Song | null;
}

export interface ExternalPreviewTarget {
  title: string;
  sourceLabel: string;
  thumbnailUrl?: string | null;
  tracks: ExternalPreviewTrack[];
}

interface AppContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  copy: ReturnType<typeof getCopy>;

  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  prevTab: NavTab;
  goBack: () => void;
  selectedPlaylistId: string | null;
  setSelectedPlaylistId: (id: string | null) => void;
  openPlaylist: (id: string) => void;
  activeArtist: DetailArtistTarget | null;
  openArtist: (target: DetailArtistTarget) => void;
  activeAlbum: DetailAlbumTarget | null;
  openAlbum: (target: DetailAlbumTarget) => void;
  collectionGridTarget: CollectionGridTarget | null;
  openCollectionGrid: (target: CollectionGridTarget) => void;
  externalPreviewTarget: ExternalPreviewTarget | null;
  openExternalPreview: (target: ExternalPreviewTarget) => void;
  songContextMenu: SongContextMenuState | null;
  openSongMenu: (song: Song, e: React.MouseEvent) => void;
  closeSongMenu: () => void;
  sleepModalOpen: boolean;
  setSleepModalOpen: (open: boolean) => void;
  lyricCardModal: LyricCardModalState | null;
  setLyricCardModal: (m: LyricCardModalState | null) => void;
  studioInitialTab: 'single' | 'dual' | 'video';
  openStudioTab: (tab: 'single' | 'dual' | 'video') => void;
  rightPanel: RightPanelMode;
  setRightPanel: (mode: RightPanelMode) => void;
  overlay: StageOverlay;
  setOverlay: (ov: StageOverlay) => void;
  settingsSection: string;
  setSettingsSection: (sec: string) => void;

  // Library & Data
  homeFeed: HomeFeed | null;
  homeLoading: boolean;
  refreshHome: () => Promise<void>;
  likedSongs: Song[];
  likedSet: Set<string>;
  blockedSet: Set<string>;
  playlists: Playlist[];
  localSongs: Song[];
  allSongs: Song[];
  recentSearches: string[];
  refreshLibrary: () => Promise<void>;
  stats: StatsSnapshot | null;
  refreshStats: () => Promise<void>;

  // Player
  currentSong: Song | null;
  currentSongMood: SongMood | null;
  streamInfo: StreamInfo | null;
  chorusMarks: number[];
  isPlaying: boolean;
  isLoadingStream: boolean;
  streamError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  queue: Song[];
  queueIndex: number;
  radioLoading: boolean;
  sleepRemainingSec: number | null;
  sleepEndOfTrack: boolean;

  playSong: (song: Song, newQueue?: Song[]) => Promise<void>;
  playSongWithRadio: (song: Song) => Promise<void>;
  playMoodMix: (mood: MoodMixPreset, artistHint?: string, saveAsPlaylist?: boolean, customTitle?: string) => Promise<void>;
  togglePlay: () => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  seekTo: (sec: number) => void;
  jumpToReff: () => void;
  setVolumePct: (pct: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (song: Song) => void;
  playNextInQueue: (song: Song) => void;
  moveQueueItem: (fromIdx: number, toIdx: number) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  startRadioFor: (song: Song) => Promise<void>;
  toggleLike: (song: Song) => Promise<void>;
  toggleBlockSong: (song: Song) => Promise<void>;
  setSleepTimerMinutes: (minutes: number | 'end' | null) => void;
  retryStream: () => Promise<void>;

  // Real Audio Chord Analysis
  chordAnalysis: ChordAnalysisResult | null;
  analyzingChords: boolean;
  runChordAnalysis: (force?: boolean) => Promise<ChordAnalysisResult | null>;

  // Lyrics
  lyrics: LyricsRecord | null;
  lyricsLoading: boolean;
  romanizedLines: string[];
  translatedLines: string[];
  translating: boolean;
  refreshLyrics: (song?: Song | null, preferredSource?: string | null) => Promise<void>;
  adjustLyricsShift: (deltaMs: number) => Promise<void>;
  runLyricsTranslation: () => Promise<void>;

  // Playlist picker modal
  playlistPickerSong: Song | null;
  setPlaylistPickerSong: (song: Song | null) => void;

  // Tanya Auva
  lastTanya: TanyaResult | null;
  askAndRunTanya: (query: string) => Promise<TanyaResult>;
  pendingSearchQuery: string;
  setPendingSearchQuery: (q: string) => void;

  // Toast feedback
  toast: string | null;
  showToast: (msg: string) => void;

  // Google / YT Music Account
  ytAccount: YtAccountInfo;
  signInChromeOAuth: () => Promise<void>;
  signingInChrome: boolean;
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncYtLibrary: () => Promise<void>;
  syncingYt: boolean;

  // Auto-Updater (delta updates without re-downloading .exe)
  updateState: UpdateState;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installUpdateNow: () => Promise<void>;

  // Offline Downloads
  downloads: DownloadItem[];
  downloadedSet: Set<string>;
  downloadSong: (song: Song) => Promise<void>;
  deleteDownload: (songId: string) => Promise<void>;
  refreshDownloads: () => Promise<void>;

  // Live Room (Dengar Bersama)
  liveState: LiveRoomState;
  setLiveState: React.Dispatch<React.SetStateAction<LiveRoomState>>;

  // Desktop Island & Floating Mini Player
  islandOpen: boolean;
  toggleDesktopIsland: () => Promise<void>;
  miniPlayerOpen: boolean;
  toggleMiniPlayer: () => Promise<void>;

  // Audio Output Device Picker & Sleep Timer Extensions
  audioOutputs: Array<{ deviceId: string; label: string }>;
  refreshAudioOutputs: () => Promise<void>;
  selectAudioOutput: (deviceId: string) => Promise<void>;
  extendSleepTimer: (extraMin: number) => void;
  setLyricsDirect: (rec: LyricsRecord) => void;

  // Routines
  routines: RoutineRule[];
  saveRoutines: (rules: RoutineRule[]) => Promise<void>;
}

const DEFAULT_CLIENT_SETTINGS: AppSettings = {
  language: 'id',
  themeMode: 'dark',
  accentPreset: 'senja',
  followCoverColor: true,
  coverGlow: true,
  fontFamily: 'Plus Jakarta Sans',
  displayScale: 1.0,
  smoothMotion: true,
  miniPlayerMaterial: 'frosted',
  chorusMarks: true,
  audioQuality: 'clear',
  crossfadeSec: 0,
  gapless: true,
  autoplay: true,
  smartShuffle: true,
  restoreQueue: true,
  queueUnique: true,
  queueLocked: false,
  sleepFadeOut: true,
  hideExplicit: false,
  contentCountry: 'ID',
  saveHistory: true,
  saveSearches: true,
  lyricsFontSize: 21,
  lyricsLineGap: 18,
  lyricsFollowSung: true,
  lyricsSoftOthers: true,
  lyricsDotsInPauses: true,
  romanizeMode: 'under',
  translationEnabled: false,
  translationProvider: 'free',
  translationTargetLang: 'id',
  translationApiKey: '',
  translationModel: 'gpt-4o-mini',
  translationEndpoint: '',
  tanyaInSearch: true,
  localFolders: [],
  autoCheckUpdates: true,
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
  },
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [activeTab, setActiveTabRaw] = useState<NavTab>('home');
  const [prevTab, setPrevTab] = useState<NavTab>('home');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [activeArtist, setActiveArtist] = useState<DetailArtistTarget | null>(null);
  const [activeAlbum, setActiveAlbum] = useState<DetailAlbumTarget | null>(null);
  const [collectionGridTarget, setCollectionGridTarget] = useState<CollectionGridTarget | null>(null);
  const [externalPreviewTarget, setExternalPreviewTarget] = useState<ExternalPreviewTarget | null>(null);
  const [songContextMenu, setSongContextMenu] = useState<SongContextMenuState | null>(null);
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [lyricCardModal, setLyricCardModal] = useState<LyricCardModalState | null>(null);
  const [studioInitialTab, setStudioInitialTab] = useState<'single' | 'dual' | 'video'>('single');
  const [rightPanel, setRightPanel] = useState<RightPanelMode>('closed');
  const [overlay, setOverlay] = useState<StageOverlay>('none');
  const [settingsSection, setSettingsSection] = useState<string>('look');

  const setActiveTab = useCallback((next: NavTab) => {
    setActiveTabRaw((cur) => {
      if (cur !== next) setPrevTab(cur);
      return next;
    });
  }, []);

  const goBack = useCallback(() => {
    setActiveTabRaw((cur) => {
      if (cur === 'library' && selectedPlaylistId) {
        setSelectedPlaylistId(null);
        return 'library';
      }
      if (['stats', 'streak', 'recap', 'guess', 'account'].includes(cur)) return 'you';
      if (['downloads', 'local', 'history', 'import', 'cache'].includes(cur)) return 'library';
      if (['shelves', 'releases', 'charts', 'collection_grid'].includes(cur)) return prevTab === cur ? 'home' : prevTab;
      if (cur === 'external_preview') return 'import';
      if (cur === 'performance' || cur === 'eq') return prevTab === cur ? 'settings' : prevTab;
      if (cur === 'artist' || cur === 'album') return prevTab === cur ? 'home' : prevTab;
      return prevTab === cur ? 'home' : prevTab;
    });
  }, [prevTab, selectedPlaylistId]);

  const openPlaylist = useCallback((id: string) => {
    setSelectedPlaylistId(id);
    setActiveTab('library');
  }, [setActiveTab]);

  const openArtist = useCallback((target: DetailArtistTarget) => {
    setActiveArtist(target);
    setActiveTab('artist');
  }, [setActiveTab]);

  const openAlbum = useCallback((target: DetailAlbumTarget) => {
    setActiveAlbum(target);
    setActiveTab('album');
  }, [setActiveTab]);

  const openCollectionGrid = useCallback((target: CollectionGridTarget) => {
    setCollectionGridTarget(target);
    setActiveTab('collection_grid');
  }, [setActiveTab]);

  const openExternalPreview = useCallback((target: ExternalPreviewTarget) => {
    setExternalPreviewTarget(target);
    setActiveTab('external_preview');
  }, [setActiveTab]);

  const openSongMenu = useCallback((song: Song, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 248, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - 360, Math.max(12, e.clientY));
    setSongContextMenu({ song, x, y });
  }, []);

  const closeSongMenu = useCallback(() => setSongContextMenu(null), []);

  const openStudioTab = useCallback((tab: 'single' | 'dual' | 'video') => {
    setStudioInitialTab(tab);
    setActiveTab('studio');
  }, [setActiveTab]);

  const [homeFeed, setHomeFeed] = useState<HomeFeed | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [likedSongs, setLikedSongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [localSongs, setLocalSongs] = useState<Song[]>([]);
  const [allSongs, setAllSongs] = useState<Song[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [stats, setStats] = useState<StatsSnapshot | null>(null);

  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [currentSongMood, setCurrentSongMood] = useState<SongMood | null>(null);
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null);
  const [chorusMarks, setChorusMarks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [queue, setQueue] = useState<Song[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [radioLoading, setRadioLoading] = useState(false);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [chordAnalysis, setChordAnalysis] = useState<ChordAnalysisResult | null>(null);
  const [analyzingChords, setAnalyzingChords] = useState(false);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);

  const [lyrics, setLyrics] = useState<LyricsRecord | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [romanizedLines, setRomanizedLines] = useState<string[]>([]);
  const [translatedLines, setTranslatedLines] = useState<string[]>([]);
  const [translating, setTranslating] = useState(false);

  const [playlistPickerSong, setPlaylistPickerSong] = useState<Song | null>(null);
  const [lastTanya, setLastTanya] = useState<TanyaResult | null>(null);
  const [pendingSearchQuery, setPendingSearchQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [ytAccount, setYtAccount] = useState<YtAccountInfo>({
    signedIn: false,
    name: null,
    handle: null,
    photoUrl: null,
    authMode: null,
    oauthConfigured: false,
  });
  const [signingInChrome, setSigningInChrome] = useState(false);
  const [syncingYt, setSyncingYt] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
    currentVersion: '2.2.0',
    latestVersion: null,
    releaseNotes: null,
    progressPct: 0,
    bytesPerSecond: 0,
    transferred: 0,
    total: 0,
    error: null,
    checkedAt: null,
    isPackaged: false,
    repoConfigured: false,
  });
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [liveState, setLiveState] = useState<LiveRoomState>({
    role: 'idle',
    roomCode: '',
    joinUrl: '',
    hostName: '',
    members: [],
    currentSong: null,
    isPlaying: false,
    positionSec: 0,
    updatedAt: 0,
    messages: [],
  });
  const [islandOpen, setIslandOpen] = useState(false);
  const [miniPlayerOpen, setMiniPlayerOpen] = useState(false);
  const [islandNotice, setIslandNotice] = useState<string | null>(null);
  const [audioOutputs, setAudioOutputs] = useState<Array<{ deviceId: string; label: string }>>([]);
  const prevOutputCountRef = useRef<number | null>(null);
  const [routines, setRoutines] = useState<RoutineRule[]>([]);
  const prefetchedIdRef = useRef<string | null>(null);
  const lastGuestSyncRef = useRef<number>(0);
  const radioSeedRef = useRef<Song | null>(null);
  const radioContinuationRef = useRef<string | null>(null);
  const radioRelatedBrowseRef = useRef<string | null>(null);
  const radioRequestTokenRef = useRef(0);
  const playRequestTokenRef = useRef(0);
  const lyricsRequestTokenRef = useRef(0);
  const moodAccRef = useRef(new LiveMoodAccumulator());
  const streamInfoRef = useRef<StreamInfo | null>(null);
  streamInfoRef.current = streamInfo;
  const chorusMarksRef = useRef<number[]>([]);
  chorusMarksRef.current = chorusMarks;
  const durationRef = useRef<number>(0);
  durationRef.current = duration;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bootstrappedRef = useRef(false);
  const playedMsAccRef = useRef(0);
  const lastTickRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const currentSongRef = useRef(currentSong);
  currentSongRef.current = currentSong;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const sleepEndRef = useRef(sleepEndOfTrack);
  sleepEndRef.current = sleepEndOfTrack;

  const copy = getCopy(settings.language);
  const likedSet = new Set(likedSongs.map((s) => s.id));
  const blockedSet = new Set(blockedIds);
  const downloadedSet = new Set(downloads.filter((d) => d.state === 'done').map((d) => d.songId));

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshDownloads = useCallback(async () => {
    if (!window.auva) return;
    const list = await window.auva.listDownloads();
    setDownloads(list);
  }, []);

  const downloadSong = useCallback(
    async (song: Song) => {
      if (!window.auva) return;
      showToast(settingsRef.current.language === 'id' ? `Mengunduh offline: ${song.title}...` : `Downloading offline: ${song.title}...`);
      const item = await window.auva.downloadSong(song);
      await refreshDownloads();
      if (item.state === 'done') {
        showToast(settingsRef.current.language === 'id' ? `Tersimpan offline: ${song.title}` : `Saved offline: ${song.title}`);
      } else if (item.error) {
        showToast(item.error);
      }
    },
    [refreshDownloads, showToast]
  );

  const deleteDownload = useCallback(
    async (songId: string) => {
      await window.auva?.deleteDownload(songId);
      await refreshDownloads();
    },
    [refreshDownloads]
  );

  const refreshLibrary = useCallback(async () => {
    if (!window.auva) return;
    const ov = await window.auva.getLibraryOverview();
    setLikedSongs(ov.liked);
    setPlaylists(ov.playlists);
    setLocalSongs(ov.local);
    setAllSongs(ov.allSongs);
    setRecentSearches(ov.recentSearches);
  }, []);

  const refreshStats = useCallback(async () => {
    if (!window.auva) return;
    const st = await window.auva.getStats();
    setStats(st);
  }, []);

  const refreshHome = useCallback(async () => {
    if (!window.auva) return;
    setHomeLoading(true);
    try {
      const feed = await window.auva.getHomeFeed(settingsRef.current.contentCountry || 'ID', settingsRef.current.language);
      setHomeFeed(feed);
    } finally {
      setHomeLoading(false);
    }
  }, []);

  const signInChromeOAuth = useCallback(async () => {
    if (!window.auva) return;
    setSigningInChrome(true);
    try {
      const res = await window.auva.signInChromeOAuth();
      setYtAccount(res.account);
      if (res.ok && res.account.signedIn) {
        showToast(
          settingsRef.current.language === 'id'
            ? `Masuk lewat Chrome sebagai ${res.account.name || 'Akun Google'}`
            : `Signed in via Chrome as ${res.account.name || 'Google Account'}`
        );
        refreshHome();
      } else if (res.needsClientId) {
        setSettingsSection('account');
        setActiveTab('settings');
        showToast(
          settingsRef.current.language === 'id'
            ? 'Isi Google OAuth Client ID di Pengaturan > Akun (atau pakai Jendela YT Music).'
            : 'Configure Google OAuth Client ID in Settings > Account (or use YT Music window).'
        );
      } else if (res.error) {
        showToast(res.error);
      }
    } finally {
      setSigningInChrome(false);
    }
  }, [refreshHome, showToast]);

  const checkForUpdates = useCallback(async () => {
    if (!window.auva) return;
    const st = await window.auva.checkForUpdates();
    setUpdateState(st);
    if (st.status === 'not-available') {
      showToast(
        settingsRef.current.language === 'id'
          ? `AuvaDesk v${st.currentVersion} sudah versi terbaru.`
          : `AuvaDesk v${st.currentVersion} is already up to date.`
      );
    } else if (st.status === 'dev-mode') {
      showToast(
        settingsRef.current.language === 'id'
          ? 'Auto-update aktif otomatis pada installer hasil npm run dist.'
          : 'Auto-update runs automatically in packaged npm run dist builds.'
      );
    } else if (st.status === 'error' && st.error) {
      showToast(st.error);
    }
  }, [showToast]);

  const downloadUpdate = useCallback(async () => {
    if (!window.auva) return;
    const st = await window.auva.downloadUpdate();
    setUpdateState(st);
  }, []);

  const installUpdateNow = useCallback(async () => {
    if (!window.auva) return;
    await window.auva.installUpdateNow();
  }, []);

  const signInGoogle = useCallback(async () => {
    if (!window.auva) return;
    const info = await window.auva.signInGoogle();
    setYtAccount(info);
    if (info.signedIn) {
      showToast(
        settingsRef.current.language === 'id'
          ? `Masuk sebagai ${info.name || 'YouTube Music'}`
          : `Signed in as ${info.name || 'YouTube Music'}`
      );
      refreshHome();
    }
  }, [refreshHome, showToast]);

  const signOutGoogle = useCallback(async () => {
    if (!window.auva) return;
    const info = await window.auva.signOutGoogle();
    setYtAccount(info);
    showToast(settingsRef.current.language === 'id' ? 'Keluar dari akun YouTube Music.' : 'Signed out of YouTube Music.');
    refreshHome();
  }, [refreshHome, showToast]);

  const syncYtLibrary = useCallback(async () => {
    if (!window.auva) return;
    setSyncingYt(true);
    try {
      const res = await window.auva.syncYtLibrary();
      if (res.ok) {
        await refreshLibrary();
        showToast(
          settingsRef.current.language === 'id'
            ? `Sinkron selesai: ${res.likedAdded} lagu disukai & ${res.playlistsAdded} playlist baru.`
            : `Synced ${res.likedAdded} liked songs & ${res.playlistsAdded} new playlists.`
        );
      } else {
        showToast(res.error || 'Gagal menyinkronkan pustaka.');
      }
    } finally {
      setSyncingYt(false);
    }
  }, [refreshLibrary, showToast]);

  const toggleDesktopIsland = useCallback(async () => {
    if (!window.auva) return;
    const open = await window.auva.toggleDesktopIsland();
    setIslandOpen(open);
  }, []);

  const toggleMiniPlayer = useCallback(async () => {
    if (!window.auva) return;
    const open = await window.auva.toggleMiniPlayer();
    setMiniPlayerOpen(open);
  }, []);

  const pushIslandNotice = useCallback((msg: string) => {
    setIslandNotice(msg);
    window.setTimeout(() => setIslandNotice((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const refreshAudioOutputs = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devs = await navigator.mediaDevices.enumerateDevices();
      const outs = devs
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || (d.deviceId === 'default' ? 'Ikuti Windows (Default)' : `Perangkat Audio ${idx + 1}`),
        }));
      setAudioOutputs(outs);
    } catch {}
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = window.auva
      ? await window.auva.updateSettings(patch)
      : { ...settingsRef.current, ...patch, eq: patch.eq ? { ...settingsRef.current.eq, ...patch.eq } : settingsRef.current.eq };
    setSettings(next);
    audioDsp.applyEq(next.eq);
  }, []);

  const selectAudioOutput = useCallback(
    async (deviceId: string) => {
      await updateSettings({ audioOutputDeviceId: deviceId });
      const ok = await audioDsp.setOutputDevice(deviceId);
      const label = audioOutputs.find((d) => d.deviceId === deviceId)?.label || 'Perangkat Output';
      if (ok) {
        showToast(settingsRef.current.language === 'id' ? `Output audio: ${label}` : `Audio output: ${label}`);
        pushIslandNotice(`Output: ${label}`);
      }
    },
    [audioOutputs, pushIslandNotice, showToast, updateSettings]
  );

  const extendSleepTimer = useCallback((extraMin: number) => {
    setSleepRemainingSec((prev) => (prev ?? 0) + extraMin * 60);
    setSleepEndOfTrack(false);
    showToast(settingsRef.current.language === 'id' ? `Timer tidur +${extraMin} menit.` : `Sleep timer +${extraMin} min.`);
  }, [showToast]);

  const setLyricsDirect = useCallback(async (rec: LyricsRecord) => {
    setLyrics(rec);
    setTranslatedLines([]);
    const rawLines = rec.synced.length > 0 ? rec.synced.map((l) => l.text) : (rec.plain ?? '').split('\n');
    if (window.auva && rawLines.length > 0) {
      const rom = await window.auva.romanizeLinesWithScripts(rawLines, settingsRef.current.romanizeScripts);
      setRomanizedLines(rom);
    }
  }, []);

  const saveRoutines = useCallback(async (rules: RoutineRule[]) => {
    if (!window.auva) return;
    const saved = await window.auva.saveRoutines(rules);
    setRoutines(saved);
  }, []);

  // Apply theme, accent, Liquid Glass, performance tier, bold text, typography, display scale to :root
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.themeMode;
    root.dataset.accent = settings.accentPreset;
    root.dataset.reducedMotion = settings.smoothMotion && settings.performanceTier !== 'saver' ? 'false' : 'true';
    root.dataset.liquidGlass = settings.liquidGlass !== false && settings.performanceTier !== 'saver' ? 'true' : 'false';
    root.dataset.refraction = settings.glassRefraction !== false && settings.performanceTier !== 'saver' ? 'true' : 'false';
    root.dataset.water = settings.performanceTier === 'saver' ? 'off' : settings.glassWaterMode || (settings.glassWaterRipple === false ? 'off' : 'strong');
    root.dataset.boldText = settings.boldText ? 'true' : 'false';
    root.dataset.perf = settings.performanceTier || 'clear';
    root.dataset.movingCover = settings.movingCover !== false && settings.performanceTier !== 'saver' ? 'true' : 'false';
    root.lang = settings.language;
    root.style.setProperty('--font-sans', `'${settings.fontFamily}', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Plus Jakarta Sans', system-ui, sans-serif`);
    root.style.setProperty('--glass-blur', `${settings.glassBlurPx ?? 26}px`);
    root.style.fontSize = `${Math.round(14 * settings.displayScale)}px`;
    if (settings.accentPreset === 'custom' && settings.customAccentHex && !settings.followCoverColor) {
      const hex = settings.customAccentHex;
      root.style.setProperty('--accent', hex);
      root.style.setProperty('--accent-text', hex);
      root.style.setProperty('--accent-soft', `${hex}26`);
    }
  }, [
    settings.themeMode,
    settings.accentPreset,
    settings.customAccentHex,
    settings.followCoverColor,
    settings.liquidGlass,
    settings.glassRefraction,
    settings.glassWaterMode,
    settings.glassWaterRipple,
    settings.glassBlurPx,
    settings.boldText,
    settings.performanceTier,
    settings.movingCover,
    settings.fontFamily,
    settings.displayScale,
    settings.smoothMotion,
    settings.language,
  ]);

  // Dynamic cover-reactive ambient tint & accent color (matches ref a/je & a/tl cover-tinted glass)
  useEffect(() => {
    const root = document.documentElement;
    if (!settings.followCoverColor || !currentSong?.thumbnailUrl) {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-text');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--glow-rgb');
      root.style.removeProperty('--cover-tint-rgb');
      root.style.removeProperty('--light-tint-rgb');
      return;
    }
    let cancelled = false;
    extractCoverPalette(currentSong.thumbnailUrl).then((pal) => {
      if (cancelled || !pal) return;
      root.style.setProperty('--accent', settings.themeMode === 'light' ? pal.accentLightText : pal.accentHex);
      root.style.setProperty('--accent-text', settings.themeMode === 'light' ? pal.accentLightText : pal.accentDarkText);
      root.style.setProperty('--accent-soft', `rgba(${pal.glowRgb}, ${settings.themeMode === 'light' ? '0.13' : '0.18'})`);
      root.style.setProperty('--glow-rgb', pal.glowRgb);
      root.style.setProperty('--cover-tint-rgb', pal.tintRgb);
      root.style.setProperty('--light-tint-rgb', pal.lightTintRgb);
    });
    return () => {
      cancelled = true;
    };
  }, [currentSong?.thumbnailUrl, settings.followCoverColor, settings.themeMode]);

  // Flush played time to SQLite play_event
  const flushPlayEvent = useCallback(async () => {
    const song = currentSongRef.current;
    const ms = playedMsAccRef.current;
    playedMsAccRef.current = 0;
    lastTickRef.current = null;
    if (song && ms >= 5000 && window.auva) {
      await window.auva.recordPlayEvent(song, ms);
      refreshStats();
    }
  }, [refreshStats]);

  // Fetch lyrics + romanization + cached/auto translation + real chorus detection from synced lyrics
  const refreshLyrics = useCallback(async (song?: Song | null, preferredSource?: string | null) => {
    const reqToken = ++lyricsRequestTokenRef.current;
    const target = song ?? currentSongRef.current;
    if (!target || !window.auva) {
      setLyrics(null);
      setRomanizedLines([]);
      setTranslatedLines([]);
      return;
    }
    setLyricsLoading(true);
    setTranslatedLines([]);
    try {
      const rec = await window.auva.getLyrics(target, preferredSource ?? null);
      if (lyricsRequestTokenRef.current !== reqToken) return;
      setLyrics(rec);
      if (rec) {
        const rawLines = rec.synced.length > 0 ? rec.synced.map((l) => l.text) : (rec.plain ?? '').split('\n');
        const rom = await window.auva.romanizeLinesWithScripts(rawLines, settingsRef.current.romanizeScripts);
        if (lyricsRequestTokenRef.current !== reqToken) return;
        setRomanizedLines(rom);

        // Compute real chorus / reff marks from repeated synced lyrics blocks
        if (rec.synced.length >= 8) {
          const detected = detectChorusRatiosClient(rec.synced, durationRef.current || target.durationSec || 0);
          if (detected.length > 0) {
            setChorusMarks((prev) => (prev.length > 0 ? prev : detected));
          }
        }

        // Apply cached translation or auto-translate when enabled or autoTranslateForeign detects foreign text
        const s = settingsRef.current;
        const sampleText = rawLines.slice(0, 8).join(' ');
        const hasNonLatin = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f\u0400-\u04ff\u0600-\u06ff]/.test(sampleText);
        const looksEnglishForId =
          s.translationTargetLang === 'id' &&
          /\b(the|and|you|that|with|have|this|from|your|love|heart|night|when|know|feel)\b/i.test(sampleText) &&
          !/\b(yang|dan|aku|kamu|tidak|untuk|dengan|dalam|hati|cinta|kita)\b/i.test(sampleText);
        const shouldAutoTranslate =
          s.translationEnabled || (Boolean(s.autoTranslateForeign) && (hasNonLatin || looksEnglishForId));

        if (rec.cachedTranslation && rec.cachedTranslation.length > 0 && rec.translationLang === s.translationTargetLang) {
          setTranslatedLines(rec.cachedTranslation);
        } else if (shouldAutoTranslate && rawLines.length > 0) {
          setTranslating(true);
          window.auva
            .translateLyrics(rawLines, {
              provider: s.translationProvider,
              targetLang: s.translationTargetLang,
              apiKey: s.translationApiKey,
              model: s.translationModel,
              endpoint: s.translationEndpoint,
              songId: target.id,
            })
            .then((tr) => {
              if (tr.ok && lyricsRequestTokenRef.current === reqToken && currentSongRef.current?.id === target.id) {
                setTranslatedLines(tr.lines);
              }
            })
            .catch(() => {})
            .finally(() => {
              if (lyricsRequestTokenRef.current === reqToken) setTranslating(false);
            });
        }
      } else {
        setRomanizedLines([]);
      }
    } finally {
      if (lyricsRequestTokenRef.current === reqToken) setLyricsLoading(false);
    }
  }, []);

  const adjustLyricsShift = useCallback(async (deltaMs: number) => {
    setLyrics((prev) => {
      if (!prev) return prev;
      const nextShift = Math.max(-5000, Math.min(5000, prev.timingShiftMs + deltaMs));
      window.auva?.saveLyricsShift(prev.songId, nextShift);
      return { ...prev, timingShiftMs: nextShift };
    });
  }, []);

  const runLyricsTranslation = useCallback(async () => {
    if (!lyrics || !window.auva) return;
    const rawLines = lyrics.synced.length > 0 ? lyrics.synced.map((l) => l.text) : (lyrics.plain ?? '').split('\n');
    if (rawLines.length === 0) return;
    setTranslating(true);
    try {
      const s = settingsRef.current;
      const res = await window.auva.translateLyrics(rawLines, {
        provider: s.translationProvider,
        targetLang: s.translationTargetLang,
        apiKey: s.translationApiKey,
        model: s.translationModel,
        endpoint: s.translationEndpoint,
        songId: lyrics.songId,
      });
      if (res.ok) {
        setTranslatedLines(res.lines);
      } else {
        showToast(res.error || 'Gagal menerjemahkan lirik.');
      }
    } finally {
      setTranslating(false);
    }
  }, [lyrics, showToast]);

  // Real on-device Audio Chord + Key + BPM + Chorus Analysis
  const runChordAnalysis = useCallback(
    async (force = false): Promise<ChordAnalysisResult | null> => {
      const song = currentSongRef.current;
      const info = streamInfoRef.current;
      if (!song || !window.auva) return null;

      if (!force) {
        const cached = await window.auva.getChordAnalysis(song.id);
        if (cached && cached.segments.length > 0) {
          setChordAnalysis(cached);
          if (cached.chorusRatios.length > 0) setChorusMarks(cached.chorusRatios);
          return cached;
        }
      }

      if (!info?.url) return null;
      setAnalyzingChords(true);
      try {
        const result = await analyzeAudioChordsAndStructure(song.id, info.url);
        if (currentSongRef.current?.id === song.id) {
          setChordAnalysis(result);
          if (result.chorusRatios.length > 0) setChorusMarks(result.chorusRatios);
        }
        await window.auva.saveChordAnalysis(result);
        return result;
      } catch (err) {
        showToast(
          settingsRef.current.language === 'id'
            ? `Analisis chord gagal: ${err instanceof Error ? err.message : 'audio belum siap'}`
            : `Chord analysis failed: ${err instanceof Error ? err.message : 'audio unavailable'}`
        );
        return null;
      } finally {
        setAnalyzingChords(false);
      }
    },
    [showToast]
  );

  const loadAndPlaySong = useCallback(
    async (song: Song, autoStart = true, resumeSec = 0) => {
      const reqToken = ++playRequestTokenRef.current;
      await flushPlayEvent();
      if (playRequestTokenRef.current !== reqToken) return;
      setCurrentSong(song);
      setStreamError(null);
      setIsLoadingStream(true);
      setCurrentTime(resumeSec);
      setDuration(song.durationSec ?? 0);
      setChordAnalysis(null);
      setChorusMarks([]);
      setCurrentSongMood(null);
      moodAccRef.current.reset(song.id, song.title, song.artistNames);
      refreshLyrics(song);
      window.auva?.upsertSong(song);
      window.auva?.getSongMood(song.id).then((m) => {
        if (m && currentSongRef.current?.id === song.id) setCurrentSongMood(m);
      }).catch(() => {});
      window.auva?.getChordAnalysis(song.id).then((ca) => {
        if (ca && currentSongRef.current?.id === song.id) {
          setChordAnalysis(ca);
          if (ca.chorusRatios.length > 0) setChorusMarks(ca.chorusRatios);
        }
      }).catch(() => {});

      try {
        const info = await window.auva.resolveStream(song.id, settingsRef.current.audioQuality);
        if (playRequestTokenRef.current !== reqToken) return;
        if (info.error || !info.url) {
          setStreamError(info.error || 'Stream unavailable');
          setStreamInfo(null);
          setIsPlaying(false);
          return;
        }
        setStreamInfo(info);
        if (info.durationSec) setDuration(info.durationSec);
        if (info.chorusMarks && info.chorusMarks.length > 0) {
          setChorusMarks(info.chorusMarks);
        }

        const audio = audioRef.current;
        if (!audio) return;
        audioDsp.attach(audio);
        await audioDsp.resume();
        if (playRequestTokenRef.current !== reqToken) return;
        audioDsp.setLoudnessDb(info.loudnessDb);
        audioDsp.applyEq(settingsRef.current.eq, info.loudnessDb);

        audio.src = info.url;
        audio.load();
        if (resumeSec > 1) {
          await new Promise<void>((resolve) => {
            const onMeta = () => {
              audio.removeEventListener('loadedmetadata', onMeta);
              resolve();
            };
            audio.addEventListener('loadedmetadata', onMeta, { once: true });
            setTimeout(resolve, 3500);
          });
          if (playRequestTokenRef.current !== reqToken) return;
          audio.currentTime = Math.min(resumeSec, Math.max(0, (audio.duration || resumeSec) - 1));
        }

        if (settingsRef.current.crossfadeSec > 0 && autoStart) {
          audioDsp.triggerFadeIn(settingsRef.current.crossfadeSec);
        } else {
          audioDsp.setFadeFactor(1);
        }

        if (autoStart) {
          await audio.play();
          if (playRequestTokenRef.current !== reqToken) return;
          setIsPlaying(true);
          lastTickRef.current = Date.now();
          refreshLibrary();
        } else {
          setIsPlaying(false);
        }
      } catch (err) {
        if (playRequestTokenRef.current !== reqToken) return;
        setStreamError(err instanceof Error ? err.message : 'Playback error');
        setIsPlaying(false);
      } finally {
        if (playRequestTokenRef.current === reqToken) {
          setIsLoadingStream(false);
        }
      }
    },
    [flushPlayEvent, refreshLibrary, refreshLyrics]
  );

  // Deduplicate songs when settings.queueUnique is enabled
  const dedupeSongs = useCallback((list: Song[]): Song[] => {
    if (!settingsRef.current.queueUnique) return list;
    const seen = new Set<string>();
    const out: Song[] = [];
    for (const s of list) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    return out;
  }, []);

  // Smart Radio: start playing immediately, then populate mood/rhythm-matched radio tracks behind it
  const playSongWithRadio = useCallback(
    async (song: Song) => {
      const token = ++radioRequestTokenRef.current;
      radioSeedRef.current = song;
      radioContinuationRef.current = null;
      radioRelatedBrowseRef.current = null;

      if (settingsRef.current.queueLocked && queueRef.current.length > 0) {
        const existingIdx = queueRef.current.findIndex((s) => s.id === song.id);
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          const insertAt = Math.max(0, queueIndexRef.current + 1);
          const nextQ = [...queueRef.current.slice(0, insertAt), song, ...queueRef.current.slice(insertAt)];
          setQueue(dedupeSongs(nextQ));
          setQueueIndex(insertAt);
        }
        await loadAndPlaySong(song);
        return;
      }

      setQueue([song]);
      setQueueIndex(0);
      const playPromise = loadAndPlaySong(song);

      if (song.source === 'ytmusic' && settingsRef.current.autoplay && window.auva) {
        setRadioLoading(true);
        window.auva
          .getSmartRadio({ seedSong: song, excludeIds: [song.id] })
          .then((batch) => {
            if (radioRequestTokenRef.current !== token) return;
            radioContinuationRef.current = batch.continuation;
            radioRelatedBrowseRef.current = batch.relatedBrowseId;
            if (batch.tracks.length > 0) {
              setQueue((prev) => {
                // Keep whatever user may have queued manually, then append ranked mood-matched radio
                const base = prev.length > 0 ? prev : [song];
                const existing = new Set(base.map((x) => x.id));
                const fresh = batch.tracks.filter((t) => !existing.has(t.id));
                return [...base, ...fresh];
              });
            }
          })
          .catch((err) => {
            console.warn('[AuvaDesk] Smart Radio fetch failed:', err);
          })
          .finally(() => {
            if (radioRequestTokenRef.current === token) setRadioLoading(false);
          });
      }

      await playPromise;
    },
    [dedupeSongs, loadAndPlaySong]
  );

  const playSong = useCallback(
    async (song: Song, newQueue?: Song[]) => {
      if (newQueue && newQueue.length > 0) {
        radioRequestTokenRef.current++;
        radioSeedRef.current = song;
        radioContinuationRef.current = null;
        const cleanQueue = dedupeSongs(newQueue);
        setQueue(cleanQueue);
        const idx = cleanQueue.findIndex((s) => s.id === song.id);
        setQueueIndex(idx >= 0 ? idx : 0);
        await loadAndPlaySong(song);
      } else {
        // Playing a single standalone song without explicit playlist context uses Smart Radio
        await playSongWithRadio(song);
      }
    },
    [dedupeSongs, loadAndPlaySong, playSongWithRadio]
  );

  const playMoodMix = useCallback(
    async (mood: MoodMixPreset, artistHint?: string, saveAsPlaylist = false, customTitle?: string) => {
      if (!window.auva) return;
      showToast(
        settingsRef.current.language === 'id'
          ? 'Meracik mix sesuai mood & ritme...'
          : 'Crafting mood & rhythm-matched mix...'
      );
      const mix = await window.auva.buildMoodMix(mood, artistHint);
      if (mix.songs.length === 0) {
        showToast(settingsRef.current.language === 'id' ? 'Gagal menyiapkan mix mood.' : 'Could not build mood mix.');
        return;
      }
      if (saveAsPlaylist) {
        await window.auva.createPlaylist(customTitle || mix.title, mix.songs);
        await refreshLibrary();
        showToast(
          settingsRef.current.language === 'id'
            ? `Playlist "${customTitle || mix.title}" dibuat (${mix.songs.length} lagu).`
            : `Playlist "${customTitle || mix.title}" created (${mix.songs.length} tracks).`
        );
      }
      await playSong(mix.songs[0], mix.songs);
    },
    [playSong, refreshLibrary, showToast]
  );

  const playNext = useCallback(async () => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;

    if (repeatRef.current === 'one' && currentSongRef.current) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play().catch(() => {});
      }
      return;
    }

    let nextIdx = idx + 1;
    if (shuffleRef.current && !settingsRef.current.smartShuffle && q.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * q.length);
      } while (nextIdx === idx);
    } else if (nextIdx >= q.length) {
      if (repeatRef.current === 'all') {
        nextIdx = 0;
      } else if (settingsRef.current.autoplay) {
        // Auto-fetch mood- & rhythm-matched smart radio tracks using continuation / current song seed
        const cur = currentSongRef.current;
        const seed = cur && cur.source === 'ytmusic' ? cur : radioSeedRef.current;
        if (seed && seed.source === 'ytmusic' && window.auva) {
          setRadioLoading(true);
          try {
            const batch = await window.auva.getSmartRadio({
              seedSong: seed,
              continuation: radioContinuationRef.current,
              excludeIds: q.map((x) => x.id),
            });
            radioContinuationRef.current = batch.continuation;
            if (batch.tracks.length > 0) {
              const expanded = [...q, ...batch.tracks];
              setQueue(expanded);
              setQueueIndex(q.length);
              await loadAndPlaySong(batch.tracks[0]);
              return;
            }
          } finally {
            setRadioLoading(false);
          }
        }
        setIsPlaying(false);
        return;
      } else {
        setIsPlaying(false);
        return;
      }
    }

    setQueueIndex(nextIdx);
    await loadAndPlaySong(q[nextIdx]);
  }, [loadAndPlaySong]);

  const playPrev = useCallback(async () => {
    if (audioRef.current && audioRef.current.currentTime > 4) {
      audioRef.current.currentTime = 0;
      return;
    }
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;
    const prevIdx = idx > 0 ? idx - 1 : repeatRef.current === 'all' ? q.length - 1 : 0;
    setQueueIndex(prevIdx);
    await loadAndPlaySong(q[prevIdx]);
  }, [loadAndPlaySong]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentSongRef.current) return;
    if (audio.paused) {
      await audioDsp.resume();
      if (!audio.src && currentSongRef.current) {
        await loadAndPlaySong(currentSongRef.current, true, currentTimeRef.current);
        return;
      }
      await audio.play().catch(() => {});
      setIsPlaying(true);
      lastTickRef.current = Date.now();
    } else {
      audio.pause();
      setIsPlaying(false);
      await flushPlayEvent();
    }
  }, [flushPlayEvent, loadAndPlaySong]);

  const seekTo = useCallback((sec: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(sec)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration || sec, sec));
    setCurrentTime(audio.currentTime);
  }, []);

  const jumpToReff = useCallback(() => {
    const marks = chorusMarksRef.current;
    const dur = durationRef.current || currentSongRef.current?.durationSec || 0;
    if (!marks.length || dur <= 0) {
      showToast(
        settingsRef.current.language === 'id'
          ? 'Tanda Reff belum terdeteksi untuk lagu ini. Buka tab Chord untuk analisis audio.'
          : 'No chorus markers detected yet. Open Chords to run audio analysis.'
      );
      return;
    }
    const curRatio = (audioRef.current?.currentTime || 0) / dur;
    const nextRatio = marks.find((r) => r > curRatio + 0.02) ?? marks[0];
    seekTo(nextRatio * dur);
    showToast(settingsRef.current.language === 'id' ? 'Melompat ke bagian Reff.' : 'Jumped to chorus.');
  }, [seekTo, showToast]);

  const setVolumePct = useCallback((pct: number) => {
    const v = Math.max(0, Math.min(100, Math.round(pct)));
    setVolume(v);
    if (v > 0) setMuted(false);
    audioDsp.setVolume(v / 100);
    if (audioRef.current) audioRef.current.volume = 1;
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioDsp.setVolume(next ? 0 : volumeRef.current / 100);
      return next;
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      if (next && settingsRef.current.smartShuffle && queueRef.current.length > 2 && window.auva) {
        window.auva
          .getSmartShuffleOrder(queueRef.current, queueIndexRef.current)
          .then((smartOrder) => {
            setQueue(smartOrder);
            setQueueIndex(0);
          })
          .catch(() => {});
      }
      return next;
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback(
    (song: Song) => {
      setQueue((prev) => dedupeSongs([...prev, song]));
      showToast(settingsRef.current.language === 'id' ? `Ditambahkan ke antrean: ${song.title}` : `Added to queue: ${song.title}`);
    },
    [dedupeSongs, showToast]
  );

  const playNextInQueue = useCallback(
    (song: Song) => {
      setQueue((prev) => {
        if (prev.length === 0) return [song];
        const curIdx = Math.max(0, queueIndexRef.current);
        const filtered = settingsRef.current.queueUnique
          ? prev.filter((s, i) => i === curIdx || s.id !== song.id)
          : [...prev];
        const insertAt = Math.min(filtered.length, curIdx + 1);
        return [...filtered.slice(0, insertAt), song, ...filtered.slice(insertAt)];
      });
      showToast(
        settingsRef.current.language === 'id'
          ? `Diputar berikutnya: ${song.title}`
          : `Playing next: ${song.title}`
      );
    },
    [showToast]
  );

  const moveQueueItem = useCallback((fromIdx: number, toIdx: number) => {
    setQueue((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length || fromIdx === toIdx) return prev;
      const copyArr = [...prev];
      const [moved] = copyArr.splice(fromIdx, 1);
      copyArr.splice(toIdx, 0, moved);
      return copyArr;
    });
    setQueueIndex((cur) => {
      if (cur === fromIdx) return toIdx;
      if (fromIdx < cur && toIdx >= cur) return cur - 1;
      if (fromIdx > cur && toIdx <= cur) return cur + 1;
      return cur;
    });
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setQueueIndex((cur) => {
        if (next.length === 0) return -1;
        if (index < cur) return cur - 1;
        if (cur >= next.length) return next.length - 1;
        return cur;
      });
      return next;
    });
  }, []);

  const clearQueue = useCallback(() => {
    const cur = currentSongRef.current;
    if (cur) {
      setQueue([cur]);
      setQueueIndex(0);
    } else {
      setQueue([]);
      setQueueIndex(-1);
    }
  }, []);

  const startRadioFor = useCallback(
    async (song: Song) => {
      showToast(
        settingsRef.current.language === 'id'
          ? 'Menyiapkan Radio pintar sesuai ritme & mood...'
          : 'Starting mood & rhythm-matched radio...'
      );
      await playSongWithRadio(song);
    },
    [playSongWithRadio, showToast]
  );

  const toggleBlockSong = useCallback(
    async (song: Song) => {
      if (!window.auva) return;
      const res = await window.auva.toggleBlockSong(song.id);
      const list = await window.auva.getBlockedSongIds();
      setBlockedIds(list);
      if (res.blocked) {
        showToast(
          settingsRef.current.language === 'id'
            ? `Diblokir dari radio otomatis: ${song.title}`
            : `Blocked from smart radio: ${song.title}`
        );
        const prevQueue = queueRef.current;
        const prevIdx = queueIndexRef.current;
        const wasCurrent = currentSongRef.current?.id === song.id;
        const removedBefore = prevQueue.slice(0, Math.max(0, prevIdx)).filter((s) => s.id === song.id).length;
        const nextQueue = prevQueue.filter((s) => s.id !== song.id);
        setQueue(nextQueue);
        if (wasCurrent) {
          if (nextQueue.length === 0) {
            setQueueIndex(-1);
            audioRef.current?.pause();
            setIsPlaying(false);
          } else {
            const nextIdx = Math.min(Math.max(0, prevIdx - removedBefore), nextQueue.length - 1);
            setQueueIndex(nextIdx);
            await loadAndPlaySong(nextQueue[nextIdx]);
          }
        } else if (removedBefore > 0) {
          setQueueIndex(Math.max(0, prevIdx - removedBefore));
        }
      } else {
        showToast(
          settingsRef.current.language === 'id'
            ? `Blokir dibuka: ${song.title}`
            : `Unblocked: ${song.title}`
        );
      }
    },
    [loadAndPlaySong, showToast]
  );

  const toggleLike = useCallback(
    async (song: Song) => {
      const res = await window.auva.toggleLikeSong(song);
      await refreshLibrary();
      showToast(
        res.liked
          ? settingsRef.current.language === 'id'
            ? `Disukai: ${song.title}`
            : `Liked: ${song.title}`
          : settingsRef.current.language === 'id'
            ? `Dihapus dari Disukai: ${song.title}`
            : `Removed from Liked: ${song.title}`
      );
      if (res.liked && settingsRef.current.autoDownloadLiked && song.source === 'ytmusic') {
        downloadSong(song).catch(() => {});
      }
    },
    [downloadSong, refreshLibrary, showToast]
  );

  const setSleepTimerMinutes = useCallback((minutes: number | 'end' | null) => {
    if (minutes === null) {
      setSleepRemainingSec(null);
      setSleepEndOfTrack(false);
    } else if (minutes === 'end') {
      setSleepRemainingSec(null);
      setSleepEndOfTrack(true);
    } else {
      setSleepEndOfTrack(false);
      setSleepRemainingSec(minutes * 60);
    }
  }, []);

  const retryStream = useCallback(async () => {
    if (currentSongRef.current) {
      await loadAndPlaySong(currentSongRef.current);
    }
  }, [loadAndPlaySong]);

  // Tanya Auva on-device ONNX intent execution
  const askAndRunTanya = useCallback(
    async (query: string): Promise<TanyaResult> => {
      const res = await window.auva.askTanya(query, settingsRef.current.language);
      setLastTanya(res);

      const { type, payload } = res.action;
      const low = query.toLowerCase();
      if (type === 'jump_to_reff') {
        jumpToReff();
      } else if (type === 'set_sleep_timer' && payload?.minutes !== undefined) {
        setSleepTimerMinutes(payload.minutes as number | 'end');
        showToast(settingsRef.current.language === 'id' ? res.replyId : res.replyEn);
      } else if (type === 'download_current' && currentSongRef.current) {
        await downloadSong(currentSongRef.current);
      } else if (type === 'start_radio' && currentSongRef.current) {
        await startRadioFor(currentSongRef.current);
      } else if (type === 'block_current' && currentSongRef.current) {
        await toggleBlockSong(currentSongRef.current);
      } else if (type === 'open_chords') {
        setRightPanel('chords');
      } else if (type === 'now_playing_info') {
        const cur = currentSongRef.current;
        if (cur) {
          const moodTxt = currentSongMood ? ` · ${currentSongMood.bpm} BPM (${currentSongMood.styleTag})` : '';
          const codecTxt = streamInfoRef.current ? ` · ${streamInfoRef.current.codec.toUpperCase()}` : '';
          showToast(`${cur.title} - ${cur.artistNames}${moodTxt}${codecTxt}`);
        } else {
          showToast(settingsRef.current.language === 'id' ? 'Belum ada lagu diputar.' : 'No track playing.');
        }
      } else if (type === 'make_mood_mix' && payload?.mood) {
        await playMoodMix(
          payload.mood as MoodMixPreset,
          payload.artistHint ? String(payload.artistHint) : undefined,
          Boolean(payload.saveAsPlaylist),
          payload.title ? String(payload.title) : undefined
        );
      } else if (type === 'create_routine') {
        setSettingsSection('play');
        setActiveTab('settings');
      } else if (/(poster|kartu lagu|video lagu|studio kreatif)/i.test(low)) {
        setStudioInitialTab('video');
        setActiveTab('studio');
      } else if (/(chord|kord|kunci gitar)/i.test(low)) {
        setRightPanel('chords');
      } else if (/(tebak lagu)/i.test(low)) {
        setActiveTab('guess');
      } else if (/(dengar bersama)/i.test(low)) {
        setActiveTab('social');
      } else if (/(rilis baru)/i.test(low)) {
        setActiveTab('home');
      } else if (/(jam tidur|timer tidur)/i.test(low)) {
        setSleepModalOpen(true);
      } else if (/(island|pulau)/i.test(low)) {
        await toggleDesktopIsland();
      } else if (type === 'play_query' && payload?.query) {
        const qStr = String(payload.query);
        if (payload.searchOnly) {
          setPendingSearchQuery(qStr);
          setActiveTab('search');
        } else {
          const sr = await window.auva.searchMusic(qStr);
          if (sr.songs.length > 0) {
            await playSongWithRadio(sr.songs[0]);
          } else {
            const localMatch = localSongs.find((s) =>
              `${s.title} ${s.artistNames}`.toLowerCase().includes(qStr.toLowerCase())
            );
            if (localMatch) await playSong(localMatch, localSongs);
          }
        }
      } else if (type === 'control' && payload?.command) {
        const cmd = String(payload.command);
        if (cmd === 'pause') {
          audioRef.current?.pause();
          setIsPlaying(false);
        } else if (cmd === 'play') {
          if (audioRef.current && currentSongRef.current) {
            await audioDsp.resume();
            await audioRef.current.play();
            setIsPlaying(true);
          }
        } else if (cmd === 'toggle') await togglePlay();
        else if (cmd === 'next') await playNext();
        else if (cmd === 'prev') await playPrev();
        else if (cmd === 'shuffle') toggleShuffle();
        else if (cmd === 'repeat') cycleRepeat();
      } else if (type === 'set_volume' && payload) {
        if (typeof payload.volume === 'number') setVolumePct(payload.volume);
        else if (typeof payload.delta === 'number') setVolumePct(volume + payload.delta);
      } else if (type === 'apply_setting' && payload) {
        const patch: Partial<AppSettings> = {};
        if (payload.themeMode) patch.themeMode = payload.themeMode as AppSettings['themeMode'];
        if (payload.language) patch.language = payload.language as AppSettings['language'];
        if (typeof payload.coverGlow === 'boolean') patch.coverGlow = payload.coverGlow;
        if (typeof payload.followCoverColor === 'boolean') patch.followCoverColor = payload.followCoverColor;
        if (payload.romanizeMode) patch.romanizeMode = payload.romanizeMode as AppSettings['romanizeMode'];
        if (typeof payload.enableEq === 'boolean') {
          patch.eq = { ...settingsRef.current.eq, enabled: payload.enableEq };
        }
        await updateSettings(patch);
      } else if (type === 'navigate' && payload) {
        if (payload.tab) setActiveTab(payload.tab as NavTab);
        if (payload.overlay) setOverlay(payload.overlay as StageOverlay);
      } else if (type === 'open_setting') {
        const page = String(payload?.page ?? 'general');
        if (page.includes('look')) setSettingsSection('look');
        else if (page.includes('sound') || page.includes('sleep') || page.includes('wake')) setSettingsSection('sound');
        else if (page.includes('lyric')) setSettingsSection('lyrics');
        else if (page.includes('data')) setSettingsSection('data');
        else if (page.includes('about')) setSettingsSection('about');
        else setSettingsSection('general');
        setActiveTab('settings');
      } else if (type === 'open_lyrics') {
        setRightPanel('lyrics');
      } else if (type === 'sync_lyrics') {
        setRightPanel('lyrics');
        if (typeof payload?.deltaMs === 'number') await adjustLyricsShift(payload.deltaMs);
      } else if (type === 'create_playlist' && payload?.title) {
        const plTitle = String(payload.title);
        let initialSongs: Song[] = [];
        if (payload.seedQuery) {
          const sr = await window.auva.searchMusic(String(payload.seedQuery));
          if (sr.songs[0]) {
            const rad = await window.auva.getSmartRadio({ seedSong: sr.songs[0], excludeIds: [sr.songs[0].id] });
            initialSongs = [sr.songs[0], ...rad.tracks.slice(0, 14)];
          }
        }
        await window.auva.createPlaylist(plTitle, initialSongs);
        await refreshLibrary();
        setActiveTab('library');
        showToast(
          settingsRef.current.language === 'id'
            ? `Playlist "${plTitle}" dibuat (${initialSongs.length} lagu).`
            : `Playlist "${plTitle}" created (${initialSongs.length} tracks).`
        );
      } else if (type === 'save_current' && currentSongRef.current) {
        await toggleLike(currentSongRef.current);
      }

      return res;
    },
    [
      adjustLyricsShift,
      currentSongMood,
      cycleRepeat,
      downloadSong,
      jumpToReff,
      localSongs,
      playMoodMix,
      playNext,
      playPrev,
      playSong,
      playSongWithRadio,
      refreshLibrary,
      setSleepTimerMinutes,
      setVolumePct,
      showToast,
      startRadioFor,
      toggleBlockSong,
      toggleDesktopIsland,
      toggleLike,
      togglePlay,
      toggleShuffle,
      updateSettings,
      volume,
    ]
  );

  // Audio element initialization & event wiring
  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audioRef.current = audio;

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        // Smooth crossfade fade-out approaching track end
        const cf = settingsRef.current.crossfadeSec;
        if (cf > 0 && audio.duration - audio.currentTime <= cf) {
          const factor = Math.max(0.05, (audio.duration - audio.currentTime) / cf);
          audioDsp.setFadeFactor(factor);
        }
      }
      if (!audio.paused && lastTickRef.current) {
        const now = Date.now();
        const delta = now - lastTickRef.current;
        if (delta > 0 && delta < 5000) playedMsAccRef.current += delta;
        lastTickRef.current = now;
      }
    };

    const onEnded = async () => {
      await flushPlayEvent();
      if (sleepEndRef.current) {
        setSleepEndOfTrack(false);
        setIsPlaying(false);
        showToast(settingsRef.current.language === 'id' ? 'Timer tidur: berhenti di akhir lagu.' : 'Sleep timer: stopped at end of song.');
        return;
      }
      await playNext();
    };

    const onPause = () => {
      setIsPlaying(false);
      lastTickRef.current = null;
    };

    const onPlay = () => {
      setIsPlaying(true);
      lastTickRef.current = Date.now();
    };

    let recoveryTriedForSongId: string | null = null;
    const onError = async () => {
      const song = currentSongRef.current;
      const resumeAt = audio.currentTime || 0;
      // One-shot seamless recovery if a fast-start stream switched itag mid-track
      if (song && song.source === 'ytmusic' && resumeAt > 2 && recoveryTriedForSongId !== song.id && window.auva) {
        recoveryTriedForSongId = song.id;
        try {
          const info = await window.auva.resolveStream(song.id, settingsRef.current.audioQuality);
          if (!info.error && info.url) {
            setStreamInfo(info);
            audio.src = info.url;
            audio.load();
            await new Promise<void>((resolve) => {
              const onMeta = () => {
                audio.removeEventListener('loadedmetadata', onMeta);
                resolve();
              };
              audio.addEventListener('loadedmetadata', onMeta, { once: true });
              setTimeout(resolve, 4000);
            });
            audio.currentTime = Math.min(resumeAt, (audio.duration || resumeAt) - 0.5);
            await audio.play();
            setIsPlaying(true);
            return;
          }
        } catch {
          // Fall through to normal error banner
        }
      }
      setIsPlaying(false);
      setStreamError(settingsRef.current.language === 'id' ? 'Gagal memutar media ini. Coba ulangi.' : 'Playback failed. Please retry.');
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('error', onError);
    };
  }, [flushPlayEvent, playNext, showToast]);

  // Sleep timer countdown tick with 4 stop modes (fade, finish_fading, finish, cut) + 1-min Island notice
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev === 60) {
          pushIslandNotice(settingsRef.current.language === 'id' ? 'Timer tidur sisa 1 menit' : 'Sleep timer: 1 min left');
        }
        const stopMode = settingsRef.current.sleepStopMode || (settingsRef.current.sleepFadeOut ? 'fade' : 'cut');
        if (stopMode === 'fade' && prev <= 10 && prev > 1) {
          audioDsp.setFadeFactor(Math.max(0.05, prev / 10));
        }
        if (prev <= 1) {
          if (stopMode === 'finish' || stopMode === 'finish_fading') {
            setSleepEndOfTrack(true);
            showToast(settingsRef.current.language === 'id' ? 'Musik berhenti setelah lagu ini selesai.' : 'Playback will stop after this track.');
            return null;
          }
          audioRef.current?.pause();
          audioDsp.setFadeFactor(1);
          setIsPlaying(false);
          showToast(settingsRef.current.language === 'id' ? 'Timer tidur selesai. Musik dijeda.' : 'Sleep timer finished. Playback paused.');
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec !== null, pushIslandNotice, showToast]);

  // Scheduled Bedtime ("Jam Tidur") automatic stop check per day of week
  useEffect(() => {
    const bt = settings.bedtime;
    if (!bt?.enabled) return;
    const id = window.setInterval(() => {
      if (!isPlaying) return;
      const now = new Date();
      const day = now.getDay();
      const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      if (bt.skippedDate === dateKey || !bt.days.includes(day)) return;
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (hhmm === bt.timeHHMM) {
        if (bt.stopMode === 'finish' || bt.stopMode === 'finish_fading') {
          setSleepEndOfTrack(true);
        } else {
          audioRef.current?.pause();
          setIsPlaying(false);
        }
        showToast(settingsRef.current.language === 'id' ? `Jam tidur (${bt.timeHHMM}): musik dijeda.` : `Bedtime (${bt.timeHHMM}): playback paused.`);
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [settings.bedtime, isPlaying, showToast]);

  // Headphone Unplug Auto-Pause + Audio Output Device enumeration
  useEffect(() => {
    refreshAudioOutputs();
    if (!navigator.mediaDevices?.addEventListener) return;
    const onDeviceChange = async () => {
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const outs = devs.filter((d) => d.kind === 'audiooutput');
        const prev = prevOutputCountRef.current;
        prevOutputCountRef.current = outs.length;
        setAudioOutputs(
          outs.map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || (d.deviceId === 'default' ? 'Ikuti Windows (Default)' : `Perangkat Audio ${idx + 1}`),
          }))
        );
        if (
          prev !== null &&
          outs.length < prev &&
          settingsRef.current.pauseOnHeadphoneUnplug !== false &&
          audioRef.current &&
          !audioRef.current.paused
        ) {
          audioRef.current.pause();
          setIsPlaying(false);
          const msg = settingsRef.current.language === 'id' ? 'Headphone dicabut, lagu dijeda.' : 'Headphones unplugged, paused.';
          showToast(msg);
          pushIslandNotice(msg);
        }
      } catch {}
    };
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
  }, [pushIslandNotice, refreshAudioOutputs, showToast]);

  // Idle Screensaver ("Layar Santai") trigger while music plays
  useEffect(() => {
    const mins = settings.idleScreensaverMin ?? 0;
    if (!mins || mins <= 0 || !isPlaying || overlay !== 'none') return;
    let timer = window.setTimeout(() => setOverlay('screensaver'), mins * 60_000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setOverlay('screensaver'), mins * 60_000);
    };
    window.addEventListener('mousemove', reset, { passive: true });
    window.addEventListener('keydown', reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [settings.idleScreensaverMin, isPlaying, overlay]);

  // Live MoodBook audio feature learning while playing
  useEffect(() => {
    if (!isPlaying || !currentSong) return;
    const id = window.setInterval(() => {
      const frame = audioDsp.sampleLiveMoodFrame();
      if (!frame) return;
      const learned = moodAccRef.current.pushSample(frame);
      if (learned) {
        setCurrentSongMood(learned);
        window.auva?.saveSongMood(learned, currentSongRef.current?.artistNames).catch(() => {});
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [isPlaying, currentSong?.id]);

  // Queue Persistence: remember queue & last track across app restarts
  useEffect(() => {
    if (!bootstrappedRef.current || !window.auva || !settingsRef.current.restoreQueue || queue.length === 0) return;
    const timer = window.setTimeout(() => {
      window.auva
        .saveQueueState({
          queue,
          queueIndex,
          currentTimeSec: Math.floor(audioRef.current?.currentTime || 0),
          shuffle,
          repeat,
          radioSeedId: radioSeedRef.current?.id ?? null,
          radioContinuation: radioContinuationRef.current,
          radioRelatedBrowseId: radioRelatedBrowseRef.current,
          updatedAt: Date.now(),
        })
        .catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [queue, queueIndex, shuffle, repeat]);

  // Global keyboard shortcuts (R-32)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if (e.key === 'Escape') {
        if (songContextMenu) setSongContextMenu(null);
        else if (sleepModalOpen) setSleepModalOpen(false);
        else if (lyricCardModal) setLyricCardModal(null);
        else if (playlistPickerSong) setPlaylistPickerSong(null);
        else if (overlay !== 'none') setOverlay('none');
        else if (rightPanel !== 'closed') setRightPanel('closed');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('search');
        window.setTimeout(() => {
          const el = document.querySelector<HTMLInputElement>('.search-giant-input');
          el?.focus();
        }, 40);
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space' && currentSongRef.current) {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'l') {
        setRightPanel((p) => (p === 'lyrics' ? 'closed' : 'lyrics'));
      } else if (e.key.toLowerCase() === 'q') {
        setRightPanel((p) => (p === 'queue' ? 'closed' : 'queue'));
      } else if (e.key.toLowerCase() === 'p' && currentSongRef.current) {
        setOverlay((ov) => (ov === 'stage' ? 'none' : 'stage'));
      } else if (e.key.toLowerCase() === 't' && lyrics) {
        runLyricsTranslation();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key === 'ArrowRight' && audioRef.current) {
        seekTo((audioRef.current.currentTime || 0) + 5);
      } else if (e.key === 'ArrowLeft' && audioRef.current) {
        seekTo((audioRef.current.currentTime || 0) - 5);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, playlistPickerSong, rightPanel, seekTo, toggleMute, togglePlay]);

  // Prefetch next queued track's full pot stream so track transitions are instant and never hit 1 MiB cap
  useEffect(() => {
    const nextSong = queue[queueIndex + 1];
    if (!nextSong || nextSong.source !== 'ytmusic' || !isPlaying) return;
    if (prefetchedIdRef.current === nextSong.id) return;
    if (duration > 0 && currentTime / duration > 0.35) {
      prefetchedIdRef.current = nextSong.id;
      window.auva?.prefetchTrack(nextSong.id);
    }
  }, [currentTime, duration, isPlaying, queue, queueIndex]);

  // Sync Desktop Island Pro & Floating Mini Player with live playback, lyrics, and spectrum
  useEffect(() => {
    if ((!islandOpen && !miniPlayerOpen) || !window.auva) return;
    const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d97736';
    const synced = lyrics?.synced ?? [];
    const ms = currentTime * 1000 + (lyrics?.timingShiftMs ?? 0);
    let activeLyr = '';
    let nextLyr = '';
    for (let i = 0; i < synced.length; i++) {
      if (ms >= synced[i].timeMs) {
        activeLyr = synced[i].text;
        nextLyr = synced[i + 1]?.text || '';
      } else break;
    }
    const payload = {
      title: currentSong?.title || 'AuvaDesk',
      artist: currentSong?.artistNames || '',
      thumbnailUrl: currentSong?.thumbnailUrl || null,
      isPlaying,
      progress: duration > 0 ? Math.min(1, currentTime / duration) : 0,
      currentSec: currentTime,
      durationSec: duration || currentSong?.durationSec || 0,
      accentHex,
      lyricLine: activeLyr,
      lyricNext: nextLyr,
      volumePct: volume,
      liked: currentSong ? likedSongs.some((s) => s.id === currentSong.id) : false,
      shuffle,
      repeat,
      spectrum: isPlaying ? audioDsp.getSpectrumBars(5) : [0.1, 0.1, 0.1, 0.1, 0.1],
      notice: islandNotice,
      config: settings.islandConfig,
      miniConfig: settings.miniPlayerConfig,
    };
    if (islandOpen) window.auva.updateDesktopIsland(payload);
    if (miniPlayerOpen) window.auva.updateMiniPlayer(payload);
  }, [
    islandOpen,
    miniPlayerOpen,
    currentSong,
    isPlaying,
    Math.floor(currentTime),
    duration,
    volume,
    likedSongs.length,
    shuffle,
    repeat,
    lyrics,
    islandNotice,
    settings.accentPreset,
    settings.islandConfig,
    settings.miniPlayerConfig,
  ]);

  // Broadcast playback to LAN Dengar Bersama guests when hosting
  useEffect(() => {
    if (liveState.role !== 'host' || !window.auva) return;
    window.auva.updateLivePlayback(currentSong, isPlaying, currentTime);
  }, [liveState.role, currentSong?.id, isPlaying, Math.floor(currentTime / 3)]);

  // Follow host playback when joined as guest in Dengar Bersama
  useEffect(() => {
    if (liveState.role !== 'guest' || !liveState.currentSong) return;
    if (liveState.updatedAt <= lastGuestSyncRef.current) return;
    lastGuestSyncRef.current = liveState.updatedAt;
    const hostSong = liveState.currentSong;
    if (currentSongRef.current?.id !== hostSong.id) {
      playSong(hostSong);
    } else if (audioRef.current) {
      const drift = Math.abs((audioRef.current.currentTime || 0) - liveState.positionSec);
      if (drift > 3.5) seekTo(liveState.positionSec);
      if (liveState.isPlaying && audioRef.current.paused) {
        audioRef.current.play().catch(() => {});
      } else if (!liveState.isPlaying && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    }
  }, [liveState, playSong, seekTo]);

  // Execute scheduled Routines & Morning Music alarms while AuvaDesk is running
  useEffect(() => {
    if (routines.length === 0) return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      let mutated = false;
      const updated = routines.map((rule) => {
        if (!rule.enabled || rule.trigger !== 'time' || rule.timeHHMM !== hhmm || rule.lastRunDay === todayKey) {
          return rule;
        }
        mutated = true;
        setVolumePct(rule.volumePct);
        if (rule.action === 'play_liked' && likedSongs[0]) {
          playSong(likedSongs[0], likedSongs);
        } else if (rule.action === 'play_playlist' && rule.targetId) {
          window.auva?.getPlaylistSongs(rule.targetId).then((songs) => {
            if (songs[0]) playSong(songs[0], songs);
          });
        } else if (rule.action === 'play_query' && rule.targetId) {
          window.auva?.searchMusic(rule.targetId).then((sr) => {
            if (sr.songs[0]) playSongWithRadio(sr.songs[0]);
          });
        }
        showToast(`Rutinitas dijalankan: ${rule.name}`);
        return { ...rule, lastRunDay: todayKey };
      });
      if (mutated) saveRoutines(updated);
    };
    const id = window.setInterval(check, 15000);
    return () => window.clearInterval(id);
  }, [routines, likedSongs, playSong, saveRoutines, setVolumePct, showToast]);

  // Initial load & IPC subscriptions from Electron main process
  useEffect(() => {
    if (!window.auva) {
      setHomeLoading(false);
      return;
    }
    const offAuth = window.auva.onYtAccountChanged(setYtAccount);
    const offUpdate = window.auva.onUpdateStateChanged(setUpdateState);
    const offDl = window.auva.onDownloadProgress((item) => {
      setDownloads((prev) => {
        const filtered = prev.filter((x) => x.songId !== item.songId);
        return [item, ...filtered];
      });
    });
    const offLive = window.auva.onLiveStateChanged(setLiveState);
    const handleFloatingCmd = (cmd: string) => {
      if (cmd === 'toggle') togglePlay();
      else if (cmd === 'next') playNext();
      else if (cmd === 'prev') playPrev();
      else if (cmd === 'like' && currentSongRef.current) toggleLike(currentSongRef.current);
      else if (cmd === 'shuffle') toggleShuffle();
      else if (cmd === 'repeat') cycleRepeat();
      else if (cmd === 'vol_up') setVolumePct(Math.min(100, volumeRef.current + 5));
      else if (cmd === 'vol_down') setVolumePct(Math.max(0, volumeRef.current - 5));
      else if (cmd === 'seek_fwd' && audioRef.current) seekTo((audioRef.current.currentTime || 0) + 5);
      else if (cmd === 'seek_back' && audioRef.current) seekTo(Math.max(0, (audioRef.current.currentTime || 0) - 5));
      else if (cmd === 'morph_mini') {
        setIslandOpen(false);
        setMiniPlayerOpen(true);
      } else if (cmd === 'morph_island') {
        setMiniPlayerOpen(false);
        setIslandOpen(true);
      }
    };
    const offIsland = window.auva.onIslandCommand(handleFloatingCmd);
    const offMini = window.auva.onMiniPlayerCommand(handleFloatingCmd);
    const offMedia = window.auva.onGlobalMediaCommand((cmd) => {
      if (cmd === 'toggle') togglePlay();
      else if (cmd === 'next') playNext();
      else if (cmd === 'prev') playPrev();
      else if (cmd === 'island') window.auva.isDesktopIslandOpen().then(setIslandOpen);
      else if (cmd === 'mini') window.auva.isMiniPlayerOpen().then(setMiniPlayerOpen);
    });
    const offPower = window.auva.onPowerStatus((ev) => {
      pushIslandNotice(ev.notice);
      if (ev.onBattery && settingsRef.current.autoBatterySaver && settingsRef.current.performanceTier === 'clear') {
        updateSettings({ performanceTier: 'balanced' });
      }
    });
    const offStreamUpgraded = window.auva.onStreamUpgraded(async (songId) => {
      const audio = audioRef.current;
      const cur = currentSongRef.current;
      if (!audio || !cur || cur.id !== songId || cur.source !== 'ytmusic') return;
      const resumeAt = audio.currentTime || 0;
      const wasPlaying = !audio.paused;
      try {
        const info = await window.auva.resolveStream(songId, settingsRef.current.audioQuality);
        if (!info.error && info.url && currentSongRef.current?.id === songId) {
          setStreamInfo(info);
          audio.src = info.url;
          audio.load();
          await new Promise<void>((resolve) => {
            const onMeta = () => {
              audio.removeEventListener('loadedmetadata', onMeta);
              resolve();
            };
            audio.addEventListener('loadedmetadata', onMeta, { once: true });
            setTimeout(resolve, 4000);
          });
          if (currentSongRef.current?.id !== songId) return;
          if (resumeAt > 0.5) {
            audio.currentTime = Math.min(resumeAt, (audio.duration || resumeAt) - 0.5);
          }
          if (wasPlaying) {
            await audio.play().catch(() => {});
            if (currentSongRef.current?.id === songId) setIsPlaying(true);
          }
        }
      } catch {
        // Keep playing gracefully
      }
    });

    (async () => {
      if (bootstrappedRef.current) return;
      bootstrappedRef.current = true;
      const [loaded, acct, rts, isOpen, miniOpen, upd, blockedList, savedQ] = await Promise.all([
        window.auva.getSettings(),
        window.auva.getYtAccount(),
        window.auva.getRoutines(),
        window.auva.isDesktopIslandOpen(),
        window.auva.isMiniPlayerOpen(),
        window.auva.getUpdateState(),
        window.auva.getBlockedSongIds(),
        window.auva.getQueueState(),
      ]);
      setSettings(loaded);
      if (loaded.startupPage && ['home', 'search', 'library', 'social'].includes(loaded.startupPage)) {
        setActiveTabRaw(loaded.startupPage);
      }
      setYtAccount(acct);
      setRoutines(rts);
      setIslandOpen(isOpen);
      setMiniPlayerOpen(miniOpen);
      setUpdateState(upd);
      setBlockedIds(blockedList);
      audioDsp.applyEq(loaded.eq);
      audioDsp.setVolume(0.85);
      if (loaded.audioOutputDeviceId && loaded.audioOutputDeviceId !== 'default') {
        audioDsp.setOutputDevice(loaded.audioOutputDeviceId).catch(() => {});
      }
      await Promise.all([refreshLibrary(), refreshStats(), refreshHome(), refreshDownloads()]);

      const openRule = rts.find((r) => r.enabled && r.trigger === 'on_open');
      if (openRule) {
        setVolumePct(openRule.volumePct);
        if (openRule.action === 'play_playlist' && openRule.targetId) {
          window.auva.getPlaylistSongs(openRule.targetId).then((songs) => {
            if (songs[0]) playSong(songs[0], songs);
          });
        } else if (openRule.action === 'play_query' && openRule.targetId) {
          window.auva.searchMusic(openRule.targetId).then((sr) => {
            if (sr.songs[0]) playSongWithRadio(sr.songs[0]);
          });
        } else if (openRule.action === 'play_liked') {
          window.auva.getLibraryOverview().then((ov) => {
            if (ov.liked[0]) playSong(ov.liked[0], ov.liked);
          });
        }
      } else if (loaded.restoreQueue && savedQ && savedQ.queue.length > 0 && queueRef.current.length === 0) {
        // Restore last queue & active song paused cleanly
        const safeIdx = Math.max(0, Math.min(savedQ.queue.length - 1, savedQ.queueIndex));
        const active = savedQ.queue[safeIdx];
        setQueue(savedQ.queue);
        setQueueIndex(safeIdx);
        setShuffle(Boolean(savedQ.shuffle));
        setRepeat(savedQ.repeat || 'off');
        radioContinuationRef.current = savedQ.radioContinuation ?? null;
        radioRelatedBrowseRef.current = savedQ.radioRelatedBrowseId ?? null;
        if (active) {
          radioSeedRef.current = active;
          setCurrentSong(active);
          setCurrentTime(savedQ.currentTimeSec || 0);
          setDuration(active.durationSec ?? 0);
          refreshLyrics(active);
          window.auva.getSongMood(active.id).then((m) => m && setCurrentSongMood(m)).catch(() => {});
          window.auva.getChordAnalysis(active.id).then((ca) => {
            if (ca) {
              setChordAnalysis(ca);
              if (ca.chorusRatios.length > 0) setChorusMarks(ca.chorusRatios);
            }
          }).catch(() => {});
        }
      }
    })();

    return () => {
      offAuth();
      offUpdate();
      offDl();
      offLive();
      offIsland();
      offMini();
      offMedia();
      offPower();
      offStreamUpgraded();
    };
  }, [playNext, playPrev, refreshDownloads, refreshHome, refreshLibrary, refreshStats, togglePlay]);

  return (
    <AppContext.Provider
      value={{
        settings,
        updateSettings,
        copy,
        activeTab,
        setActiveTab,
        prevTab,
        goBack,
        selectedPlaylistId,
        setSelectedPlaylistId,
        openPlaylist,
        activeArtist,
        openArtist,
        activeAlbum,
        openAlbum,
        collectionGridTarget,
        openCollectionGrid,
        externalPreviewTarget,
        openExternalPreview,
        songContextMenu,
        openSongMenu,
        closeSongMenu,
        sleepModalOpen,
        setSleepModalOpen,
        lyricCardModal,
        setLyricCardModal,
        studioInitialTab,
        openStudioTab,
        rightPanel,
        setRightPanel,
        overlay,
        setOverlay,
        settingsSection,
        setSettingsSection,
        homeFeed,
        homeLoading,
        refreshHome,
        likedSongs,
        likedSet,
        blockedSet,
        playlists,
        localSongs,
        allSongs,
        recentSearches,
        refreshLibrary,
        stats,
        refreshStats,
        currentSong,
        currentSongMood,
        streamInfo,
        chorusMarks,
        isPlaying,
        isLoadingStream,
        streamError,
        currentTime,
        duration,
        volume,
        muted,
        shuffle,
        repeat,
        queue,
        queueIndex,
        radioLoading,
        sleepRemainingSec,
        sleepEndOfTrack,
        playSong,
        playSongWithRadio,
        playMoodMix,
        togglePlay,
        playNext,
        playPrev,
        seekTo,
        jumpToReff,
        setVolumePct,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        addToQueue,
        playNextInQueue,
        moveQueueItem,
        removeFromQueue,
        clearQueue,
        startRadioFor,
        toggleLike,
        toggleBlockSong,
        setSleepTimerMinutes,
        retryStream,
        chordAnalysis,
        analyzingChords,
        runChordAnalysis,
        lyrics,
        lyricsLoading,
        romanizedLines,
        translatedLines,
        translating,
        refreshLyrics,
        adjustLyricsShift,
        runLyricsTranslation,
        playlistPickerSong,
        setPlaylistPickerSong,
        lastTanya,
        askAndRunTanya,
        pendingSearchQuery,
        setPendingSearchQuery,
        toast,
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
        downloads,
        downloadedSet,
        downloadSong,
        deleteDownload,
        refreshDownloads,
        liveState,
        setLiveState,
        islandOpen,
        toggleDesktopIsland,
        miniPlayerOpen,
        toggleMiniPlayer,
        audioOutputs,
        refreshAudioOutputs,
        selectAudioOutput,
        extendSleepTimer,
        setLyricsDirect,
        routines,
        saveRoutines,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
