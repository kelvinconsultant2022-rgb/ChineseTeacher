import { $, esc } from '../lib/dom.js';
import { state, saveStats } from '../lib/store.js';
import { speak, listen } from '../lib/speech.js';
import { norm } from '../lib/compare.js';
import { qwen } from '../lib/qwen.js';
import { currentRate, slowRate, maxChars } from '../lib/speed.js';
import { practiceHtml, bindPractice } from '../lib/practice.js';
import { SCENARIOS } from '../data/scenarios.js';

const S = state.settings;
const RETRY_PASS = 70; // điểm tối thiểu khi nói lại câu đã sửa
const hasZh = (s) => /[一-鿿]/.test(s);

// hist gồm 3 loại phần tử: user, ai, help (thẻ hướng dẫn của cô giáo)
const chat = { sc: 0, hist: [], busy: false, retryIdx: null };

const SCHEMA = `{
 "reply": "câu tiếng Trung trong vai diễn",
 "pinyin": "pinyin có dấu của reply",
 "vi": "nghĩa tiếng Việt của reply",
 "meaning_vi": "diễn đạt lại bằng tiếng Việt ý học viên vừa nói, bắt đầu bằng 'Mình hiểu bạn muốn nói: ...'; nếu không hiểu thì nói rõ chỗ nào chưa hiểu và hỏi lại; câu mở đầu thì null",
 "correction": null hoặc {"fixed":"câu tiếng Trung đúng, đầy đủ","pinyin":"pinyin","note":"giải thích lỗi ngắn gọn bằng tiếng Việt"},
 "better": "cách nói tự nhiên hơn (có thể rỗng)",
 "new_words": [{"zh":"","py":"","vi":"","example":"câu ví dụ ngắn bằng tiếng Trung","example_vi":"nghĩa"}],
 "suggestions": [{"zh":"","py":"","vi":""}]
}`;

const sysPrompt = () => `Bạn là cô giáo tiếng Trung người Việt, dạy học viên Việt Nam qua hội thoại nhập vai.
Tình huống: ${SCENARIOS[chat.sc][1]}
Học viên trình độ HSK 3-4, đang luyện nói ở tốc độ ${currentRate()}x nên mỗi câu "reply" tối đa ${maxChars()} chữ Hán, từ vựng đơn giản.
Quy tắc:
- "reply" là lời thoại tiếng Trung của nhân vật bạn đóng, luôn kết thúc bằng một câu hỏi để học viên nói tiếp.
- Mọi lời giải thích (meaning_vi, note, nghĩa, ví dụ) viết bằng tiếng Việt.
- "correction": chỉ điền khi câu học viên sai ngữ pháp, dùng sai từ hoặc không tự nhiên; ngược lại để null.
- "new_words": tối đa 3 từ hoặc cấu trúc trong "reply" mà học viên có thể chưa biết (để [] nếu không có).
- "suggestions": đúng 2 câu mẫu để học viên trả lời "reply": câu 1 rất ngắn và dễ, câu 2 đầy đủ hơn.
Chỉ trả về JSON đúng dạng:
${SCHEMA}`;

const helpPrompt = (lastReply) => `Bạn là cô giáo tiếng Trung người Việt. Học viên trình độ HSK 3-4 muốn nói một ý nhưng chưa biết diễn đạt bằng tiếng Trung.
Tình huống: ${SCENARIOS[chat.sc][1]}
Câu nhân vật vừa nói: "${lastReply || '(chưa có)'}"
Học viên mô tả bằng tiếng Việt điều họ muốn nói. Hãy hướng dẫn cách trả lời bằng tiếng Trung, mỗi câu tối đa ${maxChars() + 4} chữ Hán, phù hợp tình huống. Mọi giải thích viết bằng tiếng Việt.
Chỉ trả về JSON: {"answer":{"zh":"","py":"","vi":""},"alt":[{"zh":"","py":"","vi":""}],"words":[{"zh":"","py":"","vi":"","example":"","example_vi":""}],"tip_vi":"mẹo ngắn về cách dùng từ hoặc ngữ pháp"}
"alt" là 1-2 cách nói khác (ngắn hơn hoặc dễ hơn). "words" là tối đa 4 từ khóa quan trọng (nghề nghiệp, đồ vật...) kèm ví dụ.`;

const apiMessages = () => [
  { role: 'system', content: sysPrompt() },
  ...chat.hist
    .filter((m) => m.role !== 'help')
    .map((m) => (m.role === 'user' ? { role: 'user', content: m.text } : { role: 'assistant', content: JSON.stringify(m.data) })),
];

