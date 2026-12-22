export const fileMode = '100644';
export const symlinkMode = '120000';
export const folderMode = '040000';
export const submoduleMode = '160000';

// The author, committer and date of the kit's createGitRepo, so the same files give the same shas.
export const defaultIdentity = {
  name: 'Test',
  email: 'test@example.com',
  date: '2026-01-01T00:00:00Z',
} as const;
