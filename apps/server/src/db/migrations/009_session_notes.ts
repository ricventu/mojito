// Session notes: links, docs, images and text kept beside a session (by session id).
export default `
CREATE TABLE session_notes (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX session_notes_session ON session_notes(session_id);
`;
