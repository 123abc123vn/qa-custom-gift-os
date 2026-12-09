const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_CONFIG = {
  version: '3.0.0',
  shell: {
    fullscreenOverlay: true,
    alwaysOnTop: false,
    autoLaunch: false,
    lockPin: '',
    showWidgets: true,
    dockSize: 'normal',
    glassOpacity: 0.72,
    accentColor: '#38bdf8'
  },
  wallpaper: {
    mode: 'preset', // 'preset' | 'custom'
    presetId: 'aurora-gift',
    customPath: '',
    blur: 0,
    dim: 0.15,
    crop: {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      aspect: '16:9'
    }
  },
  pinnedApps: [],
  boost: {
    cacheLimitMB: 50,
    autoCleanCache: true,
    hibernateMinutes: 5,
    autoHibernate: true,
    ecoMode: false,
    totalCleanedMB: 0,
    cleanCount: 0
  },
  remote: {
    enabled: true,
    port: 3890,
    pin: '',
    selectedInterface: ''
  },
  ai: {
    provider: 'local', // 'local' | 'gemini' | 'openai' | 'ollama'
    apiKey: '',
    model: 'gemini-2.0-flash',
    ollamaUrl: 'http://localhost:11434',
    voiceEnabled: true,
    voiceRate: 1.05,
    autoSendSocialReply: false,
    shopName: 'QA Custom & Gift',
    quickReplies: [
      'Dạ chào bạn, QA Custom & Gift đã nhận được tin nhắn! Bạn muốn thiết kế quà tặng theo mẫu nào ạ?',
      'Dạ đơn hàng của bạn đã được xác nhận và đang chuyển sang bộ phận in ấn tại KhungIn Studio ạ!',
      'Dạ bạn gửi giúp shop ảnh rõ nét hoặc nội dung cần khắc/in để shop lên demo miễn phí nhé!',
      'Dạ đơn đã đóng gói xong và bàn giao vận chuyển, dự kiến 1-2 ngày tới tay bạn ạ!'
    ]
  },
  cloud: {
    vaults: [],
    backupFolders: [],
    backupHistory: [],
    autoBackup: false,
    compressBackup: false
  },
  music: {
    tracks: [],
    playlists: [
      { id: 'favorites', name: 'Yêu thích', trackIds: [] },
      { id: 'chill-work', name: 'Chill làm đơn QA', trackIds: [] }
    ],
    volume: 0.8
  },
  updates: {
    history: [
      {
        version: '3.0.0',
        date: '2026-12-08',
        source: 'Bản phát hành gốc QA Custom & Gift Desktop OS v3.0',
        type: 'release',
        status: 'active'
      }
    ]
  }
};

class Store {
  constructor() {
    this.dataDir = null;
    this.configPath = null;
    this.data = null;
  }

  init() {
    this.dataDir = path.join(app.getPath('userData'), 'qa-os-data');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'wallpapers'), { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'music'), { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'updates'), { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'bin'), { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'cloud-local'), { recursive: true });

    this.configPath = path.join(this.dataDir, 'config.json');
    this.load();
    return this;
  }

  getDataDir(...parts) {
    return path.join(this.dataDir, ...parts);
  }

  deepMerge(target, source) {
    const out = Array.isArray(target) ? [...target] : { ...target };
    if (!source || typeof source !== 'object') return out;
    for (const key of Object.keys(source)) {
      if (
        source[key] &&
        typeof source[key] === 'object' &&
        !Array.isArray(source[key]) &&
        target[key] &&
        typeof target[key] === 'object' &&
        !Array.isArray(target[key])
      ) {
        out[key] = this.deepMerge(target[key], source[key]);
      } else {
        out[key] = source[key];
      }
    }
    return out;
  }

  load() {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        this.data = this.deepMerge(DEFAULT_CONFIG, JSON.parse(raw));
      } else {
        this.data = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
        this.save();
      }
    } catch (err) {
      console.error('Store load failed, using defaults:', err);
      this.data = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    }
  }

  save() {
    try {
      const tmp = this.configPath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.configPath);
    } catch (err) {
      console.error('Store save failed:', err);
    }
  }

  get(section) {
    if (!section) return this.data;
    return this.data[section];
  }

  set(section, value) {
    if (typeof section === 'string') {
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        this.data[section] &&
        typeof this.data[section] === 'object' &&
        !Array.isArray(this.data[section])
      ) {
        this.data[section] = this.deepMerge(this.data[section], value);
      } else {
        this.data[section] = value;
      }
    }
    this.save();
    return this.data[section];
  }
}

module.exports = new Store();
