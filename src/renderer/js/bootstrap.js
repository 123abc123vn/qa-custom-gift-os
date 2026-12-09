/**
 * QA Custom & Gift Desktop OS v3.0 — Bootstrap & Event Wiring
 */
(async function bootstrap() {
  const cfg = await window.qaOS.getConfig();
  window.QAApp.state.config = cfg;
  window.QAApp.state.pinnedApps = cfg.pinnedApps || [];

  // Apply persisted wallpaper, Eco Mode, and desktop widgets preference
  window.QAApp.applyWallpaper(cfg.wallpaper);
  window.QAApp.applyEcoModeUI(cfg.boost && cfg.boost.ecoMode);
  if (cfg.shell && cfg.shell.showWidgets === false) {
    document.getElementById('desktopWidgets').classList.add('hidden');
  }

  // Render desktop & dock and start live clock
  window.QAApp.renderDesktopAndDock();
  window.QAApp.startClock();

  // Initialize QA Music library & Trợ Lý AI QA
  await window.QAMusicUI.initLibrary();
  await window.QAAiUI.init();

  // Fetch initial telemetry & remote status
  const initStats = await window.qaOS.getBoostStats();
  if (initStats) window.QABoostUI.updateGlobalWidgets(initStats);
  const initRemote = await window.qaOS.getRemoteStatus();
  if (initRemote) window.QARemoteUI.updateTopIndicator(initRemote);

  // --- Top Bar Controls ---
  const qaMenu = document.getElementById('qaMenu');
  document.getElementById('qaMenuBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    qaMenu.classList.toggle('hidden');
  });

  qaMenu.querySelectorAll('[data-menu]').forEach((item) => {
    item.addEventListener('click', () => {
      qaMenu.classList.add('hidden');
      const act = item.dataset.menu;
      if (act === 'exit') window.qaOS.emergencyExit();
      else if (act === 'minimize') window.qaOS.minimizeToWindows();
      else if (act === 'lock') window.QAApp.showLockScreen();
      else window.QAApp.openApp(act);
    });
  });

  document.getElementById('aiTopBtn').addEventListener('click', () => window.QAAiUI.toggle());
  document.getElementById('boostTopBtn').addEventListener('click', () => window.QAApp.openApp('boost'));
  document.getElementById('ecoTopBtn').addEventListener('click', () => window.QABoostUI.toggleEcoMode());
  document.getElementById('remoteTopBtn').addEventListener('click', () => window.QAApp.openApp('remote'));
  document.getElementById('musicTopBtn').addEventListener('click', () => window.QAApp.openApp('music'));
  document.getElementById('emergencyExitBtn').addEventListener('click', () => window.qaOS.emergencyExit());

  // Lock screen unlock
  document.getElementById('unlockBtn').addEventListener('click', () => window.QAApp.tryUnlock());
  document.getElementById('lockPinInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') window.QAApp.tryUnlock();
  });

  // --- Desktop Right-Click Context Menu ---
  const ctxMenu = document.getElementById('contextMenu');
  document.getElementById('desktop').addEventListener('contextmenu', (e) => {
    if (e.target.closest('.window') || e.target.closest('.widget-card')) return;
    e.preventDefault();
    ctxMenu.style.left = `${Math.min(e.clientX, window.innerWidth - 270)}px`;
    ctxMenu.style.top = `${Math.min(e.clientY, window.innerHeight - 280)}px`;
    ctxMenu.classList.remove('hidden');
  });

  ctxMenu.querySelectorAll('[data-ctx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctxMenu.classList.add('hidden');
      const act = btn.dataset.ctx;
      if (act === 'wallpaper') window.QAApp.openApp('settings', { tab: 'wallpaper' });
      else if (act === 'update') window.QAApp.openApp('settings', { tab: 'update' });
      else if (act === 'ai') window.QAAiUI.open();
      else if (act === 'store') window.QAApp.openApp('store');
      else if (act === 'boost') window.QABoostUI.cleanNow();
      else if (act === 'hibernate') {
        const n = window.QAApp.hibernateBackgroundApps(true);
        window.QAApp.toast(n > 0 ? `❄️ Đã ngủ đông ${n} app nền!` : 'Chưa có app nền nào để ngủ đông.');
      } else if (act === 'widgets') {
        document.getElementById('desktopWidgets').classList.toggle('hidden');
      }
    });
  });

  document.addEventListener('click', () => {
    qaMenu.classList.add('hidden');
    ctxMenu.classList.add('hidden');
  });

  // Local keyboard fallback for Alt+Space & Esc
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'Space') {
      e.preventDefault();
      window.QAAiUI.toggle();
    } else if (e.key === 'Escape') {
      window.QAAiUI.close();
      qaMenu.classList.add('hidden');
      ctxMenu.classList.add('hidden');
    }
  });

  // --- IPC Event Listeners from Main Process ---
  window.qaOS.onToggleAiSpotlight(() => window.QAAiUI.toggle());
  window.qaOS.onBoostStats((stats) => window.QABoostUI.updateGlobalWidgets(stats));
  window.qaOS.onMusicProgress((prog) => window.QAMusicUI.onProgress(prog));
  window.qaOS.onCloudProgress((prog) => window.QACloudUI.onProgress(prog));
  window.qaOS.onRemoteStatus((status) => window.QARemoteUI.updateTopIndicator(status));

  window.qaOS.onRemoteCommand(({ action, payload }) => {
    if (action === 'open_app' && payload && payload.appId) {
      window.QAApp.openApp(payload.appId);
    } else if (action === 'close_all') {
      window.QAApp.closeAllWindows();
    } else if (action === 'lock_screen') {
      window.QAApp.showLockScreen();
    } else if (action === 'hibernate_bg') {
      window.QAApp.hibernateBackgroundApps(true);
    } else if (action === 'toggle_eco') {
      window.QABoostUI.toggleEcoMode();
    } else if (action === 'music' && payload) {
      if (payload.action === 'toggle') window.QAMusicUI.togglePlay();
      else if (payload.action === 'next') window.QAMusicUI.next();
      else if (payload.action === 'prev') window.QAMusicUI.prev();
    } else if (action === 'volume' && payload) {
      if (payload.mute) window.QAMusicUI.toggleMute();
      else if (payload.delta) window.QAMusicUI.setVolumeDelta(payload.delta);
    } else if (action === 'ai_prompt' && payload && payload.text) {
      window.QAAiUI.executePrompt(payload.text);
    }
  });

  // Background auto-hibernation checker (runs every 30s)
  setInterval(() => {
    const bCfg = window.QAApp.state.config && window.QAApp.state.config.boost;
    if (bCfg && bCfg.autoHibernate) {
      const n = window.QAApp.hibernateBackgroundApps(false);
      if (n > 0) window.QAApp.toast(`❄️ QA Boost tự động ngủ đông ${n} ứng dụng web ít hoạt động.`);
    }
  }, 30000);

  // Fade out boot splash smoothly
  setTimeout(() => {
    const splash = document.getElementById('bootSplash');
    if (splash) {
      splash.classList.add('fade-out');
      setTimeout(() => splash.remove(), 480);
    }
  }, 950);
})();
