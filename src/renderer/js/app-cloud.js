/**
 * QA Personal Cloud:
 * - Gộp nhiều kho Google Drive / OneDrive / NAS / WebDAV / Ổ cục bộ thành 1 không gian thống nhất
 * - Trình duyệt tệp hợp nhất & tải lên
 * - Sao lưu toàn máy thông minh (mirror hoặc nén ZIP, tự tràn sang kho kế tiếp, lịch sử sao lưu)
 */
(function () {
  let rootEl = null;
  let cloudState = null;
  let activeTab = 'pool';
  let selectedVaultId = '';

  const VAULT_COLORS = {
    gdrive: '#22c55e',
    onedrive: '#0ea5e9',
    nas: '#f59e0b',
    webdav: '#a855f7',
    local: '#6366f1'
  };

  async function render(container) {
    rootEl = container;
    cloudState = await window.qaOS.getCloudState();
    if (!selectedVaultId && cloudState.vaults.length) selectedVaultId = cloudState.vaults[0].id;

    container.innerHTML = `
      <div class="app-shell">
        <aside class="app-sidebar">
          <button class="app-nav-btn active" data-ctab="pool">☁️ Tổng quan Kho Gộp</button>
          <button class="app-nav-btn" data-ctab="files">📁 Trình duyệt Tệp</button>
          <button class="app-nav-btn" data-ctab="backup">🛡️ Sao lưu Toàn máy</button>
          <button class="app-nav-btn" data-ctab="add">➕ Thêm Drive/NAS/WebDAV</button>
        </aside>
        <div id="cloudPane" class="app-content"></div>
      </div>
    `;

    container.querySelectorAll('[data-ctab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.ctab;
        container.querySelectorAll('[data-ctab]').forEach((x) => x.classList.toggle('active', x.dataset.ctab === activeTab));
        drawPane();
      });
    });

    drawPane();
  }

  async function refresh() {
    cloudState = await window.qaOS.getCloudState();
    if (rootEl) drawPane();
  }

  function drawPane() {
    if (!rootEl || !cloudState) return;
    const pane = rootEl.querySelector('#cloudPane');
    if (activeTab === 'pool') drawPoolTab(pane);
    else if (activeTab === 'files') drawFilesTab(pane);
    else if (activeTab === 'backup') drawBackupTab(pane);
    else drawAddTab(pane);
  }

  function drawPoolTab(pane) {
    const p = cloudState.pooled;
    const pct = p.totalQuotaGB > 0 ? Math.min(100, Math.round((p.totalUsedGB / p.totalQuotaGB) * 100)) : 0;

    pane.innerHTML = `
      <div class="section-card">
        <div class="row-between">
          <div>
            <h3>☁️ Không gian QA Personal Cloud Hợp nhất</h3>
            <p class="muted" style="margin-bottom:0;">Gộp dung lượng từ ${p.activeCount} kho lưu trữ (Google Drive, OneDrive, NAS, WebDAV, Ổ cứng) thành 1 đám mây cá nhân duy nhất.</p>
          </div>
          <button id="cQuickBackupBtn" class="btn-primary">⚡ Sao lưu toàn máy ngay</button>
        </div>

        <div class="row-between" style="margin-top:12px;font-size:13px;">
          <span>Đã dùng: <strong>${p.totalUsedGB} GB</strong> / <strong>${p.totalQuotaGB} GB</strong> (${pct}%)</span>
          <span style="color:#86efac;">Còn trống: <strong>${p.freeGB} GB</strong></span>
        </div>
        <div class="pool-bar">
          ${cloudState.vaults.filter((v) => v.enabled).map((v) => {
            const segW = p.totalQuotaGB > 0 ? Math.max(4, Math.round((v.quotaGB / p.totalQuotaGB) * 100)) : 10;
            return `<div class="pool-seg" style="width:${segW}%;background:${VAULT_COLORS[v.type] || '#38bdf8'}" title="${v.name}: ${v.usedGB}/${v.quotaGB} GB"></div>`;
          }).join('')}
        </div>
      </div>

      ${cloudState.detectedDrives && cloudState.detectedDrives.length ? `
        <div class="section-card">
          <h3>✨ Tự động phát hiện Drive/OneDrive trên Windows</h3>
          <div class="row-gap">
            ${cloudState.detectedDrives.map((d, idx) => `
              <button class="btn-secondary" data-autoadd="${idx}">➕ Gộp ${d.name} (${d.path})</button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="section-card">
        <h3>Danh sách các kho đang gộp (${cloudState.vaults.length})</h3>
        <div class="grid-2" style="margin-top:10px;">
          ${cloudState.vaults.map((v) => `
            <div class="vault-card">
              <div class="row-between">
                <strong>${v.name}</strong>
                <span class="vault-type">${v.type}</span>
              </div>
              <div style="font-size:11.5px;color:#94a3b8;word-break:break-all;">${v.url || v.path || ''}</div>
              <div class="row-between" style="font-size:12px;">
                <span>Trạng thái: <strong style="color:${v.status === 'online' ? '#4ade80' : '#fbbf24'}">${v.status}</strong></span>
                <span>${v.usedGB || 0} / ${v.quotaGB || 0} GB</span>
              </div>
              <div class="row-gap" style="margin-top:6px;">
                <button class="mini-btn" data-vtoggle="${v.id}">${v.enabled ? '⏸ Tạm tắt' : '▶ Bật lại'}</button>
                <button class="mini-btn" data-vbrowse="${v.id}">📁 Mở tệp</button>
                ${v.id !== 'vault-local-primary' ? `<button class="btn-danger" data-vdel="${v.id}">Xóa</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    pane.querySelector('#cQuickBackupBtn').addEventListener('click', () => runBackupNow());
    pane.querySelectorAll('[data-autoadd]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const d = cloudState.detectedDrives[Number(btn.dataset.autoadd)];
        await window.qaOS.addCloudVault({ name: d.name, type: d.type, path: d.path, quotaGB: d.type === 'gdrive' ? 15 : 5 });
        window.QAApp.toast(`☁️ Đã gộp ${d.name} vào QA Personal Cloud!`);
        refresh();
      });
    });
    pane.querySelectorAll('[data-vtoggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        await window.qaOS.toggleCloudVault(b.dataset.vtoggle);
        refresh();
      });
    });
    pane.querySelectorAll('[data-vdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        await window.qaOS.removeCloudVault(b.dataset.vdel);
        refresh();
      });
    });
    pane.querySelectorAll('[data-vbrowse]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedVaultId = b.dataset.vbrowse;
        activeTab = 'files';
        rootEl.querySelectorAll('[data-ctab]').forEach((x) => x.classList.toggle('active', x.dataset.ctab === 'files'));
        drawPane();
      });
    });
  }

  async function drawFilesTab(pane) {
    pane.innerHTML = `
      <div class="section-card">
        <div class="row-between">
          <div class="row-gap">
            <select id="cVaultSel" class="select-field" style="width:280px;">
              ${cloudState.vaults.map((v) => `<option value="${v.id}" ${v.id === selectedVaultId ? 'selected' : ''}>${v.name} (${v.type.toUpperCase()})</option>`).join('')}
            </select>
            <button id="cRefreshFiles" class="btn-secondary">⟳ Tải lại</button>
          </div>
          <button id="cUploadFileBtn" class="btn-primary">⬆️ Tải tệp lên kho này</button>
        </div>
      </div>
      <div id="cFilesBox" class="section-card">Đang tải danh sách tệp...</div>
    `;

    const loadFiles = async () => {
      const box = pane.querySelector('#cFilesBox');
      const res = await window.qaOS.listVaultFiles(selectedVaultId, '');
      if (!res.ok) {
        box.innerHTML = `<div style="color:#fca5a5;">❌ ${res.error}</div>`;
        return;
      }
      if (!res.items.length) {
        box.innerHTML = `<div style="color:#94a3b8;text-align:center;padding:18px;">Kho đang trống. Bấm "⬆️ Tải tệp lên kho này" hoặc chạy Sao lưu toàn máy!</div>`;
        return;
      }
      box.innerHTML = `<div class="track-list">${res.items.map((it) => `
        <div class="file-row">
          <span>${it.isDir ? '📁' : '📄'} <strong>${it.name}</strong></span>
          <span style="color:#94a3b8;">${it.isDir ? 'Thư mục' : `${(it.sizeBytes / 1024).toFixed(1)} KB`}</span>
        </div>
      `).join('')}</div>`;
    };

    pane.querySelector('#cVaultSel').addEventListener('change', (e) => {
      selectedVaultId = e.target.value;
      loadFiles();
    });
    pane.querySelector('#cRefreshFiles').addEventListener('click', loadFiles);
    pane.querySelector('#cUploadFileBtn').addEventListener('click', async () => {
      const res = await window.qaOS.uploadToVault(selectedVaultId);
      if (res && res.ok) {
        window.QAApp.toast(`⬆️ Đã tải ${res.uploaded} tệp lên QA Personal Cloud!`);
        loadFiles();
      }
    });
    loadFiles();
  }

  function drawBackupTab(pane) {
    pane.innerHTML = `
      <div class="section-card">
        <div class="row-between">
          <div>
            <h3>🛡️ Sao lưu Toàn máy lên Cụm Kho Hợp nhất</h3>
            <p class="muted" style="margin-bottom:0;">Tự động đồng bộ các thư mục quan trọng sang Drive/OneDrive/NAS/WebDAV. Nếu kho 1 đầy sẽ tự tràn sang kho kế tiếp.</p>
          </div>
          <button id="cRunBackupBtn" class="btn-primary">🚀 Bắt đầu Sao lưu ngay</button>
        </div>

        <div id="cBackupProgWrap" class="hidden" style="margin-top:12px;">
          <div id="cBackupProgText" style="font-size:12.5px;color:#7dd3fc;margin-bottom:5px;">Đang chuẩn bị...</div>
          <div class="progress-bar"><div id="cBackupProgBar" class="progress-fill"></div></div>
        </div>

        <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px;">
          ${cloudState.backupFolders.map((f, idx) => `
            <label class="file-row" style="cursor:pointer;">
              <span class="checkbox-inline">
                <input type="checkbox" data-bfolder="${idx}" ${f.enabled ? 'checked' : ''} />
                <strong>${f.name}</strong> <small style="color:#94a3b8;">(${f.path})</small>
              </span>
              <span class="pill-mini">${f.exists ? 'Sẵn sàng' : 'Không tồn tại'}</span>
            </label>
          `).join('')}
        </div>

        <div class="row-between" style="margin-top:12px;">
          <label class="checkbox-inline">
            <input id="cCompressChk" type="checkbox" ${cloudState.compressBackup ? 'checked' : ''} />
            <span>Nén toàn bộ thành 1 tệp Snapshot <code>.ZIP</code> trước khi đẩy lên Cloud</span>
          </label>
          <button id="cAddFolderBtn" class="btn-secondary">➕ Thêm thư mục máy tính khác</button>
        </div>
      </div>

      <div class="section-card">
        <h3>Lịch sử Sao lưu (${(cloudState.backupHistory || []).length})</h3>
        <div class="track-list" style="margin-top:8px;">
          ${(cloudState.backupHistory || []).length === 0
            ? '<div style="color:#94a3b8;font-size:12.5px;">Chưa có bản sao lưu nào.</div>'
            : cloudState.backupHistory.map((b) => `
              <div class="file-row">
                <div>
                  <strong>${b.name}</strong> ${b.compressed ? '<span class="pill-mini">ZIP</span>' : ''}
                  <div style="font-size:11px;color:#94a3b8;">${new Date(b.date).toLocaleString('vi-VN')} • ${b.fileCount} tệp (${b.sizeMB} MB) • Kho: ${(b.vaults || []).join(', ')}</div>
                </div>
                <span style="color:#4ade80;font-weight:700;">✔ Thành công</span>
              </div>
            `).join('')}
        </div>
      </div>
    `;

    pane.querySelector('#cRunBackupBtn').addEventListener('click', () => runBackupNow());
    pane.querySelectorAll('[data-bfolder]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const idx = Number(chk.dataset.bfolder);
        cloudState.backupFolders[idx].enabled = chk.checked;
        await window.qaOS.updateBackupFolders(cloudState.backupFolders);
      });
    });
    pane.querySelector('#cCompressChk').addEventListener('change', async (e) => {
      await window.qaOS.setCompressBackup(e.target.checked);
      cloudState.compressBackup = e.target.checked;
    });
    pane.querySelector('#cAddFolderBtn').addEventListener('click', async () => {
      const folderPath = await window.qaOS.pickCloudFolder('Chọn thư mục cần sao lưu toàn máy');
      if (!folderPath) return;
      cloudState.backupFolders.push({
        id: 'custom-' + Date.now(),
        name: folderPath.split(/[\\/]/).pop() || folderPath,
        path: folderPath,
        exists: true,
        enabled: true
      });
      await window.qaOS.updateBackupFolders(cloudState.backupFolders);
      refresh();
    });
  }

  function drawAddTab(pane) {
    pane.innerHTML = `
      <div class="section-card">
        <h3>➕ Gộp kho lưu trữ mới vào QA Personal Cloud</h3>
        <p class="muted">Hỗ trợ Google Drive, OneDrive, ổ mạng NAS/SMB (<code>\\\\192.168.x.x\\share</code>), WebDAV (Nextcloud/Synology/InfiniCLOUD) hoặc ổ cứng gắn ngoài.</p>
        <div class="grid-2" style="margin-top:10px;">
          <div>
            <label style="font-size:12px;color:#94a3b8;">Loại kho lưu trữ</label>
            <select id="cvType" class="select-field">
              <option value="gdrive">Google Drive (Mount / Sync Folder)</option>
              <option value="onedrive">Microsoft OneDrive</option>
              <option value="nas">NAS / SMB mạng nội bộ (\\IP\\Share)</option>
              <option value="webdav">WebDAV Cloud (HTTPS + Tài khoản)</option>
              <option value="local">Thư mục / Ổ cứng ngoài (USB/HDD)</option>
            </select>
          </div>
          <div>
            <label style="font-size:12px;color:#94a3b8;">Tên hiển thị kho</label>
            <input id="cvName" class="input-field" placeholder="VD: Google Drive Shop QA #2" />
          </div>
          <div id="cvPathWrap" style="grid-column:1/-1;">
            <label style="font-size:12px;color:#94a3b8;">Đường dẫn thư mục hoặc SMB NAS</label>
            <div class="row-gap" style="margin-top:4px;">
              <input id="cvPath" class="input-field" style="flex:1;" placeholder="VD: G:\\My Drive hoặc \\\\192.168.1.50\\Backup" />
              <button id="cvBrowseBtn" class="btn-secondary">📂 Chọn thư mục</button>
            </div>
          </div>
          <div id="cvWebdavWrap" class="hidden" style="grid-column:1/-1;">
            <div class="grid-3">
              <div>
                <label style="font-size:12px;color:#94a3b8;">URL WebDAV</label>
                <input id="cvUrl" class="input-field" placeholder="https://cloud.example.com/remote.php/dav/files/user/" />
              </div>
              <div>
                <label style="font-size:12px;color:#94a3b8;">Tài khoản</label>
                <input id="cvUser" class="input-field" placeholder="username" />
              </div>
              <div>
                <label style="font-size:12px;color:#94a3b8;">Mật khẩu / App Token</label>
                <input id="cvPass" class="input-field" type="password" placeholder="••••••••" />
              </div>
            </div>
          </div>
          <div>
            <label style="font-size:12px;color:#94a3b8;">Dung lượng kho (GB)</label>
            <input id="cvQuota" class="input-field" type="number" value="15" min="1" />
          </div>
        </div>
        <div style="margin-top:14px;">
          <button id="cvSaveBtn" class="btn-primary">☁️ Gộp kho này vào Personal Cloud</button>
        </div>
      </div>
    `;

    const typeSel = pane.querySelector('#cvType');
    typeSel.addEventListener('change', () => {
      const isDav = typeSel.value === 'webdav';
      pane.querySelector('#cvWebdavWrap').classList.toggle('hidden', !isDav);
      pane.querySelector('#cvPathWrap').classList.toggle('hidden', isDav);
    });
    pane.querySelector('#cvBrowseBtn').addEventListener('click', async () => {
      const fp = await window.qaOS.pickCloudFolder('Chọn thư mục kho Cloud/Drive/NAS');
      if (fp) pane.querySelector('#cvPath').value = fp;
    });
    pane.querySelector('#cvSaveBtn').addEventListener('click', async () => {
      const payload = {
        type: typeSel.value,
        name: pane.querySelector('#cvName').value.trim() || `${typeSel.value.toUpperCase()} Vault`,
        path: pane.querySelector('#cvPath').value.trim(),
        url: pane.querySelector('#cvUrl').value.trim(),
        username: pane.querySelector('#cvUser').value.trim(),
        password: pane.querySelector('#cvPass').value,
        quotaGB: Number(pane.querySelector('#cvQuota').value) || 15
      };
      if (payload.type !== 'webdav' && !payload.path) return window.QAApp.toast('Vui lòng chọn đường dẫn thư mục hoặc NAS!');
      if (payload.type === 'webdav' && !payload.url) return window.QAApp.toast('Vui lòng nhập URL WebDAV!');
      const res = await window.qaOS.addCloudVault(payload);
      if (res.ok) {
        window.QAApp.toast(`✅ Đã gộp ${payload.name} thành công!`);
        activeTab = 'pool';
        rootEl.querySelectorAll('[data-ctab]').forEach((x) => x.classList.toggle('active', x.dataset.ctab === 'pool'));
        refresh();
      }
    });
  }

  async function runBackupNow() {
    window.QAApp.toast('☁️ Bắt đầu sao lưu toàn máy lên QA Personal Cloud...');
    const res = await window.qaOS.runFullBackup();
    if (res.ok) {
      window.QAApp.toast(`✅ Sao lưu xong ${res.record.fileCount} tệp (${res.record.sizeMB} MB)!`, 4500);
      refresh();
    } else {
      window.QAApp.toast(`❌ Lỗi sao lưu: ${res.error}`, 4500);
    }
  }

  function onProgress(prog) {
    if (!rootEl) return;
    const wrap = rootEl.querySelector('#cBackupProgWrap');
    const txt = rootEl.querySelector('#cBackupProgText');
    const bar = rootEl.querySelector('#cBackupProgBar');
    if (wrap) wrap.classList.remove('hidden');
    if (txt) txt.textContent = prog.message || 'Đang sao lưu...';
    if (bar) bar.style.width = `${prog.percent || 0}%`;
  }

  window.QACloudUI = { render, runBackupNow, onProgress };
  window.QAApp.registerAppRenderer('cloud', render);
})();