// ---------- giao diện ----------
export function mount(root) {
  root.innerHTML = `<div class="card">
    <div class="row"><select id="sc" style="flex:1">${SCENARIOS.map((s, i) => `<option value="${i}" ${i === chat.sc ? 'selected' : ''}>${s[0]}</option>`).join('')}</select>
    <button class="primary" id="start">Bắt đầu / làm lại</button></div>
    <div class="chat" id="log" style="margin-top:12px"></div>
    <div class="err" id="err"></div>
    <div class="row" style="margin-top:12px"><input id="txt" style="flex:1;min-width:160px"><button class="rec" id="mic">🎤 Nói</button><button id="send">Gửi</button></div>
    <div class="mute" style="margin-top:6px">Chưa biết nói gì? Cứ gõ ý của bạn bằng tiếng Việt, cô giáo sẽ chỉ cách nói bằng tiếng Trung.</div>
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

  const log = $('#log');
  bindPractice(log, {
    onScore: (key, score) => {
      if (key.startsWith('retry-') && chat.retryIdx === +key.slice(6) && score >= RETRY_PASS) chat.retryIdx = null;
      paintLog();
    },
    onUse: (zh) => sendChat(zh),
  });
  log.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.p) speak(chat.hist[+d.p].data.reply, currentRate());
    else if (d.s) speak(chat.hist[+d.s].data.reply, slowRate());
    else if (d.sug) {
      const m = chat.hist[+d.sug];
      m.showSug = !m.showSug;
      paintLog();
    } else if ('skip' in d) {
      chat.retryIdx = null;
      paintLog();
    }
  });
  paintLog();
}

const sentenceHtml = (x) =>
  `<span class="zh">${esc(x.zh)}</span>${S.py ? `<div class="py">${esc(x.py || '')}</div>` : ''}<div class="mute">${esc(x.vi || '')}</div>`;

const wordsHtml = (words) =>
  words?.length
    ? `<div class="words">${words
        .map(
          (w) =>
            `<div class="word"><b>${esc(w.zh)}</b> <span class="py">${esc(w.py || '')}</span> · ${esc(w.vi || '')}${
              w.example ? `<div class="mute">VD: ${esc(w.example)}${w.example_vi ? ' — ' + esc(w.example_vi) : ''}</div>` : ''
            }</div>`,
        )
        .join('')}</div>`
    : '';

function userHtml(m, i) {
  let h = `<div class="b me"><div class="zh">${esc(m.text)}</div></div>`;
  if (m.meaning) h += `<div class="b teacher">🧑‍🏫 ${esc(m.meaning)}</div>`;
  if (m.fix) {
    h += `<div class="b teacher">✏️ <b>Câu đúng:</b> <span class="zh ok">${esc(m.fix.fixed)}</span>
      ${S.py && m.fix.pinyin ? `<div class="py">${esc(m.fix.pinyin)}</div>` : ''}
      <div class="mute">${esc(m.fix.note || '')}</div>
      ${m.better ? `<div>💡 Cách nói tự nhiên hơn: ${esc(m.better)}</div>` : ''}
      <div style="margin-top:8px"><b>Hãy nói lại câu đúng:</b></div>
      ${practiceHtml('retry-' + i, m.fix.fixed)}
      ${chat.retryIdx === i ? `<div class="row" style="margin-top:6px"><button class="sm" data-skip>Bỏ qua</button><span class="mute">Đạt từ ${RETRY_PASS} điểm để tiếp tục.</span></div>` : ''}</div>`;
  } else if (m.natural) {
    h += '<div class="mute" style="align-self:flex-end">✓ Câu của bạn tự nhiên</div>';
  }
  return h;
}

function aiHtml(m, i, isLast) {
  const d = m.data;
  const sugs = d.suggestions || [];
  return `<div class="b"><div class="zh">${esc(d.reply)}</div>
    ${S.py ? `<div class="py">${esc(d.pinyin || '')}</div>` : ''}${S.vi ? `<div class="mute">${esc(d.vi || '')}</div>` : ''}
    <div class="row" style="margin-top:6px"><button class="sm" data-p="${i}">🔊 Thường</button><button class="sm" data-s="${i}">🐢 Chậm</button>
    ${isLast && sugs.length ? `<button class="sm" data-sug="${i}">💡 ${m.showSug ? 'Ẩn gợi ý' : 'Gợi ý cách trả lời'}</button>` : ''}</div>
    ${d.new_words?.length ? `<div class="mute" style="margin-top:8px">📚 Từ mới trong câu:</div>${wordsHtml(d.new_words)}` : ''}
    ${
      m.showSug
        ? `<div class="sug"><div class="mute">Mẫu trả lời: nghe, nói theo, rồi bấm "Dùng câu này" để gửi.</div>${sugs
            .map((s, k) => `<div style="margin-top:8px">${sentenceHtml(s)}${practiceHtml(`sug-${i}-${k}`, s.zh, { use: true })}</div>`)
            .join('')}</div>`
        : ''
    }</div>`;
}

function helpHtml(m, i) {
  const d = m.data;
  const a = d.answer || {};
  return `<div class="b teacher"><div class="mute">Bạn muốn nói: “${esc(m.ask)}”</div>
    <div style="margin-top:6px"><b>Bạn có thể nói:</b></div>${sentenceHtml(a)}${practiceHtml(`help-${i}-0`, a.zh || '', { use: true })}
    ${(d.alt || [])
      .map((s, k) => `<div class="sug"><div class="mute">Cách nói khác:</div>${sentenceHtml(s)}${practiceHtml(`help-${i}-${k + 1}`, s.zh, { use: true })}</div>`)
      .join('')}
    ${d.words?.length ? `<div class="mute" style="margin-top:8px">📚 Từ khóa:</div>${wordsHtml(d.words)}` : ''}
    ${d.tip_vi ? `<div class="mute" style="margin-top:8px">📝 ${esc(d.tip_vi)}</div>` : ''}</div>`;
}

function paintLog() {
  const el = $('#log');
  if (!el) return;
  const lastAi = chat.hist.map((m) => m.role).lastIndexOf('ai');
  el.innerHTML =
    chat.hist
      .map((m, i) => (m.role === 'user' ? userHtml(m, i) : m.role === 'help' ? helpHtml(m, i) : aiHtml(m, i, i === lastAi)))
      .join('') + (chat.busy ? '<div class="mute">…cô giáo đang suy nghĩ</div>' : '');
  el.scrollTop = el.scrollHeight;

  const locked = chat.retryIdx != null;
  ['txt', 'send', 'mic'].forEach((id) => ($('#' + id).disabled = locked));
  $('#txt').placeholder = locked
    ? 'Hãy nói lại câu đúng ở trên (hoặc bấm Bỏ qua)'
    : 'Gõ tiếng Trung, hoặc gõ tiếng Việt nếu chưa biết nói (vd: Tôi làm kế toán)';
}

// ---------- luồng hội thoại ----------
const showErr = (msg) => {
  const el = $('#err');
  if (el) el.textContent = msg;
};

async function startChat() {
  chat.hist = [];
  chat.retryIdx = null;
  chat.busy = true;
  showErr('');
  paintLog();
  try {
    const d = await qwen([
      { role: 'system', content: sysPrompt() },
      { role: 'user', content: '(Hãy mở đầu hội thoại bằng câu đầu tiên của bạn. meaning_vi và correction để null.)' },
    ]);
    chat.hist.push({ role: 'ai', data: d });
    speak(d.reply, slowRate());
  } catch (e) {
    showErr(e.message);
  }
  chat.busy = false;
  paintLog();
}

async function sendChat(text) {
  text = (text || '').trim();
  if (!text || chat.busy) return;
  if (chat.retryIdx != null) return showErr('Hãy nói lại câu đúng ở trên trước (hoặc bấm Bỏ qua).');
  if (!chat.hist.some((m) => m.role === 'ai')) return showErr('Bấm "Bắt đầu / làm lại" để cô giáo mở đầu hội thoại trước.');
  $('#txt').value = '';
  showErr('');
  // Không có chữ Hán nghĩa là học viên đang mô tả bằng tiếng Việt: cô giáo hướng dẫn cách nói.
  if (!hasZh(text)) return askHelp(text);

  const um = { role: 'user', text };
  chat.hist.push(um);
  chat.busy = true;
  paintLog();
  try {
    const d = await qwen(apiMessages());
    um.meaning = d.meaning_vi || null;
    const c = d.correction;
    if (c?.fixed && norm(c.fixed).join('') !== norm(text).join('')) {
      um.fix = c;
      um.better = d.better;
      chat.retryIdx = chat.hist.indexOf(um); // bắt nói lại câu đúng trước khi đi tiếp
    } else {
      um.natural = true;
    }
    chat.hist.push({ role: 'ai', data: d });
    state.stats.chat++;
    saveStats();
    speak(d.reply, slowRate());
  } catch (e) {
    showErr(e.message);
    chat.hist.pop();
  }
  chat.busy = false;
  paintLog();
}

async function askHelp(ask) {
  chat.busy = true;
  paintLog();
  const lastAi = [...chat.hist].reverse().find((m) => m.role === 'ai');
  try {
    const d = await qwen([
      { role: 'system', content: helpPrompt(lastAi?.data.reply) },
      { role: 'user', content: ask },
    ]);
    chat.hist.push({ role: 'help', ask, data: d });
  } catch (e) {
    showErr(e.message);
  }
  chat.busy = false;
  paintLog();
}
