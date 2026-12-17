# Upgrade Version 3 → Version 4 on Windows (keeps all your data)

Version 4 is installed **next to** Version 3. The Version 3 folder is never modified, so you can go back to it at any time.

What must be kept from Version 3:

| Folder / file | Contains |
|---|---|
| `data\` | The SQLite database (admin accounts and passwords, events including Christmas Celebration 2026, clients, settings) and its automatic backups |
| `storage\` | Every uploaded file (the five Christmas photos, client logos, videos, documents) |
| `.env` | Your settings (admin email, port, etc.) |

What happens on the first Version 4 start:
- The database is **backed up automatically** to `data\backups\fmj-<time>-before-006_v4_security_content.sqlite` before migration 006 runs.
- Migration 006 only **adds** tables and columns. Nothing is dropped or reset.
- Your admin password is **not changed**. `ADMIN_PASSWORD` in `.env` is ignored when the account already exists.
- At your first sign-in the old password hash is upgraded to the stronger V4 format automatically.
- If your current password is weak (fewer than 12 characters, a common password, or it contains your email name), V4 asks you to choose a new one before you can use the admin panel. This is intended.
- V3 content is copied into the new content manager (services, fleet, statistics, menu, homepage sections). Your Events menu label, the homepage events setting and the Christmas 2026 event with its 5 photos are kept as they are.
- Migration 007 replaces the clients section text with the generic "We have great clients" section and removes the seven named clients seeded by V3 (clients you added yourself are kept). It also changes the owner name to "Pro Cooray" everywhere in saved text and removes the owner photo from the company information.

Open **Command Prompt** (Start → type `cmd` → Enter) and run each block in order.

## 1. Stop Version 3
In the window where the site is running, press **Ctrl + C**, type **Y**, press Enter, and close that window.

## 2. Set the folder paths
Change these lines if your folders are elsewhere. `OLD` is the Version 3 folder (the one that contains `package.json` and `data`).
```cmd
set "OLD=C:\FMJ\fmj-transport-v3"
set "NEW=C:\FMJ\fmj-transport-v4"
set "ZIP=%USERPROFILE%\Downloads\FMJ-TRANSPORT-FULLSTACK-V4-FINAL.zip"
set "BK=C:\FMJ\backup-before-v4"
```
Check them (each line must list a file or folder, not "File Not Found"):
```cmd
dir "%OLD%\package.json" "%OLD%\data" "%ZIP%"
```
`NEW` must not exist yet. If `dir "%NEW%"` lists files, pick another name for `NEW`.

## 3. Back up Version 3
```cmd
mkdir "%BK%"
xcopy "%OLD%\data" "%BK%\data\" /E /I /H /Y
xcopy "%OLD%\storage" "%BK%\storage\" /E /I /H /Y
copy /Y "%OLD%\.env" "%BK%\.env"
```

## 4. Unzip Version 4
The ZIP contains one folder named `fmj-transport-v4`. Unzip it into the parent of `NEW`:
```cmd
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%ZIP%' -DestinationPath (Split-Path '%NEW%')"
dir "%NEW%\package.json"
```

## 5. Copy your data, media and settings
```cmd
xcopy "%OLD%\data" "%NEW%\data\" /E /I /H /Y
xcopy "%OLD%\storage" "%NEW%\storage\" /E /I /H /Y
copy /Y "%OLD%\.env" "%NEW%\.env"
```
If your `.env` sets `DATA_DIR` or `STORAGE_DIR` to an absolute path (for example `D:\fmj-data`), Version 4 uses that same location, so
it upgrades that database in place (after taking its automatic backup). The copies above are then just extra copies.

Your V3 `.env` (with `NODE_ENV=production`, `COOKIE_SECURE=true` and `SITE_URL=http://localhost:3000`) works as it is on this computer.
Sign-in over http://localhost was checked with these exact settings in Chrome. Because `NODE_ENV=production`, the site serves the
minified files from `dist\`, so `npm run build` in step 6 is required.

Optional: look at `%NEW%\.env.example` for the new optional settings (email for password resets, session length, malware scanner).
You do not need to add any of them to run locally.

## 6. Install, test, build and start
```cmd
cd /d "%NEW%"
node --version
npm ci
npm test
npm run build
npm start
```
- `node --version` must print **v22.13.0 or newer**.
- `npm test` uses temporary folders and never touches your database or media. Expect `# pass 54` and `# fail 0`.
- `npm start` should print that the site is listening on port 3000 and, the first time, that the database was backed up before migration.

## 7. Check
1. Open http://localhost:3000. The French homepage opens, with the cookie banner at the bottom (Tout accepter / Tout refuser / Personnaliser mes préférences).
2. Open http://localhost:3000/admin and sign in with your **existing** email and password.
   - If V4 asks for a new password, choose one with at least 12 characters (a long phrase works well).
   - You can turn on two-step verification in **My account** (recommended for every administrator).
3. In the admin, open **Events**: Christmas Celebration 2026 is there with its 5 photos. Open **Clients**: the section shows the heading "We have great clients" and five points, with no client names.
4. Open **Readiness** in the admin: it lists what is ready and what still needs a decision before going live.

## Going back to Version 3
Stop Version 4 (Ctrl + C), then:
```cmd
cd /d "%OLD%"
npm start
```
Version 3 still has its own untouched `data` and `storage` folders. Changes made in Version 4 are not in Version 3.
(If `DATA_DIR` pointed to a shared absolute folder, restore that folder from `%BK%\data` first, because V4 upgraded it.)

## If something goes wrong
- **`npm ci` fails**: check `node --version` and your internet connection, then run it again.
- **Port 3000 already in use**: Version 3 is still running somewhere. Close that window, or set `PORT=3001` in `%NEW%\.env`.
- **Cannot sign in**: run `npm run reset-password -- your@email` in `%NEW%` (it asks for a new password and unlocks the account).
- **Anything else**: your untouched copies are in `%OLD%` and `%BK%`.
