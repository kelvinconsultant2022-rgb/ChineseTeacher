import { defineConfig } from 'vite';

// BASE_PATH được CI đặt thành /<tên-repo>/ khi deploy lên GitHub Pages.
export default defineConfig({
  base: process.env.BASE_PATH || './',
  server: {
    // Proxy khi chạy `npm run dev` để tránh lỗi CORS khi gọi Qwen từ trình duyệt.
    // Trong Cài đặt chọn Base URL "Proxy dev (quốc tế)" hoặc "Proxy dev (Trung Quốc)".
    proxy: {
      '/qwen-intl': {
        target: 'https://dashscope-intl.aliyuncs.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/qwen-intl/, ''),
      },
      '/qwen-cn': {
        target: 'https://dashscope.aliyuncs.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/qwen-cn/, ''),
      },
    },
  },
});
