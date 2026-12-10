import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { encrypt, decrypt, hashPassword, verifyPassword } from './crypto.js';
import { callQwen, REGIONS } from './qwen.js';

const MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const KEY_RE = /^[\x21-\x7e]{8,200}$/; // ký tự in được, không khoảng trắng
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
const ROLES = new Set(['system', 'user', 'assistant']);

const fail = (res, status, error, code) => res.status(status).json({ error, code });
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

export const validPassword = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 200;

function validMessages(m) {
  if (!Array.isArray(m) || m.length < 1 || m.length > 40) return null;
  let total = 0;
  const out = [];
  for (const x of m) {
    if (!x || !ROLES.has(x.role) || typeof x.content !== 'string' || x.content.length > 8000) return null;
    total += x.content.length;
    out.push({ role: x.role, content: x.content });
  }
  return total <= 60000 ? out : null;
}

/**
 * Tạo ứng dụng Express. `qwenCall` có thể thay thế khi test để không gọi mạng thật.
 */
export function createApp({ config, db, qwenCall = callQwen }) {
  const app = express();
  const { limits } = config;
  const COOKIE = config.production ? '__Host-sid' : 'sid';
  const ttlMs = config.sessionDays * 86_400_000;

  app.disable('x-powered-by');
  const tp = config.trustProxy;
  app.set('trust proxy', tp === 'false' ? false : /^\d+$/.test(tp) ? Number(tp) : tp);

  // ---- tiêu đề bảo mật ----
  const csp = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"], // app dùng thuộc tính style nội tuyến; script vẫn bị chặn nội tuyến
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    fontSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
  };
  if (config.production) csp.upgradeInsecureRequests = [];
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: csp },
      hsts: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use((req, res, next) => {
    // Micro phải cho phép vì app cần nhận diện giọng nói; chặn camera, vị trí...
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=()');
    next();
  });

  // ---- tiện ích phiên ----
  const getCookie = (req, name) => {
    for (const part of (req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
  };
  const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: config.production, path: '/' };

  function issueSession(res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
      hashToken(token),
      userId,
      now + ttlMs,
      now,
    );
    res.cookie(COOKIE, token, { ...cookieOpts, maxAge: ttlMs });
  }

  const publicUser = (u) => ({
    username: u.username,
    hasKey: Boolean(u.api_key_enc),
    keyHint: u.key_hint || null,
    region: u.region,
    model: u.model,
  });

  function authenticate(req, res, next) {
    const token = getCookie(req, COOKIE);
    const row = token
      ? db
          .prepare(
            'SELECT u.*, s.expires_at AS s_exp FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
          )
          .get(hashToken(token))
      : null;
    if (!row || row.s_exp < Date.now()) return fail(res, 401, 'Chưa đăng nhập hoặc phiên đã hết hạn.', 'UNAUTH');
    req.user = row;
    req.tokenHash = hashToken(token);
    next();
  }

  // ---- chống đoán mật khẩu: khoá tên đăng nhập sau nhiều lần sai ----
  const failures = new Map();
  const lockedMinutes = (name) => {
    const f = failures.get(name);
    return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60_000) : 0;
  };
  function noteFailure(name) {
    if (failures.size > 5000) failures.clear();
    const f = failures.get(name) ?? { count: 0, until: 0 };
    if (f.until && f.until <= Date.now()) Object.assign(f, { count: 0, until: 0 });
    f.count += 1;
    if (f.count >= limits.lockAfter) f.until = Date.now() + limits.lockMs;
    failures.set(name, f);
  }

  let dummy;
  const dummyHash = () => (dummy ??= hashPassword(crypto.randomBytes(12).toString('hex')));

  const limiter = (opts, keyGenerator) =>
    rateLimit({
      windowMs: opts.windowMs,
      limit: opts.limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      ...(keyGenerator && { keyGenerator }),
      handler: (req, res) => fail(res, 429, 'Quá nhiều yêu cầu, hãy thử lại sau.', 'RATE'),
    });

  // ---- chống CSRF: Origin phải khớp, JSON bắt buộc, cookie SameSite=Strict ----
  function csrfGuard(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const site = req.get('sec-fetch-site');
    const origin = req.get('origin');
    if (site && !['same-origin', 'none'].includes(site)) return fail(res, 403, 'Yêu cầu bị từ chối.', 'CSRF');
    if (!origin || !config.allowedOrigins.includes(origin)) return fail(res, 403, 'Yêu cầu bị từ chối.', 'CSRF');
    if (!req.is('application/json')) return fail(res, 415, 'Nội dung phải là JSON.', 'BAD_TYPE');
    next();
  }

  // ================= API =================
  const api = express.Router();
  api.use(limiter(limits.api));
  api.use(csrfGuard);
  api.use(express.json({ limit: '100kb' }));

  api.get('/config', (req, res) => res.json({ allowRegister: config.allowRegister }));

  api.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

  api.post(
    '/register',
    limiter(limits.register),
    ah(async (req, res) => {
      if (!config.allowRegister) return fail(res, 403, 'Đăng ký đang đóng. Hãy nhờ quản trị viên tạo tài khoản.', 'REG_CLOSED');
      const username = String(req.body?.username ?? '').trim().toLowerCase();
      const password = req.body?.password;
      if (!USERNAME_RE.test(username)) return fail(res, 400, 'Tên đăng nhập 3-32 ký tự: chữ thường, số, . _ -', 'BAD_INPUT');
      if (!validPassword(password) || password === username) return fail(res, 400, 'Mật khẩu cần từ 10 đến 200 ký tự.', 'BAD_INPUT');
      let id;
      try {
        const r = db
          .prepare('INSERT INTO users (username, pass_hash, created_at) VALUES (?, ?, ?)')
          .run(username, await hashPassword(password), Date.now());
        id = Number(r.lastInsertRowid);
      } catch {
        return fail(res, 409, 'Tên đăng nhập đã tồn tại.', 'EXISTS');
      }
      issueSession(res, id);
      res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
    }),
  );

  api.post(
    '/login',
    limiter(limits.login),
    ah(async (req, res) => {
      const username = String(req.body?.username ?? '').trim().toLowerCase().slice(0, 64);
      const password = req.body?.password;
      const mins = lockedMinutes(username);
      if (mins) return fail(res, 429, `Sai quá nhiều lần. Thử lại sau ${mins} phút.`, 'LOCKED');
      const user = typeof password === 'string' && password.length <= 200 ? db.prepare('SELECT * FROM users WHERE username = ?').get(username) : null;
      // Luôn băm một lần dù user không tồn tại để thời gian phản hồi không lộ thông tin.
      const ok = await verifyPassword(String(password ?? '').slice(0, 200), user ? user.pass_hash : await dummyHash());
      if (!user || !ok) {
        noteFailure(username);
        return fail(res, 401, 'Sai tên đăng nhập hoặc mật khẩu.', 'BAD_LOGIN');
      }
      failures.delete(username);
      issueSession(res, user.id);
      res.json({ user: publicUser(user) });
    }),
  );

  api.post('/logout', (req, res) => {
    const token = getCookie(req, COOKIE);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  });

  api.post(
    '/password',
    authenticate,
    limiter(limits.login, (req) => `u${req.user.id}`),
    ah(async (req, res) => {
      const { current, next } = req.body ?? {};
      if (typeof current !== 'string' || current.length > 200 || !(await verifyPassword(current, req.user.pass_hash))) {
        return fail(res, 400, 'Mật khẩu hiện tại không đúng.', 'BAD_PASSWORD');
      }
      if (!validPassword(next) || next === req.user.username) return fail(res, 400, 'Mật khẩu mới cần từ 10 đến 200 ký tự.', 'BAD_INPUT');
      db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(await hashPassword(next), req.user.id);
      // Đăng xuất mọi thiết bị khác.
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, req.tokenHash);
      res.json({ ok: true });
    }),
  );

  // Lưu/cập nhật cấu hình Qwen. Key (nếu có) được mã hoá, không bao giờ trả lại cho trình duyệt.
  api.put(
    '/qwen/config',
    authenticate,
    limiter(limits.login, (req) => `c${req.user.id}`),
    ah(async (req, res) => {
      const { key, region, model } = req.body ?? {};
      if (region !== undefined && !Object.hasOwn(REGIONS, region)) return fail(res, 400, 'Vùng không hợp lệ.', 'BAD_INPUT');
      if (model !== undefined && !MODEL_RE.test(model)) return fail(res, 400, 'Tên model không hợp lệ.', 'BAD_INPUT');
      const u = req.user;
      const eff = { region: region ?? u.region, model: model ?? u.model };
      let enc = u.api_key_enc;
      let hint = u.key_hint;
      let verified;
      if (key !== undefined && key !== '') {
        if (typeof key !== 'string' || !KEY_RE.test(key)) return fail(res, 400, 'API key không đúng định dạng.', 'BAD_KEY');
        const probe = await qwenCall({
          apiKey: key,
          ...eff,
          messages: [{ role: 'user', content: 'Trả lời bằng JSON: {"ok":true}' }],
          maxTokens: 10,
        }).catch(() => null);
        if (probe && (probe.status === 401 || probe.status === 403)) {
          return fail(res, 400, 'Qwen từ chối API key này. Kiểm tra lại key và vùng (quốc tế/Trung Quốc).', 'BAD_KEY');
        }
        verified = Boolean(probe && probe.status >= 200 && probe.status < 300);
        enc = encrypt(key, config.secret, `user:${u.id}`);
        hint = '••••' + key.slice(-4);
      }
      db.prepare('UPDATE users SET api_key_enc = ?, key_hint = ?, region = ?, model = ? WHERE id = ?').run(
        enc,
        hint,
        eff.region,
        eff.model,
        u.id,
      );
      const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
      res.json({ user: publicUser(fresh), verified });
    }),
  );

  api.delete('/qwen/key', authenticate, (req, res) => {
    db.prepare('UPDATE users SET api_key_enc = NULL, key_hint = NULL WHERE id = ?').run(req.user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  // Proxy gọi Qwen bằng key đã lưu của người dùng.
  api.post(
    '/qwen',
    authenticate,
    limiter(limits.qwen, (req) => `q${req.user.id}`),
    ah(async (req, res) => {
      const messages = validMessages(req.body?.messages);
      if (!messages) return fail(res, 400, 'Nội dung yêu cầu không hợp lệ.', 'BAD_INPUT');
      const u = req.user;
      if (!u.api_key_enc) return fail(res, 409, 'Chưa lưu API key. Mở ⚙️ Cài đặt để nhập.', 'NO_KEY');
      let apiKey;
      try {
        apiKey = decrypt(u.api_key_enc, config.secret, `user:${u.id}`);
      } catch {
        return fail(res, 500, 'Không đọc được API key đã lưu. Hãy nhập lại key trong Cài đặt.', 'KEY_UNREADABLE');
      }
      const r = await qwenCall({ apiKey, region: u.region, model: u.model, messages }).catch(() => null);
      if (!r) return fail(res, 502, 'Không kết nối được tới Qwen.', 'UPSTREAM');
      if (r.status === 401 || r.status === 403) {
        return fail(res, 502, 'Qwen từ chối API key. Hãy nhập lại key trong Cài đặt.', 'BAD_KEY');
      }
      if (r.status < 200 || r.status >= 300) {
        return fail(res, 502, `Qwen báo lỗi ${r.status}${r.error ? ': ' + r.error : ''}`, 'UPSTREAM');
      }
      res.json({ content: r.content });
    }),
  );

  api.use((req, res) => fail(res, 404, 'Không tìm thấy.', 'NOT_FOUND'));
  app.use('/api', api);

  // ---- giao diện tĩnh (kết quả của vite build) ----
  app.use(
    express.static(config.distDir, {
      index: 'index.html',
      setHeaders(res, file) {
        res.setHeader(
          'Cache-Control',
          file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    }),
  );

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      return fail(res, err.status || 400, 'Nội dung yêu cầu không hợp lệ.', 'BAD_INPUT');
    }
    console.error('Lỗi máy chủ:', err?.message); // không log body hay key
    fail(res, 500, 'Lỗi máy chủ.', 'SERVER');
  });

  // Dọn phiên hết hạn mỗi giờ.
  const timer = setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3_600_000);
  timer.unref();
  app.locals.stop = () => clearInterval(timer);
  return app;
}
