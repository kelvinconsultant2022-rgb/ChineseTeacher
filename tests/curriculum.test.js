import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/data/curriculum.js';

const len = (s) => [...s[0].replace(/[^一-鿿]/g, '')].length;
const avg = (lv) => lv.sentences.reduce((a, s) => a + len(s), 0) / lv.sentences.length;

test('mỗi cấp có đủ câu và mỗi câu có chữ Hán, pinyin, nghĩa', () => {
  for (const lv of LEVELS) {
    assert.ok(lv.sentences.length >= 8, lv.id);
    for (const s of lv.sentences) {
      assert.equal(s.length, 3);
      assert.match(s[0], /[一-鿿]/);
      assert.ok(s[1].trim() && s[2].trim(), s[0]);
    }
  }
});

test('độ dài trung bình tăng dần theo cấp HSK', () => {
  for (let i = 1; i < LEVELS.length; i++) assert.ok(avg(LEVELS[i]) > avg(LEVELS[i - 1]), LEVELS[i].id);
});

test('trong mỗi cấp, nửa đầu ngắn hơn nửa sau', () => {
  for (const lv of LEVELS) {
    const h = Math.floor(lv.sentences.length / 2);
    const a = lv.sentences.slice(0, h).reduce((t, s) => t + len(s), 0) / h;
    const b = lv.sentences.slice(h).reduce((t, s) => t + len(s), 0) / (lv.sentences.length - h);
    assert.ok(a < b, lv.id);
  }
});

test('không có câu trùng giữa các cấp', () => {
  const all = LEVELS.flatMap((l) => l.sentences.map((s) => s[0]));
  assert.equal(new Set(all).size, all.length);
});
