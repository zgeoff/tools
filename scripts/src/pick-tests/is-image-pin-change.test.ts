import { expect, test } from 'bun:test';
import { isImagePinChange } from './is-image-pin-change.ts';

test.each([
  [
    'true for a moved tag and digest',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  image: example.com/app:22222222@sha256:bbbb\n',
    true,
  ],
  [
    'true for two moved pins',
    '  image: example.com/app:11111111@sha256:aaaa\n  image: example.com/site:11111111@sha256:aaaa\n',
    '  image: example.com/app:22222222@sha256:bbbb\n  image: example.com/site:33333333@sha256:cccc\n',
    true,
  ],
  [
    'true for a pin whose pattern spans lines',
    '{\n  "app": {\n    "digest": "sha256:aaaa"\n',
    '{\n  "app": {\n    "digest": "sha256:bbbb"\n',
    true,
  ],
  ['true for text that two groups overlap on', 'overlap: abcdef\n', 'overlap: axyzuv\n', true],
  [
    'false for the same text under another key',
    '{\n  "other": {\n    "digest": "sha256:aaaa"\n',
    '{\n  "other": {\n    "digest": "sha256:bbbb"\n',
    false,
  ],
  [
    'false for a pin that names another listed image',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  image: example.com/site:11111111@sha256:aaaa\n',
    false,
  ],
  [
    'false for an image that no pattern lists',
    '  image: example.com/store:11111111@sha256:aaaa\n',
    '  image: example.com/store:22222222@sha256:bbbb\n',
    false,
  ],
  [
    'false for a moved pin beside another changed line',
    '  image: example.com/app:11111111@sha256:aaaa\n  replicas: 1\n',
    '  image: example.com/app:22222222@sha256:bbbb\n  replicas: 2\n',
    false,
  ],
  [
    'false for a pin that loses its digest',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  image: example.com/app:22222222\n',
    false,
  ],
  [
    'false for an added pin',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  image: example.com/app:11111111@sha256:aaaa\n  image: example.com/app:22222222@sha256:bbbb\n',
    false,
  ],
  [
    'false for a pin turned into a comment',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  # image: example.com/app:11111111@sha256:aaaa\n',
    false,
  ],
  [
    'false for a moved pin beside text that did not decode',
    '# \u{FFFD}\n  image: example.com/app:11111111@sha256:aaaa\n',
    '# \u{FFFD}\n  image: example.com/app:22222222@sha256:bbbb\n',
    false,
  ],
  [
    'false for unchanged text',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    '  image: example.com/app:11111111@sha256:aaaa\n',
    false,
  ],
])('it answers %s', (_label, before, after, expected) => {
  expect(
    isImagePinChange(before, after, [
      String.raw`^ +image: example\.com/app:([0-9a-f]{8})@(sha256:[0-9a-f]{4})$`,
      String.raw`^ +image: example\.com/site:([0-9a-f]{8})@(sha256:[0-9a-f]{4})$`,
      '^overlap: (a...)',
      '^overlap: ..(....)$',
      String.raw`^  "app": \{\n    "digest": "(sha256:[0-9a-f]{4})"$`,
    ]),
  ).toStrictEqual(expected);
});
