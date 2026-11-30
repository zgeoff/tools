/* @jsxImportSource @zgeoff/storyboard */
import { expect, expectTypeOf, test } from 'bun:test';
import { buildSceneKit } from './components/build-scene-kit.ts';
import type { JSX } from './jsx-runtime.ts';
import { defineTokens } from './tokens/define-tokens.ts';

function setupTest() {
  const kit = buildSceneKit(defineTokens({ sky: '#151b33' }));

  const note = kit.defineHost<{ title: string }, { text: string }>({
    name: 'note',
    render: () => [],
  });

  return {
    kit,
    terminal: kit.buildTerminal({ title: 't', box: { x: 0, y: 0, width: 100 } }),
    note,
  };
}

test('it rejects, at type check, a token name that the scene does not define', () => {
  const ctx = setupTest();

  expectTypeOf<'nothing'>().not.toExtend<Parameters<typeof ctx.kit.getColor>[0]>();
  expectTypeOf<'sky'>().toExtend<Parameters<typeof ctx.kit.getColor>[0]>();
});

test('it accepts, at type check, a token name that the scene defines', () => {
  const ctx = setupTest();

  expect(ctx.kit.getColor('sky')).toMatchObject({ name: 'sky' });
});

test('it rejects, at type check, a Line sent to a host of another kind', () => {
  const ctx = setupTest();
  const note = ctx.note({ title: 'n' });

  expectTypeOf(note).not.toExtend<Parameters<typeof ctx.kit.Line>[0]['on']>();
  expectTypeOf(ctx.terminal).toExtend<Parameters<typeof ctx.kit.Line>[0]['on']>();
});

test('it rejects, at type check, an animate element in JSX', () => {
  expectTypeOf<JSX.IntrinsicElements>().not.toHaveProperty('animate');
});

test('it rejects, at type check, an animateTransform element in JSX', () => {
  expectTypeOf<JSX.IntrinsicElements>().not.toHaveProperty('animateTransform');
});

test('it rejects, at type check, an animateMotion element in JSX', () => {
  expectTypeOf<JSX.IntrinsicElements>().not.toHaveProperty('animateMotion');
});
