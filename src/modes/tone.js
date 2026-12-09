import { $, esc } from '../lib/dom.js';
import { state, saveStats } from '../lib/store.js';
import { speak, listen } from '../lib/speech.js';
import { norm } from '../lib/compare.js';
import { TONE_SETS, TONE_PATHS } from '../data/tones.js';

const tn = { set: 0, quiz: null, fb: {} };
let root;

export function mount(el) {
  root = el;
  view();
}

function view() {
  const set = TONE_SETS[tn.set];
  root.innerHTML = `<div class="card">
    <select id="set">${TONE_SETS.map((t, i) => `<option value="${i}" ${i === tn.set ? 'selected' : ''}>${t.syl} — ${t.items.map((x) => x[1]).join(' / ')}</option>`).join('')}</select>
    <div class="grid" style="margin-top:12px">${set.items
      .map(
        (x, i) => `<div class="tone"><svg viewBox="0 0 60 46"><path d="${TONE_PATHS[x[3]]}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="hz" style="font-size:34px">${x[0]}</div><div class="py">${x[1]}</div><div class="mute">${x[2]}</div>
      <div class="row" style="justify-content:center;margin-top:6px"><button data-p="${i}">🔊</button><button class="rec" data-r="${i}">🎤</button></div>
      <div style="min-height:22px">${tn.fb[i] || ''}</div></div>`,
      )
      .join('')}</div>
    <div class="mute" style="margin-top:10px">Nghe → đọc → nếu máy nhận ra đúng chữ Hán thì thanh điệu của bạn đủ rõ.</div>
  </div>
  <div class="card"><b>Quiz nghe thanh điệu</b> <span class="mute">(luyện tai để chỉnh miệng)</span>
    <div class="row" style="margin-top:8px"><button id="qz">🔊 Phát ngẫu nhiên</button><button id="qz2">Nghe lại</button></div>
    <div class="row" id="qopts" style="margin-top:8px"></div><div id="qres" style="margin-top:6px"></div></div>`;

  $('#set').onchange = (e) => {
    tn.set = +e.target.value;
    tn.fb = {};
    tn.quiz = null;
    view();
  };
  root.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => speak(set.items[+b.dataset.p][0], 0.8)));
  root.querySelectorAll('[data-r]').forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.r;
        const x = set.items[i];
        listen(b, {
          onFinal: (said) => {
            const ok = norm(said).includes(x[0]);
            state.stats.tone.total++;
            if (ok) state.stats.tone.ok++;
            saveStats();
            tn.fb[i] = ok ? '<span class="ok">✓ Đúng</span>' : `<span class="bad">✗ Nghe ra: ${esc(said || '…')}</span>`;
            view();
          },
        });
      }),
  );
  $('#qz').onclick = () => {
    tn.quiz = Math.floor(Math.random() * set.items.length);
    $('#qres').textContent = '';
    speak(set.items[tn.quiz][0], 0.8);
    $('#qopts').innerHTML = set.items.map((x, i) => `<button data-q="${i}">${x[1]}</button>`).join('');
  };
  $('#qz2').onclick = () => {
    if (tn.quiz != null) speak(set.items[tn.quiz][0], 0.8);
  };
  $('#qopts').onclick = (e) => {
    const b = e.target.closest('[data-q]');
    if (!b || tn.quiz == null) return;
    const ok = +b.dataset.q === tn.quiz;
    $('#qres').innerHTML = ok
      ? '<span class="ok">✓ Chính xác!</span>'
      : `<span class="bad">✗ Đáp án: ${set.items[tn.quiz][1]} ${set.items[tn.quiz][0]}</span>`;
  };
}
