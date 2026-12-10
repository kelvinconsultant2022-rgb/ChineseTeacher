import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRate, maxCharsFor, RATE_MIN, RATE_MAX } from '../src/lib/speed.js';

test('3 lần liên tiếp >= 80 điểm thì tăng tốc một bậc', () => {
  let s = { rate: 0.7, recent: [] };
  s = nextRate(s.rate, s.recent, 85);
  s = nextRate(s.rate, s.recent, 90);
  assert.equal(s.rate, 0.7);
  s = nextRate(s.rate, s.recent, 80);
  assert.equal(s.rate, 0.75);
  assert.deepEqual(s.recent, []);
});

test('một lần thấp điểm xen giữa thì không tăng tốc', () => {
  let s = { rate: 0.7, recent: [] };
  for (const sc of [90, 60, 90, 90]) s = nextRate(s.rate, s.recent, sc);
  assert.equal(s.rate, 0.7);
});

test('2 lần liên tiếp < 55 điểm thì giảm tốc một bậc', () => {
  let s = nextRate(0.7, [], 40);
  s = nextRate(s.rate, s.recent, 30);
  assert.equal(s.rate, 0.65);
});

test('tốc độ không vượt giới hạn', () => {
  assert.equal(nextRate(RATE_MAX, [90, 90], 90).rate, RATE_MAX);
  assert.equal(nextRate(RATE_MIN, [10], 10).rate, RATE_MIN);
});

test('tốc độ chậm thì câu của AI ngắn hơn', () => {
  assert.ok(maxCharsFor(0.55) < maxCharsFor(0.75));
  assert.ok(maxCharsFor(0.75) < maxCharsFor(0.95));
});
