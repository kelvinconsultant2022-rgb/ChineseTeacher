import { api } from './api.js';

/** Nhờ server gọi Qwen bằng API key đã lưu của bạn, trả về object JSON đã parse. */
export async function qwen(messages) {
  const { content } = await api('/api/qwen', { method: 'POST', body: { messages } });
  const text = String(content).trim().replace(/^```(?:json)?|```$/g, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('AI trả về định dạng không đọc được, hãy thử lại.');
  }
}
