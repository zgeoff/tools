// A run as GitHub lists it: a push run of the Main workflow on main that passed.
export function buildMockWorkflowRun(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    id: 1,
    created_at: '2026-01-01T00:00:00Z',
    name: 'Main',
    event: 'push',
    head_branch: 'main',
    conclusion: 'success',
    head_sha: 'a'.repeat(40),
    head_repository: { full_name: 'example/tools' },
    ...overrides,
  };
}
