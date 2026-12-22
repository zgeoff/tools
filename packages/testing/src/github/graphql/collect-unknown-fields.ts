import { resolvers } from './resolvers.ts';
import type { Field, Operation } from './types.ts';

// The fields of the operation that the fake has no answer for.
export function collectUnknownFields(operation: Operation): readonly string[] {
  return operation.fields.flatMap((field) => {
    if (resolvers[operation.type]?.has(field.name) !== true) {
      return [field.name];
    }

    return operation.type === 'query' ? collectUnknownObjects(field) : [];
  });
}

// The objects under repository that the fake answers, each with the objects under it.
const known: Readonly<Record<string, readonly string[]>> = {
  repository: ['pullRequest', 'release'],
  pullRequest: ['reviewThreads'],
};

function collectUnknownObjects(field: Field): readonly string[] {
  const objects = known[field.name];

  // Under the objects with no list, such as a release, every field is a value of that object.
  return objects === undefined
    ? []
    : field.fields
        .filter((inner) => inner.fields.length > 0)
        .flatMap((inner) =>
          objects.includes(inner.name) ? collectUnknownObjects(inner) : [inner.name],
        );
}
