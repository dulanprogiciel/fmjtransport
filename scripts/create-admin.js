'use strict';
// Usage: npm run create-admin -- email@example.com "Full Name" [admin|editor|viewer]
// Creates a NEW user. The password is typed in the terminal (or read from ADMIN_PASSWORD) and stored only as a scrypt hash.
// An existing account is never changed by this command: to reset a password use `npm run reset-password -- email`.
require('../server/config').loadEnvFile();
const readline = require('node:readline');
const { getConfig } = require('../server/config');
const { openDatabase } = require('../server/db');
const { hashPassword } = require('../server/lib/auth');
const { passwordProblems } = require('../server/lib/security');

const [rawEmail, name = '', role = 'admin'] = process.argv.slice(2);
const email = String(rawEmail || '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['admin', 'editor', 'viewer'].includes(role)) {
  console.error('Usage: npm run create-admin -- email@example.com "Full Name" [admin|editor|viewer]');
  process.exit(1);
}
const ask = q => new Promise(res => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); res(a); }); });
(async () => {
  const db = openDatabase(getConfig().dbFile);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    console.error(`An account already exists for ${email}. Nothing was changed. Use: npm run reset-password -- ${email}`);
    db.close(); process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD || await ask('Password (at least 12 characters, a passphrase is best): ');
  const problems = passwordProblems(password, { email, name });
  if (problems.length) { console.error(problems.join('\n')); db.close(); process.exit(1); }
  db.prepare("INSERT INTO users (email, name, password_hash, role, password_changed_at) VALUES (?, ?, ?, ?, ?)").run(email, name, hashPassword(password), role, new Date().toISOString());
  db.prepare("INSERT INTO audit_log (user_email, action, entity, entity_id, details_json) VALUES ('cli', 'users.create', 'user', ?, ?)").run(email, JSON.stringify({ role, via: 'npm run create-admin' }));
  db.close();
  console.log(`User ${email} created with role ${role}.`);
})();
