// Chỉ cho phép hai địa chỉ cố định, không nhận URL từ người dùng (tránh SSRF).
export const REGIONS = {
  intl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  cn: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
};

/** Gọi Qwen (OpenAI-compatible). Trả về {status, content} hoặc {status, error}. Không bao giờ ném key ra ngoài. */
export async function callQwen({ apiKey, region, model, messages, maxTokens = 1500 }) {
  const res = await fetch(`${REGIONS[region]}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages,
      response_format: { type: 'json_object' },
      temperature: 0.7,
      max_tokens: maxTokens,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = String(data?.error?.message ?? '').replaceAll(apiKey, '***').slice(0, 200);
    return { status: res.status, error: msg };
  }
  return { status: res.status, content: data?.choices?.[0]?.message?.content ?? '' };
}
