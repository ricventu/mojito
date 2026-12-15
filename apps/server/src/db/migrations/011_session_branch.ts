// The branch of the last worktree a session worked in, from its hooks: what its Git link opens on.
export default `
ALTER TABLE sessions ADD COLUMN branch TEXT;
`;
