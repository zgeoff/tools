import { isSQLQueryBinding } from './is-sql-query-binding.ts';
import type { SQLQueryBinding } from './is-sql-query-binding.ts';

export function toBindings(parameters: readonly unknown[]): SQLQueryBinding[] {
  return parameters.map((parameter) => {
    if (!isSQLQueryBinding(parameter)) {
      const kind = Object.prototype.toString.call(parameter).slice('[object '.length, -1);

      throw new TypeError(`bun:sqlite cannot bind a parameter of type ${kind}`);
    }

    return parameter;
  });
}
