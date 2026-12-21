import { create } from '../pages/page.ts';

/** What the notice above the diffs says. */
export type NoticeState =
  /** Ignored files are hidden; they can be shown for this pull request. */
  | { kind: 'hidden'; count: number }
  /** Ignored files are shown for this pull request only; they can be hidden again. */
  | { kind: 'shown'; count: number }
  /** The `.prignore` files could not be read, so nothing is hidden. */
  | { kind: 'error'; branch: string };

export interface NoticeActions {
  show(): void;
  hide(): void;
  retry(): void;
}

const EYE_CLOSED =
  'M.143 2.31a.75.75 0 0 1 1.047-.167l14.5 10.5a.75.75 0 1 1-.88 1.214l-2.248-1.628C11.346 13.19 9.792 14 8 14c-1.981 0-3.67-.992-4.933-2.078C1.797 10.832.88 9.577.43 8.9a1.619 1.619 0 0 1 0-1.797c.353-.533.995-1.42 1.868-2.305L.31 3.357A.75.75 0 0 1 .143 2.31Zm1.536 5.622A.12.12 0 0 0 1.657 8c0 .021.006.045.022.068.412.621 1.242 1.75 2.366 2.717C5.175 11.758 6.527 12.5 8 12.5c1.195 0 2.31-.488 3.29-1.191L9.063 9.695A2 2 0 0 1 6.058 7.52L3.529 5.688a14.207 14.207 0 0 0-1.85 2.244ZM8 3.5c-.516 0-1.017.09-1.499.251a.75.75 0 1 1-.473-1.423A6.207 6.207 0 0 1 8 2c1.981 0 3.67.992 4.933 2.078 1.27 1.091 2.187 2.345 2.637 3.023a1.62 1.62 0 0 1 0 1.798c-.11.166-.248.365-.41.587a.75.75 0 1 1-1.21-.887c.148-.201.272-.382.371-.53a.119.119 0 0 0 0-.137c-.412-.621-1.242-1.75-2.366-2.717C10.825 4.242 9.473 3.5 8 3.5Z';

function describe(state: NoticeState): { text: string; action?: keyof NoticeActions } {
  switch (state.kind) {
    case 'hidden':
      return { text: `${files(state.count)} hidden by .prignore`, action: 'show' };
    case 'shown':
      return { text: `Showing ${files(state.count)} ignored by .prignore`, action: 'hide' };
    case 'error':
      return {
        text: `PR Ignore could not read the .prignore files of ${state.branch}, so no files are hidden.`,
        action: 'retry',
      };
  }
}

const ACTION_LABELS: Record<keyof NoticeActions, string> = {
  show: 'Show',
  hide: 'Hide',
  retry: 'Try again',
};

function files(count: number): string {
  return count === 1 ? '1 file' : `${count} files`;
}

/** The notice above the diffs that says how many files are hidden, and lets them be shown. */
export class Notice {
  readonly element: HTMLElement;
  readonly #text: HTMLElement;
  readonly #button: HTMLButtonElement;
  #action: keyof NoticeActions | undefined;
  #shown = '';

  constructor(document: Document, actions: NoticeActions) {
    this.element = create(document, 'div', 'notice', { className: 'pr-ignore-notice' });
    this.element.setAttribute('role', 'status');

    const namespace = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(namespace, 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('width', '16');
    icon.setAttribute('height', '16');
    icon.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(namespace, 'path');
    shape.setAttribute('d', EYE_CLOSED);
    icon.append(shape);

    this.#text = document.createElement('span');
    this.#button = document.createElement('button');
    this.#button.type = 'button';
    this.#button.addEventListener('click', () => {
      if (this.#action) actions[this.#action]();
    });
    this.element.append(icon, this.#text, this.#button);
  }

  /** Changes what the notice says; does not touch the page if it already says so. */
  update(state: NoticeState): void {
    const { text, action } = describe(state);
    const shown = `${state.kind}:${text}`;
    if (shown === this.#shown) return;
    this.#shown = shown;
    this.#action = action;
    this.element.setAttribute('data-kind', state.kind);
    this.#text.textContent = text;
    this.#button.textContent = action ? ACTION_LABELS[action] : '';
    this.#button.hidden = !action;
  }
}
