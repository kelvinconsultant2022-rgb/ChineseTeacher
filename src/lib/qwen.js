import { state } from './store.js';

/** Gọi Qwen (OpenAI-compatible) và trả về object JSON đã parse. */
export async function qwen(messages) {
  const { key, base, model } = state.settings;
  if (!key) throw new Error('Chưa có API key. Mở ⚙️ Cài đặt để nhập Qwen API key.');
  const res = await fetch(base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: model || 'qwen-plus',
      messages,
      response_format: { type: 'json_object' },
      temperature: 0.7,
    }),
  }).catch((e) => {
    throw new Error(
      'Không gọi được API (có thể do CORS hoặc mạng). Thử Base URL "Proxy dev" khi chạy npm run dev. Chi tiết: ' + e.message,
    );
  });
  if (!res.ok) throw new Error('API lỗi ' + res.status + ': ' + (await res.text()).slice(0, 300));
  const data = await res.json();
  const text = data.choices[0].message.content.trim().replace(/^```(?:json)?|```$/g, '').trim();
  return JSON.parse(text);
}
