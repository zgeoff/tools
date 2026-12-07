const noRuleDisable = {
  meta: {
    type: 'problem',
    messages: {
      named: 'Line {{line}} disables {{rule}} inline, which this config refuses. {{fix}}',
      bare: 'Line {{line}} holds a disable comment that names no rule, which turns every rule off, the house rules too. Remove it and fix the code. To exempt a case of one rule, use the config option of that rule.',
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

  // oxlint ends a directive's rule names at the first `--`, with or without whitespace before it,
  // and at the first name that starts with `-`
  const reasonStart = rest.indexOf('--');
  const listed = (reasonStart === -1 ? rest : rest.slice(0, reasonStart))
    .split(/[\s,]+/u)
    .filter((name) => name !== '');
  const dash = listed.findIndex((name) => name.startsWith('-'));
  const names = dash === -1 ? listed : listed.slice(0, dash);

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
  if (name.startsWith('zgeoff/')) {
    return true;
  }
  return lockedPattern.test(name);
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
    'zgeoff/no-domain-io',
    'Reach the outside call through a port, or add the name of a call that reaches nothing outside the module to the `allow` option of zgeoff/no-domain-io.',
  ],
  [
    'zgeoff/no-unported-call',
    'Reach the outside call through a port, or add a released file that can never change, such as a shipped migration, to the `ignore` option of zgeoff/no-unported-call.',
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

const timeoutFix =
  'Fix the slow test: find its cause in the "Slow tests" section of the testing skill, and rewrite the test or split it into tests that each finish within the limit.';

const typeFix =
  'Fix the types with a type guard, an annotation, `satisfies`, a schema parse or a `@zgeoff/std` helper. In a type test, use `expectTypeOf`.';

const codeFix = 'Fix the code: no override or option exempts this rule.';

function pickFix(name) {
  if (lockedPattern.test(name)) {
    return typeFix;
  }

  if (name === 'zgeoff/max-test-timeout') {
    return timeoutFix;
  }

  return optionFixes.get(name) ?? codeFix;
}
