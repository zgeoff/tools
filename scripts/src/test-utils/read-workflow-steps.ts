import { findField } from '../release/find-field.ts';

export interface WorkflowStep {
  // The key of the job that holds the step.
  readonly job: string;

  // null for a step with no name
  readonly name: string | null;

  // null for a step that runs an action
  readonly run: string | null;

  readonly envNames: readonly string[];
}

// Returns every step of every job, in file order, with YAML anchors resolved.
export function readWorkflowSteps(text: string): WorkflowStep[] {
  const jobs = findField(Bun.YAML.parse(text), 'jobs');

  if (typeof jobs !== 'object' || jobs === null) {
    return [];
  }

  return Object.entries(jobs).flatMap(([job, fields]: [string, unknown]) => {
    const steps = findField(fields, 'steps');

    return Array.isArray(steps) ? steps.map((step: unknown) => readStep(job, step)) : [];
  });
}

function readStep(job: string, step: unknown): WorkflowStep {
  const name = findField(step, 'name');
  const run = findField(step, 'run');
  const env = findField(step, 'env');

  return {
    job,
    name: typeof name === 'string' ? name : null,
    run: typeof run === 'string' ? run : null,
    envNames: typeof env === 'object' && env !== null ? Object.keys(env) : [],
  };
}
