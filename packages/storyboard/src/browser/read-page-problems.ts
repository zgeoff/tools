// The page code runs in Chrome, so it type-checks against the DOM.
/// <reference lib="dom" />

export interface FrameArgument {
  readonly timesS: readonly number[];
}

export interface FrameProblems {
  readonly overlaps: { timeS: number; first: string; second: string }[];
  readonly outside: { timeS: number; text: string }[];
}

export function readPageProblems(argument: FrameArgument): FrameProblems {
  const root = document.querySelector('svg');
  const result: FrameProblems = { overlaps: [], outside: [] };

  if (root === null) {
    return result;
  }

  const view = root.viewBox.baseVal;
  const texts = [...root.querySelectorAll('text')];

  const findClip = (node: Element): DOMRect | null => {
    const reference = /url\(["']?#(?<id>[^"')]+)["']?\)/u.exec(getComputedStyle(node).clipPath);

    const clip =
      reference?.groups?.['id'] === undefined
        ? null
        : root.querySelector(`#${reference.groups['id']}`);

    const shape = clip?.querySelector('rect');
    const matrix = node instanceof SVGGraphicsElement ? node.getScreenCTM() : null;

    if (shape === null || shape === undefined || matrix === null) {
      return null;
    }

    const left = shape.x.animVal.value;
    const top = shape.y.animVal.value;

    const corners = [
      new DOMPoint(left, top),
      new DOMPoint(left + shape.width.animVal.value, top),
      new DOMPoint(left, top + shape.height.animVal.value),
      new DOMPoint(left + shape.width.animVal.value, top + shape.height.animVal.value),
    ].map((corner) => corner.matrixTransform(matrix));

    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);

    return new DOMRect(
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    );
  };

  const readVisibleBox = (text: SVGTextElement): DOMRect | null => {
    const box = text.getBoundingClientRect();
    let opacity = 1;
    let clipped = false;

    for (let node: Element | null = text; node !== null; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);

      const clip = findClip(node);

      if (clip !== null) {
        const width = Math.min(box.right, clip.right) - Math.max(box.left, clip.left);
        const height = Math.min(box.bottom, clip.bottom) - Math.max(box.top, clip.top);

        clipped ||= !(width > 0.01 && height > 0.01);
      }
    }

    return opacity > 0.01 && !clipped && box.width > 0 && box.height > 0 ? box : null;
  };

  for (const timeS of argument.timesS) {
    root.setCurrentTime(timeS);

    const visible = texts.flatMap((text) => {
      const box = readVisibleBox(text);

      return box === null ? [] : [{ box, label: (text.textContent ?? '').trim().slice(0, 40) }];
    });

    visible.forEach((first, index) => {
      if (
        first.box.left < view.x - 0.5 ||
        first.box.top < view.y - 0.5 ||
        first.box.right > view.x + view.width + 0.5 ||
        first.box.bottom > view.y + view.height + 0.5
      ) {
        result.outside.push({ timeS, text: first.label });
      }

      for (const second of visible.slice(index + 1)) {
        const width =
          Math.min(first.box.right, second.box.right) - Math.max(first.box.left, second.box.left);

        const height =
          Math.min(first.box.bottom, second.box.bottom) - Math.max(first.box.top, second.box.top);

        if (width > 0 && height > 0 && width * height > 1) {
          result.overlaps.push({ timeS, first: first.label, second: second.label });
        }
      }
    });
  }

  return result;
}
