/**
 * QA Store:
 * - Quét toàn bộ phần mềm Windows đang cài (Registry + Start Menu)
 * - Ghim bất kỳ file .EXE nào lên Dock & Màn hình chính
 * - Chạy trực tiếp ứng dụng Windows từ QA OS
 */
(function () {
  let installedApps = [];
  let searchQuery = '';
  let activeCat = 'Tất cả';
  let rootEl = null;

  function render(container) {
    rootEl = container;
    container.innerHTML = `
      <div class="app-pad">
        <div class="section-card">
          <div class="row-between">
            <div>
              <h3>🏪 QA Store — Phần mềm Windows &amp; Ghim .EXE</h3>
              <p class="muted" style="margin-bottom:0;">Quét toàn bộ phần mềm Windows đang cài trên máy và ghim file <code>.EXE</code> ra màn hình chính / Dock để mở 1 chạm.</p>
            </div>
            <div class="row-gap">
              <button id="storePinExeBtn" class="btn-primary">📌 Ghim file .EXE thủ công</button>
              <button id="storeRescanBtn" class="btn-secondary">🔍 Quét lại Windows</button>
            </div>
          </div>

          <div class="row-gap" style="margin-top:12px;">
            <input id="storeSearch" class="input-field" style="max-width:340px;" type="text" placeholder="Tìm phần mềm (Photoshop, Chrome, Office, Zalo...)" />
            <div id="storeCatBar" class="row-gap"></div>
          </div>
        </div>

        <div id="storeStatus" style="font-size:12.5px;color:#94a3b8;"></div>
        <div id="storeGrid" class="grid-auto"></div>
      </div>
    `;

    container.querySelector('#storeSearch').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      drawGrid();
    });

    container.querySelector('#storeRescanBtn').addEventListener('click', () => scanNow());

    container.querySelector('#storePinExeBtn').addEventListener('click', async () => {
      const picked = await window.qaOS.pickExeFile();
      if (!picked) return;
      const pinned = await window.qaOS.pinApp({
        name: picked.name,
        exePath: picked.exePath,
        iconDataUrl: picked.iconDataUrl,
        publisher: 'Ghim thủ công (.EXE)',
        category: 'Đã ghim',
        pinToDock: true,
        pinToDesktop: true
      });
      window.QAApp.setPinnedApps(pinned);
      window.QAApp.toast(`📌 Đã ghim ${picked.name} (.EXE) lên Dock & Desktop!`);
      drawGrid();
    });

    if (installedApps.length === 0) {
      scanNow();
    } else {
      drawCats();
      drawGrid();
    }
  }

  async function scanNow() {
    if (!rootEl) return;
    const status = rootEl.querySelector('#storeStatus');
    status.textContent = '⏳ Đang quét Registry & Start Menu Windows tìm toàn bộ phần mềm đang cài...';
    installedApps = await window.qaOS.scanWindowsApps();
    status.textContent = `✅ Đã tìm thấy ${installedApps.length} phần mềm trên máy tính (${(window.QAApp.state.pinnedApps || []).length} ứng dụng đang ghim).`;
    drawCats();
    drawGrid();
  }

  function drawCats() {
    if (!rootEl) return;
    const cats = ['Tất cả', 'Đã ghim', 'Thiết kế', 'Công việc', 'Giao tiếp & Web', 'Giải trí', 'Hệ thống & Khác'];
    const bar = rootEl.querySelector('#storeCatBar');
    bar.innerHTML = cats.map((c) => `
      <button class="mini-btn ${activeCat === c ? 'btn-primary sm' : ''}" data-cat="${c}">${c}</button>
    `).join('');
    bar.querySelectorAll('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCat = b.dataset.cat;
        drawCats();
        drawGrid();
      });
    });
  }

  function drawGrid() {
    if (!rootEl) return;
    const grid = rootEl.querySelector('#storeGrid');
    const pinned = window.QAApp.state.pinnedApps || [];
    const pinnedIds = new Set(pinned.map((p) => p.id));
    const pinnedPaths = new Set(pinned.map((p) => (p.exePath || '').toLowerCase()).filter(Boolean));

    let list = [];
    if (activeCat === 'Đã ghim') {
      list = pinned;
    } else {
      // Merge pinned manual EXEs + scanned apps
      const merged = [...pinned];
      for (const a of installedApps) {
        const dup = pinnedIds.has(a.id) || (a.exePath && pinnedPaths.has(a.exePath.toLowerCase()));
        if (!dup) merged.push(a);
      }
      list = activeCat === 'Tất cả' ? merged : merged.filter((a) => a.category === activeCat);
    }

    if (searchQuery) {
      list = list.filter((a) =>
        `${a.name} ${a.publisher || ''} ${a.exePath || ''}`.toLowerCase().includes(searchQuery)
      );
    }

    if (!list.length) {
      grid.innerHTML = `<div class="section-card" style="grid-column:1/-1;text-align:center;color:#94a3b8;">Không tìm thấy phần mềm phù hợp. Bạn có thể bấm "📌 Ghim file .EXE thủ công" để thêm bất kỳ chương trình nào.</div>`;
      return;
    }

    grid.innerHTML = list.slice(0, 120).map((app) => {
      const isPinned = pinnedIds.has(app.id) || (app.exePath && pinnedPaths.has(app.exePath.toLowerCase()));
      const iconHtml = app.iconDataUrl ? `<img src="${app.iconDataUrl}" alt="" />` : '🪟';
      return `
        <div class="store-card">
          <div class="store-card-top">
            <div class="store-icon">${iconHtml}</div>
            <div style="min-width:0;flex:1;">
              <div class="store-title" title="${app.name}">${app.name}</div>
              <div class="store-meta">${app.publisher || 'Windows'} ${app.version ? '• v' + app.version : ''}</div>
            </div>
          </div>
          <div class="store-path">${app.exePath || app.installLocation || 'Ứng dụng hệ thống Windows'}</div>
          <div class="row-gap" style="margin-top:auto;">
            ${app.exePath ? `<button class="btn-primary sm" data-launch="${encodeURIComponent(app.exePath)}">▶ Mở</button>` : ''}
            ${isPinned
              ? `<button class="btn-danger" data-unpin="${app.id}">Bỏ ghim</button>`
              : `<button class="btn-secondary" data-pin="${app.id}">📌 Ghim</button>`}
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-launch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const exePath = decodeURIComponent(btn.dataset.launch);
        const res = await window.qaOS.launchExe(exePath);
        if (res.ok) window.QAApp.toast('Đã mở ứng dụng Windows!');
        else window.QAApp.toast('Lỗi mở ứng dụng: ' + res.error);
      });
    });

    grid.querySelectorAll('[data-pin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = installedApps.find((a) => a.id === btn.dataset.pin);
        if (!target) return;
        let exePath = target.exePath;
        if (!exePath) {
          window.QAApp.toast('Ứng dụng này chưa rõ file .EXE — hãy chọn file .EXE của nó nhé!');
          const picked = await window.qaOS.pickExeFile();
          if (!picked) return;
          exePath = picked.exePath;
        }
        const updated = await window.qaOS.pinApp({ ...target, exePath, pinToDock: true, pinToDesktop: true });
        window.QAApp.setPinnedApps(updated);
        window.QAApp.toast(`📌 Đã ghim ${target.name} lên Dock & Desktop!`);
        drawGrid();
      });
    });

    grid.querySelectorAll('[data-unpin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const updated = await window.qaOS.unpinApp(btn.dataset.unpin);
        window.QAApp.setPinnedApps(updated);
        window.QAApp.toast('Đã bỏ ghim khỏi Dock & Desktop.');
        drawGrid();
      });
    });
  }

  window.QAStoreUI = { render, scanNow };
  window.QAApp.registerAppRenderer('store', render);
})();
