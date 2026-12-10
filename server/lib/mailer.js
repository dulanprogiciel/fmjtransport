'use strict';
/** Optional email notifications over SMTP (nodemailer). Disabled unless SMTP_HOST and MAIL_FROM are set. */
const nodemailer = require('nodemailer');

function createMailer(config, { log = () => {} } = {}) {
  const s = config.smtp;
  const configured = () => Boolean(s.host && s.from);
  let transport = null;
  function getTransport() {
    if (!transport) {
      transport = nodemailer.createTransport({
        host: s.host, port: s.port, secure: s.secure, requireTLS: !s.secure,
        auth: s.user ? { user: s.user, pass: s.pass } : undefined,
        disableFileAccess: true, disableUrlAccess: true,
      });
    }
    return transport;
  }
  /** Plain-text messages only. Recipients come from server settings, never from website visitors. */
  async function send({ to, subject, text }) {
    if (!configured()) return { sent: false, reason: 'not-configured' };
    const clean = v => String(v || '').replace(/[\r\n]+/g, ' ').slice(0, 300);
    await getTransport().sendMail({ from: s.from, to: clean(to), subject: clean(subject), text: String(text || '').slice(0, 20000) });
    return { sent: true };
  }
  async function verify() {
    if (!configured()) return { ok: false, message: 'Email is not configured (SMTP_HOST and MAIL_FROM are empty).' };
    try { await getTransport().verify(); return { ok: true, message: `Connected to ${s.host}:${s.port}` }; } catch (e) { log(`SMTP check failed: ${e.message}`); return { ok: false, message: 'Could not connect to the SMTP server. Check the SMTP settings in .env.' }; }
  }
  return { configured, send, verify, info: () => ({ configured: configured(), host: s.host ? s.host.replace(/^(.{3}).*$/, '$1…') : '', from: s.from }) };
}
module.exports = { createMailer };
