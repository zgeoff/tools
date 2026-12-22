import { expect, mock, test } from 'bun:test';
import { probeScriptKind } from './probe-script-kind.ts';

test('it accepts a name with an extension of the kind in any case, and reads nothing', () => {
  const readHead = mock(() => '');

  expect(
    probeScriptKind('deploy/BREW.SH', readHead, { extensions: ['.sh'], interpreters: ['sh'] }),
  ).toBeTrue();

  expect(readHead).not.toHaveBeenCalled();
});

test.each(['#!/bin/sh', '#!/usr/bin/env -S LANG=C bash -e\n'])(
  'it accepts a file that opens with %j',
  (head) => {
    expect(
      probeScriptKind('brew', () => head, { extensions: ['.sh'], interpreters: ['sh', 'bash'] }),
    ).toBeTrue();
  },
);

test.each(['#!/bin/zsh', '#!/bin/shx', '# /bin/sh', 'echo\n#!/bin/sh', ''])(
  'it refuses a file that opens with %j',
  (head) => {
    expect(
      probeScriptKind('brew', () => head, { extensions: ['.sh'], interpreters: ['sh', 'bash'] }),
    ).toBeFalse();
  },
);

test('it refuses a template that opens with a shebang of the kind', () => {
  expect(
    probeScriptKind('brew.tmpl', () => '#!/bin/sh\n', {
      extensions: ['.sh'],
      interpreters: ['sh'],
    }),
  ).toBeFalse();
});
