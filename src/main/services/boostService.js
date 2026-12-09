const os = require('os');
const { session } = require('electron');
const { execFile } = require('child_process');

/**
 * QA Boost Service:
 * - Enforces 50MB Chromium disk cache lock across default & persist:qa-os-apps sessions
 * - Collects live CPU & RAM system telemetry
 * - Toggles Eco Mode (triggers Windows Power Saver scheme when available + notifies renderer to throttle GPU/animations)
 */
class BoostService {
  constructor(store, onUpdate) {
    this.store = store;
    this.onUpdate = onUpdate;
    this.timer = null;
    this.prevCpuInfo = this.getCpuSnapshot();
    this.lastStats = null;
  }

  getCpuSnapshot() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      for (const t of Object.values(c.times)) total += t;
      idle += c.times.idle;
    }
    return { idle, total };
  }

  computeCpuUsage() {
    const cur = this.getCpuSnapshot();
    const idleDiff = cur.idle - this.prevCpuInfo.idle;
    const totalDiff = cur.total - this.prevCpuInfo.total;
    this.prevCpuInfo = cur;
    if (totalDiff <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
  }

  async getCacheSizeBytes() {
    try {
      const s1 = await session.defaultSession.getCacheSize();
      const webSess = session.fromPartition('persist:qa-os-apps');
      const s2 = await webSess.getCacheSize();
      return (s1 || 0) + (s2 || 0);
    } catch (_) {
      return 0;
    }
  }

  async clearCache(reason = 'manual') {
    try {
      const beforeBytes = await this.getCacheSizeBytes();
      await session.defaultSession.clearCache();
      const webSess = session.fromPartition('persist:qa-os-apps');
      await webSess.clearCache();

      // Also clear code caches safely without clearing cookies/localStorage logins!
      await session.defaultSession.clearCodeCaches({ urls: [] }).catch(() => {});
      await webSess.clearCodeCaches({ urls: [] }).catch(() => {});

      const afterBytes = await this.getCacheSizeBytes();
      const freedMB = Math.max(0, (beforeBytes - afterBytes) / (1024 * 1024));

      const cfg = this.store.get('boost');
      this.store.set('boost', {
        totalCleanedMB: Number(((cfg.totalCleanedMB || 0) + freedMB).toFixed(2)),
        cleanCount: (cfg.cleanCount || 0) + 1
      });

      if (global.gc) {
        try { global.gc(); } catch (_) {}
      }

      return {
        ok: true,
        reason,
        beforeMB: Number((beforeBytes / (1024 * 1024)).toFixed(2)),
        afterMB: Number((afterBytes / (1024 * 1024)).toFixed(2)),
        freedMB: Number(freedMB.toFixed(2)),
        totalCleanedMB: this.store.get('boost').totalCleanedMB
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async collectStats() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const cpuPercent = this.computeCpuUsage();
    const cacheBytes = await this.getCacheSizeBytes();
    const cacheMB = Number((cacheBytes / (1024 * 1024)).toFixed(2));
    const cfg = this.store.get('boost');
    const limitMB = cfg.cacheLimitMB || 50;

    let autoCleaned = false;
    if (cfg.autoCleanCache && cacheMB >= limitMB) {
      await this.clearCache('auto-50mb-lock');
      autoCleaned = true;
    }

    const procMem = process.memoryUsage();
    this.lastStats = {
      cpuPercent,
      cpuCores: os.cpus().length,
      cpuModel: (os.cpus()[0] && os.cpus()[0].model) || 'CPU',
      ramTotalGB: Number((totalMem / (1024 ** 3)).toFixed(2)),
      ramUsedGB: Number((usedMem / (1024 ** 3)).toFixed(2)),
      ramPercent: Math.round((usedMem / totalMem) * 100),
      appHeapMB: Math.round(procMem.rss / (1024 * 1024)),
      cacheMB: autoCleaned ? 0 : cacheMB,
      cacheLimitMB: limitMB,
      ecoMode: !!cfg.ecoMode,
      autoCleanCache: !!cfg.autoCleanCache,
      autoHibernate: !!cfg.autoHibernate,
      hibernateMinutes: cfg.hibernateMinutes || 5,
      totalCleanedMB: cfg.totalCleanedMB || 0,
      cleanCount: cfg.cleanCount || 0,
      autoCleaned,
      uptimeSec: Math.round(process.uptime())
    };
    return this.lastStats;
  }

  setEcoMode(enabled) {
    const cfg = this.store.set('boost', { ecoMode: !!enabled });
    if (process.platform === 'win32') {
      // Switch Windows power scheme gently: Power Saver vs Balanced
      const scheme = enabled
        ? 'a1841308-3541-4fab-bc81-f71556f20b4a' // Power Saver
        : '381b4222-f694-41f0-9685-ff5bb260df2e'; // Balanced
      execFile('powercfg.exe', ['/setactive', scheme], { windowsHide: true }, () => {});
    }
    return cfg;
  }

  updateConfig(partial) {
    return this.store.set('boost', partial);
  }

  start() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(async () => {
      const stats = await this.collectStats();
      if (this.onUpdate) this.onUpdate(stats);
    }, 3000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

module.exports = BoostService;
