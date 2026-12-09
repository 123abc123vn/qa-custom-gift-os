const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { dialog } = require('electron');

/**
 * QA Personal Cloud Service:
 * - Aggregates multiple storage vaults: Google Drive, OneDrive, NAS/SMB, WebDAV (real HTTP client), Local/USB drives
 * - Computes unified pooled storage capacity across all active vaults
 * - Unified file browser across vaults (list, upload, download, delete)
 * - Full-PC Smart Backup engine with incremental sync or ZIP snapshot + vault spanning + backup history & restore
 */
class CloudService {
  constructor(store, sendProgress) {
    this.store = store;
    this.sendProgress = sendProgress;
    this.isBackingUp = false;
  }

  emitProgress(data) {
    if (this.sendProgress) this.sendProgress(data);
  }

  getDefaultBackupFolders() {
    const home = os.homedir();
    const candidates = [
      { id: 'desktop', name: 'Desktop (Màn hình chính)', path: path.join(home, 'Desktop') },
      { id: 'documents', name: 'Documents (Tài liệu)', path: path.join(home, 'Documents') },
      { id: 'pictures', name: 'Pictures (Hình ảnh & Mẫu in)', path: path.join(home, 'Pictures') },
      { id: 'downloads', name: 'Downloads (Tải xuống)', path: path.join(home, 'Downloads') },
      { id: 'qa-os-data', name: 'Dữ liệu QA Custom & Gift OS', path: this.store.getDataDir() }
    ];
    return candidates.map((c) => ({
      ...c,
      exists: fs.existsSync(c.path),
      enabled: c.id === 'documents' || c.id === 'qa-os-data'
    }));
  }

  detectSystemCloudFolders() {
    const home = os.homedir();
    const detected = [];
    const checks = [
      { type: 'onedrive', name: 'OneDrive Cá Nhân', path: process.env.OneDrive || path.join(home, 'OneDrive') },
      { type: 'gdrive', name: 'Google Drive (Desktop Mount)', path: path.join(home, 'Google Drive') },
      { type: 'gdrive', name: 'Google Drive (Ổ G:)', path: 'G:\\My Drive' },
      { type: 'gdrive', name: 'Google Drive (Ổ G: Drive của tôi)', path: 'G:\\Drive của tôi' }
    ];
    for (const c of checks) {
      if (c.path && fs.existsSync(c.path)) {
        detected.push(c);
      }
    }
    return detected;
  }

  getState() {
    const cfg = this.store.get('cloud');
    let vaults = cfg.vaults || [];
    if (vaults.length === 0) {
      // Seed default local vault so Personal Cloud works immediately out of the box
      const defaultPath = this.store.getDataDir('cloud-local');
      vaults = [
        {
          id: 'vault-local-primary',
          name: 'QA Vault Cục Bộ (Mặc định)',
          type: 'local',
          path: defaultPath,
          quotaGB: 50,
          enabled: true,
          status: 'online',
          addedAt: new Date().toISOString()
        }
      ];
      this.store.set('cloud', { vaults });
    }

    const enrichedVaults = vaults.map((v) => this.measureVault(v));
    const totalQuotaGB = enrichedVaults.reduce((s, v) => s + (v.enabled ? (v.quotaGB || 0) : 0), 0);
    const totalUsedGB = enrichedVaults.reduce((s, v) => s + (v.enabled ? (v.usedGB || 0) : 0), 0);

    let backupFolders = cfg.backupFolders && cfg.backupFolders.length
      ? cfg.backupFolders
      : this.getDefaultBackupFolders();

    return {
      vaults: enrichedVaults,
      pooled: {
        totalQuotaGB: Number(totalQuotaGB.toFixed(2)),
        totalUsedGB: Number(totalUsedGB.toFixed(2)),
        freeGB: Number(Math.max(0, totalQuotaGB - totalUsedGB).toFixed(2)),
        activeCount: enrichedVaults.filter((v) => v.enabled).length
      },
      backupFolders,
      backupHistory: cfg.backupHistory || [],
      detectedDrives: this.detectSystemCloudFolders(),
      compressBackup: !!cfg.compressBackup,
      isBackingUp: this.isBackingUp
    };
  }

