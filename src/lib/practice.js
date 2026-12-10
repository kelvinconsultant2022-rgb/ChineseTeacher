import { esc } from './dom.js';
import { speak, listen } from './speech.js';
import { compare } from './compare.js';
import { currentRate, slowRate, recordScore } from './speed.js';

// Kết quả luyện nói theo key, giữ trong phiên để vẽ lại giao diện không mất điểm.
const results = new Map();
export const getResult = (key) => results.get(key);

/**
 * Khối luyện một câu: nghe chậm, nghe thường, nói theo (có chấm điểm).
 * Dùng chung cho hội thoại và nhại câu.
 */
export function practiceHtml(key, zh, { use = false } = {}) {
  const r = results.get(key);
  const result = r
    ? `<div class="presult"><span class="score">${r.score}</span><span class="mute">/100 · Bạn nói: ${esc(r.said || '(không nghe thấy)')}</span>
       <div class="hz2">${r.html}</div>
       ${r.score >= 80 ? '<div class="ok">Tốt lắm! ✓</div>' : '<div class="mute">Xanh = đúng, đỏ = thiếu/sai. Nghe chậm rồi thử lại nhé.</div>'}</div>`
    : '';
  return `<div class="practice" data-key="${esc(key)}" data-zh="${esc(zh)}">
    <div class="row"><button data-act="slow">🐢 Nghe chậm</button><button data-act="norm">🔊 Nghe thường</button><button class="rec primary" data-act="rec">🎤 Nói theo</button>${use ? '<button data-act="use">➡️ Dùng câu này</button>' : ''}</div>${result}</div>`;
}

/** Gắn xử lý cho mọi khối practice nằm trong `el` (event delegation). */
export function bindPractice(el, { onScore, onUse } = {}) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    const box = b?.closest('.practice');
    if (!box) return;
    const { zh, key } = box.dataset;
    const act = b.dataset.act;
    if (act === 'slow') speak(zh, slowRate());
    else if (act === 'norm') speak(zh, currentRate());
    else if (act === 'use') onUse?.(zh);
    else if (act === 'rec') {
      listen(b, {
        onFinal: (said) => {
          const r = compare(zh, said);
          results.set(key, { ...r, said });
          if (said.trim()) recordScore(r.score); // không nghe thấy gì thì không tính để khỏi làm chậm tốc độ
          onScore?.(key, r.score, zh);
        },
      });
    }
  });
}
