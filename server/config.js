import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:8787', 'http://127.0.0.1:8787'];

/** Đọc cấu hình từ biến môi trường và kiểm tra chặt khi chạy production. */
export function loadConfig(rawEnv = process.env) {
  // Cắt khoảng trắng thừa (Coolify và một số bảng điều khiển giữ nguyên dấu cách khi dán giá trị).
  const env = Object.fromEntries(Object.entries(rawEnv).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
  const production = env.NODE_ENV === 'production';
  const dataDir = path.resolve(env.DATA_DIR || 'data');
  const origin = (env.APP_ORIGIN || '').replace(/\/+$/, '');

  let secretB64 = env.KEY_ENCRYPTION_SECRET;
  if (!secretB64 && !production) {
    // Dev: tạo khoá cục bộ một lần để key đã lưu không mất sau khi khởi động lại.
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const f = path.join(dataDir, '.dev-secret');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
    secretB64 = fs.readFileSync(f, 'utf8').trim();
  }
  const secret = Buffer.from(secretB64 || '', 'base64');
  if (secret.length !== 32) {
    throw new Error('KEY_ENCRYPTION_SECRET phải là 32 byte mã hoá base64. Tạo bằng: openssl rand -base64 32');
  }
  if (production && !/^https:\/\/[^/]+$/.test(origin)) {
    throw new Error('Production cần APP_ORIGIN dạng https://ten-mien.com (không có đường dẫn).');
  }

  return {
    production,
    dataDir,
    origin,
    secret,
    port: Number(env.PORT || 8787),
    host: env.HOST || '127.0.0.1', // chỉ nghe nội bộ; reverse proxy (Caddy/nginx) đứng trước
    distDir: path.resolve(env.DIST_DIR || 'dist'),
    allowRegister: env.ALLOW_REGISTER === 'true',
    trustProxy: env.TRUST_PROXY ?? (production ? '1' : 'false'),
    sessionDays: Number(env.SESSION_DAYS || 30),
    allowedOrigins: origin ? [origin] : DEV_ORIGINS,
    limits: {
      api: { windowMs: 15 * 60_000, limit: 600 }, // mỗi IP
      login: { windowMs: 15 * 60_000, limit: 20 }, // mỗi IP
      register: { windowMs: 60 * 60_000, limit: 10 }, // mỗi IP
      qwen: { windowMs: 60_000, limit: 30 }, // mỗi người dùng
      lockAfter: 5, // sai mật khẩu bao nhiêu lần thì khoá tên đăng nhập
      lockMs: 15 * 60_000,
    },
  };
}
