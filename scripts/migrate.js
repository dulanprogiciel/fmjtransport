'use strict';
// Applies pending database migrations and seeds missing defaults. Safe to run repeatedly.
require('../server/config').loadEnvFile();
const { createApp } = require('../server/app');
const app = createApp();
console.log(`[fmj] Database ready at ${app.locals.ctx.config.dbFile}`);
app.locals.close();
