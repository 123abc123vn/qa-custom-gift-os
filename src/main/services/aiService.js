const { execFile } = require('child_process');

/**
 * Trợ Lý AI QA Service:
 * - Parses Vietnamese commands locally (zero API key needed!) into autonomous OS actions
 * - Supports optional Gemini / OpenAI / Ollama LLM conversational reasoning
 * - Provides Windows SAPI Vietnamese/local Speech Synthesis fallback
 */
class AIService {
  constructor(store) {
    this.store = store;
  }

  getConfig() {
    return this.store.get('ai');
  }

  updateConfig(partial) {
    return this.store.set('ai', partial);
  }

  /**
   * Deterministic Vietnamese intent parser so AI QA can autonomously control apps,
   * read/reply Zalo & Facebook messages, optimize RAM, start cloud backup, play music, etc.
   * even completely offline!
   */
  parseLocalIntent(rawText) {
    const text = (rawText || '').trim();
    const lower = text.toLowerCase();

    // 1. Reply to Zalo or Facebook message
    const zaloReplyMatch = text.match(/(?:trả lời|nhắn|gửi)(?:\s+tin\s+nhắn)?(?:\s+trên|\s+qua)?\s+zalo(?:\s*[:\-]\s*|\s+là\s+|\s+nội\s+dung\s+|\s+)(.+)/i);
    if (zaloReplyMatch && zaloReplyMatch[1].trim()) {
      const msg = zaloReplyMatch[1].trim().replace(/^["']|["']$/g, '');
      return {
        intent: 'reply_social',
        platform: 'zalo',
        message: msg,
        reply: `Đã chuẩn bị gửi tin nhắn Zalo: "${msg}". Đang thao tác trực tiếp trên cửa sổ Zalo Web!`
      };
    }

    const fbReplyMatch = text.match(/(?:trả lời|nhắn|gửi)(?:\s+tin\s+nhắn)?(?:\s+trên|\s+qua)?\s+(?:facebook|fb|messenger)(?:\s*[:\-]\s*|\s+là\s+|\s+nội\s+dung\s+|\s+)(.+)/i);
    if (fbReplyMatch && fbReplyMatch[1].trim()) {
      const msg = fbReplyMatch[1].trim().replace(/^["']|["']$/g, '');
      return {
        intent: 'reply_social',
        platform: 'facebook',
        message: msg,
        reply: `Đã chuẩn bị gửi tin nhắn Facebook: "${msg}". Đang thao tác trực tiếp trên cửa sổ Facebook!`
      };
    }

    // 2. Read Zalo / Facebook messages
    if (/(đọc|kiểm tra|xem).*(tin nhắn|inbox|chat).*(zalo)/i.test(lower) || /zalo.*(tin nhắn|mới)/i.test(lower)) {
      return {
        intent: 'read_social',
        platform: 'zalo',
        reply: 'Đang mở và quét tin nhắn mới nhất trên Zalo Web cho bạn...'
      };
    }
    if (/(đọc|kiểm tra|xem).*(tin nhắn|inbox|chat|thông báo).*(facebook|fb|messenger)/i.test(lower) || /(facebook|fb).*(tin nhắn|mới)/i.test(lower)) {
      return {
        intent: 'read_social',
        platform: 'facebook',
        reply: 'Đang mở và đọc tin nhắn mới nhất trên Facebook cho bạn...'
      };
    }

    // 3. Open apps (supports multiple apps in one sentence!)
    const appKeywords = [
      { id: 'donhang', name: 'Đơn Hàng QA', regex: /(đơn hàng|wedshop|shop|quản lý đơn)/i },
      { id: 'zalo', name: 'Zalo Web', regex: /\bzalo\b/i },
      { id: 'khungin', name: 'KhungIn Studio', regex: /(khungin|khung in|studio|thiết kế khung)/i },
      { id: 'canva', name: 'Canva', regex: /\bcanva\b/i },
      { id: 'facebook', name: 'Facebook', regex: /(facebook|\bfb\b)/i },
      { id: 'settings', name: 'Cài Đặt Sâu', regex: /(cài đặt|settings|hình nền|cập nhật os)/i },
      { id: 'store', name: 'QA Store', regex: /(qa store|cửa hàng|phần mềm|ghim exe)/i },
      { id: 'music', name: 'QA Music', regex: /(nhạc|music|phát nhạc|nghe nhạc)/i },
      { id: 'cloud', name: 'QA Personal Cloud', regex: /(cloud|đám mây|drive|onedrive|nas|webdav)/i },
      { id: 'boost', name: 'QA Boost', regex: /(boost|tăng tốc|hiệu năng|cache)/i },
      { id: 'remote', name: 'QA Remote', regex: /(remote|điều khiển|điện thoại|mã qr)/i }
    ];

    if (/(đóng|tắt)\s+/i.test(lower)) {
      if (/(tất cả|hết|toàn bộ)/i.test(lower)) {
        return { intent: 'close_all', reply: 'Đã đóng toàn bộ các cửa sổ đang mở cho bạn!' };
      }
      const targets = appKeywords.filter((a) => a.regex.test(lower));
      if (targets.length) {
        return {
          intent: 'close_apps',
          appIds: targets.map((t) => t.id),
          reply: `Đã đóng ${targets.map((t) => t.name).join(', ')}.`
        };
      }
    }

    // Music play / pause / next
    if (/(tạm dừng|dừng nhạc|pause)/i.test(lower)) {
      return { intent: 'music_control', action: 'pause', reply: 'Đã tạm dừng phát nhạc QA Music.' };
    }
    if (/(bài tiếp|chuyển bài|next)/i.test(lower)) {
      return { intent: 'music_control', action: 'next', reply: 'Đã chuyển sang bài hát tiếp theo trong thư viện Offline!' };
    }
    if (/(phát nhạc|bật nhạc|mở nhạc nghe)/i.test(lower)) {
      return { intent: 'music_control', action: 'play', reply: 'Đang mở QA Music và phát nhạc từ thư viện Offline của bạn!' };
    }

    // Boost / Cache / Eco / Hibernate
    if (/(dọn ram|xóa cache|tối ưu|làm sạch|50mb|boost ngay)/i.test(lower)) {
      return { intent: 'boost_clean', reply: 'Đang kích hoạt QA Boost dọn cache về dưới 50MB và giải phóng RAM!' };
    }
    if (/(ngủ đông|hibernate|đóng băng)/i.test(lower)) {
      return { intent: 'hibernate_bg', reply: 'Đang cho các ứng dụng chạy nền đi ngủ đông để tiết kiệm RAM!' };
    }
    if (/(tắt eco|tắt tiết kiệm)/i.test(lower)) {
      return { intent: 'eco_mode', enabled: false, reply: 'Đã tắt chế độ Eco Mode, khôi phục hiệu ứng đầy đủ.' };
    }
    if (/(eco mode|tiết kiệm pin|tiết kiệm điện|bật eco)/i.test(lower)) {
      return { intent: 'eco_mode', enabled: true, reply: 'Đã bật chế độ Eco Mode tiết kiệm năng lượng và CPU!' };
    }

    // Cloud Backup
    if (/(sao lưu|backup)/i.test(lower)) {
      return { intent: 'cloud_backup', reply: 'Đang khởi chạy sao lưu toàn máy lên QA Personal Cloud!' };
    }

    // Lock screen
    if (/(khóa màn hình|lock screen)/i.test(lower)) {
      return { intent: 'lock_screen', reply: 'Đang khóa màn hình QA Custom & Gift OS.' };
    }

    // Open apps
    const openTargets = appKeywords.filter((a) => a.regex.test(lower));
    if (openTargets.length && (/(mở|chạy|vào|khởi động|bật|xem)/i.test(lower) || text.split(/\s+/).length <= 4)) {
      return {
        intent: 'open_apps',
        appIds: openTargets.map((t) => t.id),
        reply: `Đang mở ngay ${openTargets.map((t) => t.name).join(' và ')} trong cửa sổ nổi cho bạn!`
      };
    }

    // Time / Date
    if (/(mấy giờ|ngày mấy|hôm nay)/i.test(lower)) {
      const now = new Date();
      const str = now.toLocaleString('vi-VN', { weekday: 'long', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
      return { intent: 'info', reply: `Hiện tại là ${str}. Chúc shop QA Custom & Gift hôm nay thật nhiều đơn hàng!` };
    }

    return null;
  }

  async ask(promptText, contextSummary = '') {
    // First check autonomous OS commands!
    const localAction = this.parseLocalIntent(promptText);
    if (localAction) {
      return { ok: true, mode: 'autonomous', ...localAction };
    }

    const cfg = this.getConfig();
    const systemPrompt = `Bạn là Trợ Lý AI QA của Hệ điều hành cá nhân QA Custom & Gift Desktop OS v3.0. Trả lời ngắn gọn, thân thiện, hữu ích bằng tiếng Việt. Bối cảnh hệ thống hiện tại: ${contextSummary}`;

    // Optional external LLM if user configured API key
    if (cfg.provider === 'gemini' && cfg.apiKey) {
      try {
        const model = cfg.model || 'gemini-2.0-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nNgười dùng: ${promptText}` }] }]
          })
        });
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { ok: true, mode: 'gemini', intent: 'chat', reply: text };
      } catch (err) {
        return { ok: true, mode: 'fallback', intent: 'chat', reply: `Không kết nối được Gemini (${err.message}). Tôi vẫn có thể tự mở app, dọn RAM, đọc/trả lời Zalo & Facebook offline!` };
      }
    }

    if (cfg.provider === 'openai' && cfg.apiKey) {
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cfg.apiKey}`
          },
          body: JSON.stringify({
            model: cfg.model || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: promptText }
            ]
          })
        });
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) return { ok: true, mode: 'openai', intent: 'chat', reply: text };
      } catch (err) {
        return { ok: true, mode: 'fallback', intent: 'chat', reply: `Không kết nối được OpenAI (${err.message}).` };
      }
    }

    if (cfg.provider === 'ollama' && cfg.ollamaUrl) {
      try {
        const res = await fetch(`${cfg.ollamaUrl.replace(/\/+$/, '')}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: cfg.model || 'llama3.2',
            prompt: `${systemPrompt}\n\nNgười dùng: ${promptText}\nTrợ lý:`,
            stream: false
          })
        });
        const data = await res.json();
        if (data.response) return { ok: true, mode: 'ollama', intent: 'chat', reply: data.response };
      } catch (_) {}
    }

    // Helpful offline Vietnamese assistant reply
    return {
      ok: true,
      mode: 'local',
      intent: 'chat',
      reply: `Tôi đã nghe "${promptText}". Bạn có thể ra lệnh trực tiếp cho tôi như:\n• "Mở Đơn Hàng QA và KhungIn Studio"\n• "Đọc tin nhắn mới trên Zalo" hoặc "Trả lời Zalo: Dạ shop đã nhận đơn ạ!"\n• "Đọc tin nhắn Facebook" hoặc "Trả lời Facebook: Cảm ơn bạn đã ủng hộ QA Custom & Gift!"\n• "Dọn RAM 50MB", "Ngủ đông app nền", "Bật Eco Mode", "Sao lưu Cloud", "Phát nhạc Offline".`
    };
  }

  speakWindowsNative(text) {
    if (process.platform !== 'win32' || !text) return;
    const safe = String(text).replace(/'/g, "''").slice(0, 400);
    const script = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 1; $s.Speak('${safe}')`;
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', script], { windowsHide: true }, () => {});
  }
}

module.exports = AIService;
