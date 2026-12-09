import { state } from './store.js';

export const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export function speak(text, rate = state.settings.rate) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = rate;
  const voices = speechSynthesis.getVoices();
  const v = voices.find((x) => /zh[-_]CN|cmn/i.test(x.lang)) || voices.find((x) => /^zh/i.test(x.lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

let rec = null;

/** Huỷ phiên ghi âm đang chạy (khi chuyển màn hình), không gọi onFinal. */
export function stopListening() {
  if (rec) {
    rec._aborted = true;
    rec.abort();
  }
}

export function listen(btn, { onInterim, onFinal } = {}) {
  if (!SR) {
    alert('Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy dùng Chrome hoặc Edge.');
    return;
  }
  if (rec) {
    rec.stop();
    return;
  }
  speechSynthesis.cancel();
  const r = new SR();
  rec = r;
  r.lang = 'zh-CN';
  r.interimResults = true;
  let text = '';
  const old = btn.textContent;
  btn.classList.add('on');
  btn.textContent = '⏹ Đang nghe...';
  r.onresult = (e) => {
    text = [...e.results].map((x) => x[0].transcript).join('');
    onInterim?.(text);
  };
  r.onerror = (e) => {
    if (e.error !== 'no-speech' && e.error !== 'aborted') alert('Lỗi micro: ' + e.error);
  };
  r.onend = () => {
    btn.classList.remove('on');
    btn.textContent = old;
    rec = null;
    if (!r._aborted) onFinal?.(text);
  };
  r.start();
}
