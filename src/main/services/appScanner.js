const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { app, shell, dialog } = require('electron');
const crypto = require('crypto');

/**
 * QA Store Service:
 * - Scans installed Windows applications from Registry (HKLM / WOW6432Node / HKCU) + Start Menu shortcuts
 * - Extracts native icons via Electron app.getFileIcon
 * - Pins/unpins any .EXE file to Dock & Desktop
 * - Launches pinned or discovered Windows executables directly
 */
class AppScannerService {
  constructor(store) {
    this.store = store;
    this.cachedApps = [];
  }

  async getFileIconDataUrl(filePath) {
    try {
      if (!filePath || !fs.existsSync(filePath)) return null;
      const img = await app.getFileIcon(filePath, { size: 'normal' });
      if (img && !img.isEmpty()) {
        return img.toDataURL();
      }
    } catch (_) {}
    return null;
  }

  cleanIconPath(raw) {
    if (!raw) return '';
    let p = String(raw).trim();
    // Strip trailing ,0 icon index
    p = p.replace(/,-?\d+$/, '').trim();
    p = p.replace(/^"(.*)"$/, '$1').trim();
    return p;
  }

  guessExeFromInstallLocation(installDir, displayName) {
    if (!installDir || !fs.existsSync(installDir)) return '';
    try {
      const files = fs.readdirSync(installDir);
      const exes = files.filter((f) => f.toLowerCase().endsWith('.exe') && !/unins|setup|update|crash/i.test(f));
      if (exes.length === 0) return '';
      const lowerName = (displayName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const matched = exes.find((f) => {
        const base = path.basename(f, '.exe').toLowerCase().replace(/[^a-z0-9]/g, '');
        return lowerName.includes(base) || base.includes(lowerName);
      });
      return path.join(installDir, matched || exes[0]);
    } catch (_) {
      return '';
    }
  }

  async scanInstalledApps() {
    if (process.platform === 'win32') {
      return this.scanWindowsApps();
    }
    return this.scanFallbackApps();
  }

  scanWindowsApps() {
    return new Promise((resolve) => {
      const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$results = @()
$seen = @{}

$regPaths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)

foreach ($rp in $regPaths) {
  Get-ItemProperty $rp | Where-Object { $_.DisplayName -and $_.DisplayName.Trim().Length -gt 0 } | ForEach-Object {
    $name = $_.DisplayName.Trim()
    if (-not $seen.ContainsKey($name)) {
      $seen[$name] = $true
      $results += [PSCustomObject]@{
        name = $name
        publisher = if ($_.Publisher) { $_.Publisher.Trim() } else { 'Windows App' }
        version = if ($_.DisplayVersion) { $_.DisplayVersion.Trim() } else { '' }
        installLocation = if ($_.InstallLocation) { $_.InstallLocation.Trim() } else { '' }
        displayIcon = if ($_.DisplayIcon) { $_.DisplayIcon.Trim() } else { '' }
        uninstallString = if ($_.UninstallString) { $_.UninstallString.Trim() } else { '' }
        source = 'registry'
        exePath = ''
      }
    }
  }
}

# Scan Start Menu shortcuts (.lnk) to resolve real .exe paths
$shellObj = New-Object -ComObject WScript.Shell
$startDirs = @(
  "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
  "$env:AppData\\Microsoft\\Windows\\Start Menu\\Programs"
)
foreach ($sd in $startDirs) {
  if (Test-Path $sd) {
    Get-ChildItem -Path $sd -Filter *.lnk -Recurse | Select-Object -First 250 | ForEach-Object {
      try {
        $sc = $shellObj.CreateShortcut($_.FullName)
        $target = $sc.TargetPath
        if ($target -and $target.ToLower().EndsWith('.exe') -and (Test-Path $target) -and ($target -notmatch 'unins|uninstall|help|readme')) {
          $scName = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
          if (-not $seen.ContainsKey($scName)) {
            $seen[$scName] = $true
            $results += [PSCustomObject]@{
              name = $scName
              publisher = 'Start Menu'
              version = ''
              installLocation = [System.IO.Path]::GetDirectoryName($target)
              displayIcon = $target
              uninstallString = ''
              source = 'startmenu'
              exePath = $target
            }
          }
        }
      } catch {}
    }
  }
}

$results | Sort-Object name | ConvertTo-Json -Depth 3 -Compress
`;

      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { maxBuffer: 10 * 1024 * 1024, timeout: 20000, windowsHide: true },
        async (err, stdout) => {
          if (err || !stdout || !stdout.trim()) {
            return resolve(this.scanFallbackApps());
          }
          try {
            let parsed = JSON.parse(stdout.trim());
            if (!Array.isArray(parsed)) parsed = [parsed];
            const apps = [];
            for (const item of parsed) {
              if (!item || !item.name) continue;
              let exePath = item.exePath || '';
              if (!exePath && item.displayIcon) {
                const candidate = this.cleanIconPath(item.displayIcon);
                if (candidate.toLowerCase().endsWith('.exe') && fs.existsSync(candidate)) {
                  exePath = candidate;
                }
              }
              if (!exePath && item.installLocation) {
                exePath = this.guessExeFromInstallLocation(item.installLocation, item.name);
              }
              const id = crypto.createHash('md5').update(`${item.name}|${exePath || item.installLocation}`).digest('hex').slice(0, 12);
              apps.push({
                id,
                name: item.name,
                publisher: item.publisher || 'Windows',
                version: item.version || '',
                exePath,
                installLocation: item.installLocation || '',
                uninstallString: item.uninstallString || '',
                source: item.source || 'registry',
                category: this.classifyApp(item.name, item.publisher),
                iconDataUrl: null
              });
            }

            // Extract icons for first 60 apps with valid exe paths to keep scan snappy
            let iconCount = 0;
            for (const a of apps) {
              if (a.exePath && iconCount < 60) {
                a.iconDataUrl = await this.getFileIconDataUrl(a.exePath);
                iconCount++;
              }
            }
            this.cachedApps = apps;
            resolve(apps);
          } catch (parseErr) {
            console.error('Failed to parse Windows apps:', parseErr);
            resolve(this.scanFallbackApps());
          }
        }
      );
    });
  }

  classifyApp(name, publisher) {
    const text = `${name} ${publisher}`.toLowerCase();
    if (/photoshop|illustrator|corel|figma|gimp|blender|canva|inkscape|premiere|capcut|adobe/.test(text)) return 'Thiết kế';
    if (/chrome|edge|firefox|brave|zalo|telegram|discord|messenger|teams|zoom|outlook/.test(text)) return 'Giao tiếp & Web';
    if (/office|word|excel|powerpoint|notion|obsidian|code|visual studio|git|python|node|notepad/.test(text)) return 'Công việc';
    if (/steam|epic|game|riot|obs|spotify|vlc/.test(text)) return 'Giải trí';
    return 'Hệ thống & Khác';
  }

  scanFallbackApps() {
    // Useful in non-Windows preview or if PowerShell returns empty
    return [
      { id: 'win-notepad', name: 'Notepad', publisher: 'Microsoft Corporation', version: '11.0', exePath: 'C:\\Windows\\System32\\notepad.exe', category: 'Công việc', source: 'system', iconDataUrl: null },
      { id: 'win-calc', name: 'Calculator', publisher: 'Microsoft Corporation', version: '11.0', exePath: 'C:\\Windows\\System32\\calc.exe', category: 'Công việc', source: 'system', iconDataUrl: null },
      { id: 'win-paint', name: 'Microsoft Paint', publisher: 'Microsoft Corporation', version: '11.0', exePath: 'C:\\Windows\\System32\\mspaint.exe', category: 'Thiết kế', source: 'system', iconDataUrl: null },
      { id: 'win-explorer', name: 'File Explorer', publisher: 'Microsoft Corporation', version: '11.0', exePath: 'C:\\Windows\\explorer.exe', category: 'Hệ thống & Khác', source: 'system', iconDataUrl: null },
      { id: 'win-cmd', name: 'Command Prompt', publisher: 'Microsoft Corporation', version: '11.0', exePath: 'C:\\Windows\\System32\\cmd.exe', category: 'Hệ thống & Khác', source: 'system', iconDataUrl: null }
    ];
  }

  async pickExeFile(parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Chọn file ứng dụng Windows (.EXE) để ghim vào QA OS',
      properties: ['openFile'],
      filters: [
        { name: 'Ứng dụng Windows', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: 'Tất cả tệp', extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return null;
    const filePath = res.filePaths[0];
    const baseName = path.basename(filePath, path.extname(filePath));
    const iconDataUrl = await this.getFileIconDataUrl(filePath);
    return {
      name: baseName,
      exePath: filePath,
      iconDataUrl
    };
  }

  getPinnedApps() {
    return this.store.get('pinnedApps') || [];
  }

  async pinApp(appInfo) {
    const pinned = this.getPinnedApps();
    const exePath = appInfo.exePath || '';
    const existing = pinned.find((p) => (exePath && p.exePath === exePath) || p.id === appInfo.id);
    if (existing) {
      Object.assign(existing, appInfo);
      this.store.set('pinnedApps', pinned);
      return pinned;
    }
    const iconDataUrl = appInfo.iconDataUrl || (exePath ? await this.getFileIconDataUrl(exePath) : null);
    const entry = {
      id: appInfo.id || 'pin-' + crypto.randomBytes(4).toString('hex'),
      name: appInfo.name || path.basename(exePath || 'App'),
      exePath,
      publisher: appInfo.publisher || 'Ghim thủ công (.EXE)',
      category: appInfo.category || 'Đã ghim',
      pinToDock: appInfo.pinToDock !== false,
      pinToDesktop: appInfo.pinToDesktop !== false,
      iconDataUrl,
      pinnedAt: new Date().toISOString()
    };
    pinned.push(entry);
    this.store.set('pinnedApps', pinned);
    return pinned;
  }

  unpinApp(appId) {
    const pinned = this.getPinnedApps().filter((p) => p.id !== appId);
    this.store.set('pinnedApps', pinned);
    return pinned;
  }

  async launchApp(exePath) {
    if (!exePath) return { ok: false, error: 'Đường dẫn .EXE trống' };
    try {
      if (process.platform === 'win32') {
        if (exePath.toLowerCase().endsWith('.lnk')) {
          const errMsg = await shell.openPath(exePath);
          if (errMsg) return { ok: false, error: errMsg };
          return { ok: true };
        }
        const child = spawn(exePath, [], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false
        });
        child.unref();
        return { ok: true };
      }
      const errMsg = await shell.openPath(exePath);
      if (errMsg) return { ok: false, error: errMsg };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
}

module.exports = AppScannerService;
