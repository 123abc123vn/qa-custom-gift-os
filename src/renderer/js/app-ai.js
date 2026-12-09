/**
 * Trợ Lý AI QA (Phím Alt+Space):
 * - Tự thao tác mở/đóng/ngủ đông app, dọn RAM 50MB, bật Eco Mode, phát nhạc, sao lưu Cloud
 * - Nhận diện giọng nói tiếng Việt (SpeechRecognition vi-VN) & Đọc phản hồi tiếng Việt (TTS + Windows SAPI fallback)
 * - Đọc & Trả lời trực tiếp tin nhắn Zalo Web / Facebook ngay trong cửa sổ nổi
 */
(function () {
  let aiConfig = null;
  let recognition = null;
  let isListening = false;

  const overlay = () => document.getElementById('aiOverlay');
  const msgBox = () => document.getElementById('aiMessages');
  const promptInp = () => document.getElementById('aiPromptInput');

  async function init() {
    aiConfig = await window.qaOS.getAiConfig();
    bindEvents();
    renderQuickReplies();
    syncConfigDrawer();
    addMessage('bot', 'Xin chào! Tôi là Trợ Lý AI QA (phím Alt+Space). Bạn có thể bấm micro 🎤 nói tiếng Việt hoặc gõ lệnh để tôi tự mở app, dọn RAM 50MB, đọc & trả lời tin nhắn Zalo/Facebook cho shop QA Custom & Gift!');
  }

  function bindEvents() {
    document.getElementById('aiCloseBtn').addEventListener('click', close);
    document.getElementById('aiOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'aiOverlay') close();
    });
    document.getElementById('aiConfigToggle').addEventListener('click', () => {
      document.getElementById('aiConfigDrawer').classList.toggle('hidden');
    });
    document.getElementById('aiVoiceToggle').addEventListener('click', async (e) => {
      aiConfig.voiceEnabled = !aiConfig.voiceEnabled;
      e.target.classList.toggle('active', aiConfig.voiceEnabled);
      await window.qaOS.updateAiConfig({ voiceEnabled: aiConfig.voiceEnabled });
      window.QAApp.toast(aiConfig.voiceEnabled ? '🔊 Đã bật giọng nói tiếng Việt cho Trợ Lý AI QA' : '🔇 Đã tắt đọc giọng nói AI');
    });
    document.getElementById('aiSaveCfgBtn').addEventListener('click', async () => {
      const partial = {
        provider: document.getElementById('aiProviderSel').value,
        model: document.getElementById('aiModelInp').value.trim(),
        apiKey: document.getElementById('aiApiKeyInp').value.trim(),
        autoSendSocialReply: document.getElementById('aiAutoSendChk').checked
      };
      aiConfig = await window.qaOS.updateAiConfig(partial);
      document.getElementById('aiConfigDrawer').classList.add('hidden');
      window.QAApp.toast('✅ Đã lưu cấu hình Trợ Lý AI QA!');
    });

    document.getElementById('aiSendBtn').addEventListener('click', () => submitFromInput());
    document.getElementById('aiPromptInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitFromInput();
      if (e.key === 'Escape') close();
    });

    document.querySelectorAll('[data-ai-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => executePrompt(btn.dataset.aiCmd));
    });

    document.getElementById('aiMicBtn').addEventListener('click', toggleVietnameseMic);
  }

  function syncConfigDrawer() {
    if (!aiConfig) return;
    document.getElementById('aiProviderSel').value = aiConfig.provider || 'local';
    document.getElementById('aiModelInp').value = aiConfig.model || 'gemini-2.0-flash';
    document.getElementById('aiApiKeyInp').value = aiConfig.apiKey || '';
    document.getElementById('aiAutoSendChk').checked = !!aiConfig.autoSendSocialReply;
    document.getElementById('aiVoiceToggle').classList.toggle('active', aiConfig.voiceEnabled !== false);
  }

  function renderQuickReplies() {
    const wrap = document.getElementById('aiQuickReplies');
    if (!wrap || !aiConfig) return;
    const replies = aiConfig.quickReplies || [];
    wrap.innerHTML = replies.map((text, idx) => `
      <button class="qr-chip" data-qr-idx="${idx}" title="${text}">${text.slice(0, 34)}...</button>
    `).join('');
    wrap.querySelectorAll('[data-qr-idx]').forEach((b) => {
      b.addEventListener('click', () => {
        const text = replies[Number(b.dataset.qrIdx)];
        const target = document.getElementById('aiSocialTarget').value;
        executePrompt(`Trả lời ${target === 'facebook' ? 'Facebook' : 'Zalo'}: ${text}`);
      });
    });
  }

  function open() {
    overlay().classList.remove('hidden');
    setTimeout(() => promptInp().focus(), 60);
  }

  function close() {
    overlay().classList.add('hidden');
    if (isListening && recognition) {
      try { recognition.stop(); } catch (_) {}
    }
  }

  function toggle() {
    if (overlay().classList.contains('hidden')) open();
    else close();
  }

  function addMessage(role, text) {
    const el = document.createElement('div');
    el.className = `ai-msg ${role}`;
    el.textContent = text;
    msgBox().appendChild(el);
    msgBox().scrollTop = msgBox().scrollHeight;
  }

  function speakVietnamese(text) {
    if (!aiConfig || aiConfig.voiceEnabled === false || !text) return;
    const clean = String(text).replace(/[•*_`#]/g, ' ').slice(0, 360);
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(clean);
        utt.lang = 'vi-VN';
        utt.rate = aiConfig.voiceRate || 1.05;
        const voices = window.speechSynthesis.getVoices();
        const viVoice = voices.find((v) => /vi|vietnam/i.test(`${v.lang} ${v.name}`));
        if (viVoice) utt.voice = viVoice;
        window.speechSynthesis.speak(utt);
        return;
      } catch (_) {}
    }
    // Fallback to native Windows SAPI
    window.qaOS.speakNative(clean);
  }

  function toggleVietnameseMic() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = document.getElementById('aiMicBtn');
    if (!SpeechRec) {
      window.QAApp.toast('Trình duyệt không hỗ trợ Web Speech Recognition. Hãy nhập lệnh trực tiếp!');
      return;
    }
    if (isListening && recognition) {
      recognition.stop();
      return;
    }
    recognition = new SpeechRec();
    recognition.lang = 'vi-VN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      btn.classList.add('listening');
      window.QAApp.toast('🎤 Đang nghe giọng nói tiếng Việt...');
    };
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      promptInp().value = transcript;
      executePrompt(transcript);
    };
    recognition.onerror = (e) => {
      window.QAApp.toast(`Lỗi nhận diện giọng nói: ${e.error}`);
    };
    recognition.onend = () => {
      isListening = false;
      btn.classList.remove('listening');
    };
    recognition.start();
  }

  function submitFromInput() {
    const txt = promptInp().value.trim();
    if (!txt) return;
    promptInp().value = '';
    executePrompt(txt);
  }

  async function executePrompt(rawText) {
    if (!rawText) return;
    if (overlay().classList.contains('hidden')) open();
    addMessage('user', rawText);

    const openSummary = window.QAApp.getOpenAppsSummary().map((a) => a.name).join(', ') || 'Không có app nào mở';
    const res = await window.qaOS.askAi(rawText, `App đang mở: ${openSummary}`);

    if (!res || !res.ok) {
      addMessage('bot', 'Xin lỗi, tôi gặp trục trặc khi xử lý lệnh này.');
      return;
    }

    // Autonomous Action Execution
    let finalReply = res.reply || 'Đã hoàn thành!';

    if (res.intent === 'open_apps' && res.appIds) {
      res.appIds.forEach((id) => window.QAApp.openApp(id));
    } else if (res.intent === 'close_apps' && res.appIds) {
      res.appIds.forEach((id) => window.QAApp.closeWindow(id));
    } else if (res.intent === 'close_all') {
      window.QAApp.closeAllWindows();
    } else if (res.intent === 'music_control') {
      if (res.action === 'play') {
        window.QAApp.openApp('music');
        window.QAMusicUI.togglePlay();
      } else if (res.action === 'pause') {
        const a = document.getElementById('qaAudioEngine');
        if (a) a.pause();
      } else if (res.action === 'next') {
        window.QAMusicUI.next();
      }
    } else if (res.intent === 'boost_clean') {
      window.QABoostUI.cleanNow();
    } else if (res.intent === 'hibernate_bg') {
      const n = window.QAApp.hibernateBackgroundApps(true);
      finalReply = n > 0 ? `Đã cho ${n} ứng dụng web chạy nền ngủ đông để tiết kiệm RAM!` : 'Hiện không có ứng dụng web chạy nền nào cần ngủ đông.';
    } else if (res.intent === 'eco_mode') {
      window.QABoostUI.toggleEcoMode(res.enabled);
    } else if (res.intent === 'cloud_backup') {
      window.QAApp.openApp('cloud');
      window.QACloudUI.runBackupNow();
    } else if (res.intent === 'lock_screen') {
      close();
      window.QAApp.showLockScreen();
    } else if (res.intent === 'read_social') {
      addMessage('bot', finalReply);
      const readRes = await window.QAWebApps.readSocialMessages(res.platform);
      if (readRes.ok && readRes.data) {
        const d = readRes.data;
        const lines = [];
        if (d.activeHeader) lines.push(`📌 Hội thoại đang mở: ${d.activeHeader}`);
        if (d.msgs && d.msgs.length) {
          lines.push('💬 Tin nhắn gần nhất:\n- ' + d.msgs.join('\n- '));
        } else if (d.unreadList && d.unreadList.length) {
          lines.push('📋 Danh sách hội thoại:\n- ' + d.unreadList.join('\n- '));
        } else {
          lines.push(`Tiêu đề trang: "${d.title}". Hãy đăng nhập hoặc chọn 1 cuộc trò chuyện trong cửa sổ ${res.platform === 'facebook' ? 'Facebook' : 'Zalo Web'} để tôi đọc chi tiết từng tin nhắn nhé!`);
        }
        const summary = lines.join('\n');
        addMessage('bot', summary);
        speakVietnamese(d.msgs && d.msgs.length ? `Tin nhắn mới trên ${res.platform}: ${d.msgs[d.msgs.length - 1]}` : summary);
        return;
      } else {
        finalReply = `Không thể đọc DOM lúc này (${readRes.error || 'Chưa tải xong'}). Cửa sổ ${res.platform} đã được mở cho bạn!`;
      }
    } else if (res.intent === 'reply_social') {
      const rep = await window.QAWebApps.replySocialMessage(res.platform, res.message, !!aiConfig.autoSendSocialReply);
      if (rep && rep.ok) {
        finalReply = rep.sent
          ? `✅ Đã tự động gửi tin nhắn lên ${res.platform === 'facebook' ? 'Facebook' : 'Zalo Web'}: "${res.message}"`
          : `✅ Đã điền sẵn nội dung vào khung chat ${res.platform === 'facebook' ? 'Facebook' : 'Zalo Web'}: "${res.message}" — bạn kiểm tra và nhấn Enter (hoặc bật Tự gửi trong cài đặt AI).`;
      } else {
        finalReply = `⚠️ ${(rep && rep.reason) || 'Chưa tìm thấy khung chat. Hãy mở cuộc trò chuyện cần trả lời trước nhé!'}`;
      }
    }

    addMessage('bot', finalReply);
    speakVietnamese(finalReply);
  }

  window.QAAiUI = {
    init,
    open,
    close,
    toggle,
    executePrompt
  };
})();
