-- Platform-wide page view counter (single row, incremented on each
-- front-page load).
CREATE TABLE IF NOT EXISTS page_views (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  count INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO page_views (id, count) VALUES (1, 0);
