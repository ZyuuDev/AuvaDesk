import { contextBridge, ipcRenderer } from 'electron';
import type { AuvaBridge } from '../shared/types';

const api: AuvaBridge = {
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onMaximizeChange: (cb) => {
    const handler = (_e: unknown, val: boolean) => cb(val);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),

  getHomeFeed: (country, lang) => ipcRenderer.invoke('music:home', country, lang),
  getMoodCollection: (browseId, params) => ipcRenderer.invoke('music:moodCollection', browseId, params),
  buildMoodMix: (mood, artistHint) => ipcRenderer.invoke('music:buildMoodMix', mood, artistHint),
  searchMusic: (query) => ipcRenderer.invoke('music:search', query),
  getSearchSuggestions: (query) => ipcRenderer.invoke('music:suggestions', query),
  getRadioTracks: (songId) => ipcRenderer.invoke('music:radio', songId),
  getSmartRadio: (opts) => ipcRenderer.invoke('music:smartRadio', opts),
  getCollectionTracks: (browseId) => ipcRenderer.invoke('music:collection', browseId),
  resolveStream: (songId, quality) => ipcRenderer.invoke('music:stream', songId, quality),

  saveSongMood: (mood, artistNames) => ipcRenderer.invoke('mood:save', mood, artistNames),
  getSongMood: (songId) => ipcRenderer.invoke('mood:get', songId),
  getSmartShuffleOrder: (songs, currentIndex) => ipcRenderer.invoke('queue:smartShuffle', songs, currentIndex),
  toggleBlockSong: (songId) => ipcRenderer.invoke('song:toggleBlock', songId),
  getBlockedSongIds: () => ipcRenderer.invoke('song:getBlocked'),
  getQueueState: () => ipcRenderer.invoke('queue:getState'),
  saveQueueState: (state) => ipcRenderer.invoke('queue:saveState', state),

  getLyrics: (song, preferredSource) => ipcRenderer.invoke('lyrics:get', song, preferredSource),
  saveLyricsShift: (songId, shiftMs) => ipcRenderer.invoke('lyrics:shift', songId, shiftMs),
  translateLyrics: (lines, opts) => ipcRenderer.invoke('lyrics:translate', lines, opts),
  romanizeLines: (lines) => ipcRenderer.invoke('lyrics:romanize', lines),

  askTanya: (query, lang) => ipcRenderer.invoke('tanya:ask', query, lang),
  getCatalogFeatures: (query) => ipcRenderer.invoke('tanya:catalog', query),

  getLibraryOverview: () => ipcRenderer.invoke('library:overview'),
  toggleLikeSong: (song) => ipcRenderer.invoke('library:toggleLike', song),
  upsertSong: (song) => ipcRenderer.invoke('library:upsertSong', song),
  createPlaylist: (title, songs) => ipcRenderer.invoke('library:createPlaylist', title, songs),
  deletePlaylist: (playlistId) => ipcRenderer.invoke('library:deletePlaylist', playlistId),
  renamePlaylist: (playlistId, title) => ipcRenderer.invoke('library:renamePlaylist', playlistId, title),
  togglePinPlaylist: (playlistId) => ipcRenderer.invoke('library:togglePinPlaylist', playlistId),
  getPlaylistSongs: (playlistId) => ipcRenderer.invoke('library:getPlaylistSongs', playlistId),
  addSongToPlaylist: (playlistId, song) => ipcRenderer.invoke('library:addSongToPlaylist', playlistId, song),
  removeSongFromPlaylist: (playlistId, songId) => ipcRenderer.invoke('library:removeSongFromPlaylist', playlistId, songId),

  pickLocalFolder: () => ipcRenderer.invoke('local:pickFolder'),
  scanLocalFolders: () => ipcRenderer.invoke('local:scanAll'),
  removeLocalFolder: (folder) => ipcRenderer.invoke('local:removeFolder', folder),

  recordPlayEvent: (song, playedMs) => ipcRenderer.invoke('stats:recordPlay', song, playedMs),
  getStats: () => ipcRenderer.invoke('stats:get'),
  clearHistory: () => ipcRenderer.invoke('stats:clearHistory'),
  clearSearchHistory: () => ipcRenderer.invoke('stats:clearSearches'),

  importFromLink: (url) => ipcRenderer.invoke('import:link', url),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  importAutoEqFile: () => ipcRenderer.invoke('eq:importAutoEq'),

  getLicenses: () => ipcRenderer.invoke('about:licenses'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),

  getYtAccount: () => ipcRenderer.invoke('auth:getAccount'),
  signInChromeOAuth: () => ipcRenderer.invoke('auth:signInChrome'),
  signInGoogle: () => ipcRenderer.invoke('auth:signIn'),
  signOutGoogle: () => ipcRenderer.invoke('auth:signOut'),
  onYtAccountChanged: (cb) => {
    const handler = (_e: unknown, info: Parameters<typeof cb>[0]) => cb(info);
    ipcRenderer.on('auth:changed', handler);
    return () => ipcRenderer.removeListener('auth:changed', handler);
  },
  syncYtLibrary: () => ipcRenderer.invoke('auth:syncLibrary'),
  getPublishConfig: () => ipcRenderer.invoke('publish:getConfig'),
  savePublishConfig: (cfg) => ipcRenderer.invoke('publish:saveConfig', cfg),

  getUpdateState: () => ipcRenderer.invoke('updater:getState'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdateNow: () => ipcRenderer.invoke('updater:install'),
  onUpdateStateChanged: (cb) => {
    const handler = (_e: unknown, st: Parameters<typeof cb>[0]) => cb(st);
    ipcRenderer.on('updater:state', handler);
    return () => ipcRenderer.removeListener('updater:state', handler);
  },

  prefetchTrack: (songId) => ipcRenderer.invoke('music:prefetch', songId),
  onStreamUpgraded: (cb) => {
    const handler = (_ev: unknown, songId: string) => cb(songId);
    ipcRenderer.on('music:streamUpgraded', handler);
    return () => ipcRenderer.removeListener('music:streamUpgraded', handler);
  },

  listDownloads: () => ipcRenderer.invoke('downloads:list'),
  downloadSong: (song) => ipcRenderer.invoke('downloads:start', song),
  deleteDownload: (songId) => ipcRenderer.invoke('downloads:delete', songId),
  deleteAllDownloads: () => ipcRenderer.invoke('downloads:deleteAll'),
  onDownloadProgress: (cb) => {
    const handler = (_e: unknown, item: Parameters<typeof cb>[0]) => cb(item);
    ipcRenderer.on('downloads:progress', handler);
    return () => ipcRenderer.removeListener('downloads:progress', handler);
  },

  getLiveState: () => ipcRenderer.invoke('live:state'),
  hostLiveRoom: (hostName, song, isPlaying, pos) => ipcRenderer.invoke('live:host', hostName, song, isPlaying, pos),
  joinLiveRoom: (url, guestName) => ipcRenderer.invoke('live:join', url, guestName),
  leaveLiveRoom: () => ipcRenderer.invoke('live:leave'),
  updateLivePlayback: (song, isPlaying, pos) => ipcRenderer.invoke('live:updatePlayback', song, isPlaying, pos),
  sendLiveChat: (text) => ipcRenderer.invoke('live:chat', text),
  onLiveStateChanged: (cb) => {
    const handler = (_e: unknown, st: Parameters<typeof cb>[0]) => cb(st);
    ipcRenderer.on('live:changed', handler);
    return () => ipcRenderer.removeListener('live:changed', handler);
  },

  getNewReleases: () => ipcRenderer.invoke('music:newReleases'),

  getRoutines: () => ipcRenderer.invoke('routines:get'),
  saveRoutines: (rules) => ipcRenderer.invoke('routines:save', rules),
  getTebakScores: () => ipcRenderer.invoke('tebak:getScores'),
  saveTebakScore: (entry) => ipcRenderer.invoke('tebak:saveScore', entry),
  getChordSheet: (songId) => ipcRenderer.invoke('chords:get', songId),
  saveChordSheet: (sheet) => ipcRenderer.invoke('chords:save', sheet),
  getChordAnalysis: (songId) => ipcRenderer.invoke('chords:getAnalysis', songId),
  saveChordAnalysis: (analysis) => ipcRenderer.invoke('chords:saveAnalysis', analysis),

  toggleDesktopIsland: () => ipcRenderer.invoke('island:toggle'),
  isDesktopIslandOpen: () => ipcRenderer.invoke('island:isOpen'),
  updateDesktopIsland: (payload) => ipcRenderer.invoke('island:update', payload),
  onIslandCommand: (cb) => {
    const handler = (_e: unknown, cmd: Parameters<typeof cb>[0]) => cb(cmd);
    ipcRenderer.on('island:command', handler);
    return () => ipcRenderer.removeListener('island:command', handler);
  },
  toggleMiniPlayer: () => ipcRenderer.invoke('mini:toggle'),
  isMiniPlayerOpen: () => ipcRenderer.invoke('mini:isOpen'),
  updateMiniPlayer: (payload) => ipcRenderer.invoke('mini:update', payload),
  onMiniPlayerCommand: (cb) => {
    const handler = (_e: unknown, cmd: Parameters<typeof cb>[0]) => cb(cmd);
    ipcRenderer.on('mini:command', handler);
    return () => ipcRenderer.removeListener('mini:command', handler);
  },

  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  onGlobalMediaCommand: (cb) => {
    const handler = (_e: unknown, cmd: Parameters<typeof cb>[0]) => cb(cmd);
    ipcRenderer.on('media:command', handler);
    return () => ipcRenderer.removeListener('media:command', handler);
  },
  onPowerStatus: (cb) => {
    const handler = (_e: unknown, ev: Parameters<typeof cb>[0]) => cb(ev);
    ipcRenderer.on('system:power', handler);
    return () => ipcRenderer.removeListener('system:power', handler);
  },

  searchLyricsVariants: (song, customQuery) => ipcRenderer.invoke('lyrics:variants', song, customQuery),
  romanizeLinesWithScripts: (lines, scripts) => ipcRenderer.invoke('lyrics:romanizeScripts', lines, scripts),
  getSongVersions: (song) => ipcRenderer.invoke('music:versions', song),

  pickAndPreviewPlaylistFile: () => ipcRenderer.invoke('import:pickFile'),
  importMappedPlaylistRows: (opts) => ipcRenderer.invoke('import:mappedRows', opts),
  exportPlaylistToFile: (playlistId, format) => ipcRenderer.invoke('export:playlist', playlistId, format),
  saveAudioCopies: (songs, format) => ipcRenderer.invoke('downloads:saveCopies', songs, format),
  setPlaylistCover: (playlistId, dataUrl) => ipcRenderer.invoke('library:setPlaylistCover', playlistId, dataUrl),
  getStorageStats: () => ipcRenderer.invoke('storage:stats'),
  pickDownloadFolder: () => ipcRenderer.invoke('storage:pickDownloadFolder'),
  clearRarelyPlayedDownloads: () => ipcRenderer.invoke('storage:clearRarelyPlayed'),
  undoLastRestore: () => ipcRenderer.invoke('backup:undoRestore'),
  deleteHistoryMatching: (query) => ipcRenderer.invoke('stats:deleteHistoryMatching', query),

  requestLiveSong: (song) => ipcRenderer.invoke('live:requestSong', song),
  approveLiveRequest: (requestId) => ipcRenderer.invoke('live:approveRequest', requestId),
  dismissLiveRequest: (requestId) => ipcRenderer.invoke('live:dismissRequest', requestId),
  voteSkipLiveSong: () => ipcRenderer.invoke('live:voteSkip'),
  pinLiveChatMessage: (messageId) => ipcRenderer.invoke('live:pinMessage', messageId),
  regenerateLiveRoomCode: () => ipcRenderer.invoke('live:regenerateCode'),

  saveExportFile: (opts) => ipcRenderer.invoke('export:saveFile', opts),
};

contextBridge.exposeInMainWorld('auva', api);
