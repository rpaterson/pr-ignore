import { ClassicPage } from './classic.ts';
import { ModernPage } from './modern.ts';
import type { Page } from './page.ts';

export type { DiffFile, Page } from './page.ts';

/** The kind of "Files changed" page `document` shows, if it shows one. */
export function detectPage(document: Document): Page | undefined {
  if (ModernPage.matches(document)) return new ModernPage(document);
  if (ClassicPage.matches(document)) return new ClassicPage(document);
  return undefined;
}