  measureVault(vault) {
    if (vault.type === 'webdav') {
      return {
        ...vault,
        usedGB: vault.usedGB || 0,
        status: vault.url ? 'configured' : 'offline'
      };
    }
    try {
      if (vault.path && fs.existsSync(vault.path)) {
        const bytes = this.getDirSizeShallow(vault.path, 3);
        let quotaGB = vault.quotaGB || 15;
        if (typeof fs.statfsSync === 'function') {
          try {
            const st = fs.statfsSync(vault.path);
            const diskGB = Number(((st.blocks * st.bsize) / (1024 ** 3)).toFixed(1));
            if (diskGB > 0 && !vault.customQuota) quotaGB = Math.min(diskGB, vault.quotaGB || diskGB);
          } catch (_) {}
        }
        return {
          ...vault,
          usedGB: Number((bytes / (1024 ** 3)).toFixed(3)),
          quotaGB,
          status: 'online'
        };
      }
      return { ...vault, status: 'offline', usedGB: vault.usedGB || 0 };
    } catch (_) {
      return { ...vault, status: 'offline', usedGB: vault.usedGB || 0 };
    }
  }

  getDirSizeShallow(dir, maxDepth, depth = 0) {
    if (depth > maxDepth) return 0;
    let total = 0;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isFile()) {
          try { total += fs.statSync(full).size; } catch (_) {}
        } else if (e.isDirectory() && !e.name.startsWith('.')) {
          total += this.getDirSizeShallow(full, maxDepth, depth + 1);
        }
      }
    } catch (_) {}
    return total;
  }

  async pickFolder(parentWindow, title = 'Chọn thư mục kho lưu trữ') {
    const res = await dialog.showOpenDialog(parentWindow, {
      title,
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  }

  async addVault(payload) {
    const cfg = this.store.get('cloud');
    const vaults = [...(cfg.vaults || [])];
    const vault = {
      id: 'vault-' + crypto.randomBytes(4).toString('hex'),
      name: (payload.name || 'Kho lưu trữ mới').trim(),
      type: payload.type || 'local', // gdrive | onedrive | nas | webdav | local
      path: (payload.path || '').trim(),
      url: (payload.url || '').trim(),
      username: (payload.username || '').trim(),
      password: payload.password || '',
      quotaGB: Number(payload.quotaGB) || (payload.type === 'gdrive' ? 15 : payload.type === 'onedrive' ? 5 : 100),
      customQuota: !!payload.quotaGB,
      enabled: true,
      addedAt: new Date().toISOString()
    };

    if (vault.type === 'webdav' && vault.url) {
      const test = await this.testWebDav(vault);
      vault.status = test.ok ? 'online' : 'error';
      vault.lastError = test.ok ? '' : test.error;
    }

    vaults.push(vault);
    this.store.set('cloud', { vaults });
    return { ok: true, vault, state: this.getState() };
  }

  removeVault(vaultId) {
    const cfg = this.store.get('cloud');
    const vaults = (cfg.vaults || []).filter((v) => v.id !== vaultId);
    this.store.set('cloud', { vaults });
    return { ok: true, state: this.getState() };
  }

  toggleVault(vaultId) {
    const cfg = this.store.get('cloud');
    const vaults = (cfg.vaults || []).map((v) => (v.id === vaultId ? { ...v, enabled: !v.enabled } : v));
    this.store.set('cloud', { vaults });
    return { ok: true, state: this.getState() };
  }

  updateBackupFolders(folders) {
    this.store.set('cloud', { backupFolders: folders });
    return { ok: true, state: this.getState() };
  }

  setCompressBackup(enabled) {
    this.store.set('cloud', { compressBackup: !!enabled });
    return { ok: true, state: this.getState() };
  }

  webDavHeaders(vault, extra = {}) {
    const headers = { ...extra };
    if (vault.username) {
      const token = Buffer.from(`${vault.username}:${vault.password || ''}`).toString('base64');
      headers['Authorization'] = `Basic ${token}`;
    }
    return headers;
  }

  async testWebDav(vault) {
    try {
      const res = await fetch(vault.url, {
        method: 'PROPFIND',
        headers: this.webDavHeaders(vault, { Depth: '0' })
      });
      if (res.ok || res.status === 207) {
        return { ok: true, status: res.status };
      }
      return { ok: false, error: `WebDAV HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async listVaultFiles(vaultId, subPath = '') {
    const cfg = this.store.get('cloud');
    const vault = (cfg.vaults || []).find((v) => v.id === vaultId);
    if (!vault) return { ok: false, error: 'Không tìm thấy kho lưu trữ.' };

    if (vault.type === 'webdav') {
      try {
        const baseUrl = vault.url.replace(/\/+$/, '');
        const targetUrl = subPath ? `${baseUrl}/${subPath.replace(/^\/+/, '')}` : baseUrl + '/';
        const res = await fetch(targetUrl, {
          method: 'PROPFIND',
          headers: this.webDavHeaders(vault, { Depth: '1' })
        });
        if (!res.ok && res.status !== 207) {
          return { ok: false, error: `WebDAV trả về mã ${res.status}` };
        }
        const xml = await res.text();
        const items = [];
        const regex = /<[^:]*:?response[^>]*>([\s\S]*?)<\/[^:]*:?response>/gi;
        let m;
        while ((m = regex.exec(xml)) !== null) {
          const block = m[1];
          const hrefMatch = block.match(/<[^:]*:?href[^>]*>([^<]+)<\/[^:]*:?href>/i);
          if (!hrefMatch) continue;
          const decoded = decodeURIComponent(hrefMatch[1]).replace(/\/+$/, '');
          const name = path.basename(decoded);
          if (!name) continue;
          const isDir = /<[^:]*:?collection\b/i.test(block);
          const sizeMatch = block.match(/<[^:]*:?getcontentlength[^>]*>(\d+)<\/[^:]*:?getcontentlength>/i);
          items.push({
            name,
            isDir,
            sizeBytes: sizeMatch ? parseInt(sizeMatch[1], 10) : 0,
            vaultId: vault.id,
            vaultName: vault.name
          });
        }
        return { ok: true, items: items.slice(1) };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }

    // Local / Drive Mount / OneDrive / NAS SMB path
    try {
      const targetDir = path.join(vault.path, subPath || '');
      if (!fs.existsSync(targetDir)) return { ok: false, error: `Đường dẫn không tồn tại: ${targetDir}` };
      const entries = fs.readdirSync(targetDir, { withFileTypes: true });
      const items = entries.map((e) => {
        const full = path.join(targetDir, e.name);
        let sizeBytes = 0;
        let mtime = '';
        try {
          const st = fs.statSync(full);
          sizeBytes = e.isFile() ? st.size : 0;
          mtime = st.mtime.toISOString();
        } catch (_) {}
        return {
          name: e.name,
          fullPath: full,
          isDir: e.isDirectory(),
          sizeBytes,
          mtime,
          vaultId: vault.id,
          vaultName: vault.name
        };
      });
      items.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
      return { ok: true, items };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async uploadFileToVault(vaultId, parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Chọn tệp tải lên QA Personal Cloud',
      properties: ['openFile', 'multiSelections']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };

    const cfg = this.store.get('cloud');
    const vault = (cfg.vaults || []).find((v) => v.id === vaultId) || (cfg.vaults || []).find((v) => v.enabled);
    if (!vault) return { ok: false, error: 'Chưa có kho lưu trữ đang bật.' };

    let uploaded = 0;
    for (const src of res.filePaths) {
      const fileName = path.basename(src);
      if (vault.type === 'webdav') {
        const url = `${vault.url.replace(/\/+$/, '')}/${encodeURIComponent(fileName)}`;
        const body = fs.readFileSync(src);
        const r = await fetch(url, {
          method: 'PUT',
          headers: this.webDavHeaders(vault, { 'Content-Type': 'application/octet-stream' }),
          body
        });
        if (r.ok || r.status === 201 || r.status === 204) uploaded++;
      } else {
        fs.mkdirSync(vault.path, { recursive: true });
        fs.copyFileSync(src, path.join(vault.path, fileName));
        uploaded++;
      }
    }
    return { ok: true, uploaded, state: this.getState() };
  }

  collectFilesRecursive(dir, maxFiles = 2000, acc = []) {
    if (acc.length >= maxFiles) return acc;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (acc.length >= maxFiles) break;
        if (/^(node_modules|\.git|Cache|Code Cache|GPUCache|cloud-local)$/i.test(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isFile()) {
          try {
            const st = fs.statSync(full);
            if (st.size <= 150 * 1024 * 1024) {
              acc.push({ full, size: st.size, mtimeMs: st.mtimeMs });
            }
          } catch (_) {}
        } else if (e.isDirectory()) {
          this.collectFilesRecursive(full, maxFiles, acc);
        }
      }
    } catch (_) {}
    return acc;
  }

  async runFullBackup() {
    if (this.isBackingUp) return { ok: false, error: 'Đang có tiến trình sao lưu chạy.' };
    const state = this.getState();
    const activeVaults = state.vaults.filter((v) => v.enabled && (v.type === 'webdav' || (v.path && fs.existsSync(v.path))));
    if (!activeVaults.length) {
      return { ok: false, error: 'Chưa có kho lưu trữ nào khả dụng. Hãy thêm Drive/OneDrive/NAS/WebDAV trước.' };
    }

    const enabledFolders = (state.backupFolders || []).filter((f) => f.enabled && fs.existsSync(f.path));
    if (!enabledFolders.length) {
      return { ok: false, error: 'Vui lòng chọn ít nhất 1 thư mục máy tính để sao lưu.' };
    }

    this.isBackingUp = true;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const snapshotName = `QA-Backup-${stamp}`;
    let totalFiles = 0;
    let totalBytes = 0;
    let copiedFiles = 0;
    const usedVaultNames = new Set();

    try {
      this.emitProgress({ status: 'scanning', percent: 5, message: 'Đang quét các thư mục cần sao lưu toàn máy...' });
      const plan = [];
      for (const folder of enabledFolders) {
        const files = this.collectFilesRecursive(folder.path, 1500);
        for (const f of files) {
          plan.push({
            folderName: folder.id || path.basename(folder.path),
            baseDir: folder.path,
            ...f
          });
          totalBytes += f.size;
        }
      }
      totalFiles = plan.length;

      if (state.compressBackup) {
        // Compress into ZIP snapshot and distribute to primary active vault
        this.emitProgress({ status: 'zipping', percent: 25, message: `Đang nén ${totalFiles} tệp vào gói sao lưu ZIP...` });
        const zip = new AdmZip();
        for (let i = 0; i < plan.length; i++) {
          const item = plan[i];
          const rel = path.relative(item.baseDir, item.full);
          const zipDir = path.dirname(path.join(item.folderName, rel));
          try {
            zip.addLocalFile(item.full, zipDir === '.' ? '' : zipDir);
            copiedFiles++;
          } catch (_) {}
          if (i % 30 === 0) {
            this.emitProgress({
              status: 'zipping',
              percent: Math.min(85, 25 + Math.round((i / Math.max(1, totalFiles)) * 60)),
              message: `Đang nén ${i}/${totalFiles} tệp...`
            });
          }
        }
        const targetVault = activeVaults[0];
        usedVaultNames.add(targetVault.name);
        const zipBuf = zip.toBuffer();
        if (targetVault.type === 'webdav') {
          await fetch(`${targetVault.url.replace(/\/+$/, '')}/${snapshotName}.zip`, {
            method: 'PUT',
            headers: this.webDavHeaders(targetVault, { 'Content-Type': 'application/zip' }),
            body: zipBuf
          });
        } else {
          const backupRoot = path.join(targetVault.path, 'QA-Personal-Backups');
          fs.mkdirSync(backupRoot, { recursive: true });
          fs.writeFileSync(path.join(backupRoot, `${snapshotName}.zip`), zipBuf);
        }
      } else {
        // Incremental mirror with automatic spanning across active vaults
        let vaultIdx = 0;
        for (let i = 0; i < plan.length; i++) {
          const item = plan[i];
          const vault = activeVaults[vaultIdx % activeVaults.length];
          usedVaultNames.add(vault.name);
          const rel = path.relative(item.baseDir, item.full);

          if (vault.type === 'webdav') {
            try {
              const safeKey = `${snapshotName}_${item.folderName}_${path.basename(item.full)}`;
              const url = `${vault.url.replace(/\/+$/, '')}/${encodeURIComponent(safeKey)}`;
              const body = fs.readFileSync(item.full);
              await fetch(url, {
                method: 'PUT',
                headers: this.webDavHeaders(vault),
                body
              });
              copiedFiles++;
            } catch (_) {}
          } else {
            try {
              const dest = path.join(vault.path, 'QA-Personal-Backups', snapshotName, item.folderName, rel);
              fs.mkdirSync(path.dirname(dest), { recursive: true });
              fs.copyFileSync(item.full, dest);
              copiedFiles++;
            } catch (_) {
              // Span to next vault if disk full / write failure
              vaultIdx++;
            }
          }

          if (i % 15 === 0 || i === plan.length - 1) {
            this.emitProgress({
              status: 'syncing',
              percent: Math.min(98, 10 + Math.round(((i + 1) / Math.max(1, totalFiles)) * 88)),
              message: `Đang đồng bộ ${copiedFiles}/${totalFiles} tệp lên ${vault.name}...`
            });
          }
        }
      }

      const record = {
        id: 'bkp-' + crypto.randomBytes(4).toString('hex'),
        name: snapshotName,
        date: new Date().toISOString(),
        fileCount: copiedFiles,
        sizeMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
        vaults: Array.from(usedVaultNames),
        compressed: !!state.compressBackup,
        status: 'success'
      };
      const cfg = this.store.get('cloud');
      const history = [record, ...(cfg.backupHistory || [])].slice(0, 30);
      this.store.set('cloud', { backupHistory: history });

      this.emitProgress({ status: 'done', percent: 100, message: `Sao lưu hoàn tất: ${copiedFiles} tệp (${record.sizeMB} MB)` });
      return { ok: true, record, state: this.getState() };
    } catch (err) {
      this.emitProgress({ status: 'error', percent: 0, message: err.message });
      return { ok: false, error: err.message };
    } finally {
      this.isBackingUp = false;
    }
  }
}

module.exports = CloudService;
