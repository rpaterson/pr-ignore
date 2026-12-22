/**
 * Marks up a page for a screenshot: red ellipses, drawn as if with a marker pen, around the
 * parts that PR Ignore adds to GitHub's page.
 */
import type { Locator, Page } from '@playwright/test';

/** A rectangle of the window, in CSS pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One box around all of `boxes`. */
export function around(boxes: Box[]): Box {
  if (boxes.length === 0) throw new Error('There is nothing to draw around.');
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - top,
  };
}

/** A box for each element of `locator`. */
export function boxes(locator: Locator): Promise<Box[]> {
  return locator.evaluateAll((elements) =>
    elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
}

/**
 * A box for each element of `locator` that is in plain sight within `view`: inside it, and
 * not behind something else such as a menu or a sticky header.
 */
export function boxesInSight(locator: Locator, view: Box): Promise<Box[]> {
  return locator.evaluateAll((elements, within) => {
    return elements.flatMap((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const inside =
        width > 0 &&
        x >= within.x &&
        y >= within.y &&
        x + width <= within.x + within.width &&
        y + height <= within.y + within.height;
      // What is on top in the middle of the element: the element, something in it, or, where
      // the element is not painted, what it is in.
      const top = inside ? document.elementFromPoint(x + width / 2, y + height / 2) : null;
      return top && (element.contains(top) || top.contains(element))
        ? [{ x, y, width, height }]
        : [];
    });
  }, view);
}

/** Draws an ellipse around each of `boxes`, on top of everything else on the page. */
export async function circle(page: Page, boxes: Box[]): Promise<void> {
  await page.evaluate((targets) => {
    const NAMESPACE = 'http://www.w3.org/2000/svg';
    const STEPS = 96;
    const between = (from: number, to: number, share: number) => from + (to - from) * share;

    const svg = document.createElementNS(NAMESPACE, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText =
      'position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: visible;' +
      ' pointer-events: none; z-index: 2147483647;';

    targets.forEach((box, index) => {
      // The same picture every time: the wobble comes from a seeded generator.
      let seed = 20_011 * (index + 1);
      const random = () => {
        seed = (seed * 16_807) % 2_147_483_647;
        return seed / 2_147_483_647;
      };

      // A word gets a loose, tilted ellipse. A block of the page gets a squarer and steadier
      // one that stays close to it, or it would run across everything around the block.
      const block = Math.max(0, Math.min(1, (Math.min(box.width, box.height) - 40) / 140));
      const squareness = between(2.4, 5, block);
      // Menus are stacked: there is less room above and below a block than beside it.
      const margin = { x: 9, y: between(9, 3, block) };
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;
      // Enough room for the corners of the box, which an ellipse cuts off.
      const stretch = 2 ** (1 / squareness) * 0.9;
      const radiusX = (box.width / 2) * stretch + margin.x;
      const radiusY = (box.height / 2) * stretch + margin.y;
      const tilt = (random() - 0.5) * Math.min(0.12, 14 / radiusX) * (1 - block);
      // The pen starts at the top left, or below a block, goes round once and a bit, and ends
      // up further out.
      const start = Math.PI * (block > 0.5 ? 0.55 : -0.8 + random() * 0.12);
      const sweep = 2 * Math.PI * (1.09 + random() * 0.05);
      const drift = between(0.075, 0.03, block);
      const wobble = [random(), random(), random()].map((phase) => phase * 2 * Math.PI);
      const amount = Math.min(0.04, between(3.5, 2, block) / Math.min(radiusX, radiusY));

      const points: [number, number][] = [];
      for (let step = 0; step <= STEPS; step++) {
        const progress = step / STEPS;
        const angle = start + progress * sweep;
        const size =
          1 -
          drift * 0.4 +
          drift * progress +
          amount * Math.sin(2 * angle + (wobble[0] ?? 0)) +
          amount * 0.6 * Math.sin(3 * angle + (wobble[1] ?? 0)) +
          amount * 0.3 * Math.sin(7 * angle + (wobble[2] ?? 0));
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const x = Math.sign(cos) * Math.abs(cos) ** (2 / squareness) * radiusX * size;
        const y = Math.sign(sin) * Math.abs(sin) ** (2 / squareness) * radiusY * size;
        points.push([
          centerX + x * Math.cos(tilt) - y * Math.sin(tilt),
          centerY + x * Math.sin(tilt) + y * Math.cos(tilt),
        ]);
      }

      // A smooth curve through the points.
      const at = (position: number) =>
        points[Math.max(0, Math.min(points.length - 1, position))] as [number, number];
      const number = (value: number) => value.toFixed(1);
      let line = `M ${number(at(0)[0])} ${number(at(0)[1])}`;
      for (let step = 0; step < points.length - 1; step++) {
        const [before, from, to, after] = [at(step - 1), at(step), at(step + 1), at(step + 2)];
        const control = [
          from[0] + (to[0] - before[0]) / 6,
          from[1] + (to[1] - before[1]) / 6,
          to[0] - (after[0] - from[0]) / 6,
          to[1] - (after[1] - from[1]) / 6,
          to[0],
          to[1],
        ];
        line += ` C ${control.map(number).join(' ')}`;
      }

      const path = document.createElementNS(NAMESPACE, 'path');
      path.setAttribute('d', line);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#e5202e');
      path.setAttribute('stroke-width', '4');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.append(path);
    });

    document.body.append(svg);
  }, boxes);
}
