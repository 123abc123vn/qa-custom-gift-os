/**
 * QA Custom & Gift Desktop OS v3.0 — Core Window Manager, Dock, Desktop Icons, Wallpaper & Shell
 */
(function () {
  const BUILTIN_APPS = [
    {
      id: 'donhang',
      name: 'Đơn Hàng QA',
      icon: '🛒',
      gradient: 'linear-gradient(135deg, #f59e0b, #ea580c)',
      type: 'webapp',
      url: 'https://wedshop16.pages.dev',
      defaultWidth: 1120,
      defaultHeight: 720,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'zalo',
      name: 'Zalo Web',
      icon: '💬',
      gradient: 'linear-gradient(135deg, #0068ff, #0284c7)',
      type: 'webapp',
      url: 'https://chat.zalo.me',
      defaultWidth: 1080,
      defaultHeight: 700,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'khungin',
      name: 'KhungIn Studio',
      icon: '🖼️',
      gradient: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
      type: 'webapp',
      url: 'https://khungin-studio.pages.dev',
      defaultWidth: 1160,
      defaultHeight: 740,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'canva',
      name: 'Canva',
      icon: '🎨',
      gradient: 'linear-gradient(135deg, #00c4cc, #7d2ae8)',
      type: 'webapp',
      url: 'https://www.canva.com',
      defaultWidth: 1180,
      defaultHeight: 740,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'facebook',
      name: 'Facebook',
      icon: '📘',
      gradient: 'linear-gradient(135deg, #1877f2, #1d4ed8)',
      type: 'webapp',
      url: 'https://www.facebook.com',
      defaultWidth: 1080,
      defaultHeight: 700,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'store',
      name: 'QA Store',
      icon: '🏪',
      gradient: 'linear-gradient(135deg, #10b981, #059669)',
      type: 'native',
      defaultWidth: 980,
      defaultHeight: 660,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'music',
      name: 'QA Music',
      icon: '🎵',
      gradient: 'linear-gradient(135deg, #f43f5e, #9333ea)',
      type: 'native',
      defaultWidth: 940,
      defaultHeight: 640,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'cloud',
      name: 'QA Personal Cloud',
      icon: '☁️',
      gradient: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
      type: 'native',
      defaultWidth: 1020,
      defaultHeight: 680,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'boost',
      name: 'QA Boost',
      icon: '🚀',
      gradient: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
      type: 'native',
      defaultWidth: 920,
      defaultHeight: 620,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'remote',
      name: 'QA Remote',
      icon: '📱',
      gradient: 'linear-gradient(135deg, #6366f1, #06b6d4)',
      type: 'native',
      defaultWidth: 860,
      defaultHeight: 600,
      inDock: true,
      onDesktop: true
    },
    {
      id: 'settings',
      name: 'Cài Đặt Sâu',
      icon: '⚙️',
      gradient: 'linear-gradient(135deg, #64748b, #334155)',
      type: 'native',
      defaultWidth: 980,
      defaultHeight: 670,
      inDock: true,
      onDesktop: true
    }
  ];

  const state = {
    config: null,
    pinnedApps: [],
    windows: new Map(), // appId -> { el, app, z, minimized, maximized, hibernated, lastActive, savedRect, webview }
    zTop: 100,
    focusedAppId: null,
    appRenderers: new Map()
  };

  function toast(message, duration = 3200) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function registerAppRenderer(appId, renderFn) {
    state.appRenderers.set(appId, renderFn);
  }

  function getAppMeta(appId) {
    return BUILTIN_APPS.find((a) => a.id === appId);
  }

  function applyWallpaper(wpCfg) {
    const bg = document.getElementById('wallpaperBg');
    const dim = document.getElementById('wallpaperDim');
    if (!bg) return;
    bg.className = 'wallpaper-bg';
    if (wpCfg && wpCfg.mode === 'custom' && wpCfg.customPath) {
      const normalized = wpCfg.customPath.replace(/\\/g, '/');
      const fileUrl = normalized.startsWith('file://') ? normalized : `file:///${normalized.replace(/^\/+/, '')}`;
      bg.style.backgroundImage = `url("${fileUrl}?t=${Date.now()}")`;
    } else {
      bg.style.backgroundImage = '';
      bg.classList.add(`preset-${(wpCfg && wpCfg.presetId) || 'aurora-gift'}`);
    }
    const blur = (wpCfg && Number(wpCfg.blur)) || 0;
    bg.style.filter = blur > 0 ? `blur(${blur}px)` : '';
    if (dim) {
      const d = wpCfg && wpCfg.dim !== undefined ? Number(wpCfg.dim) : 0.15;
      dim.style.background = `rgba(5, 8, 18, ${Math.max(0, Math.min(0.75, d))})`;
    }
  }

  function applyEcoModeUI(enabled) {
    document.body.classList.toggle('eco-mode', !!enabled);
    const btn = document.getElementById('ecoTopBtn');
    const lbl = document.getElementById('ecoTopLabel');
    if (btn) btn.classList.toggle('eco-on', !!enabled);
    if (lbl) lbl.textContent = enabled ? 'Eco: Bật' : 'Eco: Tắt';
  }

  function renderDesktopAndDock() {
    const desk = document.getElementById('desktopIcons');
    const dock = document.getElementById('dock');
    if (!desk || !dock) return;

    desk.innerHTML = '';
    dock.innerHTML = '';

    // Builtin apps
    for (const app of BUILTIN_APPS) {
      if (app.onDesktop) {
        const iconEl = document.createElement('div');
        iconEl.className = 'desk-icon';
        iconEl.title = `Mở ${app.name}`;
        iconEl.innerHTML = `
          <div class="desk-icon-box" style="background:${app.gradient}">${app.icon}</div>
          <div class="desk-icon-name">${app.name}</div>
        `;
        iconEl.addEventListener('dblclick', () => openApp(app.id));
        iconEl.addEventListener('click', (e) => {
          if (e.detail === 1) {
            // Single click opens after a short highlight or directly on touch
          }
        });
        desk.appendChild(iconEl);
      }

      if (app.inDock) {
        const dBtn = document.createElement('button');
        dBtn.className = 'dock-item';
        dBtn.dataset.dockApp = app.id;
        dBtn.title = app.name;
        dBtn.style.background = app.gradient;
        dBtn.innerHTML = `${app.icon}<span class="dock-dot"></span>`;
        dBtn.addEventListener('click', () => toggleOrFocusApp(app.id));
        dock.appendChild(dBtn);
      }
    }

    // Pinned Windows .EXE apps from QA Store
    const pinned = state.pinnedApps || [];
    if (pinned.length > 0) {
      const sep = document.createElement('div');
      sep.className = 'dock-sep';
      dock.appendChild(sep);

      for (const p of pinned) {
        const iconContent = p.iconDataUrl
          ? `<img src="${p.iconDataUrl}" alt="" />`
          : '🪟';

        if (p.pinToDesktop !== false) {
          const el = document.createElement('div');
          el.className = 'desk-icon';
          el.title = `Chạy ${p.name}\n${p.exePath || ''}`;
          el.innerHTML = `
            <div class="desk-icon-box" style="background:linear-gradient(135deg,#1e293b,#0f172a);border:1px solid rgba(56,189,248,0.35)">${iconContent}</div>
            <div class="desk-icon-name">${p.name}</div>
          `;
          el.addEventListener('dblclick', () => launchPinnedExe(p));
          desk.appendChild(el);
        }

        if (p.pinToDock !== false) {
          const btn = document.createElement('button');
          btn.className = 'dock-item';
          btn.title = `${p.name} (.EXE)`;
          btn.style.background = 'linear-gradient(135deg,#1e293b,#0f172a)';
          btn.innerHTML = `${iconContent}<span class="dock-dot"></span>`;
          btn.addEventListener('click', () => launchPinnedExe(p));
          dock.appendChild(btn);
        }
      }
    }

    // AI QA Button in Dock
    const sepAi = document.createElement('div');
    sepAi.className = 'dock-sep';
    dock.appendChild(sepAi);

    const aiBtn = document.createElement('button');
    aiBtn.className = 'dock-item';
    aiBtn.title = 'Trợ Lý AI QA (Alt+Space)';
    aiBtn.style.background = 'linear-gradient(135deg,#06b6d4,#6366f1,#ec4899)';
    aiBtn.innerHTML = '✨';
    aiBtn.addEventListener('click', () => window.QAAiUI && window.QAAiUI.toggle());
    dock.appendChild(aiBtn);

    updateDockIndicators();
  }

  async function launchPinnedExe(appInfo) {
    toast(`Đang khởi chạy ${appInfo.name}...`);
    const res = await window.qaOS.launchExe(appInfo.exePath);
    if (!res.ok) {
      toast(`Không thể mở ${appInfo.name}: ${res.error || 'Lỗi hệ thống'}`);
    }
  }

  function updateDockIndicators() {
    document.querySelectorAll('.dock-item[data-dock-app]').forEach((el) => {
      const id = el.dataset.dockApp;
      const win = state.windows.get(id);
      el.classList.toggle('running', !!win);
      el.classList.toggle('hibernated', !!(win && win.hibernated));
    });
  }

  function focusWindow(appId) {
    const win = state.windows.get(appId);
    if (!win) return;
    if (win.minimized) {
      win.minimized = false;
      win.el.classList.remove('minimized');
    }
    if (win.hibernated && win.app.type === 'webapp' && window.QAWebApps) {
      window.QAWebApps.wake(appId);
    }
    state.zTop += 1;
    win.z = state.zTop;
    win.el.style.zIndex = String(win.z);
    win.lastActive = Date.now();
    state.focusedAppId = appId;

    for (const [id, w] of state.windows) {
      w.el.classList.toggle('focused', id === appId);
    }
    const label = document.getElementById('activeAppLabel');
    if (label) label.textContent = `${win.app.icon} ${win.app.name}`;
  }

  function toggleOrFocusApp(appId) {
    const win = state.windows.get(appId);
    if (!win) return openApp(appId);
    if (win.minimized) {
      focusWindow(appId);
    } else if (state.focusedAppId === appId) {
      minimizeWindow(appId);
    } else {
      focusWindow(appId);
    }
  }

  function openApp(appId, options = {}) {
    const app = getAppMeta(appId);
    if (!app) return null;

    if (state.windows.has(appId)) {
      focusWindow(appId);
      if (options.tab && appId === 'settings' && window.QASettingsUI) {
        window.QASettingsUI.switchTab(options.tab);
      }
      return state.windows.get(appId);
    }

    const layer = document.getElementById('windowLayer');
    const vw = window.innerWidth;
    const vh = window.innerHeight - 38;
    const w = Math.min(app.defaultWidth || 960, vw - 40);
    const h = Math.min(app.defaultHeight || 640, vh - 105);
    const offset = (state.windows.size % 6) * 26;
    const left = Math.max(18, Math.round((vw - w) / 2) + offset - 40);
    const top = Math.max(12, Math.round((vh - h - 75) / 2) + offset - 20);

    const winEl = document.createElement('section');
    winEl.className = 'window';
    winEl.dataset.appId = appId;
    winEl.style.width = `${w}px`;
    winEl.style.height = `${h}px`;
    winEl.style.left = `${left}px`;
    winEl.style.top = `${top}px`;

    const sleepBtnHtml = app.type === 'webapp'
      ? `<button class="win-btn" data-action="hibernate" title="Ngủ đông app giải phóng RAM">❄️</button>`
      : '';

    winEl.innerHTML = `
      <div class="win-titlebar">
        <div class="win-title-left">
          <span>${app.icon}</span>
          <span class="win-title-text">${app.name}</span>
          <span class="win-badge-sleep hidden">Đang ngủ đông</span>
        </div>
        <div class="win-controls">
          ${sleepBtnHtml}
          <button class="win-btn" data-action="minimize" title="Thu nhỏ">─</button>
          <button class="win-btn" data-action="maximize" title="Phóng to / Khôi phục">▢</button>
          <button class="win-btn close" data-action="close" title="Đóng cửa sổ">✕</button>
        </div>
      </div>
      <div class="win-body"></div>
      <div class="win-resize-handle"></div>
    `;

    layer.appendChild(winEl);

    const winObj = {
      id: appId,
      app,
      el: winEl,
      bodyEl: winEl.querySelector('.win-body'),
      z: ++state.zTop,
      minimized: false,
      maximized: false,
      hibernated: false,
      lastActive: Date.now(),
      webview: null,
      lastUrl: app.url || ''
    };
    state.windows.set(appId, winObj);

    // Bind focus & window controls
    winEl.addEventListener('mousedown', () => focusWindow(appId));
    winEl.querySelector('[data-action="minimize"]').addEventListener('click', (e) => {
      e.stopPropagation();
      minimizeWindow(appId);
    });
    winEl.querySelector('[data-action="maximize"]').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMaximizeWindow(appId);
    });
    winEl.querySelector('[data-action="close"]').addEventListener('click', (e) => {
      e.stopPropagation();
      closeWindow(appId);
    });
    const hibBtn = winEl.querySelector('[data-action="hibernate"]');
    if (hibBtn) {
      hibBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.QAWebApps) window.QAWebApps.hibernate(appId);
      });
    }

    setupDrag(winEl, winEl.querySelector('.win-titlebar'), winObj);
    setupResize(winEl, winEl.querySelector('.win-resize-handle'), winObj);

    // Render content
    if (app.type === 'webapp' && window.QAWebApps) {
      window.QAWebApps.mount(winObj);
    } else if (state.appRenderers.has(appId)) {
      state.appRenderers.get(appId)(winObj.bodyEl, options);
    }

    focusWindow(appId);
    updateDockIndicators();
    return winObj;
  }

  function minimizeWindow(appId) {
    const win = state.windows.get(appId);
    if (!win) return;
    win.minimized = true;
    win.el.classList.add('minimized');
    win.el.classList.remove('focused');
    if (state.focusedAppId === appId) {
      state.focusedAppId = null;
      const label = document.getElementById('activeAppLabel');
      if (label) label.textContent = 'Màn hình chính';
    }
  }

  function toggleMaximizeWindow(appId) {
    const win = state.windows.get(appId);
    if (!win) return;
    win.maximized = !win.maximized;
    win.el.classList.toggle('maximized', win.maximized);
  }

  function closeWindow(appId) {
    const win = state.windows.get(appId);
    if (!win) return;
    win.el.remove();
    state.windows.delete(appId);
    if (state.focusedAppId === appId) {
      state.focusedAppId = null;
      const label = document.getElementById('activeAppLabel');
      if (label) label.textContent = 'Màn hình chính';
    }
    updateDockIndicators();
  }

  function closeAllWindows() {
    for (const id of Array.from(state.windows.keys())) {
      closeWindow(id);
    }
  }

  function setupDrag(winEl, handle, winObj) {
    let dragging = false;
    let startX = 0, startY = 0, origL = 0, origT = 0;

    handle.addEventListener('dblclick', () => toggleMaximizeWindow(winObj.id));
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button') || winObj.maximized) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      origL = winEl.offsetLeft;
      origT = winEl.offsetTop;
      // Prevent webview from stealing mousemove while dragging
      document.querySelectorAll('webview').forEach((wv) => (wv.style.pointerEvents = 'none'));
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const nx = Math.max(-winEl.offsetWidth + 120, Math.min(window.innerWidth - 120, origL + (e.clientX - startX)));
      const ny = Math.max(0, Math.min(window.innerHeight - 100, origT + (e.clientY - startY)));
      winEl.style.left = `${nx}px`;
      winEl.style.top = `${ny}px`;
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      document.querySelectorAll('webview').forEach((wv) => (wv.style.pointerEvents = 'auto'));
    });
  }

  function setupResize(winEl, handle, winObj) {
    let resizing = false;
    let startX = 0, startY = 0, startW = 0, startH = 0;

    handle.addEventListener('mousedown', (e) => {
      if (winObj.maximized) return;
      e.stopPropagation();
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startW = winEl.offsetWidth;
      startH = winEl.offsetHeight;
      document.querySelectorAll('webview').forEach((wv) => (wv.style.pointerEvents = 'none'));
    });

    window.addEventListener('mousemove', (e) => {
      if (!resizing) return;
      const nw = Math.max(440, startW + (e.clientX - startX));
      const nh = Math.max(320, startH + (e.clientY - startY));
      winEl.style.width = `${nw}px`;
      winEl.style.height = `${nh}px`;
    });

    window.addEventListener('mouseup', () => {
      if (!resizing) return;
      resizing = false;
      document.querySelectorAll('webview').forEach((wv) => (wv.style.pointerEvents = 'auto'));
    });
  }

  function hibernateBackgroundApps(forceAllBackground = true) {
    let count = 0;
    const cfg = (state.config && state.config.boost) || {};
    const idleMs = (cfg.hibernateMinutes || 5) * 60 * 1000;
    const now = Date.now();

    for (const [id, win] of state.windows) {
      if (win.app.type !== 'webapp' || win.hibernated) continue;
      const isBg = win.minimized || state.focusedAppId !== id;
      if (isBg && (forceAllBackground || now - win.lastActive >= idleMs)) {
        if (window.QAWebApps) {
          window.QAWebApps.hibernate(id);
          count++;
        }
      }
    }
    return count;
  }

  function showLockScreen() {
    const ls = document.getElementById('lockScreen');
    const pinWrap = document.getElementById('lockPinWrap');
    const pinInp = document.getElementById('lockPinInput');
    const pin = (state.config && state.config.shell && state.config.shell.lockPin) || '';
    if (pinWrap) pinWrap.classList.toggle('hidden', !pin);
    if (pinInp) pinInp.value = '';
    if (ls) ls.classList.remove('hidden');
  }

  function tryUnlock() {
    const pin = (state.config && state.config.shell && state.config.shell.lockPin) || '';
    const pinInp = document.getElementById('lockPinInput');
    if (pin && pinInp && pinInp.value !== pin) {
      toast('Sai mã PIN mở khóa!');
      return;
    }
    document.getElementById('lockScreen').classList.add('hidden');
  }

  function startClock() {
    const tick = () => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      const dateStr = now.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
      const c1 = document.getElementById('clockDisplay');
      const c2 = document.getElementById('widgetTime');
      const c3 = document.getElementById('widgetDate');
      const c4 = document.getElementById('lockTime');
      if (c1) c1.textContent = timeStr;
      if (c2) c2.textContent = timeStr;
      if (c3) c3.textContent = dateStr;
      if (c4) c4.textContent = timeStr;
    };
    tick();
    setInterval(tick, 1000);
  }

  window.QAApp = {
    BUILTIN_APPS,
    state,
    toast,
    registerAppRenderer,
    applyWallpaper,
    applyEcoModeUI,
    renderDesktopAndDock,
    updateDockIndicators,
    openApp,
    focusWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    closeWindow,
    closeAllWindows,
    hibernateBackgroundApps,
    showLockScreen,
    tryUnlock,
    startClock,
    setPinnedApps(list) {
      state.pinnedApps = list || [];
      renderDesktopAndDock();
    },
    getOpenAppsSummary() {
      return Array.from(state.windows.values()).map((w) => ({
        id: w.id,
        name: w.app.name,
        type: w.app.type,
        minimized: w.minimized,
        hibernated: w.hibernated,
        focused: state.focusedAppId === w.id
      }));
    }
  };
})();
