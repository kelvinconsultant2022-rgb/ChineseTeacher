import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const N = 32768;
const R = 8;
const P = 1;
const MAXMEM = 128 * N * R * 2;

/** Mã hoá AES-256-GCM. `aad` gắn bản mã với một người dùng, không thể chép sang tài khoản khác. */
export function encrypt(plain, secret, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secret, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]).toString('base64');
}

export function decrypt(blob, secret, aad) {
  const b = Buffer.from(blob, 'base64');
  if (b[0] !== 1 || b.length < 30) throw new Error('bad blob');
  const d = crypto.createDecipheriv('aes-256-gcm', secret, b.subarray(1, 13));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]).toString('utf8');
}

/** Băm mật khẩu bằng scrypt, định dạng: scrypt$N$r$p$salt$hash (base64). */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 32, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [alg, n, r, p, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, {
    N: +n,
    r: +r,
    p: +p,
    maxmem: 128 * +n * +r * 2,
  });
  return crypto.timingSafeEqual(actual, expected);
}
