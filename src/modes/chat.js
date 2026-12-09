import { $, esc } from '../lib/dom.js';
import { state, saveStats } from '../lib/store.js';
import { speak, listen } from '../lib/speech.js';
import { norm } from '../lib/compare.js';
import { qwen } from '../lib/qwen.js';
import { SCENARIOS } from '../data/scenarios.js';

const S = state.settings;
const chat = { sc: 0, hist: [], busy: false };

const sysPrompt = () => `${SCENARIOS[chat.sc][1]}
Người học có trình độ HSK 3-4, tiếng mẹ đẻ là tiếng Việt. Hãy đóng vai tự nhiên, dùng câu ngắn (1-2 câu), từ vựng HSK 3-4, và luôn kết thúc bằng một câu hỏi/gợi mở để người học nói tiếp.
Nếu câu của người học có lỗi ngữ pháp, từ vựng hoặc không tự nhiên, hãy sửa. Nếu câu đúng thì correction = null.
Chỉ trả về JSON đúng dạng: {"reply":"câu tiếng Trung","pinyin":"pinyin của reply","vi":"nghĩa tiếng Việt của reply","correction":null hoặc {"original":"câu gốc","fixed":"câu đã sửa","note":"giải thích ngắn bằng tiếng Việt"},"better":"một cách nói tự nhiên hơn (tuỳ chọn, có thể rỗng)"}`;

const apiMessages = () => [
  { role: 'system', content: sysPrompt() },
  ...chat.hist.map((m) =>
    m.role === 'user' ? { role: 'user', content: m.text } : { role: 'assistant', content: JSON.stringify(m.data) },
  ),
];

export function mount(root) {
  root.innerHTML = `<div class="card">
    <div class="row"><select id="sc" style="flex:1">${SCENARIOS.map((s, i) => `<option value="${i}" ${i === chat.sc ? 'selected' : ''}>${s[0]}</option>`).join('')}</select>
    <button class="primary" id="start">Bắt đầu / làm lại</button></div>
    <div class="chat" id="log" style="margin-top:12px"></div>
    <div class="err" id="err"></div>
    <div class="row" style="margin-top:12px"><input id="txt" placeholder="Gõ tiếng Trung (hoặc bấm micro)..." style="flex:1;min-width:160px"><button class="rec" id="mic">🎤 Nói</button><button id="send">Gửi</button></div>
  </div>`;
  $('#sc').onchange = (e) => (chat.sc = +e.target.value);
  $('#start').onclick = startChat;
  $('#send').onclick = () => sendChat($('#txt').value);
  $('#txt').onkeydown = (e) => {
    if (e.key === 'Enter') sendChat($('#txt').value);
  };
  $('#mic').onclick = (e) =>
    listen(e.currentTarget, {
      onInterim: (t) => ($('#txt').value = t),
      onFinal: (t) => {
        if (t) {
          $('#txt').value = t;
          sendChat(t);
        }
      },
    });
  paintLog();
}

function paintLog() {
  const el = $('#log');
  if (!el) return;
  el.innerHTML =
    chat.hist
      .map((m, i) => {
        if (m.role === 'user') {
          const c = m.fix;
          return `<div class="b me"><div class="zh">${esc(m.text)}</div></div>${
            c
              ? `<div class="b" style="align-self:flex-end"><div class="fix">✏️ <b class="ok">${esc(c.fixed)}</b><br><span class="mute">${esc(c.note || '')}</span>${m.better ? `<br>💡 ${esc(m.better)}` : ''}</div></div>`
              : m.natural
                ? '<div class="mute" style="align-self:flex-end">✓ Tự nhiên</div>'
                : ''
          }`;
        }
        const d = m.data;
        return `<div class="b"><div class="zh">${esc(d.reply)} <button data-p="${i}" style="padding:2px 8px">🔊</button></div>${S.py ? `<div class="py">${esc(d.pinyin || '')}</div>` : ''}${S.vi ? `<div class="mute">${esc(d.vi || '')}</div>` : ''}</div>`;
      })
      .join('') + (chat.busy ? '<div class="mute">…đang suy nghĩ</div>' : '');
  el.scrollTop = el.scrollHeight;
  el.onclick = (e) => {
    const b = e.target.closest('[data-p]');
    if (b) speak(chat.hist[+b.dataset.p].data.reply);
  };
}

async function startChat() {
  chat.hist = [];
  chat.busy = true;
  $('#err').textContent = '';
  paintLog();
  try {
    const msgs = [
      { role: 'system', content: sysPrompt() },
      { role: 'user', content: '(Hãy mở đầu cuộc hội thoại bằng câu đầu tiên của bạn. correction để null.)' },
    ];
    const d = await qwen(msgs);
    chat.hist.push({ role: 'ai', data: d });
    speak(d.reply);
  } catch (e) {
    $('#err') && ($('#err').textContent = e.message);
  }
  chat.busy = false;
  paintLog();
}

async function sendChat(text) {
  text = (text || '').trim();
  if (!text || chat.busy) return;
  $('#txt').value = '';
  $('#err').textContent = '';
  const um = { role: 'user', text };
  chat.hist.push(um);
  chat.busy = true;
  paintLog();
  try {
    const d = await qwen(apiMessages());
    const c = d.correction;
    if (c && c.fixed && norm(c.fixed).join('') !== norm(text).join('')) {
      um.fix = c;
      um.better = d.better;
    } else {
      um.natural = true;
    }
    chat.hist.push({ role: 'ai', data: d });
    state.stats.chat++;
    saveStats();
    speak(d.reply);
  } catch (e) {
    $('#err') && ($('#err').textContent = e.message);
    chat.hist.pop();
  }
  chat.busy = false;
  paintLog();
}
