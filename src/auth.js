import { api } from './lib/api.js';
import { $ } from './lib/dom.js';

/** Hiện màn hình đăng nhập (và đăng ký nếu server cho phép). Trả về thông tin người dùng khi thành công. */
export function showLogin({ allowRegister }) {
  const box = $('#auth');
  $('#app').hidden = true;
  box.hidden = false;
  let registering = false;

  return new Promise((resolve) => {
    const paint = () => {
      box.innerHTML = `<div class="card auth">
        <h1>🀄 Học tiếng Trung</h1>
        <p class="mute">${registering ? 'Tạo tài khoản mới' : 'Đăng nhập để tiếp tục'}</p>
        <form id="af">
          <label for="au">Tên đăng nhập</label>
          <input id="au" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
          <label for="ap">Mật khẩu${registering ? ' (từ 10 ký tự)' : ''}</label>
          <input id="ap" name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" minlength="${registering ? 10 : 1}" required>
          <div class="err" id="ae" role="alert"></div>
          <div class="row" style="margin-top:14px"><button class="primary" type="submit" id="asub">${registering ? 'Đăng ký' : 'Đăng nhập'}</button>
          ${allowRegister ? `<button type="button" id="atog">${registering ? 'Đã có tài khoản' : 'Tạo tài khoản'}</button>` : ''}</div>
        </form></div>`;
      $('#au').focus();
      $('#atog')?.addEventListener('click', () => {
        registering = !registering;
        paint();
      });
      $('#af').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('#asub');
        btn.disabled = true;
        $('#ae').textContent = '';
        try {
          const r = await api(registering ? '/api/register' : '/api/login', {
            method: 'POST',
            body: { username: $('#au').value.trim(), password: $('#ap').value },
          });
          box.hidden = true;
          box.innerHTML = '';
          resolve(r.user);
        } catch (err) {
          $('#ae').textContent = err.message;
          btn.disabled = false;
          $('#ap').value = '';
        }
      });
    };
    paint();
  });
}
