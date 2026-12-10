import { load, save } from './storage.js';

export const DEFAULT_SETTINGS = {
  key: '',
  base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  model: 'qwen-plus',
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

export const state = {
  settings: { ...DEFAULT_SETTINGS, ...load('zh_settings', {}) },
  stats: { ...DEFAULT_STATS, ...load('zh_stats', {}) },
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
