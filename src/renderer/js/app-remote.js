/**
 * QA Remote UI:
 * - Điều khiển máy tính bằng điện thoại 100% OFFLINE qua Wi-Fi hoặc Mobile Hotspot
 * - Hiển thị mã QR + mã PIN 4 số bảo mật
 * - Chọn card mạng LAN / Hotspot, xem danh sách điện thoại đang kết nối & nhật ký lệnh
 */
(function () {
  let rootEl = null;
  let lastStatus = null;

  function updateTopIndicator(status) {
    lastStatus = status;
    const dot = document.getElementById('remoteDot');
    if (dot) dot.classList.toggle('online', !!(status && status.running));
    if (rootEl) drawStatus();
  }

  async function render(container) {
    rootEl = container;
    lastStatus = await window.qaOS.getRemoteStatus();

    container.innerHTML = `
      <div class="app-pad">
        <div class="section-card">
          <div class="row-between">
            <div>
              <h3>📱 QA Remote — Điều khiển qua Điện thoại không cần Internet</h3>
              <p class="muted" style="margin-bottom:0;">Kết nối điện thoại và máy tính chung 1 mạng Wi-Fi hoặc bật Điểm phát sóng di động (Hotspot), sau đó quét mã QR bên dưới.</p>
            </div>
            <div class="row-gap">
              <button id="rToggleBtn" class="btn-primary">⚡ Bật/Tắt máy chủ</button>
              <button id="rRegenPinBtn" class="btn-secondary">🔄 Đổi mã PIN 4 số</button>
            </div>
          </div>
        </div>

        <div id="rContentWrap" class="remote-grid"></div>
      </div>
    `;

    container.querySelector('#rToggleBtn').addEventListener('click', async () => {
      if (lastStatus && lastStatus.running) {
        lastStatus = await window.qaOS.stopRemote();
      } else {
        lastStatus = await window.qaOS.startRemote();
      }
      updateTopIndicator(lastStatus);
    });

    container.querySelector('#rRegenPinBtn').addEventListener('click', async () => {
      lastStatus = await window.qaOS.regenerateRemotePin();
      window.QAApp.toast(`🔐 Đã tạo mã PIN 4 số mới: ${lastStatus.pin}`);
      updateTopIndicator(lastStatus);
    });

    drawStatus();
  }

  function drawStatus() {
    if (!rootEl || !lastStatus) return;
    const toggleBtn = rootEl.querySelector('#rToggleBtn');
    if (toggleBtn) {
      toggleBtn.textContent = lastStatus.running ? '⏹ Dừng máy chủ Remote' : '▶ Bật máy chủ Remote';
      toggleBtn.className = lastStatus.running ? 'btn-danger' : 'btn-primary';
    }

    const wrap = rootEl.querySelector('#rContentWrap');
    if (!wrap) return;

    wrap.innerHTML = `
      <div class="qr-card">
        <div class="pill-mini" style="margin-bottom:10px;">
          ${lastStatus.running ? '🟢 ĐANG HOẠT ĐỘNG OFFLINE' : '🔴 ĐÃ TẠM DỪNG'}
        </div>
        ${lastStatus.qrDataUrl ? `<img src="${lastStatus.qrDataUrl}" alt="QR Code QA Remote" />` : ''}
        <div style="font-size:12px;color:#94a3b8;margin-top:8px;">MÃ PIN BẢO MẬT 4 SỐ</div>
        <div class="pin-display">${lastStatus.pin}</div>
        <div style="font-size:11.5px;color:#cbd5e1;word-break:break-all;background:rgba(2,6,23,0.7);padding:7px 9px;border-radius:9px;">
          ${lastStatus.manualUrl}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="section-card">
          <h3>📡 Chọn mạng Wi-Fi / Hotspot phát mã QR</h3>
          <select id="rIfaceSel" class="select-field" style="margin-top:8px;">
            ${(lastStatus.interfaces || []).map((i) => `
              <option value="${i.address}" ${i.address === lastStatus.selectedIp ? 'selected' : ''}>
                ${i.isHotspot ? '🔥 [Hotspot] ' : '📶 '}${i.name} — ${i.address}:${lastStatus.port}
              </option>
            `).join('')}
          </select>
          <p class="muted" style="margin:8px 0 0;">
            💡 Mẹo không cần mạng: Bật <strong>Mobile Hotspot</strong> trên Windows hoặc điện thoại, chọn địa chỉ IP Hotspot ở trên rồi quét QR là điều khiển chuột, bàn phím, mở app, phát nhạc &amp; ra lệnh AI QA ngay!
          </p>
        </div>

        <div class="section-card">
          <h3>📲 Thiết bị đang kết nối (${(lastStatus.clients || []).length})</h3>
          <div class="track-list" style="margin-top:8px;">
            ${(lastStatus.clients || []).length === 0
              ? '<div style="color:#94a3b8;font-size:12.5px;">Chưa có điện thoại nào kết nối. Hãy dùng camera điện thoại quét mã QR bên trái!</div>'
              : lastStatus.clients.map((c) => `
                <div class="file-row">
                  <span>📱 <strong>${c.ip}</strong> <small style="color:#94a3b8;">(${c.connectedAt})</small></span>
                  <span class="pill-mini">Đã xác thực PIN</span>
                </div>
              `).join('')}
          </div>
        </div>

        <div class="section-card" style="flex:1;">
          <h3>📜 Nhật ký điều khiển từ xa</h3>
          <div class="track-list" style="margin-top:8px;max-height:140px;overflow-y:auto;">
            ${(lastStatus.logs || []).map((l) => `
              <div class="file-row" style="padding:5px 9px;font-size:12px;">
                <span>${l.message}</span>
                <span style="color:#64748b;">${l.time}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    wrap.querySelector('#rIfaceSel').addEventListener('change', async (e) => {
      lastStatus = await window.qaOS.getRemoteStatus(e.target.value);
      drawStatus();
    });
  }

  window.QARemoteUI = { render, updateTopIndicator };
  window.QAApp.registerAppRenderer('remote', render);
})();
