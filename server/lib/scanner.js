'use strict';
/**
 * Optional malware scanning with ClamAV. Set MALWARE_SCAN_COMMAND=clamdscan (recommended, uses the clamd daemon) or clamscan.
 * With MALWARE_SCAN_REQUIRED=true, uploads are refused when the scanner is unavailable.
 */
const { execFile } = require('node:child_process');
const path = require('node:path');

const ALLOWED = ['clamdscan', 'clamscan'];

function createScanner(config) {
  const cmd = config.malwareScan.command;
  const name = path.basename(cmd || '').replace(/\.exe$/i, '');
  const enabled = Boolean(cmd) && ALLOWED.includes(name);
  /** Resolves to { status: 'clean' | 'infected' | 'error' | 'not-scanned', detail } */
  function scan(file) {
    if (!enabled) return Promise.resolve({ status: 'not-scanned', detail: cmd ? `Unsupported scanner "${name}"` : 'Scanning not configured' });
    const args = name === 'clamdscan' ? ['--no-summary', '--fdpass', file] : ['--no-summary', file];
    return new Promise(resolve => {
      execFile(cmd, args, { timeout: 120000, windowsHide: true }, (err, stdout) => {
        if (!err) return resolve({ status: 'clean', detail: '' });
        if (err.code === 1) return resolve({ status: 'infected', detail: String(stdout).split('\n')[0].replace(file, '').trim().slice(0, 200) });
        return resolve({ status: 'error', detail: err.code === 'ENOENT' ? `${name} is not installed` : 'Scanner error' });
      });
    });
  }
  /** Throws a 422 error for infected files, or when scanning is required but failed. */
  async function assertClean(file) {
    const r = await scan(file);
    if (r.status === 'infected') { const e = new Error('The file was rejected by the malware scanner.'); e.status = 422; throw e; }
    if (config.malwareScan.required && r.status !== 'clean') { const e = new Error('The file could not be scanned for malware, so it was not accepted. Try again later.'); e.status = 503; throw e; }
    return r.status;
  }
  return { enabled, required: config.malwareScan.required, name: enabled ? name : '', scan, assertClean };
}
module.exports = { createScanner };
