import { z } from 'zod';

const oldStubPath = '.github/workflows/repo-sync.yml';

export const oldSyncStubPath = oldStubPath;
const callPattern = /^zgeoff\/tools\/\.github\/workflows\/repo-sync\.yml@/u;

const workflowSchema = z.object({
  jobs: z.record(z.string(), z.unknown()),
});

const jobSchema = z.object({ uses: z.string() });

// Whether a job of the workflow calls the repo-sync workflow of zgeoff/tools, as the stub the
// central run replaces does. Text that only names the workflow, in a comment or a script, is no
// call, and a text that is not a workflow is no stub.
export function isOldSyncStub(text: string): boolean {
  let parsed: unknown;

  try {
    parsed = Bun.YAML.parse(text);
  } catch {
    return false;
  }

  const workflow = workflowSchema.safeParse(parsed);

  if (!workflow.success) {
    return false;
  }

  return Object.values(workflow.data.jobs).some((job) => {
    const call = jobSchema.safeParse(job);

    return call.success && callPattern.test(call.data.uses);
  });
}
