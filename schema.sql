CREATE TABLE IF NOT EXISTS clips (
  set_name TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL, file TEXT NOT NULL,
  line TEXT NOT NULL, words TEXT NOT NULL, voice TEXT NOT NULL,
  meaning TEXT NOT NULL CHECK (meaning IN ('a','b')),
  emotion_a TEXT NOT NULL, emotion_b TEXT NOT NULL, label_a TEXT NOT NULL, label_b TEXT NOT NULL,
  lean REAL, -- share of text-only readers who picked meaning a
  PRIMARY KEY (set_name, id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, set_name TEXT NOT NULL, link TEXT NOT NULL, slot INTEGER NOT NULL,
  device TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS answers (
  session TEXT NOT NULL, pos INTEGER NOT NULL, clip TEXT NOT NULL,
  choice TEXT NOT NULL CHECK (choice IN ('a','b','x')), at INTEGER NOT NULL,
  PRIMARY KEY (session, pos)
);
CREATE TABLE IF NOT EXISTS steps (
  session TEXT NOT NULL, step TEXT NOT NULL, pos INTEGER NOT NULL, ms INTEGER, at INTEGER NOT NULL
);
-- Personal links. No names here: the list of who got which code stays private.
CREATE TABLE IF NOT EXISTS people (code TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('listener','test')));
CREATE TABLE IF NOT EXISTS runs (session TEXT PRIMARY KEY, code TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS runs_by_code ON runs (code);
-- What happened while the clips were made: dropped lines, takes, nearly identical pairs. Shown after closing.
CREATE TABLE IF NOT EXISTS facts (set_name TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS steps_by_session ON steps (session);
