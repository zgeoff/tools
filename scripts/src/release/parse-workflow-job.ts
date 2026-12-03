import { findField } from './find-field.ts';

export interface WorkflowJobFields {
  // null for a job with no environment
  readonly environment: string | null;

  // The action each step uses, in step order; null for a step that runs a script.
  readonly stepActions: readonly (string | null)[];
}

export type WorkflowJobResult =
  | { readonly kind: 'parsed'; readonly job: WorkflowJobFields }
  | { readonly kind: 'missing'; readonly message: string };

export function parseWorkflowJob(text: string, job: string): WorkflowJobResult {
  const workflow: unknown = Bun.YAML.parse(text);
  const found = findField(findField(workflow, 'jobs'), job);
  const steps = findField(found, 'steps');

  if (!Array.isArray(steps)) {
    return { kind: 'missing', message: `the ${job} job has no steps` };
  }

  const list: unknown[] = steps;
  const environment = findField(found, 'environment');

  return {
    kind: 'parsed',
    job: {
      environment: typeof environment === 'string' ? environment : null,
      stepActions: list.map((step) => {
        const uses = findField(step, 'uses');

        return typeof uses === 'string' ? uses : null;
      }),
    },
  };
}
