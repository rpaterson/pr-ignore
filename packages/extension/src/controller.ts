import { type Decision, decide } from './decide.ts';
import { type LoaderCache, PrIgnoreLoader } from './loader.ts';
import { detectPage, type Page } from './pages/index.ts';
import { create, digestOf, OWNED } from './pages/page.ts';
import { type PullRequestRoute, parseDiffRoute, routeKey } from './routes.ts';
import type { GitHubSession } from './session.ts';
import type { Mode, Settings } from './settings.ts';
import { syncLabels } from './ui/labels.ts';
import { Notice, type NoticeState } from './ui/notice.ts';
import { STYLES } from './ui/styles.ts';

export interface Environment {
  document: Document;
  /** The address of the page; read again on every update, as GitHub navigates in place. */
  location: Pick<Location, 'pathname' | 'hash'>;
  session: GitHubSession;
  settings: Settings;
  cache?: LoaderCache | undefined;
}

/** How long to wait after a change to the page before looking at it again. */
const SETTLE_MS = 50;
/** How often to ask whether GitHub has finished setting up a page. */
const READY_POLL_MS = 200;
/** How long GitHub gets to set up a page before PR Ignore adds to it regardless. */
const READY_TIMEOUT_MS = 5000;

/**
 * Keeps a "Files changed" page in line with `.prignore` while GitHub changes it: as diffs
 * load, as comments arrive and as the user moves between the tabs of a pull request without
 * the page being loaded again.
 *
 * Every update works out from scratch what the page should look like and changes only what
 * differs, so updates can run as often as needed.
 */
export class Controller {
  readonly #environment: Environment;
  readonly #notice: Notice;

  #loader: { key: string; loader: PrIgnoreLoader } | undefined;
  #pending: ReturnType<typeof setTimeout> | undefined;
  #latest = 0;
  #active = false;
  #waitingSince: number | undefined;

  constructor(environment: Environment) {
    this.#environment = environment;
    this.#notice = new Notice(environment.document, {
      show: () => this.#select('show-once'),
      hide: () => this.#select('hide'),
      retry: () => {
        this.#loader?.loader.reset();
        void this.update();
      },
    });
  }

  /** Starts following the page. */
  start(): void {
    const { document } = this.#environment;
    const view = document.defaultView;
    if (!view) return;
    new view.MutationObserver(() => this.refresh()).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    // Following a link to a file changes the address, but not the page.
    view.addEventListener('hashchange', () => this.refresh());
    view.addEventListener('popstate', () => this.refresh());
    void this.update();
  }

  /** Asks for an update once the page has settled. */
  refresh(): void {
    this.#pending ??= setTimeout(() => {
      this.#pending = undefined;
      void this.update();
    }, SETTLE_MS);
  }

  /** Brings the page in line with `.prignore` and the settings. */
  async update(): Promise<void> {
    const update = ++this.#latest;
    const { document, location, settings } = this.#environment;

    const route = parseDiffRoute(location.pathname);
    const page = route && detectPage(document);
    const branch = page?.baseBranch();
    if (!route || !page || !branch) {
      this.#clear();
      return;
    }

    const files = page.files();
    const paths = files.flatMap((file) => [file.path, file.previousPath ?? file.path]);
    const mode = settings.mode(routeKey(route));
    let outcome: Decision | undefined;
    try {
      const rules = await this.#loaderFor(route, branch).rulesFor(paths);
      outcome = decide(files, rules, { mode, target: digestOf(location.hash) });
    } catch (error) {
      console.warn('PR Ignore could not read the .prignore files:', error);
    }
    // The page may have changed while the rules were loading; a newer update handles that.
    if (update !== this.#latest) return;

    this.#active = true;
    this.#hide(page, outcome?.hidden ?? []);
    if (!this.#mayModify(page)) return;

    const state = noticeState(outcome, mode, branch);
    if (state) {
      this.#notice.update(state);
      page.placeNotice(this.#notice.element);
    } else {
      this.#notice.element.remove();
    }
    const hidden = new Set(outcome?.hidden);
    syncLabels(document, page, outcome?.ignored.filter((file) => !hidden.has(file)) ?? []);
    page.syncSettings(mode, (selected) => this.#select(selected));
  }

  #select(mode: Mode): void {
    const route = parseDiffRoute(this.#environment.location.pathname);
    if (!route) return;
    void this.#environment.settings.select(routeKey(route), mode);
    // The selection applies at once; saving it does not have to be waited for.
    void this.update();
  }

  #loaderFor(route: PullRequestRoute, branch: string): PrIgnoreLoader {
    const key = `${route.owner}/${route.repo}:${branch}`;
    if (this.#loader?.key !== key) {
      const loader = new PrIgnoreLoader(this.#environment.session, route, branch, {
        cache: this.#environment.cache,
        onChange: () => this.refresh(),
      });
      this.#loader = { key, loader };
    }
    return this.#loader.loader;
  }

  /** Whether elements may be added to the page yet; asks again shortly if not. */
  #mayModify(page: Page): boolean {
    if (page.ready()) {
      this.#waitingSince = undefined;
      return true;
    }
    this.#waitingSince ??= Date.now();
    if (Date.now() - this.#waitingSince > READY_TIMEOUT_MS) return true;
    setTimeout(() => this.refresh(), READY_POLL_MS);
    return false;
  }

  #hide(page: Page, hidden: Decision['hidden']): void {
    const { document } = this.#environment;
    // The styles live next to <head> and <body>, which GitHub replaces when navigating.
    this.#style('styles', STYLES);
    this.#style('hiding', page.hidingCss(hidden));
    const count = String(hidden.length);
    if (document.documentElement.getAttribute('data-pr-ignore-hidden') !== count) {
      document.documentElement.setAttribute('data-pr-ignore-hidden', count);
    }
  }

  #style(role: string, css: string): void {
    const { document } = this.#environment;
    let style = document.querySelector(`style[${OWNED}="${role}"]`);
    if (!style) {
      style = create(document, 'style', role);
      document.documentElement.append(style);
    }
    if (style.textContent !== css) style.textContent = css;
  }

  /** Removes everything PR Ignore added, for pages that are not a diff. */
  #clear(): void {
    if (!this.#active) return;
    this.#active = false;
    const { document } = this.#environment;
    for (const element of document.querySelectorAll(`[${OWNED}]`)) element.remove();
    document.documentElement.removeAttribute('data-pr-ignore-hidden');
  }
}

function noticeState(
  outcome: Decision | undefined,
  mode: Mode,
  branch: string,
): NoticeState | undefined {
  if (!outcome) return { kind: 'error', branch };
  if (outcome.hidden.length > 0) return { kind: 'hidden', count: outcome.hidden.length };
  if (mode === 'show-once' && outcome.ignored.length > 0) {
    return { kind: 'shown', count: outcome.ignored.length };
  }
  return undefined;
}
