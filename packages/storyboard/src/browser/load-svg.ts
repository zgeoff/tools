// The page code runs in Chrome, so it type-checks against the DOM.
/// <reference lib="dom" />

export interface LoadArgument {
  readonly svg: string;
}

export function loadSVG(argument: LoadArgument): boolean {
  document.body.style.margin = '0';
  document.body.innerHTML = argument.svg;

  const root = document.querySelector('svg');

  if (root === null) {
    return false;
  }

  root.style.display = 'block';

  root.pauseAnimations();

  return true;
}
