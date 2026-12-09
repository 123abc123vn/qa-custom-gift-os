/**
 * Cài Đặt Sâu (Deep Settings):
 * - Tab Hình nền: Preset Gallery + Interactive Drag/Crop/Zoom HTML5 Canvas Wallpaper Editor
 * - Tab Cập nhật OS: Tải/chọn file .zip / .qaupdate / .exe + Kiểm tra GitHub Releases + Lịch sử cập nhật
 * - Tab Hệ thống & Bảo mật: Đè Windows Fullscreen, Always on Top, Auto-Start, PIN khóa màn hình, Ctrl+Alt+Shift+Q
 * - Tab Giới thiệu: Thông tin phần cứng & hệ điều hành QA Custom & Gift OS v3.0
 */
(function () {
  let rootEl = null;
  let activeTab = 'wallpaper';

  // Interactive Wallpaper Cropper State
  const cropper = {
    img: null,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    aspect: '16:9',
    blur: 0,
    dim: 0.15,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    origX: 0,
    origY: 0
  };

  let inspectedUpdate = null;

  const PRESETS = [
    { id: 'aurora-gift', name: 'Aurora Gift', cls: 'preset-aurora-gift' },
    { id: 'midnight-cyber', name: 'Midnight Cyber', cls: 'preset-midnight-cyber' },
    { id: 'emerald-zen', name: 'Emerald Zen', cls: 'preset-emerald-zen' },
    { id: 'sunset-studio', name: 'Sunset Studio', cls: 'preset-sunset-studio' },
    { id: 'royal-gold', name: 'Royal Gold', cls: 'preset-royal-gold' }
  ];

  function render(container, options = {}) {
    rootEl = container;
    activeTab = options.tab || 'wallpaper';
    const cfg = window.QAApp.state.config || {};
    cropper.blur = (cfg.wallpaper && cfg.wallpaper.blur) || 0;
    cropper.dim = (cfg.wallpaper && cfg.wallpaper.dim) ?? 0.15;

    container.innerHTML = `
      <div class="app-shell">
        <aside class="app-sidebar">
          <button class="app-nav-btn" data-stab="wallpaper">🖼️ Hình nền &amp; Cắt/Kéo</button>
          <button class="app-nav-btn" data-stab="update">⬆️ Cập nhật OS (.zip/.qaupdate/.exe)</button>
          <button class="app-nav-btn" data-stab="system">🛡️ Hệ thống &amp; Bảo mật</button>
          <button class="app-nav-btn" data-stab="about">ℹ️ Giới thiệu QA OS v3.0</button>
        </aside>
        <div id="settingsPane" class="app-content"></div>
      </div>
    `;

    container.querySelectorAll('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.stab));
    });

    switchTab(activeTab);
  }

  function switchTab(tab) {
    activeTab = tab;
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-stab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.stab === tab);
    });
    const pane = rootEl.querySelector('#settingsPane');
    if (tab === 'wallpaper') renderWallpaperTab(pane);
    else if (tab === 'update') renderUpdateTab(pane);
    else if (tab === 'system') renderSystemTab(pane);
    else renderAboutTab(pane);
  }

  function renderWallpaperTab(pane) {
    const wp = (window.QAApp.state.config && window.QAApp.state.config.wallpaper) || {};

    pane.innerHTML = `
      <div class="section-card">
        <h3>Kho hình nền có sẵn QA Studio</h3>
        <p class="muted">Chọn nhanh giao diện có sẵn hoặc tải ảnh từ máy để cắt &amp; kéo vị trí trực tiếp bên dưới.</p>
        <div class="preset-grid">
          ${PRESETS.map((p) => `
            <div class="preset-tile ${p.cls} ${wp.mode !== 'custom' && wp.presetId === p.id ? 'selected' : ''}" data-preset="${p.id}">
              ${p.name}
            </div>
          `).join('')}
        </div>
      </div>

      <div class="section-card">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <h3>Cắt &amp; Kéo hình nền trực tiếp (Interactive Crop/Pan)</h3>
            <p class="muted" style="margin-bottom:0;">Kéo chuột trực tiếp trên ảnh để căn khung, phóng to/thu nhỏ và bấm Áp dụng.</p>
          </div>
          <div class="row-gap">
            <button id="wpPickBtn" class="btn-secondary">📂 Chọn ảnh từ máy tính</button>
            <button id="wpApplyCropBtn" class="btn-primary">✂️ Cắt &amp; Áp dụng hình nền</button>
          </div>
        </div>

        <div id="cropperStage" class="cropper-stage">
          <canvas id="cropCanvas" width="960" height="540"></canvas>
          <div class="cropper-hint">Kéo ảnh bằng chuột để căn khung cắt • Lăn chuột hoặc thanh trượt để Zoom</div>
        </div>

        <div class="grid-3" style="margin-top:12px;">
          <div>
            <label style="font-size:12px;color:#94a3b8;">Phóng to (Zoom): <strong id="zoomVal">100%</strong></label>
            <input id="wpZoomRange" type="range" min="1" max="3" step="0.02" value="${cropper.scale}" style="width:100%;" />
          </div>
          <div>
            <label style="font-size:12px;color:#94a3b8;">Làm mờ nền (Blur): <strong id="blurVal">${cropper.blur}px</strong></label>
            <input id="wpBlurRange" type="range" min="0" max="16" step="1" value="${cropper.blur}" style="width:100%;" />
          </div>
          <div>
            <label style="font-size:12px;color:#94a3b8;">Độ tối lớp phủ (Dim): <strong id="dimVal">${Math.round(cropper.dim * 100)}%</strong></label>
            <input id="wpDimRange" type="range" min="0" max="0.65" step="0.05" value="${cropper.dim}" style="width:100%;" />
          </div>
        </div>

        <div class="row-between" style="margin-top:10px;">
          <div class="row-gap">
            <span style="font-size:12px;color:#94a3b8;">Tỉ lệ khung cắt:</span>
            <button class="mini-btn" data-aspect="16:9">16:9 Chuẩn</button>
            <button class="mini-btn" data-aspect="16:10">16:10 Laptop</button>
            <button class="mini-btn" data-aspect="21:9">21:9 UltraWide</button>
            <button class="mini-btn" id="wpResetCropBtn">↺ Đặt lại vị trí</button>
          </div>
          <button class="mini-btn" id="wpSaveEffectsBtn">💾 Lưu độ mờ/tối hiện tại</button>
        </div>
      </div>
    `;

    // Preset click
    pane.querySelectorAll('[data-preset]').forEach((tile) => {
      tile.addEventListener('click', async () => {
        const presetId = tile.dataset.preset;
        const updated = await window.qaOS.updateConfig('wallpaper', {
          mode: 'preset',
          presetId,
          blur: cropper.blur,
          dim: cropper.dim
        });
        window.QAApp.state.config.wallpaper = updated;
        window.QAApp.applyWallpaper(updated);
        pane.querySelectorAll('[data-preset]').forEach((t) => t.classList.toggle('selected', t.dataset.preset === presetId));
        window.QAApp.toast(`Đã đổi hình nền: ${presetId}`);
      });
    });

    const canvas = pane.querySelector('#cropCanvas');
    const stage = pane.querySelector('#cropperStage');
    const zoomRange = pane.querySelector('#wpZoomRange');
    const blurRange = pane.querySelector('#wpBlurRange');
    const dimRange = pane.querySelector('#wpDimRange');

    const drawCropper = () => {
      const ctx = canvas.getContext('2d');
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#060a14';
      ctx.fillRect(0, 0, W, H);

      if (!cropper.img) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 20px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Nhấn "Chọn ảnh từ máy tính" để bắt đầu cắt & kéo hình nền trực tiếp', W / 2, H / 2);
        return;
      }

      const img = cropper.img;
      const baseScale = Math.max(W / img.width, H / img.height);
      const drawW = img.width * baseScale * cropper.scale;
      const drawH = img.height * baseScale * cropper.scale;
      const x = (W - drawW) / 2 + cropper.offsetX;
      const y = (H - drawH) / 2 + cropper.offsetY;

      ctx.save();
      if (cropper.blur > 0) ctx.filter = `blur(${cropper.blur}px)`;
      ctx.drawImage(img, x, y, drawW, drawH);
      ctx.restore();

      // Overlay dim preview
      ctx.fillStyle = `rgba(5, 8, 18, ${cropper.dim})`;
      ctx.fillRect(0, 0, W, H);

      // Draw Rule-of-thirds crop guides
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo((W / 3) * i, 0);
        ctx.lineTo((W / 3) * i, H);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, (H / 3) * i);
        ctx.lineTo(W, (H / 3) * i);
        ctx.stroke();
      }
    };

    stage.addEventListener('mousedown', (e) => {
      if (!cropper.img) return;
      cropper.dragging = true;
      cropper.dragStartX = e.clientX;
      cropper.dragStartY = e.clientY;
      cropper.origX = cropper.offsetX;
      cropper.origY = cropper.offsetY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!cropper.dragging) return;
      cropper.offsetX = cropper.origX + (e.clientX - cropper.dragStartX) * 1.6;
      cropper.offsetY = cropper.origY + (e.clientY - cropper.dragStartY) * 1.6;
      drawCropper();
    });
    window.addEventListener('mouseup', () => { cropper.dragging = false; });

    stage.addEventListener('wheel', (e) => {
      if (!cropper.img) return;
      e.preventDefault();
      cropper.scale = Math.max(1, Math.min(3, cropper.scale + (e.deltaY < 0 ? 0.08 : -0.08)));
      zoomRange.value = String(cropper.scale);
      pane.querySelector('#zoomVal').textContent = `${Math.round(cropper.scale * 100)}%`;
      drawCropper();
    }, { passive: false });

    zoomRange.addEventListener('input', () => {
      cropper.scale = parseFloat(zoomRange.value);
      pane.querySelector('#zoomVal').textContent = `${Math.round(cropper.scale * 100)}%`;
      drawCropper();
    });

    blurRange.addEventListener('input', () => {
      cropper.blur = parseInt(blurRange.value, 10);
      pane.querySelector('#blurVal').textContent = `${cropper.blur}px`;
      drawCropper();
    });

    dimRange.addEventListener('input', () => {
      cropper.dim = parseFloat(dimRange.value);
      pane.querySelector('#dimVal').textContent = `${Math.round(cropper.dim * 100)}%`;
      drawCropper();
    });

    pane.querySelectorAll('[data-aspect]').forEach((b) => {
      b.addEventListener('click', () => {
        cropper.aspect = b.dataset.aspect;
        if (cropper.aspect === '16:10') { canvas.width = 960; canvas.height = 600; }
        else if (cropper.aspect === '21:9') { canvas.width = 1050; canvas.height = 450; }
        else { canvas.width = 960; canvas.height = 540; }
        drawCropper();
      });
    });

    pane.querySelector('#wpResetCropBtn').addEventListener('click', () => {
      cropper.scale = 1;
      cropper.offsetX = 0;
      cropper.offsetY = 0;
      zoomRange.value = '1';
      pane.querySelector('#zoomVal').textContent = '100%';
      drawCropper();
    });

    pane.querySelector('#wpSaveEffectsBtn').addEventListener('click', async () => {
      const updated = await window.qaOS.updateConfig('wallpaper', { blur: cropper.blur, dim: cropper.dim });
      window.QAApp.state.config.wallpaper = updated;
      window.QAApp.applyWallpaper(updated);
      window.QAApp.toast('Đã lưu hiệu ứng độ mờ & độ tối hình nền!');
    });

    pane.querySelector('#wpPickBtn').addEventListener('click', async () => {
      const res = await window.qaOS.pickWallpaperImage();
      if (!res || !res.ok) return;
      const img = new Image();
      img.onload = () => {
        cropper.img = img;
        cropper.scale = 1;
        cropper.offsetX = 0;
        cropper.offsetY = 0;
        zoomRange.value = '1';
        pane.querySelector('#zoomVal').textContent = '100%';
        drawCropper();
        window.QAApp.toast('Đã nạp ảnh! Kéo chuột trên ảnh để căn vùng cắt.');
      };
      img.src = res.dataUrl;
    });

    pane.querySelector('#wpApplyCropBtn').addEventListener('click', async () => {
      if (!cropper.img) {
        return window.QAApp.toast('Hãy bấm "Chọn ảnh từ máy tính" trước khi cắt hình nền!');
      }
      // Render clean HD 1920x1080 output without gridlines
      const out = document.createElement('canvas');
      out.width = 1920;
      out.height = Math.round(1920 * (canvas.height / canvas.width));
      const octx = out.getContext('2d');
      const img = cropper.img;
      const baseScale = Math.max(out.width / img.width, out.height / img.height);
      const drawW = img.width * baseScale * cropper.scale;
      const drawH = img.height * baseScale * cropper.scale;
      const ratioX = out.width / canvas.width;
      const ratioY = out.height / canvas.height;
      const x = (out.width - drawW) / 2 + cropper.offsetX * ratioX;
      const y = (out.height - drawH) / 2 + cropper.offsetY * ratioY;
      octx.drawImage(img, x, y, drawW, drawH);

      const dataUrl = out.toDataURL('image/png');
      const saved = await window.qaOS.saveCroppedWallpaper(dataUrl, {
        blur: cropper.blur,
        dim: cropper.dim,
        crop: { scale: cropper.scale, offsetX: cropper.offsetX, offsetY: cropper.offsetY, aspect: cropper.aspect }
      });
      if (saved.ok) {
        window.QAApp.state.config.wallpaper = saved.wallpaper;
        window.QAApp.applyWallpaper(saved.wallpaper);
        window.QAApp.toast('✂️ Đã cắt và áp dụng hình nền HD thành công!');
      } else {
        window.QAApp.toast('Lỗi lưu hình nền: ' + saved.error);
      }
    });

    drawCropper();
  }

  async function renderUpdateTab(pane) {
    const history = await window.qaOS.getUpdateHistory();

    pane.innerHTML = `
      <div class="section-card">
        <div class="row-between">
          <div>
            <h3>Cập nhật Hệ điều hành QA Custom &amp; Gift OS</h3>
            <p class="muted" style="margin-bottom:0;">Phiên bản hiện tại: <strong>v3.0.0</strong> • Hỗ trợ cập nhật offline bằng gói <code>.zip</code>, <code>.qaupdate</code>, <code>.exe</code> hoặc trực tuyến qua GitHub Releases.</p>
          </div>
          <button id="checkGhBtn" class="btn-secondary">🌐 Kiểm tra GitHub Releases</button>
        </div>
        <div id="ghReleaseResult" style="margin-top:10px;font-size:12.5px;color:#94a3b8;"></div>
      </div>

      <div class="section-card">
        <h3>Tải / Chọn gói cập nhật thủ công (.zip / .qaupdate / .exe)</h3>
        <div id="updateDropzone" class="dropzone">
          <div style="font-size:34px;margin-bottom:6px;">📦</div>
          <div style="font-weight:700;font-size:14px;">Kéo thả file <code>.zip</code>, <code>.qaupdate</code> hoặc <code>.exe</code> vào đây</div>
          <div style="font-size:12px;color:#94a3b8;margin:6px 0 12px;">Hoặc nhấn nút bên dưới để chọn file từ máy tính</div>
          <button id="pickUpdateBtn" class="btn-primary">📂 Chọn gói cập nhật (.zip / .qaupdate / .exe)</button>
        </div>
        <div id="updateInspectBox" class="update-pkg-box hidden"></div>
      </div>

      <div class="section-card">
        <h3>Lịch sử cập nhật OS</h3>
        <div class="track-list">
          ${(history || []).map((h) => `
            <div class="file-row">
              <div>
                <strong>v${h.version}</strong> — ${h.source}
                <div style="font-size:11px;color:#94a3b8;">Ngày: ${h.date} • Loại: ${(h.type || '').toUpperCase()} ${h.sha256 ? `• SHA256: ${h.sha256}...` : ''}</div>
              </div>
              <span class="pill-mini">${h.status || 'ok'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const showInspected = (info) => {
      const box = pane.querySelector('#updateInspectBox');
      if (!info || !info.ok) {
        box.classList.remove('hidden');
        box.innerHTML = `<div style="color:#fca5a5;">❌ ${(info && info.error) || 'Không đọc được gói cập nhật.'}</div>`;
        return;
      }
      inspectedUpdate = info;
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="row-between">
          <div>
            <strong>${info.fileName}</strong> (${info.sizeMB} MB • ${info.ext.toUpperCase()})
            <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">${info.summary}</div>
            <div style="font-size:11px;color:#64748b;margin-top:3px;">SHA-256: ${info.sha256}</div>
          </div>
          <button id="applyUpdateBtn" class="btn-primary" ${info.valid ? '' : 'disabled'}>⚡ Cài đặt bản cập nhật này</button>
        </div>
      `;
      box.querySelector('#applyUpdateBtn').addEventListener('click', async () => {
        const res = await window.qaOS.applyUpdatePackage(info.filePath);
        if (res.ok) {
          window.QAApp.toast(res.message, 4500);
          renderUpdateTab(pane);
        } else {
          window.QAApp.toast('Lỗi cập nhật: ' + res.error, 4500);
        }
      });
    };

    pane.querySelector('#pickUpdateBtn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const info = await window.qaOS.pickUpdatePackage();
      if (info && !info.canceled) showInspected(info);
    });

    const dz = pane.querySelector('#updateDropzone');
    dz.addEventListener('click', async () => {
      const info = await window.qaOS.pickUpdatePackage();
      if (info && !info.canceled) showInspected(info);
    });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', async (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.path) {
        const info = await window.qaOS.inspectUpdatePackage(file.path);
        showInspected(info);
      }
    });

    pane.querySelector('#checkGhBtn').addEventListener('click', async () => {
      const out = pane.querySelector('#ghReleaseResult');
      out.textContent = 'Đang kết nối GitHub 123abc123vn/qa-custom-gift-os...';
      const res = await window.qaOS.checkGitHubRelease();
      if (res.ok) {
        out.innerHTML = `✅ Bản mới nhất trên GitHub: <strong>${res.latestTag}</strong> (${res.releaseName || ''}) — <a href="#" id="openGhDl" style="color:#38bdf8;">Tải QA-Custom-Gift-OS-Portable.exe</a>`;
        out.querySelector('#openGhDl').addEventListener('click', (ev) => {
          ev.preventDefault();
          window.qaOS.openExternal(res.downloadUrl);
        });
      } else {
        out.textContent = `Không thể kiểm tra trực tuyến: ${res.error}. Bạn vẫn có thể cập nhật Offline bằng file .zip/.qaupdate/.exe!`;
      }
    });
  }

  function renderSystemTab(pane) {
    const sh = (window.QAApp.state.config && window.QAApp.state.config.shell) || {};
    pane.innerHTML = `
      <div class="section-card">
        <h3>Chế độ Hệ điều hành đè Windows</h3>
        <div style="display:flex;flex-direction:column;gap:12px;margin-top:10px;">
          <label class="checkbox-inline">
            <input id="chkFullscreen" type="checkbox" ${sh.fullscreenOverlay !== false ? 'checked' : ''} />
            <span>Đè toàn màn hình không viền (Frameless Fullscreen Overlay đè thanh tác vụ Windows)</span>
          </label>
          <label class="checkbox-inline">
            <input id="chkAlwaysTop" type="checkbox" ${sh.alwaysOnTop ? 'checked' : ''} />
            <span>Luôn hiển thị trên cùng (Always on Top — đè mọi cửa sổ khác)</span>
          </label>
          <label class="checkbox-inline">
            <input id="chkAutoLaunch" type="checkbox" ${sh.autoLaunch ? 'checked' : ''} />
            <span>Tự khởi động QA Custom &amp; Gift OS cùng Windows</span>
          </label>
          <label class="checkbox-inline">
            <input id="chkShowWidgets" type="checkbox" ${sh.showWidgets !== false ? 'checked' : ''} />
            <span>Hiển thị cụm Widget (Đồng hồ, Nhạc Offline, QA Boost) trên màn hình chính</span>
          </label>
        </div>
      </div>

      <div class="section-card">
        <h3>Bảo mật &amp; Phím tắt khẩn cấp</h3>
        <div class="grid-2" style="margin-top:10px;">
          <div>
            <label style="font-size:12px;color:#94a3b8;">Mã PIN khóa màn hình OS (để trống = không yêu cầu PIN)</label>
            <div class="row-gap" style="margin-top:6px;">
              <input id="lockPinSetInp" class="input-field" type="password" value="${sh.lockPin || ''}" placeholder="VD: 2026" style="max-width:200px;" />
              <button id="saveLockPinBtn" class="btn-primary sm">Lưu PIN</button>
              <button id="testLockBtn" class="btn-secondary">🔒 Khóa thử</button>
            </div>
          </div>
          <div>
            <div style="font-size:12.5px;margin-bottom:8px;">
              • Thoát khẩn cấp về Windows: <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Q</kbd><br/>
              • Gọi Trợ Lý AI QA toàn cục: <kbd>Alt</kbd>+<kbd>Space</kbd>
            </div>
            <button id="sysExitNowBtn" class="btn-danger">⏻ Thoát khẩn cấp ngay</button>
          </div>
        </div>
      </div>
    `;

    pane.querySelector('#chkFullscreen').addEventListener('change', async (e) => {
      await window.qaOS.toggleFullscreenOverlay(e.target.checked);
      window.QAApp.state.config.shell.fullscreenOverlay = e.target.checked;
    });
    pane.querySelector('#chkAlwaysTop').addEventListener('change', async (e) => {
      await window.qaOS.setAlwaysOnTop(e.target.checked);
      window.QAApp.state.config.shell.alwaysOnTop = e.target.checked;
    });
    pane.querySelector('#chkAutoLaunch').addEventListener('change', async (e) => {
      await window.qaOS.setAutoLaunch(e.target.checked);
      window.QAApp.state.config.shell.autoLaunch = e.target.checked;
    });
    pane.querySelector('#chkShowWidgets').addEventListener('change', async (e) => {
      await window.qaOS.updateConfig('shell', { showWidgets: e.target.checked });
      window.QAApp.state.config.shell.showWidgets = e.target.checked;
      document.getElementById('desktopWidgets').classList.toggle('hidden', !e.target.checked);
    });
    pane.querySelector('#saveLockPinBtn').addEventListener('click', async () => {
      const lockPin = pane.querySelector('#lockPinSetInp').value.trim();
      await window.qaOS.updateConfig('shell', { lockPin });
      window.QAApp.state.config.shell.lockPin = lockPin;
      window.QAApp.toast(lockPin ? 'Đã đặt mã PIN khóa màn hình!' : 'Đã tắt mã PIN khóa màn hình.');
    });
    pane.querySelector('#testLockBtn').addEventListener('click', () => window.QAApp.showLockScreen());
    pane.querySelector('#sysExitNowBtn').addEventListener('click', () => window.qaOS.emergencyExit());
  }

  async function renderAboutTab(pane) {
    const info = await window.qaOS.getSystemInfo();
    pane.innerHTML = `
      <div class="section-card">
        <div class="row-gap" style="margin-bottom:14px;">
          <div class="boot-logo" style="width:62px;height:62px;font-size:24px;border-radius:18px;">QA</div>
          <div>
            <h3 style="margin:0;font-size:18px;">QA Custom &amp; Gift Desktop OS v${info.version}</h3>
            <p class="muted" style="margin:3px 0 0;">Hệ điều hành cá nhân Electron không viền tối ưu cho cửa hàng quà tặng &amp; thiết kế QA Custom &amp; Gift</p>
          </div>
        </div>
        <div class="grid-2">
          <div class="file-row"><span>Máy tính</span><strong>${info.hostname} (${info.platform} ${info.arch})</strong></div>
          <div class="file-row"><span>Vi xử lý (CPU)</span><strong>${info.cpuCores} nhân</strong></div>
          <div class="file-row"><span>Tổng RAM</span><strong>${info.totalRamGB} GB</strong></div>
          <div class="file-row"><span>Nhân Electron / Chrome</span><strong>${info.electron} / ${info.chrome}</strong></div>
          <div class="file-row" style="grid-column:1 / -1;"><span>Thư mục dữ liệu OS</span><strong style="font-size:11.5px;">${info.dataDir}</strong></div>
        </div>
      </div>
    `;
  }

  window.QASettingsUI = { render, switchTab };
  window.QAApp.registerAppRenderer('settings', render);
})();
