-- V4: account security, audit log, revisions, CMS content, SEO redirects, submissions, consent records, backups.
-- Non-destructive: only adds columns and tables. Existing rows (users, passwords, media, events, clients) are untouched.

-- ---------- Accounts ----------
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN locked_until TEXT;
ALTER TABLE users ADD COLUMN last_login_at TEXT;
ALTER TABLE users ADD COLUMN last_login_ip TEXT;
ALTER TABLE users ADD COLUMN password_changed_at TEXT;
ALTER TABLE users ADD COLUMN totp_secret TEXT;            -- AES-256-GCM encrypted, never plain text
ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
ALTER TABLE users ADD COLUMN created_by INTEGER;

ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
ALTER TABLE sessions ADD COLUMN reauth_at TEXT;
ALTER TABLE sessions ADD COLUMN ip TEXT;
ALTER TABLE sessions ADD COLUMN user_agent TEXT;

CREATE TABLE login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL DEFAULT '',
  success INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  ip TEXT,
  user_agent TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_login_events_user ON login_events(user_id, at);
CREATE INDEX idx_login_events_at ON login_events(at);

CREATE TABLE password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,     -- SHA-256 of the token; the token itself is never stored
  purpose TEXT NOT NULL DEFAULT 'reset' CHECK (purpose IN ('reset', 'setup')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE recovery_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX idx_recovery_user ON recovery_codes(user_id);

-- ---------- Audit log (append-only) ----------
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id INTEGER,
  user_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  ip TEXT
);
CREATE INDEX idx_audit_at ON audit_log(at);
CREATE INDEX idx_audit_action ON audit_log(action);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

-- ---------- Content revisions (rollback) ----------
CREATE TABLE revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,                -- e.g. content:services, settings:home
  entity_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  status TEXT,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_revisions_entity ON revisions(entity, entity_id, id);

-- ---------- CMS content (services, fleet, jobs, FAQs, pages, legal documents, navigation, statistics) ----------
CREATE TABLE content_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL,
  system_key TEXT,                     -- fixed items (legal pages, seeded items); system pages cannot be deleted
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'hidden', 'archived')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  parent_id INTEGER REFERENCES content_items(id) ON DELETE SET NULL,
  slug_en TEXT,
  slug_fr TEXT,
  data_json TEXT NOT NULL DEFAULT '{}',
  published_at TEXT,
  deleted_at TEXT,                     -- soft delete (recoverable from the trash)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_content_list ON content_items(collection, deleted_at, status, sort_order);
CREATE UNIQUE INDEX idx_content_system ON content_items(collection, system_key) WHERE system_key IS NOT NULL;
CREATE UNIQUE INDEX idx_content_slug_en ON content_items(collection, slug_en) WHERE slug_en IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX idx_content_slug_fr ON content_items(collection, slug_fr) WHERE slug_fr IS NOT NULL AND deleted_at IS NULL;

-- Which content uses which media file (prevents deleting media used by published content).
CREATE TABLE media_refs (
  owner TEXT NOT NULL,                 -- 'content:<id>' or 'settings:<key>'
  media_id INTEGER NOT NULL,
  PRIMARY KEY (owner, media_id)
);
CREATE INDEX idx_media_refs_media ON media_refs(media_id);

-- ---------- Media library additions ----------
ALTER TABLE media ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN folder TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN variants_json TEXT;
ALTER TABLE media ADD COLUMN poster_media_id INTEGER;
ALTER TABLE media ADD COLUMN scan_status TEXT NOT NULL DEFAULT 'not-scanned';
CREATE INDEX idx_media_folder ON media(folder, archived);

-- ---------- SEO redirects ----------
CREATE TABLE redirects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_path TEXT NOT NULL UNIQUE,
  to_path TEXT NOT NULL,
  code INTEGER NOT NULL DEFAULT 301 CHECK (code IN (301, 302, 308)),
  auto INTEGER NOT NULL DEFAULT 0,     -- created automatically when a slug changes
  hits INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Website submissions (quote requests, career applications) ----------
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('quote', 'contact', 'career')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in-progress', 'done', 'archived')),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'fr',
  job_id INTEGER,
  data_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  privacy_version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);
CREATE INDEX idx_submissions_type ON submissions(type, status, created_at);
CREATE INDEX idx_submissions_email ON submissions(email);

CREATE TABLE submission_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  stored_path TEXT NOT NULL,           -- relative to STORAGE_DIR/private, random name
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  scan_status TEXT NOT NULL DEFAULT 'not-scanned',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Deletion history without the deleted personal information itself.
CREATE TABLE deletion_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'manual' CHECK (method IN ('manual', 'retention', 'request')),
  user_id INTEGER,
  user_email TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------- Cookie consent records (no IP address, no name, random ID only) ----------
CREATE TABLE consent_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consent_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('accept-all', 'reject-all', 'custom', 'withdraw')),
  categories_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_consent_created ON consent_records(created_at);

-- ---------- Backups ----------
CREATE TABLE backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual', 'automatic', 'pre-restore', 'pre-upgrade')),
  bytes INTEGER NOT NULL DEFAULT 0,
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ok',
  details_json TEXT NOT NULL DEFAULT '{}',
  verified_at TEXT,
  verify_result TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
