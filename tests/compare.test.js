import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, norm } from '../src/lib/compare.js';

test('norm bỏ dấu câu và khoảng trắng', () => {
  assert.deepEqual(norm('你好， 世界！'), ['你', '好', '世', '界']);
});

test('đọc đúng hoàn toàn được 100 điểm', () => {
  assert.equal(compare('我想喝水。', '我想喝水').score, 100);
});

test('thiếu một chữ thì bị trừ điểm và chữ thiếu tô đỏ', () => {
  const r = compare('我想喝水', '我想水');
  assert.equal(r.score, 75);
  assert.match(r.html, /<span class="bad">喝<\/span>/);
});

test('không nghe thấy gì thì 0 điểm', () => {
  assert.equal(compare('你好', '').score, 0);
});
