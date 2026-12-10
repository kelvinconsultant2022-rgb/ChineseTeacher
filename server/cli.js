// Quản trị tài khoản từ dòng lệnh:
//   node server/cli.js add-user <tên>        (hỏi mật khẩu, ẩn khi gõ)
//   node server/cli.js set-password <tên>
//   node server/cli.js delete-user <tên>
//   node server/cli.js list-users
// Thêm --password-stdin để đọc mật khẩu từ stdin (dùng trong script).
import readline from 'node:readline';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { hashPassword } from './crypto.js';
import { validPassword } from './app.js';

const [cmd, nameArg, ...flags] = process.argv.slice(2);
const username = String(nameArg ?? '').trim().toLowerCase();
const db = openDb(loadConfig().dataDir);

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.startsWith(question) ? s : '*');
    rl.question(question, (a) => {
      rl.close();
      process.stdout.write('\n');
      resolve(a);
    });
  });
}

async function readPassword() {
  if (flags.includes('--password-stdin')) {
    let data = '';
    for await (const c of process.stdin) data += c;
    return data.replace(/\r?\n$/, '');
  }
  const a = await ask('Mật khẩu (từ 10 ký tự): ');
  const b = await ask('Nhập lại mật khẩu: ');
  if (a !== b) throw new Error('Hai mật khẩu không khớp.');
  return a;
}

async function main() {
  if (cmd === 'list-users') {
    for (const u of db.prepare('SELECT username, created_at, api_key_enc IS NOT NULL AS has_key FROM users ORDER BY id').all()) {
      console.log(`${u.username}\t${new Date(u.created_at).toISOString()}\tkey: ${u.has_key ? 'có' : 'chưa'}`);
    }
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) throw new Error('Cần tên đăng nhập 3-32 ký tự: chữ thường, số, . _ -');
  if (cmd === 'add-user' || cmd === 'set-password') {
    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (cmd === 'add-user' && exists) throw new Error('Tên đăng nhập đã tồn tại.');
    if (cmd === 'set-password' && !exists) throw new Error('Không có người dùng này.');
    const pw = await readPassword();
    if (!validPassword(pw) || pw === username) throw new Error('Mật khẩu cần từ 10 đến 200 ký tự.');
    const hash = await hashPassword(pw);
    if (cmd === 'add-user') {
      db.prepare('INSERT INTO users (username, pass_hash, created_at) VALUES (?, ?, ?)').run(username, hash, Date.now());
      console.log(`Đã tạo tài khoản ${username}.`);
    } else {
      db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hash, exists.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(exists.id);
      console.log(`Đã đổi mật khẩu và đăng xuất mọi thiết bị của ${username}.`);
    }
  } else if (cmd === 'delete-user') {
    const r = db.prepare('DELETE FROM users WHERE username = ?').run(username);
    console.log(r.changes ? `Đã xoá ${username}.` : 'Không có người dùng này.');
  } else {
    throw new Error('Lệnh: add-user | set-password | delete-user | list-users');
  }
}

main()
  .catch((e) => {
    console.error('Lỗi:', e.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
