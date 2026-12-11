import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { encrypt, decrypt, hashPassword, verifyPassword } from '../server/crypto.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'mat-khau-dai-123';
const KEY = 'sk-test-1234567890abcdef';

const baseConfig = (over = {}) => ({
  production: false,
  secret: crypto.randomBytes(32),
  distDir: '/nonexistent',
  allowRegister: true,
  trustProxy: 'false',
  sessionDays: 1,
  allowedOrigins: [ORIGIN],
  limits: {
    api: { windowMs: 60_000, limit: 10_000 },
    login: { windowMs: 60_000, limit: 10_000 },
    register: { windowMs: 60_000, limit: 10_000 },
    qwen: { windowMs: 60_000, limit: 10_000 },
    lockAfter: 5,
    lockMs: 60_000,
  },
  ...over,
});

async function start({ config: over, qwenCall } = {}) {
  const db = openDb(':memory:');
  const calls = [];
  const call = qwenCall ?? (async (a) => (calls.push(a), { status: 200, content: '{"ok":true}' }));
  const config = baseConfig(over);
  const app = createApp({ config, db, qwenCall: call });
  const server = await new Promise((r) => {
    const s = app.listen(0, '127.0.0.1', () => r(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  // Mỗi client có một "kho cookie" riêng, giống một trình duyệt.
  const client = () => {
    const jar = { cookie: '' };
    const send = async (method, path, body, headers = {}) => {
      const res = await fetch(base + path, {
        method,
        redirect: 'manual',
        headers: {
          ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
          Origin: ORIGIN,
          ...(jar.cookie ? { Cookie: jar.cookie } : {}),
          ...headers,
        },
        body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined,
      });
      const setCookie = res.headers.getSetCookie();
      for (const c of setCookie) {
        const [pair] = c.split(';');
        const [, v] = pair.split('=');
        jar.cookie = v ? pair : '';
      }
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* không phải JSON */
      }
      return { status: res.status, json, text, headers: res.headers, setCookie };
    };
    return { send, jar };
  };
  return {
    db,
    config,
    calls,
    client,
    close: () =>
      new Promise((r) => {
        app.locals.stop();
        server.close(r);
      }),
  };
}

async function withServer(opts, fn) {
  const s = await start(opts);
  try {
    await fn(s);
  } finally {
    await s.close();
  }
}

const register = (c, username = 'alice', password = PASSWORD) => c.send('POST', '/api/register', { username, password });

test('đăng ký bị đóng thì trả 403', () =>
  withServer({ config: { allowRegister: false } }, async (s) => {
    const r = await register(s.client());
    assert.equal(r.status, 403);
    assert.equal(r.json.code, 'REG_CLOSED');
  }));

test('đăng ký, đăng nhập, /me và cờ cookie', () =>
  withServer({}, async (s) => {
    const c = s.client();
    assert.equal((await c.send('GET', '/api/me')).status, 401);
    const r = await register(c);
    assert.equal(r.status, 201);
    const cookie = r.setCookie[0];
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    const me = await c.send('GET', '/api/me');
    assert.equal(me.status, 200);
    assert.deepEqual(me.json.user, { username: 'alice', hasKey: false, keyHint: null, region: 'intl', model: 'qwen-plus' });
    // mật khẩu không bao giờ nằm trong phản hồi
    assert.ok(!me.text.includes(PASSWORD) && !me.text.includes('pass_hash'));
  }));

test('production dùng cookie __Host- và cờ Secure', () =>
  withServer({ config: { production: true, allowedOrigins: [ORIGIN] } }, async (s) => {
    const r = await register(s.client());
    assert.match(r.setCookie[0], /^__Host-sid=/);
    assert.match(r.setCookie[0], /Secure/i);
    assert.match(r.setCookie[0], /Path=\//);
    assert.ok(!/Domain=/i.test(r.setCookie[0]));
    assert.ok(r.headers.get('strict-transport-security'));
  }));

test('CSRF: sai Origin, thiếu Origin, sai Content-Type, cross-site đều bị chặn', () =>
  withServer({}, async (s) => {
    const c = s.client();
    const body = { username: 'x', password: 'y' };
    assert.equal((await c.send('POST', '/api/login', body, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await c.send('POST', '/api/login', body, { Origin: '' })).status, 403);
    assert.equal((await c.send('POST', '/api/login', body, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await c.send('POST', '/api/login', body, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await c.send('POST', '/api/login', body)).status, 401); // hợp lệ thì tới được bước đăng nhập
  }));

test('tiêu đề bảo mật: CSP, Permissions-Policy, không lộ X-Powered-By', () =>
  withServer({}, async (s) => {
    const r = await s.client().send('GET', '/api/config');
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(r.headers.get('permissions-policy'), /microphone=\(self\)/);
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  }));

test('API key được mã hoá khi lưu và không bao giờ trả về trình duyệt', () =>
  withServer({}, async (s) => {
    const c = s.client();
    await register(c);
    const put = await c.send('PUT', '/api/qwen/config', { key: KEY, region: 'intl', model: 'qwen-plus' });
    assert.equal(put.status, 200);
    assert.equal(put.json.verified, true);
    assert.equal(put.json.user.keyHint, '••••cdef');
    assert.ok(!put.text.includes(KEY));
    assert.ok(!(await c.send('GET', '/api/me')).text.includes(KEY));
    // trong DB chỉ có bản mã
    const row = s.db.prepare('SELECT api_key_enc FROM users').get();
    assert.ok(row.api_key_enc && !row.api_key_enc.includes(KEY));
    assert.ok(!Buffer.from(row.api_key_enc, 'base64').includes(Buffer.from(KEY)));
    // proxy dùng đúng key đã lưu, client không phải gửi key
    const q = await c.send('POST', '/api/qwen', { messages: [{ role: 'user', content: 'json xin chào' }] });
    assert.equal(q.status, 200);
    assert.equal(q.json.content, '{"ok":true}');
    assert.equal(s.calls.at(-1).apiKey, KEY);
    assert.equal(s.calls.at(-1).model, 'qwen-plus');
  }));

test('Qwen từ chối key thì không lưu', () =>
  withServer({ qwenCall: async () => ({ status: 401, error: '' }) }, async (s) => {
    const c = s.client();
    await register(c);
    const r = await c.send('PUT', '/api/qwen/config', { key: KEY });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'BAD_KEY');
    assert.equal((await c.send('GET', '/api/me')).json.user.hasKey, false);
  }));

test('chưa có key thì /api/qwen trả 409; xoá key hoạt động', () =>
  withServer({}, async (s) => {
    const c = s.client();
    await register(c);
    const msg = { messages: [{ role: 'user', content: 'json' }] };
    assert.equal((await c.send('POST', '/api/qwen', msg)).json.code, 'NO_KEY');
    await c.send('PUT', '/api/qwen/config', { key: KEY });
    assert.equal((await c.send('POST', '/api/qwen', msg)).status, 200);
    const del = await c.send('DELETE', '/api/qwen/key');
    assert.equal(del.json.user.hasKey, false);
    assert.equal((await c.send('POST', '/api/qwen', msg)).json.code, 'NO_KEY');
  }));

test('bản mã key không dùng được ở tài khoản khác (AAD gắn theo người dùng)', () =>
  withServer({}, async (s) => {
    const a = s.client();
    const b = s.client();
    await register(a, 'alice');
    await register(b, 'bobby');
    await a.send('PUT', '/api/qwen/config', { key: KEY });
    const blob = s.db.prepare("SELECT api_key_enc FROM users WHERE username = 'alice'").get().api_key_enc;
    s.db.prepare("UPDATE users SET api_key_enc = ? WHERE username = 'bobby'").run(blob);
    const r = await b.send('POST', '/api/qwen', { messages: [{ role: 'user', content: 'json' }] });
    assert.equal(r.json.code, 'KEY_UNREADABLE');
    assert.equal(s.calls.filter((x) => x.apiKey === KEY).length, 1); // chỉ lần kiểm tra lúc lưu
  }));

test('Qwen báo 401 khi gọi thì trả 502 (không bị hiểu nhầm là hết phiên)', () =>
  withServer({ qwenCall: async (a) => (a.maxTokens === 10 ? { status: 200, content: '{}' } : { status: 401, error: '' }) }, async (s) => {
    const c = s.client();
    await register(c);
    await c.send('PUT', '/api/qwen/config', { key: KEY });
    const r = await c.send('POST', '/api/qwen', { messages: [{ role: 'user', content: 'json' }] });
    assert.equal(r.status, 502);
    assert.equal(r.json.code, 'BAD_KEY');
  }));

test('kiểm tra đầu vào của /api/qwen và cấu hình', () =>
  withServer({}, async (s) => {
    const c = s.client();
    await register(c);
    await c.send('PUT', '/api/qwen/config', { key: KEY });
    const bad = [
      { messages: [] },
      { messages: [{ role: 'tool', content: 'x' }] },
      { messages: [{ role: 'user', content: 'a'.repeat(8001) }] },
      { messages: 'x' },
      {},
    ];
    for (const b of bad) assert.equal((await c.send('POST', '/api/qwen', b)).status, 400);
    assert.equal((await c.send('PUT', '/api/qwen/config', { region: 'http://evil.example' })).status, 400);
    assert.equal((await c.send('PUT', '/api/qwen/config', { model: '../../etc' })).status, 400);
    assert.equal((await c.send('PUT', '/api/qwen/config', { key: 'có khoảng trắng' })).status, 400);
    assert.equal((await c.send('PUT', '/api/qwen/config', { region: 'cn', model: 'qwen-max' })).json.user.region, 'cn');
  }));

test('khoá tên đăng nhập sau 5 lần sai, kể cả khi sau đó nhập đúng', () =>
  withServer({}, async (s) => {
    await register(s.client());
    const c = s.client();
    for (let i = 0; i < 5; i++) {
      assert.equal((await c.send('POST', '/api/login', { username: 'alice', password: 'sai-mat-khau-' + i })).status, 401);
    }
    const r = await c.send('POST', '/api/login', { username: 'alice', password: PASSWORD });
    assert.equal(r.status, 429);
    assert.equal(r.json.code, 'LOCKED');
  }));

test('đăng nhập sai không lộ tài khoản có tồn tại hay không', () =>
  withServer({}, async (s) => {
    await register(s.client());
    const c = s.client();
    const a = await c.send('POST', '/api/login', { username: 'alice', password: 'sai-mat-khau-1' });
    const b = await c.send('POST', '/api/login', { username: 'khong-co', password: 'sai-mat-khau-1' });
    assert.equal(a.status, 401);
    assert.deepEqual(a.json, b.json);
  }));

test('đăng xuất làm vô hiệu phiên cũ', () =>
  withServer({}, async (s) => {
    const c = s.client();
    await register(c);
    const stolen = c.jar.cookie;
    assert.equal((await c.send('POST', '/api/logout')).status, 200);
    const other = s.client();
    assert.equal((await other.send('GET', '/api/me', undefined, { Cookie: stolen })).status, 401);
  }));

test('đổi mật khẩu đăng xuất thiết bị khác và cần mật khẩu hiện tại', () =>
  withServer({}, async (s) => {
    const a = s.client();
    await register(a);
    const b = s.client();
    assert.equal((await b.send('POST', '/api/login', { username: 'alice', password: PASSWORD })).status, 200);
    assert.equal((await a.send('POST', '/api/password', { current: 'sai-mat-khau-1', next: 'mat-khau-moi-456' })).status, 400);
    assert.equal((await a.send('POST', '/api/password', { current: PASSWORD, next: 'ngan' })).status, 400);
    assert.equal((await a.send('POST', '/api/password', { current: PASSWORD, next: 'mat-khau-moi-456' })).status, 200);
    assert.equal((await a.send('GET', '/api/me')).status, 200);
    assert.equal((await b.send('GET', '/api/me')).status, 401);
    const c = s.client();
    assert.equal((await c.send('POST', '/api/login', { username: 'alice', password: PASSWORD })).status, 401);
    assert.equal((await c.send('POST', '/api/login', { username: 'alice', password: 'mat-khau-moi-456' })).status, 200);
  }));

test('mật khẩu và tên đăng nhập không hợp lệ bị từ chối khi đăng ký', () =>
  withServer({}, async (s) => {
    const c = s.client();
    assert.equal((await register(c, 'ab')).status, 400);
    assert.equal((await register(c, 'Có Dấu')).status, 400);
    assert.equal((await register(c, 'alice', 'ngan')).status, 400);
    assert.equal((await register(c, 'alice')).status, 201);
    assert.equal((await register(s.client(), 'ALICE')).status, 409); // không phân biệt hoa thường
  }));

test('giới hạn tần suất áp dụng cho proxy Qwen theo người dùng', () =>
  withServer({ config: { limits: { ...baseConfig().limits, qwen: { windowMs: 60_000, limit: 2 } } } }, async (s) => {
    const c = s.client();
    await register(c);
    await c.send('PUT', '/api/qwen/config', { key: KEY });
    const m = { messages: [{ role: 'user', content: 'json' }] };
    assert.equal((await c.send('POST', '/api/qwen', m)).status, 200);
    assert.equal((await c.send('POST', '/api/qwen', m)).status, 200);
    assert.equal((await c.send('POST', '/api/qwen', m)).status, 429);
  }));

test('mã hoá AES-GCM: khứ hồi đúng, sai AAD hoặc bị sửa thì lỗi', () => {
  const secret = crypto.randomBytes(32);
  const blob = encrypt(KEY, secret, 'user:1');
  assert.equal(decrypt(blob, secret, 'user:1'), KEY);
  assert.throws(() => decrypt(blob, secret, 'user:2'));
  assert.throws(() => decrypt(blob, crypto.randomBytes(32), 'user:1'));
  const raw = Buffer.from(blob, 'base64');
  raw[raw.length - 1] ^= 1;
  assert.throws(() => decrypt(raw.toString('base64'), secret, 'user:1'));
  assert.notEqual(encrypt(KEY, secret, 'user:1'), blob); // IV ngẫu nhiên mỗi lần
});

test('băm mật khẩu scrypt', async () => {
  const h = await hashPassword(PASSWORD);
  assert.match(h, /^scrypt\$32768\$8\$1\$/);
  assert.ok(await verifyPassword(PASSWORD, h));
  assert.ok(!(await verifyPassword('sai', h)));
  assert.notEqual(h, await hashPassword(PASSWORD));
});

test('loadConfig cắt khoảng trắng thừa trong biến môi trường', async () => {
  const { loadConfig } = await import('../server/config.js');
  const c = loadConfig({
    NODE_ENV: 'production',
    APP_ORIGIN: ' https://hoc.example.com/ ',
    KEY_ENCRYPTION_SECRET: crypto.randomBytes(32).toString('base64') + ' ',
    ALLOW_REGISTER: 'true ',
    TRUST_PROXY: ' 1',
  });
  assert.deepEqual(c.allowedOrigins, ['https://hoc.example.com']);
  assert.equal(c.allowRegister, true);
  assert.equal(c.trustProxy, '1');
});
