# Upgrade Version 2 → Version 3 on Windows (keeps all your data)

Your data lives in three places inside the Version 2 folder. These are what must be kept:

| Folder / file | Contains |
|---|---|
| `data\` | The SQLite database: admin accounts and passwords, events (including the published Christmas Celebration 2026), seasonal settings, navigation |
| `storage\` | Every uploaded file: the five Christmas photos, other photos, videos, documents |
| `.env` | Your settings (admin email, port, etc.) |

The steps below **never modify the Version 2 folder**. Version 3 is unzipped into a new folder, and copies of `data`, `storage` and `.env`
are placed in it. If anything goes wrong you can start Version 2 again exactly as it was.

Open **Command Prompt** (Start → type `cmd` → Enter) and run the blocks below one at a time.

## 1. Stop the running website
In the window where the site is running, press **Ctrl + C**, then type **Y** and press Enter. Close that window.

## 2. Set the folder paths
Change the first two lines if your folders are elsewhere. `OLD` is your current Version 2 folder (the one that contains `package.json`
and the `data` folder). `NEW` is where Version 3 will go. `ZIP` is where you downloaded the Version 3 ZIP.
```cmd
set "OLD=C:\FMJ\fmj-transport"
set "NEW=C:\FMJ\fmj-transport-v3"
set "ZIP=%USERPROFILE%\Downloads\FMJ-TRANSPORT-FULLSTACK-V3.zip"
set "BK=C:\FMJ\backup-before-v3"
```
Check that the paths are right (each line should print the file or folder, not "File Not Found"):
```cmd
dir "%OLD%\package.json" "%OLD%\data" "%ZIP%"
```

## 3. Make a full backup of Version 2
```cmd
mkdir "%BK%"
xcopy "%OLD%\data" "%BK%\data\" /E /I /H /Y
xcopy "%OLD%\storage" "%BK%\storage\" /E /I /H /Y
copy /Y "%OLD%\.env" "%BK%\.env"
```

## 4. Unzip Version 3 into its own folder
The ZIP contains a folder named `fmj-transport-v3`, so unzip it into the parent folder of `NEW`:
```cmd
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%ZIP%' -DestinationPath (Split-Path '%NEW%') -Force"
dir "%NEW%\package.json"
```

## 5. Copy your data, media and settings into Version 3
```cmd
xcopy "%OLD%\data" "%NEW%\data\" /E /I /H /Y
xcopy "%OLD%\storage" "%NEW%\storage\" /E /I /H /Y
copy /Y "%OLD%\.env" "%NEW%\.env"
```
If your `.env` sets `DATA_DIR` or `STORAGE_DIR` to an absolute path (for example `D:\fmj-data`), Version 3 will use that same location
and step 5's folder copies are simply extra copies.

Remove the old Cloudinary lines from `.env` (Version 3 ignores them, this just tidies the file):
```cmd
findstr /V /B /C:"CLOUDINARY_" "%NEW%\.env" > "%NEW%\.env.tmp" && move /Y "%NEW%\.env.tmp" "%NEW%\.env"
```

## 6. Install, test, build and start Version 3
```cmd
cd /d "%NEW%"
npm ci
npm test
npm run build
npm start
```
`npm test` uses temporary folders and never touches your database or media.

On the first start you should see lines like:
```
[fmj] Database backed up to ...\data\backups\fmj-...-before-004_local_media_only.sqlite before applying 2 migration(s).
[fmj] Media table now uses local storage only (removed 5 unused columns; all N media records kept).
[fmj] Added 7 Trusted Clients.
[fmj] FMJ Transport running at http://localhost:3000  (admin: /admin)
```

## 7. Check
- http://localhost:3000 — the Trusted Clients section appears after About us; the footer shows "A website by Dulan Progiciel".
- http://localhost:3000/en/events — the Christmas Celebration 2026 event and its five photos.
- http://localhost:3000/admin — sign in with your **existing** email and password (they are not changed by the upgrade).
  Dashboard → Media storage should say "all present on disk".

## If you need to go back to Version 2
Stop Version 3 (Ctrl + C), then:
```cmd
cd /d "%OLD%"
npm start
```
The Version 2 folder was never changed. The backup in `%BK%` is an extra safety copy; to restore it into Version 2:
```cmd
xcopy "%BK%\data" "%OLD%\data\" /E /I /H /Y
xcopy "%BK%\storage" "%OLD%\storage\" /E /I /H /Y
```

## Notes
- Keep the Version 2 folder and the backup until you are happy with Version 3.
- Do not copy `node_modules` between versions; `npm ci` installs the correct packages.
- From now on, `npm run backup` (run inside the Version 3 folder) makes a dated copy of the database and all media in `backups\`.
