const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  session,
  shell,
  dialog,
  screen
} = require('electron');

const store = require('./store');
const AppScannerService = require('./services/appScanner');
const BoostService = require('./services/boostService');
const MusicService = require('./services/musicService');
const CloudService = require('./services/cloudService');
const UpdateService = require('./services/updateService');
const RemoteService = require('./services/remoteService');
const AIService = require('./services/aiService');

// QA Boost: Lock Chromium disk cache to 50MB (52,428,800 bytes) from startup!
app.commandLine.appendSwitch('disk-cache-size', '52428800');
app.commandLine.appendSwitch('media-cache-size', '26214400');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Single instance lock so only 1 Desktop OS overlay runs at once
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;
let appScanner = null;
let boostService = null;
let musicService = null;
let cloudService = null;
let updateService = null;
let remoteService = null;
let aiService = null;

// Clean Chrome User-Agent so Zalo Web, Canva, Facebook, KhungIn Studio & Đơn Hàng QA load flawlessly
const MODERN_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createMainWindow() {
  const shellCfg = store.get('shell') || {};
  const primary = screen.getPrimaryDisplay();
  const { width, height } = primary.bounds;

  mainWindow = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    frame: false,
    fullscreen: shellCfg.fullscreenOverlay !== false,
    alwaysOnTop: !!shellCfg.alwaysOnTop,
    backgroundColor: '#070b14',
    title: 'QA Custom & Gift Desktop OS v3.0',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      webSecurity: false,
      allowRunningInsecureContent: true
    }
  });

  mainWindow.setMenuBarVisibility(false);

  // Configure persistent session for embedded web apps (Đơn Hàng QA, Zalo, KhungIn, Canva, Facebook)
  const appSession = session.fromPartition('persist:qa-os-apps');
  appSession.setUserAgent(MODERN_CHROME_UA);
  session.defaultSession.setUserAgent(MODERN_CHROME_UA);

  // Allow mic/camera/notifications cleanly for Zalo Web, Canva & AI Voice
  const allowPerms = ['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'mediaKeySystem'];
  const permHandler = (_wc, permission, callback) => {
    callback(allowPerms.includes(permission));
  };
  appSession.setPermissionRequestHandler(permHandler);
  session.defaultSession.setPermissionRequestHandler(permHandler);

  // Handle popups inside webviews gracefully (e.g. Google/Facebook OAuth popups)
  mainWindow.webContents.on('did-attach-webview', (_event, wc) => {
    wc.setUserAgent(MODERN_CHROME_UA);
    wc.setWindowOpenHandler(({ url }) => {
      if (/accounts\.google|facebook\.com\/login|id\.zalo|canva\.com\/login|oauth|auth/i.test(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            webPreferences: { partition: 'persist:qa-os-apps' }
          }
        };
      }
      // Open regular external links cleanly inside OS or system browser
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();

  // Emergency Exit: Ctrl+Alt+Shift+Q (works even when webview or fullscreen overlay has focus!)
  const exitOk = globalShortcut.register('CommandOrControl+Alt+Shift+Q', () => {
    console.log('Emergency exit triggered via Ctrl+Alt+Shift+Q');
    if (boostService) boostService.stop();
    if (remoteService) remoteService.stop().catch(() => {});
    app.exit(0);
  });
  if (!exitOk) console.warn('Could not register Ctrl+Alt+Shift+Q shortcut');

  // Trợ Lý AI QA global shortcut: Alt+Space
  const aiOk = globalShortcut.register('Alt+Space', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      sendToRenderer('os:toggle-ai');
    }
  });
  if (!aiOk) console.warn('Could not register Alt+Space shortcut');
}

function setupIPC() {
  // --- OS & Shell ---
  ipcMain.handle('os:get-config', () => store.get());
  ipcMain.handle('os:update-config', (_e, section, partial) => store.set(section, partial));
  ipcMain.handle('os:get-system-info', () => ({
    version: app.getVersion() || '3.0.0',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    cpuModel: (os.cpus()[0] && os.cpus()[0].model) || 'CPU',
    cpuCores: os.cpus().length,
    totalRamGB: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
    dataDir: store.getDataDir()
  }));
  ipcMain.handle('os:emergency-exit', () => {
    if (boostService) boostService.stop();
    if (remoteService) remoteService.stop().catch(() => {});
    app.exit(0);
  });
  ipcMain.handle('os:minimize', () => {
    if (mainWindow) {
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
      mainWindow.minimize();
    }
  });
  ipcMain.handle('os:set-fullscreen', (_e, enabled) => {
    store.set('shell', { fullscreenOverlay: !!enabled });
    if (mainWindow) {
      mainWindow.setFullScreen(!!enabled);
      if (!enabled) mainWindow.maximize();
    }
    return { ok: true };
  });
  ipcMain.handle('os:set-always-on-top', (_e, enabled) => {
    store.set('shell', { alwaysOnTop: !!enabled });
    if (mainWindow) mainWindow.setAlwaysOnTop(!!enabled, 'screen-saver');
    return { ok: true };
  });
  ipcMain.handle('os:set-auto-launch', (_e, enabled) => {
    store.set('shell', { autoLaunch: !!enabled });
    try {
      app.setLoginItemSettings({ openAtLogin: !!enabled });
    } catch (_) {}
    return { ok: true };
  });
  ipcMain.handle('os:open-external', (_e, url) => shell.openExternal(url));

  // --- Wallpaper Pick & Save Cropped ---
  ipcMain.handle('wallpaper:pick', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Chọn hình nền để cắt & kéo trực tiếp',
      properties: ['openFile'],
      filters: [{ name: 'Hình ảnh', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }]
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    const filePath = res.filePaths[0];
    const ext = path.extname(filePath).slice(1).toLowerCase() || 'png';
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const b64 = fs.readFileSync(filePath).toString('base64');
    return { ok: true, filePath, dataUrl: `data:${mime};base64,${b64}` };
  });

  ipcMain.handle('wallpaper:save-cropped', (_e, dataUrl, meta) => {
    try {
      const m = String(dataUrl).match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (!m) return { ok: false, error: 'Dữ liệu ảnh cắt không hợp lệ.' };
      const ext = m[1] === 'jpeg' ? 'jpg' : 'png';
      const dest = store.getDataDir('wallpapers', `custom-wallpaper-${Date.now()}.${ext}`);
      fs.writeFileSync(dest, Buffer.from(m[2], 'base64'));
      const saved = store.set('wallpaper', {
        mode: 'custom',
        customPath: dest,
        ...(meta || {})
      });
      return { ok: true, path: dest, wallpaper: saved };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // --- Deep Settings OS Updater ---
  ipcMain.handle('update:pick', () => updateService.pickUpdatePackage(mainWindow));
  ipcMain.handle('update:inspect', (_e, fp) => updateService.inspectPackage(fp));
  ipcMain.handle('update:apply', (_e, fp) => updateService.applyPackage(fp));
  ipcMain.handle('update:check-github', () => updateService.checkGitHubRelease());
  ipcMain.handle('update:history', () => updateService.getHistory());

  // --- QA Store ---
  ipcMain.handle('store:scan', () => appScanner.scanInstalledApps());
  ipcMain.handle('store:pick-exe', () => appScanner.pickExeFile(mainWindow));
  ipcMain.handle('store:get-pinned', () => appScanner.getPinnedApps());
  ipcMain.handle('store:pin', (_e, info) => appScanner.pinApp(info));
  ipcMain.handle('store:unpin', (_e, id) => appScanner.unpinApp(id));
  ipcMain.handle('store:launch', (_e, exePath) => appScanner.launchApp(exePath));

  // --- QA Music ---
  ipcMain.handle('music:library', () => musicService.getLibrary());
  ipcMain.handle('music:import', () => musicService.importLocalFiles(mainWindow));
  ipcMain.handle('music:download-yt', (_e, url) => musicService.downloadYouTube(url));
  ipcMain.handle('music:install-ytdlp', () => musicService.ensureYtDlpEngine());
  ipcMain.handle('music:delete', (_e, id) => musicService.deleteTrack(id));
  ipcMain.handle('music:favorite', (_e, id) => musicService.toggleFavorite(id));
  ipcMain.handle('music:volume', (_e, v) => musicService.setVolume(v));

  // --- QA Personal Cloud ---
  ipcMain.handle('cloud:state', () => cloudService.getState());
  ipcMain.handle('cloud:pick-folder', (_e, title) => cloudService.pickFolder(mainWindow, title));
  ipcMain.handle('cloud:add-vault', (_e, payload) => cloudService.addVault(payload));
  ipcMain.handle('cloud:remove-vault', (_e, id) => cloudService.removeVault(id));
  ipcMain.handle('cloud:toggle-vault', (_e, id) => cloudService.toggleVault(id));
  ipcMain.handle('cloud:list-files', (_e, id, sub) => cloudService.listVaultFiles(id, sub));
  ipcMain.handle('cloud:upload', (_e, id) => cloudService.uploadFileToVault(id, mainWindow));
  ipcMain.handle('cloud:backup-folders', (_e, folders) => cloudService.updateBackupFolders(folders));
  ipcMain.handle('cloud:compress', (_e, en) => cloudService.setCompressBackup(en));
  ipcMain.handle('cloud:run-backup', () => cloudService.runFullBackup());

  // --- QA Boost ---
  ipcMain.handle('boost:stats', () => boostService.collectStats());
  ipcMain.handle('boost:clean-cache', () => boostService.clearCache('manual'));
  ipcMain.handle('boost:eco-mode', (_e, en) => boostService.setEcoMode(en));
  ipcMain.handle('boost:config', (_e, partial) => boostService.updateConfig(partial));

  // --- QA Remote ---
  ipcMain.handle('remote:status', (_e, ip) => remoteService.getStatus(ip));
  ipcMain.handle('remote:start', () => remoteService.start());
  ipcMain.handle('remote:stop', () => remoteService.stop());
  ipcMain.handle('remote:regen-pin', () => remoteService.regeneratePin());

  // --- Trợ Lý AI QA ---
  ipcMain.handle('ai:get-config', () => aiService.getConfig());
  ipcMain.handle('ai:update-config', (_e, partial) => aiService.updateConfig(partial));
  ipcMain.handle('ai:ask', (_e, prompt, ctx) => aiService.ask(prompt, ctx));
  ipcMain.handle('ai:speak-native', (_e, text) => {
    aiService.speakWindowsNative(text);
    return { ok: true };
  });
}

app.whenReady().then(async () => {
  store.init();

  appScanner = new AppScannerService(store);
  boostService = new BoostService(store, (stats) => sendToRenderer('boost:stats-update', stats));
  musicService = new MusicService(store, (prog) => sendToRenderer('music:progress', prog));
  cloudService = new CloudService(store, (prog) => sendToRenderer('cloud:progress', prog));
  updateService = new UpdateService(store);
  aiService = new AIService(store);

  remoteService = new RemoteService(
    store,
    async (action, payload) => {
      if (action === 'screenshot' && mainWindow && !mainWindow.isDestroyed()) {
        try {
          const img = await mainWindow.webContents.capturePage();
          return { ok: true, dataUrl: img.resize({ width: 720 }).toJPEG(65).toString('base64')
            ? `data:image/jpeg;base64,${img.resize({ width: 720 }).toJPEG(65).toString('base64')}`
            : '' };
        } catch (_) {
          return { ok: false };
        }
      }
      if (action === 'boost_clean') {
        const res = await boostService.clearCache('remote');
        sendToRenderer('remote:ui-command', { action: 'boost_clean', payload: res });
        return { ok: true, message: `Đã dọn ${res.freedMB || 0} MB cache!` };
      }
      sendToRenderer('remote:ui-command', { action, payload });
      return { ok: true, message: `Đã gửi lệnh ${action} tới QA OS` };
    },
    (status) => sendToRenderer('remote:status-update', status)
  );

  setupIPC();
  createMainWindow();
  registerShortcuts();
  boostService.start();

  // Start QA Remote automatically if enabled in config
  if ((store.get('remote') || {}).enabled !== false) {
    remoteService.start().catch(() => {});
  }
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (boostService) boostService.stop();
  if (remoteService) remoteService.stop().catch(() => {});
});
