# Triển khai lên VPS

App gồm một máy chủ Node (Express) phục vụ giao diện và API. Máy chủ lưu tài khoản và **API key Qwen đã mã hoá**, trình duyệt chỉ giữ cookie phiên và không bao giờ nhận lại key. Mọi lời gọi Qwen đi qua máy chủ.

## Cách 1: Docker Compose + Caddy (tự có HTTPS)

Cần Docker và tên miền đã trỏ A/AAAA về VPS, cổng 80 và 443 mở.

```bash
git clone https://github.com/kelvinconsultant2022-rgb/ChineseTeacher.git && cd ChineseTeacher
cp .env.example .env
# Sửa .env: DOMAIN, APP_ORIGIN, và điền KEY_ENCRYPTION_SECRET bằng:  openssl rand -base64 32
docker compose up -d --build

# Tạo tài khoản của bạn (hỏi mật khẩu, ẩn khi gõ)
docker compose exec app node --disable-warning=ExperimentalWarning server/cli.js add-user tenban
```

Mở `https://<tên-miền>`, đăng nhập, nhập Qwen API key một lần ở hộp Cài đặt (tự mở lần đầu).

Cập nhật phiên bản mới: `git pull && docker compose up -d --build`.

## Cách 2: Node trực tiếp + nginx (nếu VPS đang chạy nginx)

Cần Node 22.13 trở lên.

```bash
git clone https://github.com/kelvinconsultant2022-rgb/ChineseTeacher.git /opt/chineseteacher
cd /opt/chineseteacher && npm ci && npm run build
```

Tạo `/etc/chineseteacher.env` (quyền `chmod 600`, chủ sở hữu root):

```
NODE_ENV=production
APP_ORIGIN=https://hoc.example.com
KEY_ENCRYPTION_SECRET=<openssl rand -base64 32>
DATA_DIR=/var/lib/chineseteacher
TRUST_PROXY=1
ALLOW_REGISTER=false
```

`/etc/systemd/system/chineseteacher.service`:

```ini
[Unit]
Description=Hoc tieng Trung
After=network.target

[Service]
User=chineseteacher
WorkingDirectory=/opt/chineseteacher
EnvironmentFile=/etc/chineseteacher.env
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server/index.js
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/chineseteacher

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /var/lib/chineseteacher --create-home chineseteacher
sudo systemctl enable --now chineseteacher
sudo -u chineseteacher env $(cat /etc/chineseteacher.env | xargs) node --disable-warning=ExperimentalWarning server/cli.js add-user tenban
```

nginx (thay phần phục vụ file tĩnh cũ), HTTPS bằng certbot như bình thường:

```nginx
server {
    listen 443 ssl http2;
    server_name hoc.example.com;
    # ssl_certificate ... (certbot)

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 200k;
    }
}
server { listen 80; server_name hoc.example.com; return 301 https://$host$request_uri; }
```

## Danh sách kiểm tra bảo mật

- Chỉ truy cập qua HTTPS. Bản production đặt cookie `__Host-sid` (Secure, HttpOnly, SameSite=Strict) và HSTS.
- Ứng dụng chỉ nghe `127.0.0.1` (hoặc mạng nội bộ Docker). Đừng mở cổng 8787 ra Internet.
- `KEY_ENCRYPTION_SECRET` giữ ngoài git, đặt quyền 600, sao lưu riêng. Mất khoá thì phải nhập lại API key (không mất tài khoản).
- Giữ `ALLOW_REGISTER=false`. Chỉ bật tạm khi cần mời người khác, rồi tắt lại.
- Sao lưu thư mục dữ liệu (`/data` trong Docker, hoặc `DATA_DIR`) cùng lúc với khoá mã hoá. Bản sao lưu chứa API key đã mã hoá nên cất cẩn thận như mật khẩu.
- Cập nhật định kỳ: `npm audit`, ảnh Docker và hệ điều hành VPS. Bật tường lửa chỉ mở 22, 80, 443.
- Nếu nghi ngờ lộ API key Qwen: vào bảng điều khiển Alibaba Cloud tạo key mới và thu hồi key cũ, rồi nhập lại trong Cài đặt.
- Nhận diện giọng nói dùng dịch vụ của trình duyệt (Chrome gửi âm thanh tới Google). Đây là đặc điểm của Web Speech API, không đi qua máy chủ của bạn.

## Quản trị tài khoản

```bash
node server/cli.js list-users
node server/cli.js set-password tenban      # đổi mật khẩu và đăng xuất mọi thiết bị
node server/cli.js delete-user tenban
```

(Trong Docker: thêm `docker compose exec app` phía trước.)
