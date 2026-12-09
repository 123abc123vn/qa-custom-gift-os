/**
 * QA Music — Offline Music Player & YouTube Offline Downloader
 */
(function () {
  const audio = document.getElementById('qaAudioEngine');
  let library = { tracks: [], playlists: [], volume: 0.8, totalOfflineMB: 0, hasYtDlp: false };
  let currentIdx = -1;
  let shuffle = false;
  let repeat = false;
  let filterFav = false;
  let rootEl = null;
  let vizAnimId = null;

  function toFileUrl(localPath) {
    const norm = String(localPath || '').replace(/\\/g, '/');
    return norm.startsWith('file://') ? norm : `file:///${encodeURI(norm.replace(/^\/+/, ''))}`;
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  async function initLibrary() {
    library = await window.qaOS.getMusicLibrary();
    audio.volume = library.volume ?? 0.8;
    syncWidgetUI();
    if (rootEl) renderTrackList();
  }

  function syncWidgetUI() {
    const track = library.tracks[currentIdx];
    const wTitle = document.getElementById('wMusicTrack');
    const wArtist = document.getElementById('wMusicArtist');
    const wPlay = document.getElementById('wMusicPlayBtn');
    const topTitle = document.getElementById('topMusicTitle');
    const badge = document.getElementById('wMusicBadge');

    if (track) {
      if (wTitle) wTitle.textContent = track.title;
      if (wArtist) wArtist.textContent = `${track.artist} • Offline (${track.sizeMB || 0} MB)`;
      if (topTitle) topTitle.textContent = track.title.slice(0, 18);
    } else {
      if (wTitle) wTitle.textContent = library.tracks.length ? `${library.tracks.length} bài sẵn sàng Offline` : 'Chưa có bài nhạc nào';
      if (wArtist) wArtist.textContent = 'Thêm từ máy tính hoặc tải link YouTube';
      if (topTitle) topTitle.textContent = 'Offline Music';
    }
    if (wPlay) wPlay.textContent = audio.paused ? '▶' : '⏸';
    if (badge) badge.textContent = `${library.tracks.length} bài • ${library.totalOfflineMB || 0} MB`;

    if (rootEl) {
      const npTitle = rootEl.querySelector('#mNowTitle');
      const npArtist = rootEl.querySelector('#mNowArtist');
      const playBtn = rootEl.querySelector('#mPlayBtn');
      if (npTitle) npTitle.textContent = track ? track.title : 'Chọn bài hát để phát Offline';
      if (npArtist) npArtist.textContent = track ? `${track.artist} • Nguồn: ${track.source === 'youtube' ? 'YouTube đã lưu Offline' : 'Thư viện máy'}` : 'Hoạt động 100% không cần Internet';
      if (playBtn) playBtn.textContent = audio.paused ? '▶ Phát' : '⏸ Tạm dừng';
      renderTrackList();
    }
  }

  function playIndex(idx) {
    if (!library.tracks.length) {
      window.QAApp.toast('Thư viện đang trống! Hãy thêm nhạc từ máy hoặc tải link YouTube.');
      return;
    }
    currentIdx = ((idx % library.tracks.length) + library.tracks.length) % library.tracks.length;
    const track = library.tracks[currentIdx];
    audio.src = toFileUrl(track.localPath);
    audio.play().catch((err) => window.QAApp.toast('Lỗi phát nhạc: ' + err.message));
    syncWidgetUI();
  }

  function togglePlay() {
    if (!library.tracks.length) {
      window.QAApp.openApp('music');
      return window.QAApp.toast('Hãy thêm nhạc máy tính hoặc dán link YouTube để nghe Offline!');
    }
    if (currentIdx < 0) return playIndex(0);
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
    syncWidgetUI();
  }

  function next() {
    if (!library.tracks.length) return;
    if (shuffle) {
      playIndex(Math.floor(Math.random() * library.tracks.length));
    } else {
      playIndex(currentIdx + 1);
    }
  }

  function prev() {
    if (!library.tracks.length) return;
    playIndex(currentIdx - 1);
  }

  function setVolumeDelta(deltaPct) {
    const nv = Math.max(0, Math.min(1, audio.volume + deltaPct / 100));
    audio.volume = nv;
    window.qaOS.setMusicVolume(nv);
    if (rootEl) {
      const vr = rootEl.querySelector('#mVolRange');
      if (vr) vr.value = String(Math.round(nv * 100));
    }
  }

  function toggleMute() {
    audio.muted = !audio.muted;
  }

  audio.addEventListener('ended', () => {
    if (repeat) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      next();
    }
  });
  audio.addEventListener('play', syncWidgetUI);
  audio.addEventListener('pause', syncWidgetUI);
  audio.addEventListener('timeupdate', () => {
    if (!rootEl) return;
    const seek = rootEl.querySelector('#mSeekRange');
    const cur = rootEl.querySelector('#mCurTime');
    const dur = rootEl.querySelector('#mDurTime');
    if (cur) cur.textContent = formatTime(audio.currentTime);
    if (dur) dur.textContent = formatTime(audio.duration);
    if (seek && isFinite(audio.duration) && audio.duration > 0) {
      seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
    }
  });

  function render(container) {
    rootEl = container;
    container.innerHTML = `
      <div class="app-pad">
        <div class="music-hero">
          <div>
            <span class="pill-mini">🎧 100% OFFLINE AUDIO ENGINE</span>
            <h2 id="mNowTitle" style="margin:8px 0 4px;font-size:19px;">Chọn bài hát để phát Offline</h2>
            <div id="mNowArtist" style="font-size:12.5px;color:#cbd5e1;margin-bottom:12px;">Hoạt động không cần mạng Internet</div>
            <div class="row-gap" style="margin-bottom:10px;">
              <button class="btn-secondary" id="mPrevBtn">⏮</button>
              <button class="btn-primary" id="mPlayBtn">▶ Phát</button>
              <button class="btn-secondary" id="mNextBtn">⏭</button>
              <button class="mini-btn" id="mShuffleBtn">🔀 Ngẫu nhiên</button>
              <button class="mini-btn" id="mRepeatBtn">🔁 Lặp lại</button>
              <span style="margin-left:auto;font-size:12px;">🔊 <input id="mVolRange" type="range" min="0" max="100" value="${Math.round((audio.volume || 0.8) * 100)}" style="width:90px;vertical-align:middle;" /></span>
            </div>
            <div class="row-gap">
              <span id="mCurTime" style="font-size:11.5px;color:#cbd5e1;">0:00</span>
              <input id="mSeekRange" type="range" min="0" max="1000" value="0" style="flex:1;" />
              <span id="mDurTime" style="font-size:11.5px;color:#cbd5e1;">0:00</span>
            </div>
          </div>
          <canvas id="musicVizCanvas" class="music-viz" width="220" height="96"></canvas>
        </div>

        <div class="section-card">
          <h3>⬇️ Tải nhạc từ Link YouTube lưu nghe Offline không cần mạng</h3>
          <p class="muted">Dán đường dẫn bài hát/nhạc nền YouTube — QA Music tự tách âm thanh chất lượng cao lưu vào ổ cứng để phát mọi lúc không cần Internet.</p>
          <div class="row-gap">
            <input id="ytUrlInput" class="input-field" style="flex:1;" type="text" placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..." />
            <button id="ytDownloadBtn" class="btn-primary">⬇️ Tải lưu Offline</button>
            <button id="importLocalMusicBtn" class="btn-secondary">📂 Thêm nhạc từ máy (.mp3/.m4a/.wav)</button>
          </div>
          <div id="ytProgressWrap" class="hidden" style="margin-top:10px;">
            <div id="ytProgressText" style="font-size:12px;color:#7dd3fc;margin-bottom:5px;">Đang tải...</div>
            <div class="progress-bar"><div id="ytProgressBar" class="progress-fill"></div></div>
          </div>
          <div class="row-between" style="margin-top:10px;font-size:12px;color:#94a3b8;">
            <span id="mOfflineSummary">Đang lưu Offline: 0 bài (0 MB)</span>
            <button id="installYtDlpBtn" class="mini-btn">⚡ Cài/Cập nhật bộ máy yt-dlp tốc độ cao</button>
          </div>
        </div>

        <div class="section-card">
          <div class="row-between" style="margin-bottom:10px;">
            <h3 style="margin:0;">🎵 Thư viện nhạc Offline của bạn</h3>
            <div class="row-gap">
              <button id="mFilterAll" class="mini-btn btn-primary sm">Tất cả</button>
              <button id="mFilterFav" class="mini-btn">❤️ Yêu thích</button>
            </div>
          </div>
          <div id="mTrackList" class="track-list"></div>
        </div>
      </div>
    `;

    container.querySelector('#mPrevBtn').addEventListener('click', prev);
    container.querySelector('#mPlayBtn').addEventListener('click', togglePlay);
    container.querySelector('#mNextBtn').addEventListener('click', next);
    container.querySelector('#mShuffleBtn').addEventListener('click', (e) => {
      shuffle = !shuffle;
      e.target.classList.toggle('btn-primary', shuffle);
    });
    container.querySelector('#mRepeatBtn').addEventListener('click', (e) => {
      repeat = !repeat;
      e.target.classList.toggle('btn-primary', repeat);
    });
    container.querySelector('#mVolRange').addEventListener('input', (e) => {
      const v = Number(e.target.value) / 100;
      audio.volume = v;
      window.qaOS.setMusicVolume(v);
    });
    container.querySelector('#mSeekRange').addEventListener('input', (e) => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (Number(e.target.value) / 1000) * audio.duration;
      }
    });

    container.querySelector('#importLocalMusicBtn').addEventListener('click', async () => {
      const res = await window.qaOS.importMusicFiles();
      if (res && res.ok) {
        library = res.library;
        syncWidgetUI();
        window.QAApp.toast(`🎵 Đã thêm ${res.added.length} bài vào thư viện Offline!`);
      }
    });

    container.querySelector('#ytDownloadBtn').addEventListener('click', async () => {
      const inp = container.querySelector('#ytUrlInput');
      const url = inp.value.trim();
      if (!url) return window.QAApp.toast('Vui lòng dán đường dẫn YouTube!');
      const wrap = container.querySelector('#ytProgressWrap');
      wrap.classList.remove('hidden');
      container.querySelector('#ytProgressText').textContent = 'Đang kết nối YouTube...';
      container.querySelector('#ytProgressBar').style.width = '12%';
      const res = await window.qaOS.downloadYouTubeMusic(url);
      if (res && res.ok) {
        library = res.library;
        inp.value = '';
        syncWidgetUI();
        window.QAApp.toast(`✅ Đã tải & lưu Offline: ${res.track.title}`);
        playIndex(0);
      } else {
        window.QAApp.toast(`❌ ${(res && res.error) || 'Tải YouTube thất bại'}`);
      }
      setTimeout(() => wrap.classList.add('hidden'), 2200);
    });

    container.querySelector('#installYtDlpBtn').addEventListener('click', async () => {
      const wrap = container.querySelector('#ytProgressWrap');
      wrap.classList.remove('hidden');
      const res = await window.qaOS.installYtDlp();
      if (res && res.ok) {
        window.QAApp.toast('⚡ Bộ máy yt-dlp đã sẵn sàng tải YouTube tốc độ cao!');
        initLibrary();
      } else {
        window.QAApp.toast('Không thể tải yt-dlp (kiểm tra kết nối mạng).');
      }
      setTimeout(() => wrap.classList.add('hidden'), 1800);
    });

    container.querySelector('#mFilterAll').addEventListener('click', () => {
      filterFav = false;
      renderTrackList();
    });
    container.querySelector('#mFilterFav').addEventListener('click', () => {
      filterFav = true;
      renderTrackList();
    });

    startVisualizer(container.querySelector('#musicVizCanvas'));
    initLibrary();
  }

  function renderTrackList() {
    if (!rootEl) return;
    const summary = rootEl.querySelector('#mOfflineSummary');
    if (summary) {
      summary.textContent = `Đang lưu Offline: ${library.tracks.length} bài (${library.totalOfflineMB || 0} MB) • Bộ máy yt-dlp: ${library.hasYtDlp ? 'Đã sẵn sàng' : 'Dùng fallback JS'}`;
    }
    const listEl = rootEl.querySelector('#mTrackList');
    if (!listEl) return;

    const items = library.tracks
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => !filterFav || t.favorite);

    if (!items.length) {
      listEl.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:18px;font-size:13px;">Chưa có bài nhạc Offline nào. Bấm "Thêm nhạc từ máy" hoặc dán link YouTube ở trên để tải về nghe không cần mạng!</div>`;
      return;
    }

    listEl.innerHTML = items.map(({ t, i }) => `
      <div class="track-row ${i === currentIdx ? 'playing' : ''}" data-play-idx="${i}">
        <div style="font-size:18px;">${i === currentIdx && !audio.paused ? '🔊' : (t.source === 'youtube' ? '📺' : '🎵')}</div>
        <div class="track-info">
          <div class="track-name">${t.title}</div>
          <div class="track-sub">${t.artist} • ${t.sizeMB || 0} MB • ${t.source === 'youtube' ? 'YouTube Offline' : 'Máy tính'}</div>
        </div>
        <button class="mini-btn" data-fav-id="${t.id}">${t.favorite ? '❤️' : '🤍'}</button>
        <button class="btn-danger" data-del-id="${t.id}">🗑</button>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-play-idx]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        playIndex(Number(row.dataset.playIdx));
      });
    });
    listEl.querySelectorAll('[data-fav-id]').forEach((b) => {
      b.addEventListener('click', async () => {
        const res = await window.qaOS.toggleFavoriteTrack(b.dataset.favId);
        if (res.ok) { library = res.library; renderTrackList(); }
      });
    });
    listEl.querySelectorAll('[data-del-id]').forEach((b) => {
      b.addEventListener('click', async () => {
        const res = await window.qaOS.deleteTrack(b.dataset.delId);
        if (res.ok) {
          library = res.library;
          if (currentIdx >= library.tracks.length) currentIdx = -1;
          syncWidgetUI();
        }
      });
    });
  }

  function onProgress(prog) {
    if (!rootEl) return;
    const wrap = rootEl.querySelector('#ytProgressWrap');
    const txt = rootEl.querySelector('#ytProgressText');
    const bar = rootEl.querySelector('#ytProgressBar');
    if (wrap) wrap.classList.remove('hidden');
    if (txt) txt.textContent = prog.message || 'Đang tải...';
    if (bar) bar.style.width = `${prog.percent || 0}%`;
  }

  function startVisualizer(canvas) {
    if (vizAnimId) cancelAnimationFrame(vizAnimId);
    const ctx = canvas.getContext('2d');
    let phase = 0;
    const draw = () => {
      if (!document.body.contains(canvas)) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 24;
      const bw = canvas.width / bars;
      const eco = document.body.classList.contains('eco-mode');
      const playing = !audio.paused;
      phase += playing ? 0.12 : 0.02;

      for (let i = 0; i < bars; i++) {
        const val = playing && !eco
          ? 0.25 + 0.65 * Math.abs(Math.sin(phase + i * 0.45) * Math.cos(phase * 0.6 + i * 0.2))
          : 0.12;
        const h = val * (canvas.height - 14);
        const grad = ctx.createLinearGradient(0, canvas.height - h, 0, canvas.height);
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(1, '#8b5cf6');
        ctx.fillStyle = grad;
        ctx.fillRect(i * bw + 2, canvas.height - h - 4, bw - 4, h);
      }
      vizAnimId = requestAnimationFrame(draw);
    };
    draw();
  }

  window.QAMusicUI = {
    render,
    initLibrary,
    playIndex,
    togglePlay,
    next,
    prev,
    setVolumeDelta,
    toggleMute,
    onProgress
  };
  window.QAApp.registerAppRenderer('music', render);
})();
