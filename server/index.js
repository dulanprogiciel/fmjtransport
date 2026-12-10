'use strict';
const { loadEnvFile } = require('./config');
loadEnvFile();
const { createApp } = require('./app');

const app = createApp();
const { config } = app.locals.ctx;
if (config.isProd && !config.cookieSecure) console.warn('[fmj] Warning: COOKIE_SECURE is false in production.');
const server = app.listen(config.port, () => {
  console.log(`[fmj] FMJ Transport running at http://localhost:${config.port}  (admin: /admin)`);
  console.log(`[fmj] Media storage: ${config.publicMediaDir}`);
});
const stop = () => server.close(() => { app.locals.close(); process.exit(0); });
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
