import './styles.css';
import { $ } from './lib/dom.js';
import { api } from './lib/api.js';
import { state, saveSettings } from './lib/store.js';
import { currentRate } from './lib/speed.js';
import { SR, stopListening } from './lib/speech.js';
import { showLogin } from './auth.js';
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
  const speedMode = state.settings.autoSpeed ? 'tự động' : 'thủ công';
  $('#stats').textContent = `Hội thoại: ${nChat} · Shadowing TB: ${avg} · Thanh điệu: ${t.ok}/${t.total} · Tốc độ ${speedMode}: ${currentRate()}×`;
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

// ---- Cài đặt và tài khoản ----
const dlg = $('#dlg');

function fillAccount() {
  const a = state.account;
  $('#acct').textContent = `Đăng nhập: ${a.username}`;
  $('#keystate').textContent = a.hasKey
    ? `Đã lưu API key ${a.keyHint}. Dán key mới vào ô dưới nếu muốn thay.`
    : 'Chưa có API key. Hãy nhập key để dùng AI.';
  $('#s_region').value = a.region;
  $('#s_model').value = a.model;
  $('#delKey').hidden = !a.hasKey;
}

function openSettings(hint = '') {
  const s = state.settings;
  $('#set_hint').textContent = hint;
  $('#set_err').textContent = '';
  $('#pw_msg').textContent = '';
  $('#s_key').value = '';
  $('#pw_cur').value = '';
  $('#pw_new').value = '';
  fillAccount();
  $('#s_auto').checked = s.autoSpeed;
  $('#s_rate').value = s.rate;
  $('#s_rate').disabled = s.autoSpeed;
  $('#s_rate_v').textContent = s.rate;
  $('#s_py').checked = s.py;
  $('#s_vi').checked = s.vi;
  dlg.showModal();
}

function closeSettings() {
  $('#s_key').value = ''; // không để key nằm lại trong ô nhập
  $('#pw_cur').value = '';
  $('#pw_new').value = '';
  dlg.close();
}

$('#openSet').onclick = () => openSettings();
$('#closeSet').onclick = closeSettings;
dlg.addEventListener('cancel', () => ($('#s_key').value = ''));
$('#s_auto').onchange = (e) => ($('#s_rate').disabled = e.target.checked);
$('#s_rate').oninput = (e) => ($('#s_rate_v').textContent = e.target.value);

$('#setForm').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#saveSet');
  btn.disabled = true;
  $('#set_err').textContent = '';
  try {
    const body = { region: $('#s_region').value, model: $('#s_model').value.trim() || 'qwen-plus' };
    const key = $('#s_key').value.trim();
    if (key) body.key = key;
    const r = await api('/api/qwen/config', { method: 'PUT', body });
    state.account = r.user;
    saveSettings({
      autoSpeed: $('#s_auto').checked,
      rate: +$('#s_rate').value,
      py: $('#s_py').checked,
      vi: $('#s_vi').checked,
    });
    if (key && r.verified === false) alert('Đã lưu key nhưng chưa kiểm tra được với Qwen (lỗi mạng). Nếu AI báo lỗi, hãy nhập lại key.');
    closeSettings();
    render();
  } catch (err) {
    $('#set_err').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
};

$('#delKey').onclick = async () => {
  if (!confirm('Xoá API key đã lưu trên máy chủ?')) return;
  try {
    state.account = (await api('/api/qwen/key', { method: 'DELETE' })).user;
    fillAccount();
  } catch (err) {
    $('#set_err').textContent = err.message;
  }
};

$('#pwBtn').onclick = async () => {
  $('#pw_msg').textContent = '';
  try {
    await api('/api/password', { method: 'POST', body: { current: $('#pw_cur').value, next: $('#pw_new').value } });
    $('#pw_cur').value = '';
    $('#pw_new').value = '';
    $('#pw_msg').textContent = 'Đã đổi. Các thiết bị khác đã bị đăng xuất.';
  } catch (err) {
    $('#pw_msg').textContent = err.message;
  }
};

$('#logout').onclick = async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  location.reload();
};

// ---- Khởi động: kiểm tra phiên, chưa đăng nhập thì hiện màn hình đăng nhập ----
async function boot() {
  let me = null;
  try {
    me = (await api('/api/me')).user;
  } catch (e) {
    if (e.status !== 401) {
      $('#auth').hidden = false;
      $('#auth').innerHTML = `<div class="card auth"><div class="err">${e.message}</div><button onclick="location.reload()">Thử lại</button></div>`;
      return;
    }
  }
  if (!me) {
    const cfg = await api('/api/config').catch(() => ({ allowRegister: false }));
    me = await showLogin(cfg);
  }
  state.account = me;
  // Từ đây, nếu phiên hết hạn giữa chừng thì tải lại để về màn hình đăng nhập.
  document.addEventListener('unauthorized', () => location.reload());
  $('#app').hidden = false;
  $('#support').textContent = SR ? '' : '⚠️ Trình duyệt này không hỗ trợ nhận diện giọng nói. Hãy dùng Chrome hoặc Edge.';
  render();
  if (!me.hasKey) openSettings('Chào mừng! Nhập Qwen API key một lần, các lần sau không cần nhập lại.');
}
boot();
