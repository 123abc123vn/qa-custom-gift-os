const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const { spawn } = require('child_process');
const { dialog } = require('electron');

let ytdl = null;
try {
  ytdl = require('@distube/ytdl-core');
} catch (_) {}

/**
 * QA Music Service:
 * - Manages local offline music library stored in userData/qa-os-data/music
 * - Imports local audio files (.mp3, .wav, .m4a, .ogg, .flac, .webm)
 * - Downloads YouTube links directly to local offline audio files using yt-dlp (if present or auto-installed)
 *   with automatic pure-JS @distube/ytdl-core fallback so users can listen 100% offline without internet.
 */
class MusicService {
  constructor(store, sendProgress) {
    this.store = store;
    this.sendProgress = sendProgress;
  }

  getMusicDir() {
    return this.store.getDataDir('music');
  }

  getYtDlpPath() {
    const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
    const localBin = this.store.getDataDir('bin', binName);
    if (fs.existsSync(localBin)) return localBin;
    return null;
  }

  getLibrary() {
    const musicCfg = this.store.get('music');
    // Filter out tracks whose local file was deleted externally, keep valid ones
    const validTracks = (musicCfg.tracks || []).filter((t) => t.localPath && fs.existsSync(t.localPath));
    if (validTracks.length !== (musicCfg.tracks || []).length) {
      this.store.set('music', { tracks: validTracks });
    }
    let totalBytes = 0;
    for (const t of validTracks) {
      try {
        totalBytes += fs.statSync(t.localPath).size;
      } catch (_) {}
    }
    return {
      tracks: validTracks,
      playlists: musicCfg.playlists || [],
      volume: musicCfg.volume ?? 0.8,
      totalOfflineMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      hasYtDlp: !!this.getYtDlpPath()
    };
  }

