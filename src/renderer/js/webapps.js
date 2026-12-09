/**
 * Floating Embedded Web Apps Manager:
 * - Đơn Hàng QA (https://wedshop16.pages.dev)
 * - Zalo Web (https://chat.zalo.me)
 * - KhungIn Studio (https://khungin-studio.pages.dev)
 * - Canva (https://www.canva.com)
 * - Facebook (https://www.facebook.com)
 * Includes navigation toolbar, RAM-saving Hibernation/Wake, and Zalo/Facebook DOM Bridge for AI QA.
 */
(function () {
  function mount(winObj) {
    const { app, bodyEl } = winObj;
    const targetUrl = winObj.lastUrl || app.url;

    bodyEl.innerHTML = `
      <div class="webapp-toolbar">
        <button data-nav="back" title="Quay lại">◀</button>
        <button data-nav="forward" title="Tiến tới">▶</button>
        <button data-nav="reload" title="Tải lại">⟳</button>
        <button data-nav="home" title="Trang gốc ${app.name}">🏠</button>
        <input class="webapp-url" type="text" value="${targetUrl}" />
        <button data-nav="mute" title="Tắt/Bật âm thanh tab">🔊</button>
        <button data-nav="hibernate" title="Ngủ đông để tiết kiệm RAM">❄️ Ngủ đông</button>
        <button data-nav="external" title="Mở bằng trình duyệt Windows">↗</button>
      </div>
      <webview
        class="webapp-frame"
        src="${targetUrl}"
        partition="persist:qa-os-apps"
        allowpopups
      ></webview>
    `;

    const wv = bodyEl.querySelector('webview');
    const urlInput = bodyEl.querySelector('.webapp-url');
    const muteBtn = bodyEl.querySelector('[data-nav="mute"]');
    winObj.webview = wv;
    winObj.hibernated = false;

    const badge = winObj.el.querySelector('.win-badge-sleep');
    if (badge) badge.classList.add('hidden');

    wv.addEventListener('did-navigate', (e) => {
      winObj.lastUrl = e.url;
      urlInput.value = e.url;
    });
    wv.addEventListener('did-navigate-in-page', (e) => {
      winObj.lastUrl = e.url;
      urlInput.value = e.url;
    });

    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        let u = urlInput.value.trim();
        if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
        if (u) wv.loadURL(u);
      }
    });

    bodyEl.querySelector('[data-nav="back"]').addEventListener('click', () => {
      if (wv.canGoBack()) wv.goBack();
    });
    bodyEl.querySelector('[data-nav="forward"]').addEventListener('click', () => {
      if (wv.canGoForward()) wv.goForward();
    });
    bodyEl.querySelector('[data-nav="reload"]').addEventListener('click', () => wv.reload());
    bodyEl.querySelector('[data-nav="home"]').addEventListener('click', () => wv.loadURL(app.url));
    muteBtn.addEventListener('click', () => {
      const muted = !wv.isAudioMuted();
      wv.setAudioMuted(muted);
      muteBtn.textContent = muted ? '🔇' : '🔊';
    });
    bodyEl.querySelector('[data-nav="hibernate"]').addEventListener('click', () => hibernate(winObj.id));
    bodyEl.querySelector('[data-nav="external"]').addEventListener('click', () => {
      window.qaOS.openExternal(winObj.lastUrl || app.url);
    });
  }

  function hibernate(appId) {
    const winObj = window.QAApp.state.windows.get(appId);
    if (!winObj || winObj.app.type !== 'webapp' || winObj.hibernated) return;

    if (winObj.webview) {
      try {
        winObj.lastUrl = winObj.webview.getURL() || winObj.lastUrl || winObj.app.url;
      } catch (_) {}
      winObj.webview = null;
    }

    winObj.hibernated = true;
    const badge = winObj.el.querySelector('.win-badge-sleep');
    if (badge) badge.classList.remove('hidden');

    winObj.bodyEl.innerHTML = `
      <div class="hibernated-view">
        <div style="font-size:48px;">❄️</div>
        <h3 style="margin:0;">${winObj.app.name} đang ở chế độ Ngủ đông</h3>
        <p style="margin:0;color:#94a3b8;max-width:420px;font-size:13px;">
          Tiến trình trình duyệt đã được giải phóng hoàn toàn để tiết kiệm RAM &amp; CPU. Phiên đăng nhập và URL (${winObj.lastUrl}) vẫn được giữ nguyên.
        </p>
        <button class="btn-primary" id="wakeBtn-${appId}">⚡ Đánh thức ${winObj.app.name}</button>
      </div>
    `;
    winObj.bodyEl.querySelector(`#wakeBtn-${appId}`).addEventListener('click', () => wake(appId));
    window.QAApp.updateDockIndicators();
  }

  function wake(appId) {
    const winObj = window.QAApp.state.windows.get(appId);
    if (!winObj || !winObj.hibernated) return;
    mount(winObj);
    window.QAApp.updateDockIndicators();
    window.QAApp.toast(`⚡ Đã đánh thức ${winObj.app.name}`);
  }

  /**
   * AI QA Social Bridge: Read latest messages from embedded Zalo Web or Facebook webview
   */
  async function readSocialMessages(platform) {
    const appId = platform === 'facebook' ? 'facebook' : 'zalo';
    const winObj = window.QAApp.openApp(appId);
    if (!winObj) return { ok: false, error: 'Không mở được cửa sổ.' };
    if (winObj.hibernated) wake(appId);

    // Wait briefly if webview just mounted
    await new Promise((r) => setTimeout(r, 900));
    const wv = winObj.webview;
    if (!wv) return { ok: false, error: 'Cửa sổ chưa sẵn sàng.' };

    const script = appId === 'zalo'
      ? `(() => {
          const title = document.title || '';
          const convItems = Array.from(document.querySelectorAll('.conv-item, [data-id^="div_Conv_"], .msg-item')).slice(0, 8);
          const msgs = Array.from(document.querySelectorAll('.card--text, .text-message__content, [data-component="message-text-content"], .message-view__scroll__inner .text'))
            .map(el => (el.innerText || '').trim())
            .filter(Boolean)
            .slice(-5);
          const unreadList = convItems
            .map(el => (el.innerText || '').replace(/\\s+/g, ' ').trim())
            .filter(Boolean)
            .slice(0, 5);
          const activeHeader = (document.querySelector('.header-title, #header .title, .conv-title')?.innerText || '').trim();
          return { title, activeHeader, msgs, unreadList };
        })()`
      : `(() => {
          const title = document.title || '';
          const msgs = Array.from(document.querySelectorAll('[role="row"] [dir="auto"], [data-testid="message-container"] [dir="auto"], div[role="main"] [dir="auto"]'))
            .map(el => (el.innerText || '').trim())
            .filter(t => t.length > 1 && t.length < 280)
            .slice(-6);
          const activeHeader = (document.querySelector('[role="main"] h1, [role="main"] h2, [aria-label*="Cuộc trò chuyện"] span')?.innerText || '').trim();
          return { title, activeHeader, msgs, unreadList: [] };
        })()`;

    try {
      const data = await wv.executeJavaScript(script, true);
      return { ok: true, platform: appId, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  /**
   * AI QA Social Bridge: Type and optionally send a reply into Zalo Web or Facebook chat box
   */
  async function replySocialMessage(platform, text, autoSend = false) {
    const appId = platform === 'facebook' ? 'facebook' : 'zalo';
    const winObj = window.QAApp.openApp(appId);
    if (!winObj) return { ok: false, error: 'Không mở được cửa sổ.' };
    if (winObj.hibernated) wake(appId);
    await new Promise((r) => setTimeout(r, 700));
    const wv = winObj.webview;
    if (!wv) return { ok: false, error: 'Cửa sổ chưa sẵn sàng.' };

    const safeText = JSON.stringify(text);
    const script = `(() => {
      const msg = ${safeText};
      const selectors = ${appId === 'zalo'
        ? `['#richInput', '[data-id="txt_Main_Input"]', '#input_line_0', 'div[contenteditable="true"]']`
        : `['div[role="textbox"][contenteditable="true"]', '[aria-label*="Nhắn tin"]', '[aria-label*="Message"]', 'div[contenteditable="true"]']`};
      let box = null;
      for (const s of selectors) {
        const el = document.querySelector(s);
        if (el) { box = el; break; }
      }
      if (!box) return { ok: false, reason: 'Chưa thấy ô nhập chat. Hãy chọn 1 cuộc hội thoại trên ' + '${appId === 'zalo' ? 'Zalo Web' : 'Facebook'}' + ' trước nhé!' };
      box.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, msg);
      box.dispatchEvent(new InputEvent('input', { bubbles: true, data: msg, inputType: 'insertText' }));
      if (${autoSend ? 'true' : 'false'}) {
        const enterEv = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true });
        box.dispatchEvent(enterEv);
        const sendBtn = document.querySelector('[data-id="btn_Chat_Send"], .send-msg-btn, [aria-label="Nhấn Enter để gửi"], [aria-label="Press enter to send"]');
        if (sendBtn) sendBtn.click();
        return { ok: true, sent: true };
      }
      return { ok: true, sent: false };
    })()`;

    try {
      const res = await wv.executeJavaScript(script, true);
      return res;
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }

  window.QAWebApps = {
    mount,
    hibernate,
    wake,
    readSocialMessages,
    replySocialMessage
  };
})();
