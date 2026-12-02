// Command schedules: a command run in a project at a set time. `last_fired` is the minute
// key a tick last claimed (never exposed): the atomic guard that makes a minute fire once.
export default `
CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  command_id TEXT NOT NULL,
  time TEXT NOT NULL,
  days TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  last_run TEXT,
  last_fired TEXT
);
`;
