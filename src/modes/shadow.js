import { $, esc } from '../lib/dom.js';
import { load, save } from '../lib/storage.js';
import { state, saveStats } from '../lib/store.js';
import { speak } from '../lib/speech.js';
import { qwen } from '../lib/qwen.js';
import { slowRate, PASS_SCORE } from '../lib/speed.js';
import { practiceHtml, bindPractice, getResult } from '../lib/practice.js';
import { LEVELS } from '../data/curriculum.js';

const S = state.settings;
const sh = { level: 0, i: 0, init: false, extra: load('zh_sent_extra', {}), explain: new Map() };
let root;

const sentences = (li = sh.level) => [...LEVELS[li].sentences, ...(sh.extra[LEVELS[li].id] || [])];
const best = (zh) => state.stats.best[zh] || 0;
const passed = (li) => sentences(li).filter((s) => best(s[0]) >= PASS_SCORE).length;
const keyOf = () => `sh-${sh.level}-${sh.i}`;

/** Tìm câu đầu tiên chưa đạt, theo thứ tự cấp rồi đến câu; null nếu đã đạt hết. */
function firstUnpassed() {
  for (let l = 0; l < LEVELS.length; l++) {
    const i = sentences(l).findIndex((s) => best(s[0]) < PASS_SCORE);
    if (i >= 0) return { level: l, i };
  }
  return null;
}

export function mount(el) {
  root = el;
  if (!sh.init) {
    sh.init = true;
    const p = firstUnpassed();
    if (p) Object.assign(sh, { level: p.level, i: p.i });
  }
  view();
}

function view() {
  const list = sentences();
  const [zh, py, vi] = list[sh.i];
  const b = best(zh);
  const tabs = LEVELS.map((lv, li) => {
    const n = sentences(li).length;
    const p = passed(li);
    return `<button data-lv="${li}" class="${li === sh.level ? 'active' : ''}">${lv.label} · ${p}/${n}</button>`;
  }).join('');
  const lv = LEVELS[sh.level];
  const lvPass = passed(sh.level);
  const exp = sh.explain.get(zh);

  root.innerHTML = `<div id="sh">
  <div class="card">
    <div class="lvl">${tabs}</div>
    <div class="mute" style="margin-top:8px">${esc(lv.desc)}. Đạt từ ${PASS_SCORE} điểm là qua câu; luyện từ câu đầu đến câu cuối của mỗi cấp.</div>
    <div class="bar"><i style="width:${Math.round((lvPass / list.length) * 100)}%"></i></div>
  </div>
  <div class="card">
    <div class="row" style="justify-content:space-between"><span class="mute">${lv.label} · câu ${sh.i + 1}/${list.length}</span>
      <span class="${b >= PASS_SCORE ? 'ok' : 'mute'}">${b ? `Điểm cao nhất: ${b}${b >= PASS_SCORE ? ' ✓ đạt' : ''}` : 'Chưa luyện'}</span></div>
    <div class="hz">${esc(zh)}</div>
    ${S.py ? `<div class="py">${esc(py)}</div>` : ''}${S.vi ? `<div class="mute">${esc(vi)}</div>` : ''}
    <div style="margin-top:12px">${practiceHtml(keyOf(), zh)}</div>
    <div class="mute" style="margin-top:8px">Gợi ý: nghe chậm trước, rồi nghe thường, rồi mới nói theo.</div>
    <div class="row" style="margin-top:12px"><button id="prev">← Trước</button><button id="next">Sau →</button><button id="nextun" class="primary">⏭ Câu tiếp theo chưa đạt</button></div>
  </div>
  <div class="card"><div class="row"><b>Câu này có gì?</b><button id="explain" class="sm">🧑‍🏫 Cô giáo giải thích</button></div>
    <div id="exp">${exp ? explainHtml(exp) : ''}</div></div>
  <div class="card"><b>Tạo thêm câu ${lv.label} bằng AI</b>
    <div class="row" style="margin-top:8px"><input id="topic" placeholder="Chủ đề, vd: du lịch, công việc, ẩm thực" style="flex:1"><button id="gen">Tạo 5 câu</button></div>
    <div class="err" id="err"></div></div></div>`;

  const wrap = $('#sh');
  bindPractice(wrap, {
    onScore: (key, score, z) => {
      if (score > best(z)) state.stats.best[z] = score;
      saveStats();
      view();
    },
  });
  wrap.querySelectorAll('[data-lv]').forEach((t) => (t.onclick = () => jump(+t.dataset.lv, firstIn(+t.dataset.lv))));
  $('#prev').onclick = () => jump(sh.level, (sh.i - 1 + list.length) % list.length);
  $('#next').onclick = () => jump(sh.level, (sh.i + 1) % list.length);
  $('#nextun').onclick = () => {
    const p = firstUnpassed();
    if (!p) return alert('Bạn đã đạt toàn bộ câu ở mọi cấp. Hãy tạo thêm câu bằng AI nhé!');
    jump(p.level, p.i);
  };
  $('#explain').onclick = explain;
  $('#gen').onclick = generate;
}

