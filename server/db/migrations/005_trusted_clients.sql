-- Trusted Clients (homepage section). Section settings live in site_settings under 'trustedClients'.
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  seed_key TEXT UNIQUE,                 -- set for the supplied initial clients so seeding never duplicates them
  website_url TEXT,
  link_enabled INTEGER NOT NULL DEFAULT 0,
  logo_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  alt_en TEXT NOT NULL DEFAULT '',
  alt_fr TEXT NOT NULL DEFAULT '',
  logo_scale REAL NOT NULL DEFAULT 1,   -- display size multiplier, 0.5 to 1.6
  visible INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_clients_order ON clients(archived, visible, sort_order);
