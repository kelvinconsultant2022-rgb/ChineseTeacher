import { defineConfig } from 'vite';

// Khi chạy `npm run dev` (Vite) cùng `npm run dev:server` (Express, cổng 8787),
// mọi lời gọi /api được chuyển tiếp sang server nên cookie phiên hoạt động như production.
export default defineConfig({
  base: './',
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
  },
});
