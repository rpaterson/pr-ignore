import { create, type DiffFile, OWNED, type Page } from '../pages/page.ts';

const SELECTOR = `[${OWNED}="label"]`;

/**
 * Marks the diffs of `files` with an "Ignored" label, and removes the label from all other
 * diffs. Only touches the page where a label is missing or left over.
 */
export function syncLabels(document: Document, page: Page, files: readonly DiffFile[]): void {
  const wanted = new Map<string, string>();
  for (const file of files) {
    wanted.set(
      file.digest,
      file.hasMarkers
        ? 'Matches .prignore. Shown because it has comments or check annotations.'
        : 'Matches .prignore: this file does not need review.',
    );
  }

  const labelled = new Set<string>();
  for (const label of document.querySelectorAll(SELECTOR)) {
    const digest = label.getAttribute('data-digest') ?? '';
    const title = wanted.get(digest);
    if (title === undefined || labelled.has(digest)) {
      label.remove();
      continue;
    }
    labelled.add(digest);
    if (label.getAttribute('title') !== title) label.setAttribute('title', title);
  }

  for (const file of files) {
    if (labelled.has(file.digest)) continue;
    const slot = page.labelSlot(file);
    if (!slot) continue;
    const label = create(document, 'span', 'label', {
      className: 'pr-ignore-label',
      textContent: 'Ignored',
    });
    label.setAttribute('data-digest', file.digest);
    label.setAttribute('title', wanted.get(file.digest) ?? '');
    slot.parent.insertBefore(label, slot.before);
  }
}
