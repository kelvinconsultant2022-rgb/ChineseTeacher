import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Mở (và tạo nếu chưa có) cơ sở dữ liệu SQLite. Dùng ':memory:' cho test. */
export function openDb(dir) {
  const mem = dir === ':memory:';
  if (!mem) fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); // chỉ chủ sở hữu được vào
  const file = mem ? ':memory:' : path.join(dir, 'app.db');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!mem) db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      pass_hash TEXT NOT NULL,
      api_key_enc TEXT,
      key_hint TEXT,
      region TEXT NOT NULL DEFAULT 'intl',
      model TEXT NOT NULL DEFAULT 'qwen-plus',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  `);
  if (!mem) {
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      /* bỏ qua nếu hệ thống tệp không hỗ trợ */
    }
  }
  return db;
}
