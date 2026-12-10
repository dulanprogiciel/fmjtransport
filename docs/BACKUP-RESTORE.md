# Backups and restore (Version 4)

## What a backup contains
A single `.tar.gz` file with:
- `database/fmj.sqlite`: a consistent snapshot of the database (taken safely while the site runs)
- `storage/public/...`: every website image, video and document
- `storage/private/...`: résumés and other private documents
- `data/secret.key`: the encryption key for 2FA secrets (only when `APP_ENCRYPTION_KEY` is not set in the environment)
- `manifest.json`: version, date and a SHA-256 checksum for every file

**A backup contains personal information and secrets.** Store it like a password: never in GitHub, never in a public folder,
never sent by unencrypted email.

## Automatic backups
- Before every database migration (for example the V3→V4 upgrade), a database snapshot is written to `data/backups/`.
- Scheduled backups: daily at 3:00 (Montreal time) by default; keeps the last 7. Change it in Admin → Backups → Settings
  (daily or weekly, hour, how many to keep, 1 to 90).
- Folder: `BACKUP_DIR` if set, otherwise `data/backups/`.

**Backups on the same disk do not protect against losing the server.** Copy the backup folder to another place every day
(the host's backup service, an encrypted cloud drive, or an external drive).

## Manual backup
- Admin → Backups → **Create backup** (admins, permission "backups"). Each backup can be **verified** (checksums and database
  integrity checked on an isolated copy) and **downloaded** (asks for your password again).
- Command line (site can keep running):
  ```cmd
  npm run backup
  ```
  It creates the archive and verifies it.

## Restore
Restoring replaces the current database and files with the backup's. The current data is **moved** to `data/pre-restore-<time>/`,
never deleted, so a restore can be undone.

### From the admin panel
Admin → Backups → choose a backup → **Restore** → type `RESTORE` and your password. The backup is verified, staged, and applied
**the next time the site starts**. Restart the site (Ctrl + C, then `npm start`).

### From the command line (site stopped)
```cmd
cd /d C:\FMJ\fmj-transport-v4
npm run restore -- "C:\path\to\fmj-backup-2026-12-10T08-00-00-automatic.tar.gz"
npm start
```
The command refuses a backup whose checksums do not match or whose database fails the integrity check.

### Undo a restore
Stop the site, then put the files from `data/pre-restore-<time>/` back (`fmj.sqlite` into `data/`, `storage-public` and `storage-private` back to `storage/public` and `storage/private`), and start. An extra full backup named `...-pre-restore.tar.gz` is also created just before every admin restore.

## Moving to a new server
Stop the old site, create a backup (or copy the `data` and `storage` folders), copy it to the new server, run `npm run restore`
there (or copy the folders to `DATA_DIR` / `STORAGE_DIR`), set the same `APP_ENCRYPTION_KEY` if one was used, start.

## Test it
Restore a backup on a second computer every few months to make sure backups work. A backup that has never been restored is not proven.
