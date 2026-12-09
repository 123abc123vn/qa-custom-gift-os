const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { execFile } = require('child_process');
const WebSocket = require('ws');
const QRCode = require('qrcode');

/**
 * QA Remote Service:
 * - 100% Offline LAN / Wi-Fi / Mobile Hotspot HTTP + WebSocket remote server
 * - Generates 4-digit PIN + local QR code DataURL (zero internet required!)
 * - Relays phone controls to QA OS renderer AND native Windows mouse/keyboard/volume
 */
class RemoteService {
  constructor(store, onCommand, onStatusChange) {
    this.store = store;
    this.onCommand = onCommand;
    this.onStatusChange = onStatusChange;
    this.server = null;
    this.wss = null;
    this.running = false;
    this.clients = new Map();
    this.logs = [];
    this.pin = this.ensurePin();
  }

  ensurePin() {
    const cfg = this.store.get('remote') || {};
    if (cfg.pin && /^\d{4}$/.test(cfg.pin)) return cfg.pin;
    const newPin = String(Math.floor(1000 + Math.random() * 9000));
    this.store.set('remote', { pin: newPin });
    return newPin;
  }

  regeneratePin() {
    this.pin = String(Math.floor(1000 + Math.random() * 9000));
    this.store.set('remote', { pin: this.pin });
    // Disconnect existing unverified sessions
    for (const [ws] of this.clients) {
      try { ws.close(); } catch (_) {}
    }
    this.clients.clear();
    this.addLog(`Đã tạo mã PIN 4 số mới: ${this.pin}`);
    return this.getStatus();
  }

  getLocalInterfaces() {
    const nets = os.networkInterfaces();
    const list = [];
    for (const [name, addrs] of Object.entries(nets)) {
      for (const a of addrs || []) {
        if (a.family === 'IPv4' && !a.internal) {
          const isHotspot = /local area connection\*|wi-fi direct|hotspot|ap/i.test(name) || a.address.startsWith('192.168.137.');
          list.push({
            name,
            address: a.address,
            isHotspot
          });
        }
      }
    }
    // Prefer hotspot or Wi-Fi private IPv4 first
    list.sort((a, b) => Number(b.isHotspot) - Number(a.isHotspot));
    if (!list.length) {
      list.push({ name: 'Localhost', address: '127.0.0.1', isHotspot: false });
    }
    return list;
  }

  addLog(msg) {
    this.logs.unshift({ time: new Date().toLocaleTimeString('vi-VN'), message: msg });
    this.logs = this.logs.slice(0, 30);
    if (this.onStatusChange) {
      this.getStatus().then((s) => this.onStatusChange(s)).catch(() => {});
    }
  }

  async start() {
    if (this.running) return this.getStatus();
    const cfg = this.store.get('remote') || {};
    const port = cfg.port || 3890;
    const mobileHtmlPath = path.join(__dirname, '..', 'remote-ui', 'mobile.html');

    return new Promise((resolve) => {
      this.server = http.createServer((req, res) => {
        if (req.url && req.url.startsWith('/health')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: true, app: 'QA Remote v3.0' }));
        }
        try {
          const html = fs.readFileSync(mobileHtmlPath, 'utf8');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
        } catch (err) {
          res.writeHead(500);
          res.end('Remote UI Error');
        }
      });

