import { load, save } from './storage.js';

export const DEFAULT_SETTINGS = {
  key: '',
  base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  model: 'qwen-plus',
  rate: 0.9,
  py: true,
  vi: true,
};

export const state = {
  settings: { ...DEFAULT_SETTINGS, ...load('zh_settings', {}) },
  stats: load('zh_stats', { chat: 0, shadow: [], tone: { ok: 0, total: 0 } }),
};

// Mutate tại chỗ để các module giữ tham chiếu `state.settings` luôn mới.
export function saveSettings(next) {
  Object.assign(state.settings, next);
  save('zh_settings', state.settings);
}

export function saveStats() {
  save('zh_stats', state.stats);
  document.dispatchEvent(new CustomEvent('stats'));
}
