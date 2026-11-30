// The page code runs in Chrome, so it type-checks against the DOM.
/// <reference lib="dom" />

export interface ShowArgument {
  readonly timeS: number;
  readonly isAmbientRemoved: boolean;
}

export async function showFrame(argument: ShowArgument): Promise<number> {
  const root = document.querySelector('svg');

  if (root === null) {
    throw new Error('the page holds no <svg>');
  }

  if (argument.isAmbientRemoved) {
    for (const ambient of root.querySelectorAll('[data-ambient]')) {
      ambient.remove();
    }
  }

  root.setCurrentTime(argument.timeS);

  // The screenshot needs a painted frame, and a paused animation paints one only after a tick.
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });

  return argument.timeS;
}
