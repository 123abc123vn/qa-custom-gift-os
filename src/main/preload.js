const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qaOS', {
  // System & Shell
  getConfig: () => ipcRenderer.invoke('os:get-config'),
  updateConfig: (section, partial) => ipcRenderer.invoke('os:update-config', section, partial),
  getSystemInfo: () => ipcRenderer.invoke('os:get-system-info'),
  emergencyExit: () => ipcRenderer.invoke('os:emergency-exit'),
  minimizeToWindows: () => ipcRenderer.invoke('os:minimize'),
  toggleFullscreenOverlay: (enabled) => ipcRenderer.invoke('os:set-fullscreen', enabled),
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('os:set-always-on-top', enabled),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('os:set-auto-launch', enabled),
  openExternal: (url) => ipcRenderer.invoke('os:open-external', url),

  // Wallpaper Crop/Save
  pickWallpaperImage: () => ipcRenderer.invoke('wallpaper:pick'),
  saveCroppedWallpaper: (dataUrl, meta) => ipcRenderer.invoke('wallpaper:save-cropped', dataUrl, meta),

  // Deep Settings OS Updater (.zip / .qaupdate / .exe)
  pickUpdatePackage: () => ipcRenderer.invoke('update:pick'),
  inspectUpdatePackage: (filePath) => ipcRenderer.invoke('update:inspect', filePath),
  applyUpdatePackage: (filePath) => ipcRenderer.invoke('update:apply', filePath),
  checkGitHubUpdate: () => ipcRenderer.invoke('update:check-github'),
  getUpdateHistory: () => ipcRenderer.invoke('update:history'),

  // QA Store (Windows App Scanner & .EXE Pin)
  scanWindowsApps: () => ipcRenderer.invoke('store:scan'),
  pickExeFile: () => ipcRenderer.invoke('store:pick-exe'),
  getPinnedApps: () => ipcRenderer.invoke('store:get-pinned'),
  pinApp: (appInfo) => ipcRenderer.invoke('store:pin', appInfo),
  unpinApp: (appId) => ipcRenderer.invoke('store:unpin', appId),
  launchExe: (exePath) => ipcRenderer.invoke('store:launch', exePath),

  // QA Music (Offline Library + YouTube Downloader)
  getMusicLibrary: () => ipcRenderer.invoke('music:library'),
  importMusicFiles: () => ipcRenderer.invoke('music:import'),
  downloadYouTubeMusic: (url) => ipcRenderer.invoke('music:download-yt', url),
  installYtDlp: () => ipcRenderer.invoke('music:install-ytdlp'),
  deleteTrack: (trackId) => ipcRenderer.invoke('music:delete', trackId),
  toggleFavoriteTrack: (trackId) => ipcRenderer.invoke('music:favorite', trackId),
  setMusicVolume: (vol) => ipcRenderer.invoke('music:volume', vol),
  onMusicProgress: (cb) => ipcRenderer.on('music:progress', (_, data) => cb(data)),

  // QA Personal Cloud (Drive/OneDrive/NAS/WebDAV + Full-PC Backup)
  getCloudState: () => ipcRenderer.invoke('cloud:state'),
  pickCloudFolder: (title) => ipcRenderer.invoke('cloud:pick-folder', title),
  addCloudVault: (payload) => ipcRenderer.invoke('cloud:add-vault', payload),
  removeCloudVault: (id) => ipcRenderer.invoke('cloud:remove-vault', id),
  toggleCloudVault: (id) => ipcRenderer.invoke('cloud:toggle-vault', id),
  listVaultFiles: (vaultId, subPath) => ipcRenderer.invoke('cloud:list-files', vaultId, subPath),
  uploadToVault: (vaultId) => ipcRenderer.invoke('cloud:upload', vaultId),
  updateBackupFolders: (folders) => ipcRenderer.invoke('cloud:backup-folders', folders),
  setCompressBackup: (enabled) => ipcRenderer.invoke('cloud:compress', enabled),
  runFullBackup: () => ipcRenderer.invoke('cloud:run-backup'),
  onCloudProgress: (cb) => ipcRenderer.on('cloud:progress', (_, data) => cb(data)),

  // QA Boost (50MB Cache Lock, Hibernate, Eco Mode)
  getBoostStats: () => ipcRenderer.invoke('boost:stats'),
  cleanCacheNow: () => ipcRenderer.invoke('boost:clean-cache'),
  setEcoMode: (enabled) => ipcRenderer.invoke('boost:eco-mode', enabled),
  updateBoostConfig: (partial) => ipcRenderer.invoke('boost:config', partial),
  onBoostStats: (cb) => ipcRenderer.on('boost:stats-update', (_, stats) => cb(stats)),

  // QA Remote (Offline Wi-Fi/Hotspot + QR + 4-digit PIN)
  getRemoteStatus: (selectedIp) => ipcRenderer.invoke('remote:status', selectedIp),
  startRemote: () => ipcRenderer.invoke('remote:start'),
  stopRemote: () => ipcRenderer.invoke('remote:stop'),
  regenerateRemotePin: () => ipcRenderer.invoke('remote:regen-pin'),
  onRemoteStatus: (cb) => ipcRenderer.on('remote:status-update', (_, s) => cb(s)),
  onRemoteCommand: (cb) => ipcRenderer.on('remote:ui-command', (_, cmd) => cb(cmd)),

  // Trợ Lý AI QA (Alt+Space, Voice, Zalo/FB Bridge)
  getAiConfig: () => ipcRenderer.invoke('ai:get-config'),
  updateAiConfig: (partial) => ipcRenderer.invoke('ai:update-config', partial),
  askAi: (prompt, contextSummary) => ipcRenderer.invoke('ai:ask', prompt, contextSummary),
  speakNative: (text) => ipcRenderer.invoke('ai:speak-native', text),
  onToggleAiSpotlight: (cb) => ipcRenderer.on('os:toggle-ai', () => cb())
});
