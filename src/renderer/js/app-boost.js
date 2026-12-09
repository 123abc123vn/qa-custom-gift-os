/**
 * QA Boost:
 * - Khóa cache Chromium tối đa 50MB (tự động xả sạch khi chạm ngưỡng)
 * - Ngủ đông App nền (giải phóng RAM webview)
 * - Eco Mode (tắt blur/animation nặng & chuyển nguồn tiết kiệm trên Windows)
 */
(function () {
  let rootEl = null;
  let lastStats = null;
  const cpuHistory = [];
  const ramHistory = [];

  function updateGlobalWidgets(stats) {
    lastStats = stats;
    cpuHistory.push(stats.cpuPercent || 0);
    ramHistory.push(stats.ramPercent || 0);
    if (cpuHistory.length > 40) cpuHistory.shift();
    if (ramHistory.length > 40) ramHistory.shift();

    const topTel = document.getElementById('topTelemetry');
    if (topTel) topTel.textContent = `CPU ${stats.cpuPercent}% • RAM ${stats.ramPercent}% • Cache ${stats.cacheMB}/${stats.cacheLimitMB}MB`;

    const wRamText = document.getElementById('wRamText');
    const wRamBar = document.getElementById('wRamBar');
    const wCacheText = document.getElementById('wCacheText');
    const wCacheBar = document.getElementById('wCacheBar');
    if (wRamText) wRamText.textContent = `${stats.ramUsedGB}/${stats.ramTotalGB} GB (${stats.ramPercent}%)`;
    if (wRamBar) wRamBar.style.width = `${stats.ramPercent}%`;
    if (wCacheText) wCacheText.textContent = `${stats.cacheMB} / ${stats.cacheLimitMB} MB`;
    if (wCacheBar) wCacheBar.style.width = `${Math.min(100, Math.round((stats.cacheMB / Math.max(1, stats.cacheLimitMB)) * 100))}%`;

    window.QAApp.applyEcoModeUI(stats.ecoMode);
    if (stats.autoCleaned) {
      window.QAApp.toast(`🧹 QA Boost: Cache chạm giới hạn ${stats.cacheLimitMB}MB — đã tự động dọn sạch!`);
    }

    if (rootEl) updateAppView();
  }

  async function render(container) {
    rootEl = container;
    if (!lastStats) lastStats = await window.qaOS.getBoostStats();

    container.innerHTML = `
      <div class="app-pad">
        <div class="gauge-grid">
          <div class="metric-box">
            <div id="bCpuVal" class="metric-val">--%</div>
            <div class="metric-lbl">CPU Đang dùng</div>
          </div>
          <div class="metric-box">
            <div id="bRamVal" class="metric-val">--%</div>
            <div id="bRamLbl" class="metric-lbl">RAM Hệ thống</div>
          </div>
          <div class="metric-box">
            <div id="bCacheVal" class="metric-val" style="color:#22c55e;">0 MB</div>
            <div id="bCacheLbl" class="metric-lbl">Khóa Cache (Tối đa 50MB)</div>
          </div>
          <div class="metric-box">
            <div id="bCleanedVal" class="metric-val" style="color:#f59e0b;">0 MB</div>
            <div class="metric-lbl">Tổng dung lượng đã dọn</div>
          </div>
        </div>

        <div class="section-card">
          <div class="row-between" style="margin-bottom:10px;">
            <div>
              <h3>🚀 Trung tâm Tối ưu QA Boost</h3>
              <p class="muted" style="margin-bottom:0;">Tự động khóa trần bộ nhớ đệm trình duyệt ở mức 50MB, ngủ đông các cửa sổ nền và bật Eco Mode tiết kiệm năng lượng.</p>
            </div>
            <div class="row-gap">
              <button id="bCleanNowBtn" class="btn-primary">🧹 Dọn Cache &amp; RAM ngay</button>
              <button id="bHibernateAllBtn" class="btn-secondary">❄️ Ngủ đông mọi App nền</button>
            </div>
          </div>
          <canvas id="boostChart" class="boost-chart" width="840" height="130"></canvas>
        </div>

        <div class="grid-2">
          <div class="section-card">
            <h3>🔒 Cấu hình Khóa Cache 50MB &amp; Eco Mode</h3>
            <div style="display:flex;flex-direction:column;gap:12px;margin-top:10px;">
              <div>
                <label style="font-size:12.5px;color:#cbd5e1;">Ngưỡng khóa trần Cache: <strong id="bLimitVal">${lastStats.cacheLimitMB || 50} MB</strong></label>
                <input id="bLimitRange" type="range" min="20" max="150" step="5" value="${lastStats.cacheLimitMB || 50}" style="width:100%;" />
              </div>
              <label class="checkbox-inline">
                <input id="bAutoCleanChk" type="checkbox" ${lastStats.autoCleanCache ? 'checked' : ''} />
                <span>Tự động xóa cache ngay khi vượt ngưỡng (khóa cứng 50MB)</span>
              </label>
              <label class="checkbox-inline">
                <input id="bEcoChk" type="checkbox" ${lastStats.ecoMode ? 'checked' : ''} />
                <span>🍃 Bật <strong>Eco Mode</strong> (giảm GPU blur/animation + kích hoạt Power Saver Windows)</span>
              </label>
              <label class="checkbox-inline">
                <input id="bAutoHibChk" type="checkbox" ${lastStats.autoHibernate ? 'checked' : ''} />
                <span>Tự ngủ đông App web ẩn nền sau <input id="bHibMins" type="number" min="1" max="60" value="${lastStats.hibernateMinutes || 5}" style="width:52px;background:#0f172a;color:#fff;border:1px solid #334155;border-radius:6px;padding:2px 6px;" /> phút</span>
              </label>
            </div>
          </div>

          <div class="section-card">
            <h3>❄️ Quản lý Ngủ đông Ứng dụng đang mở</h3>
            <p class="muted">Đóng băng các cửa sổ web chưa dùng để giảm RAM về 0MB mà không mất đăng nhập.</p>
            <div id="bAppsList" class="track-list"></div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#bCleanNowBtn').addEventListener('click', () => cleanNow());
    container.querySelector('#bHibernateAllBtn').addEventListener('click', () => {
      const n = window.QAApp.hibernateBackgroundApps(true);
      window.QAApp.toast(n > 0 ? `❄️ Đã ngủ đông ${n} ứng dụng nền!` : 'Không có ứng dụng web nền nào cần ngủ đông.');
      updateAppView();
    });

    container.querySelector('#bLimitRange').addEventListener('change', async (e) => {
      const v = Number(e.target.value);
      container.querySelector('#bLimitVal').textContent = `${v} MB`;
      await window.qaOS.updateBoostConfig({ cacheLimitMB: v });
      window.QAApp.toast(`🔒 Đã khóa giới hạn Cache ở mức ${v} MB`);
    });
    container.querySelector('#bAutoCleanChk').addEventListener('change', async (e) => {
      await window.qaOS.updateBoostConfig({ autoCleanCache: e.target.checked });
    });
    container.querySelector('#bEcoChk').addEventListener('change', async (e) => {
      await toggleEcoMode(e.target.checked);
    });
    container.querySelector('#bAutoHibChk').addEventListener('change', async (e) => {
      await window.qaOS.updateBoostConfig({ autoHibernate: e.target.checked });
    });
    container.querySelector('#bHibMins').addEventListener('change', async (e) => {
      await window.qaOS.updateBoostConfig({ hibernateMinutes: Math.max(1, Number(e.target.value) || 5) });
    });

    updateAppView();
  }

  function updateAppView() {
    if (!rootEl || !lastStats) return;
    const setT = (sel, val) => { const el = rootEl.querySelector(sel); if (el) el.textContent = val; };
    setT('#bCpuVal', `${lastStats.cpuPercent}%`);
    setT('#bRamVal', `${lastStats.ramPercent}%`);
    setT('#bRamLbl', `RAM ${lastStats.ramUsedGB} / ${lastStats.ramTotalGB} GB`);
    setT('#bCacheVal', `${lastStats.cacheMB} MB`);
    setT('#bCacheLbl', `Khóa Cache (Giới hạn ${lastStats.cacheLimitMB} MB)`);
    setT('#bCleanedVal', `${lastStats.totalCleanedMB || 0} MB`);

    const ecoChk = rootEl.querySelector('#bEcoChk');
    if (ecoChk) ecoChk.checked = !!lastStats.ecoMode;

    // Open apps hibernation list
    const listEl = rootEl.querySelector('#bAppsList');
    if (listEl) {
      const openApps = window.QAApp.getOpenAppsSummary().filter((a) => a.type === 'webapp');
      if (!openApps.length) {
        listEl.innerHTML = `<div style="color:#94a3b8;font-size:12.5px;">Chưa có ứng dụng web nổi nào đang mở (Đơn Hàng QA, Zalo, KhungIn, Canva, Facebook).</div>`;
      } else {
        listEl.innerHTML = openApps.map((a) => `
          <div class="file-row">
            <span><strong>${a.name}</strong> ${a.hibernated ? '<span class="pill-mini">❄️ Đang ngủ đông</span>' : '<span style="color:#4ade80;font-size:11px;">● Đang chạy</span>'}</span>
            ${a.hibernated
              ? `<button class="mini-btn" data-bwake="${a.id}">⚡ Đánh thức</button>`
              : `<button class="mini-btn" data-bhib="${a.id}">❄️ Ngủ đông</button>`}
          </div>
        `).join('');
        listEl.querySelectorAll('[data-bhib]').forEach((b) => {
          b.addEventListener('click', () => {
            window.QAWebApps.hibernate(b.dataset.bhib);
            updateAppView();
          });
        });
        listEl.querySelectorAll('[data-bwake]').forEach((b) => {
          b.addEventListener('click', () => {
            window.QAWebApps.wake(b.dataset.bwake);
            updateAppView();
          });
        });
      }
    }

    drawChart();
  }

  function drawChart() {
    if (!rootEl) return;
    const canvas = rootEl.querySelector('#boostChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let y = 25; y < H; y += 30) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    const plotLine = (arr, color) => {
      if (arr.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * (W - 20) + 10;
        const y = H - 12 - (v / 100) * (H - 24);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    plotLine(ramHistory, '#a855f7');
    plotLine(cpuHistory, '#38bdf8');

    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('● CPU %', 12, 18);
    ctx.fillStyle = '#a855f7';
    ctx.fillText('● RAM %', 80, 18);
  }

  async function cleanNow() {
    const res = await window.qaOS.cleanCacheNow();
    if (res.ok) {
      window.QAApp.toast(`🚀 QA Boost: Đã giải phóng ${res.freedMB} MB cache (còn ${res.afterMB} MB / 50MB)!`);
      const st = await window.qaOS.getBoostStats();
      updateGlobalWidgets(st);
    }
  }

  async function toggleEcoMode(forceVal) {
    const nextVal = forceVal !== undefined ? !!forceVal : !(lastStats && lastStats.ecoMode);
    await window.qaOS.setEcoMode(nextVal);
    window.QAApp.applyEcoModeUI(nextVal);
    if (lastStats) lastStats.ecoMode = nextVal;
    window.QAApp.toast(nextVal ? '🍃 Đã bật Eco Mode tiết kiệm tài nguyên & pin!' : '⚡ Đã tắt Eco Mode.');
    if (rootEl) updateAppView();
  }

  window.QABoostUI = {
    render,
    updateGlobalWidgets,
    cleanNow,
    toggleEcoMode
  };
  window.QAApp.registerAppRenderer('boost', render);
})();
