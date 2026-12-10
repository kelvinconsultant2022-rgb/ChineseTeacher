import { state, saveStats } from './store.js';

export const RATE_MIN = 0.5;
export const RATE_MAX = 1.0;
export const RATE_STEP = 0.05;
export const PASS_SCORE = 75; // điểm tối thiểu để coi là "đạt" một câu

const round2 = (x) => Math.round(x * 100) / 100;

/**
 * Tính tốc độ mới sau một lần luyện (hàm thuần, dễ test).
 * - 3 lần liên tiếp đạt >= 80 điểm: tăng một bậc.
 * - 2 lần liên tiếp < 55 điểm: giảm một bậc.
 */
export function nextRate(rate, recent, score) {
  const r = [...recent, score].slice(-3);
  if (r.length === 3 && r.every((x) => x >= 80)) {
    return { rate: Math.min(RATE_MAX, round2(rate + RATE_STEP)), recent: [] };
  }
  const last2 = r.slice(-2);
  if (last2.length === 2 && last2.every((x) => x < 55)) {
    return { rate: Math.max(RATE_MIN, round2(rate - RATE_STEP)), recent: [] };
  }
  return { rate, recent: r };
}

/** Độ dài câu tối đa (số chữ Hán) mà AI nên dùng ở tốc độ hiện tại. */
export function maxCharsFor(rate) {
  if (rate < 0.65) return 8;
  if (rate < 0.85) return 12;
  return 18;
}

export const currentRate = () => (state.settings.autoSpeed ? state.stats.rate : state.settings.rate);
export const slowRate = () => Math.max(RATE_MIN, round2(currentRate() - 0.2));
export const maxChars = () => maxCharsFor(currentRate());

/** Ghi nhận điểm một lần luyện và tự điều chỉnh tốc độ. */
export function recordScore(score) {
  const s = state.stats;
  const n = nextRate(s.rate, s.recent, score);
  s.rate = n.rate;
  s.recent = n.recent;
  saveStats();
}
