# Putting the code on GitHub safely

The repository must contain **code only**. The included `.gitignore` already excludes everything private, but check before the
first push.

## Never commit
- `.env` and any `.env.*` file with real values (only `.env.example` and `.env.production.example` are allowed)
- Administrator passwords, API secrets, SMTP passwords, `APP_ENCRYPTION_KEY`
- `data/` (the SQLite database, `secret.key`, automatic backups), any `*.sqlite` / `*.db` file
- `storage/` (customer quote requests, job applications, résumés, uploaded documents)
- Backup archives (`*.tar.gz`, `*.zip`, `backups/`)
- `node_modules/`, `dist/`, logs

## First push (Windows CMD)
1. Create an empty **private** repository on github.com (no README, no .gitignore).
2. In the project folder:
   ```cmd
   cd /d C:\FMJ\fmj-transport-v4
   git init
   git add .
   git status
   ```
3. Read the `git status` list. It must **not** show `.env`, `data/`, `storage/`, `backups/`, `node_modules/` or any `.sqlite`,
   `.key`, `.tar.gz` file. If it does, stop and run `git rm -r --cached <path>`, then fix `.gitignore`.
4. Commit and push:
   ```cmd
   git commit -m "FMJ Transport website V4"
   git branch -M main
   git remote add origin https://github.com/<account>/<repository>.git
   git push -u origin main
   ```

## Recommended repository settings
- Keep the repository **private**.
- Turn on **Secret scanning** and **Push protection** (Settings → Code security).
- Turn on **Dependabot alerts** to be told about vulnerable packages.
- Protect the `main` branch (require a pull request) if more than one person works on the code.
- Add GitHub accounts with two-step verification only.

## If a secret was committed by mistake
Deleting the file in a new commit is **not enough** (it stays in the history). Immediately change the exposed secret (password,
SMTP password, encryption key), then clean the history or recreate the repository. Changing `APP_ENCRYPTION_KEY` means every
administrator must set up two-step verification again.
