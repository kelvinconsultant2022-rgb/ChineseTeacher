import { $, esc } from '../lib/dom.js';
import { load, save } from '../lib/storage.js';
import { state, saveStats } from '../lib/store.js';
import { speak, listen } from '../lib/speech.js';
import { compare } from '../lib/compare.js';
import { qwen } from '../lib/qwen.js';
import { BASE_SENTENCES } from '../data/sentences.js';

const S = state.settings;
const sh = { list: load('zh_sent', BASE_SENTENCES), i: 0, res: null };
let root;

export function mount(el) {
  root = el;
  view();
}

function view() {
  const [zh, py, vi] = sh.list[sh.i];
  root.innerHTML = `<div class="card">
    <div class="mute">Câu ${sh.i + 1}/${sh.list.length}</div>
    <div class="hz">${sh.res ? sh.res.html : esc(zh)}</div>
    ${S.py ? `<div class="py">${esc(py)}</div>` : ''}${S.vi ? `<div class="mute">${esc(vi)}</div>` : ''}
    <div class="row" style="margin-top:12px"><button id="p1">🔊 Nghe</button><button id="p2">🐢 Nghe chậm</button><button class="rec primary" id="mic">🎤 Đọc theo</button></div>
    <div style="margin-top:12px">${
      sh.res
        ? `<span class="score">${sh.res.score}</span><span class="mute">/100 · Bạn nói: ${esc(sh.res.said || '(không nghe thấy)')}</span><div class="mute">Xanh = đúng, đỏ = thiếu/sai. Thử nghe chậm rồi đọc lại.</div>`
        : ''
    }</div>
    <div class="row" style="margin-top:12px"><button id="prev">← Trước</button><button id="next">Sau →</button></div>
  </div>
  <div class="card"><b>Tạo thêm câu bằng AI</b>
    <div class="row" style="margin-top:8px"><input id="topic" placeholder="Chủ đề, vd: du lịch, công việc, ẩm thực" style="flex:1"><button id="gen">Tạo 5 câu</button></div>
    <div class="err" id="err"></div></div>`;

  $('#p1').onclick = () => speak(zh, S.rate);
  $('#p2').onclick = () => speak(zh, 0.6);
  $('#mic').onclick = (e) =>
    listen(e.currentTarget, {
      onFinal: (said) => {
        const r = compare(zh, said);
        sh.res = { ...r, said };
        state.stats.shadow = [...state.stats.shadow, r.score].slice(-200);
        saveStats();
        view();
      },
    });
  $('#prev').onclick = () => go(-1);
  $('#next').onclick = () => go(1);
  $('#gen').onclick = generate;
}

function go(step) {
  sh.i = (sh.i + step + sh.list.length) % sh.list.length;
  sh.res = null;
  view();
}

async function generate() {
  const topic = $('#topic').value.trim() || 'đời sống hằng ngày';
  $('#err').textContent = 'Đang tạo...';
  try {
    const d = await qwen([
      { role: 'system', content: 'Bạn là giáo viên tiếng Trung. Chỉ trả JSON: {"sentences":[{"zh":"","py":"","vi":""}]}' },
      {
        role: 'user',
        content: `Tạo 5 câu giao tiếp tự nhiên, trình độ HSK 3-4, chủ đề "${topic}", mỗi câu 8-16 chữ Hán, có pinyin có dấu thanh và nghĩa tiếng Việt.`,
      },
    ]);
    const added = d.sentences.map((s) => [s.zh, s.py, s.vi]);
    sh.list = [...sh.list, ...added];
    save('zh_sent', sh.list);
    sh.i = sh.list.length - added.length;
    sh.res = null;
    view();
  } catch (e) {
    $('#err').textContent = e.message;
  }
}
