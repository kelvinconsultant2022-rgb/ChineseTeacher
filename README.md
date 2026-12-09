# Học tiếng Trung

Ứng dụng web cá nhân để luyện tiếng Trung, chọn được kỹ năng cần tập trung.
**Giai đoạn 1: luyện nói** (HSK 3-4). Các kỹ năng Nghe, Đọc, Viết, Từ vựng sẽ bổ sung sau.

## Tính năng hiện có (kỹ năng Nói)

| Chế độ | Mô tả |
|---|---|
| Hội thoại với AI | Nhập vai theo tình huống, AI sửa lỗi và gợi ý cách nói tự nhiên hơn |
| Nhại câu mẫu | Nghe, đọc theo, chấm điểm theo từng chữ; tạo thêm câu bằng AI |
| Thanh điệu | Luyện cặp âm chỉ khác thanh, kèm quiz nghe |

## Chạy trên máy

Yêu cầu Node.js 20 trở lên và trình duyệt Chrome hoặc Edge (cần Web Speech API).

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # chạy test
npm run build    # build ra dist/
```

Mở ⚙️ Cài đặt, nhập **Qwen API key** (chỉ lưu trong localStorage của trình duyệt, không đưa lên repo).
Khi chạy `npm run dev`, chọn Base URL **Proxy dev** để tránh lỗi CORS.

## Cấu trúc

```
src/
  main.js          khung app, điều hướng kỹ năng/chế độ, cài đặt
  styles.css
  lib/             speech (TTS/nhận diện), qwen (gọi AI), compare (chấm điểm), store, storage, dom
  data/            câu mẫu, tình huống, bộ thanh điệu
  modes/           chat.js, shadow.js, tone.js — mỗi chế độ export mount(root)
tests/             test chạy bằng node --test
.github/workflows/ CI: test, build, deploy GitHub Pages
```

Thêm kỹ năng hoặc chế độ mới: tạo module trong `src/modes/` rồi đăng ký trong `SKILLS` và `MODES_BY_SKILL` ở `src/main.js`.

## Deploy GitHub Pages

Push lên nhánh `main`. Trong repo vào Settings → Pages → Source chọn **GitHub Actions**.
Lưu ý: trên bản deploy, trình duyệt gọi thẳng Qwen nên có thể gặp CORS; nếu vậy hãy dùng bản chạy local với proxy dev.

## Lộ trình

- [x] Nói: hội thoại, shadowing, thanh điệu
- [ ] Từ vựng và ôn tập ngắt quãng
- [ ] Nghe
- [ ] Đọc, Viết
