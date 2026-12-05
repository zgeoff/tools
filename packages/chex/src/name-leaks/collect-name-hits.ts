import { isRecord } from '@zgeoff/std';
import type { WordLists } from './types.ts';

type SyntaxNode = Readonly<Record<string, unknown>>;

interface WordSets {
  readonly plainWords: ReadonlySet<string>;
  readonly ignoredIdentifiers: ReadonlySet<string>;
}

// The rule is in the rule text of collect-name-faults, and the tests of this file hold each case.
// oxc-parser keeps comments out of the tree, and regex literals and JSX text are nodes this walk
// never reads, so only identifiers and string and template text count.
export function collectNameHits(
  program: unknown,
  names: readonly string[],
  lists: WordLists,
): string[] {
  const found = new Set<string>();

  const ancestors: SyntaxNode[] = [];

  const sets: WordSets = {
    plainWords: new Set(lists.plainWords.map((word) => toComparable(word))),
    ignoredIdentifiers: new Set(lists.ignoredIdentifiers),
  };

  const visit = (node: SyntaxNode): void => {
    for (const word of collectNodeWords(node, ancestors, sets)) {
      found.add(word);
    }

    ancestors.push(node);

    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) {
          if (isSyntaxNode(item)) {
            visit(item);
          }
        }
      } else if (isSyntaxNode(child)) {
        visit(child);
      }
    }

    ancestors.pop();
  };

  if (isSyntaxNode(program)) {
    visit(program);
  }

  return names.filter((name) => found.has(toComparable(name)));
}

function toComparable(text: string): string {
  return text.toLowerCase().replaceAll(/[_-]/gu, '');
}

const identifierTypes: ReadonlySet<string> = new Set([
  'Identifier',
  'PrivateIdentifier',
  'JSXIdentifier',
]);

function collectNodeWords(
  node: SyntaxNode,
  ancestors: readonly SyntaxNode[],
  lists: WordSets,
): string[] {
  const type = node['type'];

  if (typeof type === 'string' && identifierTypes.has(type)) {
    const name = node['name'];

    return typeof name === 'string' && !isKeyword(node, ancestors.at(-1))
      ? collectIdentifierNames(name, lists)
      : [];
  }

  const text = toLiteralText(node);

  return text === undefined || isPropertyName(node, ancestors) ? [] : [toComparable(text)];
}

// oxc-parser writes the `constructor` of a class constructor and the `import` of `import.meta` as
// identifiers, where the source holds a keyword.
function isKeyword(node: SyntaxNode, parent: SyntaxNode | undefined): boolean {
  if (parent?.['type'] === 'MetaProperty') {
    return parent['meta'] === node;
  }

  return parent?.['kind'] === 'constructor' && parent['key'] === node;
}

function collectIdentifierNames(identifier: string, lists: WordSets): string[] {
  if (lists.ignoredIdentifiers.has(identifier)) {
    return [];
  }

  const leading = collectLeadingNames(identifier);
  const whole = toComparable(identifier);

  return lists.plainWords.has(whole) ? leading : [...leading, whole];
}

// The names that a compound identifier holds: each run of its leading words. A one-word
// identifier holds none.
function collectLeadingNames(identifier: string): string[] {
  const words = splitWords(identifier);
  const names: string[] = [];

  for (let count = 1; count < words.length; count += 1) {
    names.push(toComparable(words.slice(0, count).join('')));
  }

  return names;
}

function splitWords(identifier: string): string[] {
  return identifier
    .replaceAll(/(?<before>[a-z0-9])(?<after>[A-Z])/gu, '$<before> $<after>')
    .replaceAll(/(?<before>[A-Z]+)(?<after>[A-Z][a-z])/gu, '$<before> $<after>')
    .split(/[\s_$]+/u)
    .filter((word) => word !== '');
}

// A regex, number or bigint literal holds no string value, and a template's text is its cooked
// value, or its raw text when a tagged template holds an escape that cooks to nothing.
function toLiteralText(node: SyntaxNode): string | undefined {
  if (node['type'] === 'Literal') {
    const value = node['value'];

    return typeof value === 'string' ? value : undefined;
  }

  if (node['type'] === 'TemplateElement') {
    const value = node['value'];

    if (!isRecord(value)) {
      return undefined;
    }

    const cooked = value['cooked'];
    const raw = value['raw'];

    if (typeof cooked === 'string') {
      return cooked;
    }

    return typeof raw === 'string' ? raw : undefined;
  }

  return undefined;
}

// A string that names a property, as the operand of `in` or the key of an indexed access, holds a
// word of the data it describes and never a name. A template counts as such a string only when it
// has no substitution.
function isPropertyName(node: SyntaxNode, ancestors: readonly SyntaxNode[]): boolean {
  const depth = node['type'] === 'TemplateElement' ? 1 : 0;
  const template = depth === 1 ? ancestors.at(-1) : undefined;

  if (template !== undefined && !isPlainTemplate(template)) {
    return false;
  }

  const target = template ?? node;
  const parent = ancestors.at(-1 - depth);
  const grandparent = ancestors.at(-2 - depth);

  if (parent === undefined) {
    return false;
  }

  if (parent['type'] === 'BinaryExpression') {
    return parent['operator'] === 'in' && parent['left'] === target;
  }

  if (parent['type'] === 'MemberExpression') {
    return parent['computed'] === true && parent['property'] === target;
  }

  return (
    parent['type'] === 'TSLiteralType' &&
    grandparent?.['type'] === 'TSIndexedAccessType' &&
    grandparent['indexType'] === parent
  );
}

function isPlainTemplate(node: SyntaxNode): boolean {
  const expressions = node['expressions'];

  return Array.isArray(expressions) && expressions.length === 0;
}

function isSyntaxNode(value: unknown): value is SyntaxNode {
  return isRecord(value) && typeof value['type'] === 'string';
}
