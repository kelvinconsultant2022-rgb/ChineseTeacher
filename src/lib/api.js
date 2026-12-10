export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Gọi API của server. Cookie phiên là httpOnly nên JavaScript không đọc được. */
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  }).catch(() => {
    throw new ApiError(0, 'Không kết nối được máy chủ.', 'NETWORK');
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Phiên hết hạn giữa chừng: báo cho app quay về màn hình đăng nhập.
    if (res.status === 401 && data.code === 'UNAUTH') document.dispatchEvent(new CustomEvent('unauthorized'));
    throw new ApiError(res.status, data.error || `Lỗi ${res.status}`, data.code);
  }
  return data;
}
