-- Videos: one row per video, moving through the stages.
CREATE TABLE videos (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'idea',
  format        TEXT,
  shoot_date    TEXT,
  delivery_date TEXT,
  publish_date  TEXT,
  raw_link      TEXT,
  final_link    TEXT,
  hook          TEXT NOT NULL DEFAULT '',
  shot_list     TEXT NOT NULL DEFAULT '',
  caption       TEXT NOT NULL DEFAULT '',
  editor_notes  TEXT NOT NULL DEFAULT '',
  created_by    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  posted_at     TEXT
);

CREATE INDEX videos_status ON videos(status);

-- Comments / feedback on a video.
CREATE TABLE comments (
  id         TEXT PRIMARY KEY,
  video_id   TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  role       TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX comments_video ON comments(video_id, created_at);
