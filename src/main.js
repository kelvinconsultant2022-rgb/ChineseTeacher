import './styles.css';
import { $ } from './lib/dom.js';
import { state, saveSettings } from './lib/store.js';
import { currentRate } from './lib/speed.js';
import { SR, stopListening } from './lib/speech.js';
import * as chat from './modes/chat.js';
import * as shadow from './modes/shadow.js';
import * as tone from './modes/tone.js';

// Kỹ năng: để thêm kỹ năng mới, đặt enabled=true và thêm mode vào MODES_BY_SKILL.
const SKILLS = [
  { id: 'speak', label: '🗣️ Nói', enabled: true },
  { id: 'listen', label: '👂 Nghe', enabled: false },
  { id: 'read', label: '📖 Đọc', enabled: false },
  { id: 'write', label: '✍️ Viết', enabled: false },
  { id: 'vocab', label: '🔤 Từ vựng', enabled: false },
];
const MODES_BY_SKILL = {
  speak: [
    { id: 'chat', label: 'Hội thoại với AI', mount: chat.mount },
    { id: 'shadow', label: 'Nhại câu mẫu', mount: shadow.mount },
    { id: 'tone', label: 'Thanh điệu', mount: tone.mount },
  ],
};

let skill = 'speak';
let mode = 'chat';

function renderNav() {
  $('#skills').innerHTML = SKILLS.map(
    (s) =>
      `<button class="${s.id === skill ? 'active' : ''}" data-s="${s.id}" ${s.enabled ? '' : 'disabled title="Sắp có"'}>${s.label}${s.enabled ? '' : ' <small>(sau)</small>'}</button>`,
  ).join('');
  $('#modes').innerHTML = (MODES_BY_SKILL[skill] || [])
    .map((m) => `<button class="${m.id === mode ? 'active' : ''}" data-m="${m.id}">${m.label}</button>`)
    .join('');
  renderStats();
}

function renderStats() {
  const { chat: nChat, shadow: sc, tone: t } = state.stats;
  const recent = sc.slice(-20);
  const avg = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : '–';
  const mode = state.settings.autoSpeed ? 'tự động' : 'thủ công';
  $('#stats').textContent = `Hội thoại: ${nChat} · Shadowing TB: ${avg} · Thanh điệu: ${t.ok}/${t.total} · Tốc độ ${mode}: ${currentRate()}×`;
}

function render() {
  stopListening();
  renderNav();
  const m = (MODES_BY_SKILL[skill] || []).find((x) => x.id === mode);
  if (m) m.mount($('#view'));
}

$('#skills').onclick = (e) => {
  const b = e.target.closest('[data-s]');
  if (b && !b.disabled) {
    skill = b.dataset.s;
    mode = MODES_BY_SKILL[skill][0].id;
    render();
  }
};
$('#modes').onclick = (e) => {
  const b = e.target.closest('[data-m]');
  if (b) {
    mode = b.dataset.m;
    render();
  }
};
document.addEventListener('stats', renderStats);

// ---- Cài đặt ----
const dlg = $('#dlg');
$('#openSet').onclick = () => {
  const s = state.settings;
  $('#s_key').value = s.key;
  $('#s_base').value = s.base;
  $('#s_model').value = s.model;
  $('#s_auto').checked = s.autoSpeed;
  $('#s_rate').value = s.rate;
  $('#s_rate').disabled = s.autoSpeed;
  $('#s_rate_v').textContent = s.rate;
  $('#s_py').checked = s.py;
  $('#s_vi').checked = s.vi;
  dlg.showModal();
};
$('#s_auto').onchange = (e) => ($('#s_rate').disabled = e.target.checked);
$('#s_rate').oninput = (e) => ($('#s_rate_v').textContent = e.target.value);
$('#saveSet').onclick = () => {
  saveSettings({
    key: $('#s_key').value.trim(),
    base: $('#s_base').value,
    model: $('#s_model').value.trim() || 'qwen-plus',
    autoSpeed: $('#s_auto').checked,
    rate: +$('#s_rate').value,
    py: $('#s_py').checked,
    vi: $('#s_vi').checked,
  });
  setTimeout(render, 0);
};

$('#support').textContent = SR ? '' : '⚠️ Trình duyệt này không hỗ trợ nhận diện giọng nói — hãy dùng Chrome hoặc Edge.';
render();
