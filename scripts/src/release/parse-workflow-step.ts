import { findField } from './find-field.ts';

export interface WorkflowStepFields {
  // The step's position in its job, from 0.
  readonly index: number;

  // null for a step with no id
  readonly id: string | null;

  readonly condition: string | null;

  // null for a step that runs a script
  readonly uses: string | null;

  // null for a step that runs an action
  readonly run: string | null;

  // null for a step that leaves continue-on-error unset
  readonly continueOnError: string | null;

  readonly inputs: Readonly<Record<string, string>>;

  readonly env: Readonly<Record<string, string>>;
}

// A step the workflow lacks is a result, because a check reports it as a fault.
export type WorkflowStepResult =
  | { readonly kind: 'parsed'; readonly step: WorkflowStepFields }
  | { readonly kind: 'missing'; readonly message: string };

export function parseWorkflowStep(text: string, job: string, step: string): WorkflowStepResult {
  const workflow: unknown = Bun.YAML.parse(text);
  const steps = findField(findField(findField(workflow, 'jobs'), job), 'steps');

  if (!Array.isArray(steps)) {
    return { kind: 'missing', message: `the ${job} job has no steps` };
  }

  const list: unknown[] = steps;
  const index = list.findIndex((candidate) => findField(candidate, 'name') === step);
  const found: unknown = list[index];

  if (index === -1) {
    return {
      kind: 'missing',
      message: `the ${job} job has no step named ${step}`,
    };
  }

  const id = findField(found, 'id');
  const condition = findField(found, 'if');
  const uses = findField(found, 'uses');
  const run = findField(found, 'run');
  const continueOnError = findField(found, 'continue-on-error');

  return {
    kind: 'parsed',
    step: {
      index,
      id: typeof id === 'string' ? id : null,
      condition: toYamlText(condition),
      uses: typeof uses === 'string' ? uses : null,
      run: typeof run === 'string' ? run : null,
      continueOnError: toYamlText(continueOnError),
      inputs: toTextRecord(findField(found, 'with')),
      env: toTextRecord(findField(found, 'env')),
    },
  };
}

function toYamlText(value: unknown): string | null {
  if (value === undefined) {
    return null;
  }

  return typeof value === 'string' ? value : JSON.stringify(value);
}

function toTextRecord(value: unknown): Record<string, string> {
  const entries = typeof value === 'object' && value !== null ? Object.entries(value) : [];

  return Object.fromEntries(entries.map(([name, field]) => [name, String(field)]));
}