      this.wss = new WebSocket.Server({ server: this.server });
      this.wss.on('connection', (ws, req) => {
        const ip = (req.socket && req.socket.remoteAddress) || 'unknown';
        let authed = false;

        ws.on('message', async (raw) => {
          try {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'auth') {
              if (String(msg.pin) === String(this.pin)) {
                authed = true;
                const info = { ip: ip.replace(/^::ffff:/, ''), device: msg.device || 'Điện thoại', connectedAt: new Date().toLocaleTimeString('vi-VN') };
                this.clients.set(ws, info);
                ws.send(JSON.stringify({ type: 'auth_ok' }));
                this.addLog(`Thiết bị ${info.ip} đã kết nối bằng PIN 4 số!`);
              } else {
                ws.send(JSON.stringify({ type: 'auth_fail' }));
                this.addLog(`Cảnh báo: Sai mã PIN từ ${ip.replace(/^::ffff:/, '')}`);
              }
              return;
            }
            if (!authed) {
              ws.send(JSON.stringify({ type: 'auth_fail' }));
              return;
            }
            if (msg.type === 'command') {
              await this.handleRemoteCommand(ws, msg.action, msg.payload || {});
            }
          } catch (_) {}
        });

        ws.on('close', () => {
          if (this.clients.has(ws)) {
            const info = this.clients.get(ws);
            this.clients.delete(ws);
            this.addLog(`Ngắt kết nối: ${info.ip}`);
          }
        });
      });

      this.server.on('error', (err) => {
        console.error('QA Remote server error:', err.message);
        this.running = false;
        this.getStatus().then(resolve);
      });

      this.server.listen(port, '0.0.0.0', async () => {
        this.running = true;
        this.addLog(`QA Remote sẵn sàng Offline tại cổng ${port}`);
        resolve(await this.getStatus());
      });
    });
  }

  async stop() {
    if (!this.running) return this.getStatus();
    for (const [ws] of this.clients) {
      try { ws.close(); } catch (_) {}
    }
    this.clients.clear();
    if (this.wss) {
      try { this.wss.close(); } catch (_) {}
      this.wss = null;
    }
    if (this.server) {
      try { this.server.close(); } catch (_) {}
      this.server = null;
    }
    this.running = false;
    this.addLog('Đã dừng máy chủ QA Remote.');
    return this.getStatus();
  }

  async handleRemoteCommand(ws, action, payload) {
    // Handle native Windows mouse/keyboard/scroll commands directly
    if (process.platform === 'win32') {
      if (action === 'mouse_move') {
        this.winMouseMove(payload.dx || 0, payload.dy || 0);
        return;
      }
      if (action === 'mouse_click') {
        this.winMouseClick(payload.button || 'left');
        return;
      }
      if (action === 'mouse_scroll') {
        this.winMouseScroll(payload.delta || 0);
        return;
      }
      if (action === 'type_text' && payload.text) {
        this.winSendKeys(payload.text);
        ws.send(JSON.stringify({ type: 'ack', message: 'Đã gõ văn bản lên PC' }));
        return;
      }
      if (action === 'key_press' && payload.key === 'ENTER') {
        this.winSendKeys('{ENTER}');
        return;
      }
    }

    // Forward OS-level & UI commands (open_app, music, volume, ai_prompt, boost_clean, screenshot, etc.)
    if (this.onCommand) {
      const result = await this.onCommand(action, payload);
      if (action === 'screenshot' && result && result.dataUrl) {
        ws.send(JSON.stringify({ type: 'screenshot', dataUrl: result.dataUrl }));
      } else {
        ws.send(JSON.stringify({ type: 'ack', message: (result && result.message) || `Đã thực thi: ${action}` }));
      }
      this.addLog(`Lệnh từ ĐT: ${action}`);
    }
  }

  runWinPS(cmd) {
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true }, () => {});
  }

  winMouseMove(dx, dy) {
    const sx = Math.max(-200, Math.min(200, Math.round(dx)));
    const sy = Math.max(-200, Math.min(200, Math.round(dy)));
    const ps = `Add-Type -AssemblyName System.Windows.Forms; $p = [System.Windows.Forms.Cursor]::Position; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(($p.X + ${sx}), ($p.Y + ${sy}))`;
    this.runWinPS(ps);
  }

  winMouseClick(button) {
    const code = button === 'right'
      ? '[U]::mouse_event(0x08,0,0,0,0); [U]::mouse_event(0x10,0,0,0,0)'
      : button === 'double'
        ? '[U]::mouse_event(0x02,0,0,0,0); [U]::mouse_event(0x04,0,0,0,0); Start-Sleep -Milliseconds 60; [U]::mouse_event(0x02,0,0,0,0); [U]::mouse_event(0x04,0,0,0,0)'
        : '[U]::mouse_event(0x02,0,0,0,0); [U]::mouse_event(0x04,0,0,0,0)';
    const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name U -Namespace ''; ${code}`;
    this.runWinPS(ps);
  }

  winMouseScroll(delta) {
    const d = Math.max(-600, Math.min(600, Math.round(delta)));
    const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name U -Namespace ''; [U]::mouse_event(0x0800,0,0,${d},0)`;
    this.runWinPS(ps);
  }

  winSendKeys(text) {
    const safe = String(text).replace(/'/g, "''").slice(0, 200);
    const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${safe}')`;
    this.runWinPS(ps);
  }

  async getStatus(selectedIp) {
    const cfg = this.store.get('remote') || {};
    const port = cfg.port || 3890;
    const interfaces = this.getLocalInterfaces();
    const chosen = selectedIp || cfg.selectedInterface || (interfaces[0] && interfaces[0].address) || '127.0.0.1';
    const ip = interfaces.some((i) => i.address === chosen) ? chosen : interfaces[0].address;
    if (selectedIp) this.store.set('remote', { selectedInterface: ip });

    const connectUrl = `http://${ip}:${port}/?pin=${this.pin}`;
    const manualUrl = `http://${ip}:${port}`;
    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(connectUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
    } catch (_) {}

    return {
      running: this.running,
      port,
      pin: this.pin,
      selectedIp: ip,
      interfaces,
      connectUrl,
      manualUrl,
      qrDataUrl,
      clients: Array.from(this.clients.values()),
      logs: this.logs
    };
  }
}

module.exports = RemoteService;
