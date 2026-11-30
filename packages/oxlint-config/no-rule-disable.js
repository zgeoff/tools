import lockedRules from './locked-rules.js';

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

// the house rules that no-comment-rule-override stops a repo config from changing
const lockedHouseRules = new Set(lockedRules.map((rule) => `zgeoff/${rule}`));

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

const lockedRuleFix = 'Fix the code: no option or override exempts this rule.';

const timeoutFix =
  'Fix the slow test. Where the measured floor of a test exceeds the limit, add an override of the rule for the file in the repo `.oxlintrc.json`, with a comment that gives `floor:` and the evidence.';

const typeFix =
  'Fix the types with a type guard, an annotation, `satisfies`, a schema parse or an overload. In a type test, use `expectTypeOf`.';

const overrideFix =
  'Fix the code. When the case is fixed from outside, add an override of the rule for the file in the repo `.oxlintrc.json`, with a comment that gives the reason.';

function pickFix(name) {
  if (lockedPattern.test(name)) {
    return typeFix;
  }

  if (name === 'zgeoff/max-test-timeout') {
    return timeoutFix;
  }

  if (lockedHouseRules.has(name)) {
    return lockedRuleFix;
  }

  return optionFixes.get(name) ?? overrideFix;
}
