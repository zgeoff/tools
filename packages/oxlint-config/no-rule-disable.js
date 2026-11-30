const noRuleDisable = {
  meta: {
    type: 'problem',
    messages: {
      named: 'Line {{line}} disables {{rule}} inline, which this config refuses. {{fix}}',
      bare: 'Line {{line}} holds a disable comment that names no rule, which turns every rule off, the house rules too. Remove it and fix the code. To exempt a case of one rule, use the config option of that rule, or an override in the repo `.oxlintrc.json` with a comment that gives the reason.',
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          for (const finding of collectFindings(comment.value)) {
            context.report({
              // a block-comment disable covers the lines from its own start, so a report there
              // vanishes, and one at the start of the file stays
              loc: { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } },
              messageId: finding === null ? 'bare' : 'named',
              data: { line: comment.loc.start.line, ...finding },
            });
          }
        }
      },
    };
  },
};

export default noRuleDisable;

const directivePattern = /^(?:oxlint|eslint)-disable(?:-next-line|-line)?(?=\s|$)/u;

// a finding is null for a directive that names no rule
function collectFindings(comment) {
  const body = comment.trim();
  const directive = directivePattern.exec(body);

  if (directive === null) {
    return [];
  }

  const rest = body.slice(directive[0].length);

  // a directive's rule names end at a `--` that whitespace precedes, and its reason follows
  const separator = /\s--/u.exec(rest);

  const names = (separator === null ? rest : rest.slice(0, separator.index))
    .split(/[\s,]+/u)
    .filter((name) => name !== '');

  if (names.length === 0) {
    return [null];
  }

  return names
    .filter((name) => isRefused(name))
    .map((name) => ({ rule: name, fix: pickFix(name) }));
}

// oxlint reads a rule under any plugin prefix, such as `@typescript-eslint/ban-ts-comment`, or
// under its bare name
const lockedPattern = /^(?:[^/\s]+\/)?(?:consistent-type-assertions|ban-ts-comment)$/u;

function isRefused(name) {
  return name.startsWith('zgeoff/') || lockedPattern.test(name);
}

const optionFixes = new Map([
  [
    'zgeoff/no-abbreviated-names',
    'Rename the name, or add the key that a library or wire format fixes to the `allowedKeys` option of zgeoff/no-abbreviated-names.',
  ],
  [
    'zgeoff/file-named-for-export',
    'Name the main export for the file, or add the file that a loader fixes to the `loaderFiles` option of zgeoff/file-named-for-export.',
  ],
  [
    'zgeoff/function-verb',
    'Rename the function, or add the name that a library fixes to the `exemptNames` option of zgeoff/function-verb.',
  ],
  [
    'zgeoff/verb-contract',
    'Rename the function, or add the name that a port or library fixes to the `exemptNames` option of zgeoff/verb-contract.',
  ],
]);

const typeFix =
  'Fix the types with a type guard, an annotation, `satisfies`, a schema parse or an overload. In a type test, use `expectTypeOf`.';

const overrideFix =
  'Fix the code. When the case is fixed from outside, add an override of the rule for the file in the repo `.oxlintrc.json`, with a comment that gives the reason.';

function pickFix(name) {
  if (lockedPattern.test(name)) {
    return typeFix;
  }

  return optionFixes.get(name) ?? overrideFix;
}
