const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { app, dialog } = require('electron');
const { spawn } = require('child_process');

/**
 * Deep Settings OS Updater Service:
 * - Supports local OS updates via .zip, .qaupdate, and .exe packages
 * - Computes SHA-256 checksum & reads manifest.json inside .zip / .qaupdate
 * - Extracts patches cleanly into userData/qa-os-data/updates/
 * - Verifies Windows PE (.exe) magic header ("MZ") and stages safe relaunch helper script
 * - Checks GitHub Releases for latest online version of 123abc123vn/qa-custom-gift-os
 */
class UpdateService {
  constructor(store) {
    this.store = store;
  }

  getHistory() {
    return (this.store.get('updates') || {}).history || [];
  }

  sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
  }

  async pickUpdatePackage(parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Chọn gói cập nhật QA Custom & Gift OS (.zip, .qaupdate, .exe)',
      properties: ['openFile'],
      filters: [
        { name: 'Gói cập nhật QA OS', extensions: ['qaupdate', 'zip', 'exe'] },
        { name: 'Tất cả tệp', extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    return this.inspectPackage(res.filePaths[0]);
  }

  inspectPackage(filePath) {
    try {
      if (!fs.existsSync(filePath)) return { ok: false, error: 'Tệp cập nhật không tồn tại.' };
      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const sha256 = this.sha256File(filePath);
      const fileName = path.basename(filePath);

      const info = {
        ok: true,
        filePath,
        fileName,
        ext,
        sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        sha256,
        valid: false,
        manifest: null,
        summary: ''
      };

      if (ext === '.exe') {
        const fd = fs.openSync(filePath, 'r');
        const magic = Buffer.alloc(2);
        fs.readSync(fd, magic, 0, 2, 0);
        fs.closeSync(fd);
        const isPE = magic.toString('ascii') === 'MZ';
        info.valid = isPE;
        info.summary = isPE
          ? 'Tệp thực thi Windows PE (.EXE) hợp lệ — sẵn sàng thay thế và khởi động lại QA OS.'
          : 'Cảnh báo: Tệp không phải định dạng thực thi Windows (.EXE) hợp lệ.';
        return info;
      }

      if (ext === '.zip' || ext === '.qaupdate') {
        const zip = new AdmZip(filePath);
        const entries = zip.getEntries();
        const manifestEntry = entries.find((e) => e.entryName.toLowerCase().endsWith('manifest.json'));
        if (manifestEntry) {
          try {
            info.manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
          } catch (_) {}
        }
        info.valid = entries.length > 0;
        info.fileCount = entries.length;
        info.summary = info.manifest
          ? `Gói cập nhật v${info.manifest.version || '?'} (${entries.length} tệp): ${info.manifest.notes || 'Bản vá hệ thống QA OS'}`
          : `Gói nén ${ext.toUpperCase()} hợp lệ chứa ${entries.length} tệp tin hệ thống.`;
        return info;
      }

      info.summary = 'Định dạng không được hỗ trợ. Vui lòng dùng .zip, .qaupdate hoặc .exe.';
      return info;
    } catch (err) {
      return { ok: false, error: `Lỗi đọc gói cập nhật: ${err.message}` };
    }
  }

  async applyPackage(filePath) {
    const inspected = this.inspectPackage(filePath);
    if (!inspected.ok || !inspected.valid) {
      return { ok: false, error: inspected.error || inspected.summary || 'Gói cập nhật không hợp lệ.' };
    }

    const updatesDir = this.store.getDataDir('updates');
    const stamp = Date.now();
    const history = this.getHistory();

    try {
      if (inspected.ext === '.zip' || inspected.ext === '.qaupdate') {
        const targetDir = path.join(updatesDir, `patch-${stamp}`);
        fs.mkdirSync(targetDir, { recursive: true });
        const zip = new AdmZip(filePath);
        zip.extractAllTo(targetDir, true);

        // If archive contains an inner .exe portable, note it
        const innerExe = fs.readdirSync(targetDir).find((f) => f.toLowerCase().endsWith('.exe'));
        const newVersion = (inspected.manifest && inspected.manifest.version) || `3.0.${history.length}`;

        const entry = {
          version: newVersion,
          date: new Date().toISOString().slice(0, 10),
          source: inspected.fileName,
          type: inspected.ext.slice(1),
          sha256: inspected.sha256.slice(0, 16),
          extractedPath: targetDir,
          innerExe: innerExe ? path.join(targetDir, innerExe) : '',
          status: 'applied'
        };
        this.store.set('updates', { history: [entry, ...history] });

        // If the zip also carried a wallpaper or config patch, apply cleanly
        const patchConfigPath = path.join(targetDir, 'patch-config.json');
        if (fs.existsSync(patchConfigPath)) {
          try {
            const patchCfg = JSON.parse(fs.readFileSync(patchConfigPath, 'utf8'));
            if (patchCfg.shell) this.store.set('shell', patchCfg.shell);
          } catch (_) {}
        }

        return {
          ok: true,
          needsRestart: !!innerExe,
          message: innerExe
            ? `Đã giải nén gói cập nhật chứa ${innerExe}. Bạn có thể khởi chạy phiên bản mới ngay!`
            : `Đã cài đặt bản cập nhật ${inspected.fileName} (v${newVersion}) thành công vào hệ thống!`,
          entry,
          history: this.getHistory()
        };
      }

      if (inspected.ext === '.exe') {
        const stagedExe = path.join(updatesDir, `QA-OS-Update-${stamp}.exe`);
        fs.copyFileSync(filePath, stagedExe);

        const entry = {
          version: `EXE-${new Date().toISOString().slice(0, 10)}`,
          date: new Date().toISOString().slice(0, 10),
          source: inspected.fileName,
          type: 'exe',
          sha256: inspected.sha256.slice(0, 16),
          stagedPath: stagedExe,
          status: 'staged'
        };
        this.store.set('updates', { history: [entry, ...history] });

        if (process.platform === 'win32') {
          const helperBat = path.join(updatesDir, `apply-update-${stamp}.bat`);
          const batContent = [
            '@echo off',
            'timeout /t 2 /nobreak > nul',
            `start "" "${stagedExe}"`,
            'exit'
          ].join('\r\n');
          fs.writeFileSync(helperBat, batContent, 'utf8');
          const child = spawn('cmd.exe', ['/c', helperBat], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          });
          child.unref();
          setTimeout(() => app.exit(0), 600);
          return {
            ok: true,
            relaunching: true,
            message: 'Đang khởi chạy phiên bản .EXE mới và thoát phiên bản hiện tại...',
            history: this.getHistory()
          };
        }

        return {
          ok: true,
          message: `Đã chuẩn bị gói .EXE (${inspected.fileName}) tại ${stagedExe}. Trên Windows hệ thống sẽ tự khởi chạy bản mới.`,
          entry,
          history: this.getHistory()
        };
      }

      return { ok: false, error: 'Không hỗ trợ định dạng này.' };
    } catch (err) {
      return { ok: false, error: `Cập nhật thất bại: ${err.message}` };
    }
  }

  async checkGitHubRelease() {
    try {
      const res = await fetch('https://api.github.com/repos/123abc123vn/qa-custom-gift-os/releases/latest', {
        headers: { 'User-Agent': 'QA-Custom-Gift-OS/3.0' }
      });
      if (!res.ok) return { ok: false, error: `GitHub API HTTP ${res.status}` };
      const data = await res.json();
      const exeAsset = (data.assets || []).find((a) => a.name.toLowerCase().endsWith('.exe'));
      return {
        ok: true,
        currentVersion: app.getVersion() || '3.0.0',
        latestTag: data.tag_name,
        releaseName: data.name,
        publishedAt: data.published_at,
        downloadUrl: exeAsset ? exeAsset.browser_download_url : data.html_url,
        htmlUrl: data.html_url,
        body: data.body || ''
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

module.exports = UpdateService;
