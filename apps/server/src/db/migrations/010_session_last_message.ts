// The end of claude's closing message, from the Stop hook: what Home says about a session.
export default `
ALTER TABLE sessions ADD COLUMN last_message TEXT;
`;
