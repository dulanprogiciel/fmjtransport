'use strict';
// Usage: npm run reset-password -- email@example.com
// For a locked-out administrator with access to the server. Sets a new password typed in the terminal (never echoed to logs),
// unlocks the account, ends its sessions and records the change in the activity log. Two-step verification is kept unless --reset-2fa is given.
require('../server/config').loadEnvFile();
const readline = require('node:readline');
const { getConfig } = require('../server/config');
const { openDatabase } = require('../server/db');
const { hashPassword } = require('../server/lib/auth');
const { passwordProblems } = require('../server/lib/security');

const args = process.argv.slice(2);
const email = String(args.find(a => !a.startsWith('--')) || '').trim().toLowerCase();
const reset2fa = args.includes('--reset-2fa');
if (!email) { console.error('Usage: npm run reset-password -- email@example.com [--reset-2fa]'); process.exit(1); }
const ask = q => new Promise(res => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); res(a); }); });
(async () => {
  const db = openDatabase(getConfig().dbFile);
  const u = db.prepare('SELECT id, name FROM users WHERE email = ?').get(email);
  if (!u) { console.error(`No account for ${email}.`); db.close(); process.exit(1); }
  const password = process.env.NEW_PASSWORD || await ask('New password (at least 12 characters): ');
  const problems = passwordProblems(password, { email, name: u.name });
  if (problems.length) { console.error(problems.join('\n')); db.close(); process.exit(1); }
  db.prepare(`UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL, active = 1
    ${reset2fa ? ', totp_enabled = 0, totp_secret = NULL, totp_last_step = NULL' : ''} WHERE id = ?`).run(hashPassword(password), new Date().toISOString(), u.id);
  if (reset2fa) db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(u.id);
  const ended = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id).changes;
  db.prepare("INSERT INTO audit_log (user_email, action, entity, entity_id, details_json) VALUES ('cli', 'users.password_reset_cli', 'user', ?, ?)").run(String(u.id), JSON.stringify({ email, reset2fa, sessionsEnded: ended }));
  db.close();
  console.log(`Password updated for ${email}. ${ended} session(s) ended.${reset2fa ? ' Two-step verification was turned off.' : ''}`);
})();
