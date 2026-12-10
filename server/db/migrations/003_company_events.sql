-- Company events
CREATE TABLE event_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE company_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER REFERENCES event_categories(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  event_year INTEGER,
  event_date TEXT,                      -- YYYY-MM-DD, optional, editable
  location TEXT,                        -- optional, editable
  cover_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  photo_permission_confirmed INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_events_status ON company_events(status, featured);

CREATE TABLE event_translations (
  event_id INTEGER NOT NULL REFERENCES company_events(id) ON DELETE CASCADE,
  locale TEXT NOT NULL CHECK (locale IN ('en', 'fr')),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (event_id, locale),
  UNIQUE (locale, slug)
);

-- Links events to media. Deleting an event removes these links only, never the media files.
CREATE TABLE event_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES company_events(id) ON DELETE CASCADE,
  media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'document')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (event_id, media_id)
);
CREATE INDEX idx_event_media_event ON event_media(event_id, kind, sort_order);