  async importLocalFiles(parentWindow) {
    const res = await dialog.showOpenDialog(parentWindow, {
      title: 'Thêm nhạc từ máy tính vào thư viện Offline QA Music',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Tệp âm thanh', extensions: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'webm', 'aac'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };

    const musicDir = this.getMusicDir();
    const cfg = this.store.get('music');
    const tracks = [...(cfg.tracks || [])];
    const added = [];

    for (const src of res.filePaths) {
      try {
        const ext = path.extname(src).toLowerCase() || '.mp3';
        const rawTitle = path.basename(src, ext);
        const id = 'trk-' + crypto.randomBytes(5).toString('hex');
        const destFile = path.join(musicDir, `${id}${ext}`);
        fs.copyFileSync(src, destFile);
        const stat = fs.statSync(destFile);

        const parts = rawTitle.split(' - ');
        const artist = parts.length > 1 ? parts[0].trim() : 'Thư viện cá nhân';
        const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawTitle;

        const track = {
          id,
          title,
          artist,
          source: 'local',
          localPath: destFile,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
          duration: 0,
          thumbnail: '',
          addedAt: new Date().toISOString(),
          favorite: false
        };
        tracks.unshift(track);
        added.push(track);
      } catch (err) {
        console.error('Import track error:', err);
      }
    }

    this.store.set('music', { tracks });
    return { ok: true, added, library: this.getLibrary() };
  }

  sanitizeFilename(name) {
    return (name || 'youtube-audio').replace(/[<>:"/\\|?*\x00-\x1F]/g, '').trim().slice(0, 80) || 'track';
  }

  downloadFileFollowRedirect(url, destPath, onPct) {
    return new Promise((resolve, reject) => {
      const request = (u, redirects = 0) => {
        if (redirects > 5) return reject(new Error('Too many redirects'));
        https.get(u, { headers: { 'User-Agent': 'QA-Custom-Gift-OS/3.0' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            return request(res.headers.location, redirects + 1);
          }
          if (res.statusCode !== 200) {
            return reject(new Error(`HTTP ${res.statusCode}`));
          }
          const total = parseInt(res.headers['content-length'] || '0', 10);
          let loaded = 0;
          const out = fs.createWriteStream(destPath);
          res.on('data', (chunk) => {
            loaded += chunk.length;
            if (total > 0 && onPct) onPct(Math.round((loaded / total) * 100));
          });
          res.pipe(out);
          out.on('finish', () => out.close(() => resolve(destPath)));
          out.on('error', reject);
        }).on('error', reject);
      };
      request(url);
    });
  }

  async ensureYtDlpEngine() {
    const existing = this.getYtDlpPath();
    if (existing) return { ok: true, path: existing };

    const isWin = process.platform === 'win32';
    const url = isWin
      ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
      : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
    const dest = this.store.getDataDir('bin', isWin ? 'yt-dlp.exe' : 'yt-dlp');

    this.emitProgress({ status: 'downloading-engine', percent: 5, message: 'Đang tải bộ máy yt-dlp hỗ trợ tải YouTube tốc độ cao...' });
    await this.downloadFileFollowRedirect(url, dest, (pct) => {
      this.emitProgress({ status: 'downloading-engine', percent: pct, message: `Đang tải yt-dlp (${pct}%)...` });
    });
    if (!isWin) {
      fs.chmodSync(dest, 0o755);
    }
    this.emitProgress({ status: 'engine-ready', percent: 100, message: 'Đã cài đặt yt-dlp thành công!' });
    return { ok: true, path: dest };
  }

  emitProgress(payload) {
    if (this.sendProgress) this.sendProgress(payload);
  }

  async downloadYouTube(url) {
    const cleanUrl = (url || '').trim();
    if (!cleanUrl || !/(youtube\.com|youtu\.be)/i.test(cleanUrl)) {
      return { ok: false, error: 'Vui lòng nhập đường dẫn YouTube hợp lệ (youtube.com hoặc youtu.be).' };
    }

    const id = 'yt-' + crypto.randomBytes(5).toString('hex');
    const ytDlpBin = this.getYtDlpPath();

    // Strategy 1: yt-dlp binary if installed (most reliable against YouTube changes)
    if (ytDlpBin) {
      try {
        return await this.downloadViaYtDlp(ytDlpBin, cleanUrl, id);
      } catch (err) {
        console.warn('yt-dlp failed, falling back to ytdl-core:', err.message);
      }
    }

    // Strategy 2: pure-JS @distube/ytdl-core
    if (ytdl) {
      try {
        return await this.downloadViaYtdlCore(cleanUrl, id);
      } catch (err) {
        console.warn('ytdl-core failed:', err.message);
        // Offer auto-installing yt-dlp and retrying once
        try {
          const eng = await this.ensureYtDlpEngine();
          if (eng.ok) {
            return await this.downloadViaYtDlp(eng.path, cleanUrl, id);
          }
        } catch (e2) {
          return { ok: false, error: `Không thể tải YouTube: ${err.message}. (${e2.message})` };
        }
      }
    }

    return { ok: false, error: 'Không thể khởi tạo bộ tải YouTube. Vui lòng kiểm tra kết nối mạng.' };
  }

  downloadViaYtDlp(binPath, url, id) {
    return new Promise((resolve, reject) => {
      const musicDir = this.getMusicDir();
      const outTpl = path.join(musicDir, `${id}.%(ext)s`);
      this.emitProgress({ status: 'fetching', percent: 10, message: 'Đang lấy thông tin video YouTube qua yt-dlp...' });

      const args = [
        '-f', 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio',
        '--no-playlist',
        '--print-json',
        '--newline',
        '-o', outTpl,
        url
      ];

      const proc = spawn(binPath, args, { windowsHide: true });
      let jsonOut = '';
      let errOut = '';

      proc.stdout.on('data', (chunk) => {
        const text = chunk.toString();
        if (text.trim().startsWith('{')) {
          jsonOut += text;
        }
      });

      proc.stderr.on('data', (chunk) => {
        const line = chunk.toString();
        errOut += line;
        const m = line.match(/(\d+(?:\.\d+)?)%/);
        if (m) {
          this.emitProgress({
            status: 'downloading',
            percent: Math.min(99, Math.round(parseFloat(m[1]))),
            message: `Đang tải nhạc về máy để nghe Offline (${m[1]}%)...`
          });
        }
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          return reject(new Error(errOut.slice(-240) || `yt-dlp exit ${code}`));
        }
        // Locate downloaded file
        const files = fs.readdirSync(musicDir).filter((f) => f.startsWith(id + '.'));
        if (!files.length) return reject(new Error('Không tìm thấy file sau khi tải'));
        const localPath = path.join(musicDir, files[0]);
        let meta = {};
        try {
          const lines = jsonOut.trim().split('\n');
          meta = JSON.parse(lines[lines.length - 1]);
        } catch (_) {}

        const stat = fs.statSync(localPath);
        const track = {
          id,
          title: meta.title || 'Nhạc YouTube Offline',
          artist: meta.uploader || meta.channel || 'YouTube',
          source: 'youtube',
          youtubeUrl: url,
          localPath,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
          duration: meta.duration || 0,
          thumbnail: meta.thumbnail || '',
          addedAt: new Date().toISOString(),
          favorite: false
        };

        const cfg = this.store.get('music');
        const tracks = [track, ...(cfg.tracks || [])];
        this.store.set('music', { tracks });
        this.emitProgress({ status: 'done', percent: 100, message: `Đã lưu Offline: ${track.title}` });
        resolve({ ok: true, track, library: this.getLibrary() });
      });

      proc.on('error', reject);
    });
  }

  async downloadViaYtdlCore(url, id) {
    this.emitProgress({ status: 'fetching', percent: 10, message: 'Đang phân tích luồng âm thanh YouTube...' });
    const info = await ytdl.getInfo(url);
    const title = info.videoDetails.title || 'YouTube Track';
    const artist = (info.videoDetails.author && info.videoDetails.author.name) || 'YouTube';
    const duration = parseInt(info.videoDetails.lengthSeconds || '0', 10);
    const thumbs = info.videoDetails.thumbnails || [];
    const thumbnail = thumbs.length ? thumbs[thumbs.length - 1].url : '';

    const format = ytdl.chooseFormat(info.formats, { filter: 'audioonly', quality: 'highestaudio' });
    const ext = format.container === 'mp4' ? '.m4a' : `.${format.container || 'webm'}`;
    const localPath = path.join(this.getMusicDir(), `${id}${ext}`);

    await new Promise((resolve, reject) => {
      const stream = ytdl.downloadFromInfo(info, { format });
      const out = fs.createWriteStream(localPath);
      stream.on('progress', (_, downloaded, total) => {
        if (total > 0) {
          const pct = Math.min(99, Math.round((downloaded / total) * 100));
          this.emitProgress({
            status: 'downloading',
            percent: pct,
            message: `Đang lưu "${title.slice(0, 35)}" về máy (${pct}%)...`
          });
        }
      });
      stream.on('error', reject);
      out.on('error', reject);
      out.on('finish', resolve);
      stream.pipe(out);
    });

    const stat = fs.statSync(localPath);
    const track = {
      id,
      title,
      artist,
      source: 'youtube',
      youtubeUrl: url,
      localPath,
      sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
      duration,
      thumbnail,
      addedAt: new Date().toISOString(),
      favorite: false
    };

    const cfg = this.store.get('music');
    const tracks = [track, ...(cfg.tracks || [])];
    this.store.set('music', { tracks });
    this.emitProgress({ status: 'done', percent: 100, message: `Đã tải xong Offline: ${title}` });
    return { ok: true, track, library: this.getLibrary() };
  }

  deleteTrack(trackId) {
    const cfg = this.store.get('music');
    const target = (cfg.tracks || []).find((t) => t.id === trackId);
    if (target && target.localPath && fs.existsSync(target.localPath)) {
      try { fs.unlinkSync(target.localPath); } catch (_) {}
    }
    const tracks = (cfg.tracks || []).filter((t) => t.id !== trackId);
    this.store.set('music', { tracks });
    return { ok: true, library: this.getLibrary() };
  }

  toggleFavorite(trackId) {
    const cfg = this.store.get('music');
    const tracks = (cfg.tracks || []).map((t) =>
      t.id === trackId ? { ...t, favorite: !t.favorite } : t
    );
    this.store.set('music', { tracks });
    return { ok: true, library: this.getLibrary() };
  }

  setVolume(volume) {
    this.store.set('music', { volume: Math.max(0, Math.min(1, Number(volume))) });
    return { ok: true };
  }
}

module.exports = MusicService;
