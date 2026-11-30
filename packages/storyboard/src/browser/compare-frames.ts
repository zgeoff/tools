// oxlint-disable unicorn/consistent-function-scoping -- the page runs this function alone, so it cannot reach an outer scope
// The page code runs in Chrome, so it type-checks against the DOM.
/// <reference lib="dom" />

export interface CompareArgument {
  readonly first: string;
  readonly second: string;
}

export interface CompareResult {
  readonly differing: number;
  readonly total: number;
}

export async function compareFrames(argument: CompareArgument): Promise<CompareResult> {
  const load = (base64: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const image = new Image();

      image.addEventListener('load', () => {
        resolve(image);
      });

      image.addEventListener('error', () => {
        reject(new Error('a frame did not decode'));
      });

      image.setAttribute('src', `data:image/png;base64,${base64}`);
    });

  const [first, second] = await Promise.all([load(argument.first), load(argument.second)]);

  const canvas = document.createElement('canvas');

  canvas.width = first.naturalWidth;
  canvas.height = first.naturalHeight;

  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (context === null) {
    throw new Error('the page has no canvas');
  }

  context.drawImage(first, 0, 0);

  const firstPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(second, 0, 0);

  const secondPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let differing = 0;

  for (let offset = 0; offset < firstPixels.length; offset += 4) {
    const gap = Math.max(
      Math.abs((firstPixels[offset] ?? 0) - (secondPixels[offset] ?? 0)),
      Math.abs((firstPixels[offset + 1] ?? 0) - (secondPixels[offset + 1] ?? 0)),
      Math.abs((firstPixels[offset + 2] ?? 0) - (secondPixels[offset + 2] ?? 0)),
    );

    if (gap > 25.5) {
      differing += 1;
    }
  }

  return { differing, total: firstPixels.length / 4 };
}
