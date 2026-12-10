import { load, save } from './storage.js';

// Lưu ý: API key KHÔNG nằm ở đây. Key được lưu mã hoá trên máy chủ.
export const DEFAULT_SETTINGS = {
  autoSpeed: true, // tự điều chỉnh tốc độ theo kết quả luyện tập
  rate: 0.9, // tốc độ thủ công (khi tắt autoSpeed)
  py: true,
  vi: true,
};

export const DEFAULT_STATS = {
  chat: 0,
  shadow: [],
  tone: { ok: 0, total: 0 },
  rate: 0.7, // tốc độ tự động hiện tại
  recent: [], // 3 điểm gần nhất, dùng để quyết định tăng/giảm tốc độ
  best: {}, // điểm cao nhất theo từng câu mẫu
};

// Phiên bản cũ từng lưu API key trong trình duyệt: xoá đi để không còn key nào nằm ở máy khách.
const savedSettings = load('zh_settings', {});
const hadLegacyKey = ['key', 'base', 'model'].some((k) => k in savedSettings);
for (const k of ['key', 'base', 'model']) delete savedSettings[k];
if (hadLegacyKey) save('zh_settings', savedSettings);

export const state = {
  settings: { ...DEFAULT_SETTINGS, ...savedSettings },
  stats: { ...DEFAULT_STATS, ...load('zh_stats', {}) },
  account: null, // {username, hasKey, keyHint, region, model} do máy chủ trả về
};

// Mutate tại chỗ để các module giữ tham chiếu `state.settings` luôn mới.
export function saveSettings(next) {
  Object.assign(state.settings, next);
  save('zh_settings', state.settings);
  document.dispatchEvent(new CustomEvent('stats'));
}

export function saveStats() {
  save('zh_stats', state.stats);
  document.dispatchEvent(new CustomEvent('stats'));
}
