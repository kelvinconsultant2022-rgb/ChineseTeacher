# Học tiếng Trung

Ứng dụng web cá nhân để luyện tiếng Trung, chọn được kỹ năng cần tập trung.
**Giai đoạn 1: luyện nói** (HSK 3-4). Các kỹ năng Nghe, Đọc, Viết, Từ vựng sẽ bổ sung sau.

## Tính năng hiện có (kỹ năng Nói)

| Chế độ | Mô tả |
|---|---|
| Hội thoại với AI | AI đóng vai cô giáo hiểu tiếng Việt: nhập vai bằng tiếng Trung, giải thích bằng tiếng Việt, xác nhận lại ý bạn vừa nói, sửa lỗi và **yêu cầu nói lại câu đúng** (đạt 70 điểm mới đi tiếp, hoặc bấm Bỏ qua). Có từ mới kèm ví dụ và gợi ý cách trả lời. Chưa biết nói gì thì gõ ý bằng tiếng Việt, cô giáo chỉ cách nói bằng tiếng Trung |
| Nhại câu mẫu | Giáo trình HSK 1 đến 4, từ ngắn/dễ đến dài/khó, theo dõi điểm từng câu (đạt từ 75), gợi ý câu tiếp theo chưa đạt, cô giáo giải thích từ và ngữ pháp, tạo thêm câu đúng cấp bằng AI |
| Thanh điệu | Luyện cặp âm chỉ khác thanh, kèm quiz nghe |

**Tốc độ tự động:** câu mới luôn được đọc chậm trước. Khi bạn đạt từ 80 điểm ba lần liên tiếp, tốc độ tăng một bậc (tối đa 1.0×); hai lần liên tiếp dưới 55 điểm thì giảm một bậc (tối thiểu 0.5×). Độ dài câu của AI cũng thay đổi theo tốc độ. Có thể tắt trong Cài đặt để chỉnh thủ công.

## Chạy trên máy

Yêu cầu Node.js 22.13 trở lên và trình duyệt Chrome hoặc Edge (cần Web Speech API).

```bash
npm install
npm run dev:server        # terminal 1: máy chủ API, cổng 8787
npm run user:add -- tenban   # tạo tài khoản (hỏi mật khẩu), chỉ lần đầu
npm run dev               # terminal 2: giao diện, http://localhost:5173
npm test                  # chạy test
npm run build             # build ra dist/
```

Đăng nhập, rồi nhập **Qwen API key** một lần ở hộp Cài đặt. Key được mã hoá (AES-256-GCM) và lưu trong cơ sở dữ liệu của máy chủ, **không** lưu trong trình duyệt. Các lần sau chỉ cần đăng nhập.

## Bảo mật

- Trình duyệt không bao giờ nhận lại API key; chỉ máy chủ gọi Qwen (giải mã key trong bộ nhớ khi cần).
- Mật khẩu băm scrypt; phiên là token ngẫu nhiên lưu dạng băm, cookie `HttpOnly` + `SameSite=Strict` + `Secure` (production).
- Chống CSRF (kiểm tra Origin, bắt buộc JSON), giới hạn tần suất, khoá tên đăng nhập sau 5 lần sai, CSP chặt, HSTS.
- Đăng ký công khai mặc định tắt; tạo tài khoản bằng dòng lệnh. Chi tiết và danh sách kiểm tra trong [docs/DEPLOY.md](docs/DEPLOY.md).

## Triển khai

Docker Compose + Caddy (tự có HTTPS) hoặc Node + nginx: xem [docs/DEPLOY.md](docs/DEPLOY.md).

## Cấu trúc

```
server/            Express: đăng nhập, phiên, lưu key mã hoá, proxy Qwen (app.js, crypto.js, db.js, cli.js)
src/
  main.js          khung app, điều hướng kỹ năng/chế độ, cài đặt tài khoản
  auth.js          màn hình đăng nhập
  styles.css
  lib/             api (gọi server), speech (TTS/nhận diện), qwen (nhờ server gọi AI), compare (chấm điểm), speed (tốc độ thích ứng),
                   practice (khối nghe chậm/thường + nói theo), store, storage, dom
  data/            curriculum (HSK 1-4), tình huống hội thoại, bộ thanh điệu
  modes/           chat.js, shadow.js, tone.js — mỗi chế độ export mount(root)
tests/             test chạy bằng node --test
.github/workflows/ CI: test, build, npm audit
Dockerfile, docker-compose.yml, Caddyfile   triển khai VPS
```

Thêm kỹ năng hoặc chế độ mới: tạo module trong `src/modes/` rồi đăng ký trong `SKILLS` và `MODES_BY_SKILL` ở `src/main.js`.

## Lộ trình

- [x] Nói: hội thoại, shadowing, thanh điệu
- [ ] Từ vựng và ôn tập ngắt quãng
- [ ] Nghe
- [ ] Đọc, Viết
