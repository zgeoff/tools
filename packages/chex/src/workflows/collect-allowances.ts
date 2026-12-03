import { LineCounter, Parser } from 'yaml';
import { ruleNames } from './rules/types.ts';
import type { Allowances } from './types.ts';

const commentPattern = /^#\s*chex-allow\b(?<rest>.*)$/u;
const entryPattern = /^\s+(?<name>[\w-]+)\s*:\s*(?:\S.*)$/u;
const nameOnlyPattern = /^\s+(?<name>[\w-]+)\s*:?\s*$/u;

// A comment covers the key on its own line, or the line below when the comment stands alone. Only
// a YAML comment counts: the same text inside a value, a quoted key or a block scalar is data.
export function collectAllowances(lines: readonly string[]): Allowances {
  const covered = new Set<string>();

  const faults: { line: number; message: string }[] = [];

  for (const comment of collectComments(lines)) {
    const line = comment.line;
    const rest = commentPattern.exec(comment.source)?.groups?.['rest'];

    if (rest === undefined) {
      continue;
    }

    const entry = entryPattern.exec(rest);
    const name = (entry ?? nameOnlyPattern.exec(rest))?.groups?.['name'];

    if (name === undefined) {
      faults.push({
        line,
        message: `chex-allow: the comment names no rule; write # chex-allow <rule>: <reason>`,
      });
    } else if (!ruleNames.some((rule) => rule === name)) {
      faults.push({
        line,
        message: `chex-allow: "${name}" is not a rule; use one of ${ruleNames.join(', ')}`,
      });
    } else if (entry === null) {
      faults.push({
        line,
        message: `chex-allow: the comment for ${name} gives no reason; write # chex-allow ${name}: <reason>`,
      });
    } else {
      covered.add(`${name}:${comment.isAlone ? line + 1 : line}`);
    }
  }

  return { covered, faults };
}

interface YAMLComment {
  readonly line: number;
  readonly source: string;

  // Whether nothing but spaces comes before the comment on its line.
  readonly isAlone: boolean;
}

function collectComments(lines: readonly string[]): YAMLComment[] {
  const comments: YAMLComment[] = [];

  const lineCounter = new LineCounter();

  const text = lines.join('\n');

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const member of node) {
        visit(member);
      }

      return;
    }

    if (typeof node !== 'object' || node === null) {
      return;
    }

    const type: unknown = Reflect.get(node, 'type');
    const offset: unknown = Reflect.get(node, 'offset');
    const source: unknown = Reflect.get(node, 'source');

    if (type === 'comment' && typeof offset === 'number' && typeof source === 'string') {
      const position = lineCounter.linePos(offset);
      const before = (lines[position.line - 1] ?? '').slice(0, position.col - 1);

      comments.push({ line: position.line, source, isAlone: before.trim() === '' });
    }

    for (const member of Object.values(node)) {
      visit(member);
    }
  };

  for (const token of new Parser((offset) => {
    lineCounter.addNewLine(offset);
  }).parse(text)) {
    visit(token);
  }

  return comments;
}
