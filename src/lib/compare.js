import { esc } from './dom.js';

/** Bỏ dấu câu/khoảng trắng, tách thành mảng ký tự. */
export const norm = (s) => [...s.replace(/[^一-鿿A-Za-z0-9]/g, '')];

/**
 * So sánh câu mẫu với câu nhận diện được bằng LCS theo từng ký tự.
 * Trả về điểm 0-100 và HTML tô xanh (đúng) / đỏ (thiếu hoặc sai) theo câu mẫu.
 */
export function compare(target, said) {
  const a = norm(target);
  const b = norm(said);
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const hit = new Set();
  let i = a.length;
  let j = b.length;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      hit.add(i - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }
  const html = a.map((c, k) => `<span class="${hit.has(k) ? 'ok' : 'bad'}">${esc(c)}</span>`).join('');
  return { score: a.length ? Math.round((hit.size / a.length) * 100) : 0, html };
}