const firstIn = (li) => {
  const i = sentences(li).findIndex((s) => best(s[0]) < PASS_SCORE);
  return i >= 0 ? i : 0;
};

/** Chuyển câu và tự phát chậm câu mới để học viên nghe trước khi nói. */
function jump(level, i) {
  sh.level = level;
  sh.i = i;
  view();
  speak(sentences()[sh.i][0], slowRate());
}

const explainHtml = (d) =>
  `${(d.words || []).map((w) => `<div class="word"><b>${esc(w.zh)}</b> <span class="py">${esc(w.py || '')}</span> · ${esc(w.vi || '')}</div>`).join('')}
   ${d.grammar_vi ? `<div class="mute" style="margin-top:8px">📖 ${esc(d.grammar_vi)}</div>` : ''}
   ${d.tip_vi ? `<div class="mute" style="margin-top:6px">🎯 ${esc(d.tip_vi)}</div>` : ''}`;

async function explain() {
  const [zh] = sentences()[sh.i];
  $('#exp').innerHTML = '<div class="mute">Đang giải thích...</div>';
  try {
    const d = await qwen([
      {
        role: 'system',
        content:
          'Bạn là cô giáo tiếng Trung người Việt. Chỉ trả JSON: {"words":[{"zh":"","py":"","vi":""}],"grammar_vi":"","tip_vi":""}. Mọi giải thích viết bằng tiếng Việt.',
      },
      {
        role: 'user',
        content: `Giải thích câu "${zh}" cho học viên ${LEVELS[sh.level].label}: liệt kê từ quan trọng, giải thích ngữ pháp ngắn gọn, và đưa mẹo phát âm/thanh điệu của câu này.`,
      },
    ]);
    sh.explain.set(zh, d);
    $('#exp').innerHTML = explainHtml(d);
  } catch (e) {
    $('#exp').innerHTML = `<div class="err">${esc(e.message)}</div>`;
  }
}

async function generate() {
  const topic = $('#topic').value.trim() || 'đời sống hằng ngày';
  const lv = LEVELS[sh.level];
  $('#err').textContent = 'Đang tạo...';
  try {
    const d = await qwen([
      { role: 'system', content: 'Bạn là giáo viên tiếng Trung. Chỉ trả JSON: {"sentences":[{"zh":"","py":"","vi":""}]}' },
      {
        role: 'user',
        content: `Tạo 5 câu giao tiếp tự nhiên đúng trình độ ${lv.label} (từ vựng và ngữ pháp không vượt cấp), chủ đề "${topic}", sắp xếp từ ngắn đến dài, có pinyin có dấu thanh và nghĩa tiếng Việt.`,
      },
    ]);
    const added = d.sentences.map((s) => [s.zh, s.py, s.vi]);
    sh.extra[lv.id] = [...(sh.extra[lv.id] || []), ...added];
    save('zh_sent_extra', sh.extra);
    jump(sh.level, sentences().length - added.length);
  } catch (e) {
    $('#err').textContent = e.message;
  }
}
