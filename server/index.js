import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = openDb(config.dataDir);
const app = createApp({ config, db });

const server = app.listen(config.port, config.host, () => {
  console.log(`Máy chủ chạy tại http://${config.host}:${config.port} (${config.production ? 'production' : 'dev'})`);
  if (config.allowRegister) console.warn('Cảnh báo: ALLOW_REGISTER=true, ai cũng đăng ký được tài khoản.');
});

function shutdown() {
  app.locals.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
