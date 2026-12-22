import type { JSDOM } from 'jsdom';
import {
  basename,
  type Directory,
  defaults,
  digest,
  type FileFixture,
  html,
  load,
  type PageFixture,
  tree,
} from './shared.ts';

/** The new page, as signed-in users get it. */
export function modernPage(fixture: PageFixture & { hydrated?: boolean }): JSDOM {
  const page = defaults(fixture);
  const { owner, repo, base } = page;
  let ids = 0;

  const diff = (file: FileFixture) => {
    const id = `diff-${digest(file.path)}`;
    const heading = `heading-_r_${ids++}_`;
    const name = file.previousPath
      ? `<span aria-hidden="true">\u200e${html(file.previousPath)}\u200e <svg class="octicon octicon-arrow-right"></svg> \u200e${html(file.path)}\u200e</span><span class="sr-only">${html(file.previousPath)} renamed to ${html(file.path)} </span>`
      : `\u200e${html(file.path)}\u200e`;
    const comment = file.comment
      ? `<tr><td><div data-inline-markers="true"><div data-testid="review-thread">
           <div id="r5002659630" data-first-thread-comment="true">A comment</div></div></div></td></tr>`
      : '';
    const annotation = file.annotation
      ? `<tr><td><div data-inline-markers="true"><div id="annotation_121588375999"
           data-level="WARNING" data-testid="annotation-MDE1" data-marker-id="MDE1"></div></div></td></tr>`
      : '';
    return `
      <div class="diffEntry__YLOXdm" style="content-visibility: auto;">
        <div data-estimated-height="242" role="region" aria-labelledby="${heading}" id="${id}"
             class="diffTargetable__jbrCub" data-targeted="false">
          <div class="diffHeaderWrapper__INiK1j" data-diff-header-wrapper="true">
            <div class="diff-file-header__CV6GPS">
              <div class="d-flex px-1 flex-items-center overflow-hidden file-path-section__ZYYNNI">
                <h3 id="${heading}" class="file-name__8GKEHg"><a class="Link--primary"
                    data-component="Link" href="#${id}"><code>${name}</code></a></h3>
                <button data-component="IconButton" type="button"><svg class="octicon octicon-copy"></svg></button>
              </div>
            </div>
          </div>
          <table aria-label="Diff for: ${html(file.path)}" data-diff-anchor="${id}"><tbody>
            <tr><td>changed</td></tr>${comment}${annotation}
          </tbody></table>
        </div>
      </div>`;
  };

  const treeFile = (file: FileFixture, level: number) => {
    const name = html(basename(file.path));
    const label = file.comment
      ? `${name} has 1 comment`
      : file.annotation
        ? `${name} has warning annotations`
        : name;
    return `
    <li aria-level="${level}" class="PRIVATE_TreeView-item file-tree-row__nVsQSE" tabindex="-1"
        id="${html(file.path)}" role="treeitem" aria-label="${label}" aria-selected="false">
      <div class="PRIVATE_TreeView-item-container"><div class="PRIVATE_TreeView-item-content">
        <div class="PRIVATE_TreeView-item-visual" aria-hidden="true"><svg class="octicon ${
          file.previousPath ? 'octicon-file-moved' : 'octicon-file-diff'
        }"></svg></div>
        <span class="PRIVATE_TreeView-item-content-text"><a data-component="Link"
          href="#diff-${digest(file.path)}" role="presentation" tabindex="-1">${name}</a></span>
      </div></div>
    </li>`;
  };
  const treeDirectory = (directory: Directory, level: number): string =>
    [
      ...directory.directories.map(
        (child) => `
    <li class="PRIVATE_TreeView-item" tabindex="-1" id="${html(child.path.slice(0, -1))}"
        role="treeitem" aria-level="${level}" aria-expanded="true" aria-selected="false">
      <div class="PRIVATE_TreeView-item-container"><div class="PRIVATE_TreeView-item-content">
        <span class="PRIVATE_TreeView-item-content-text"><span>${html(child.name)}</span></span>
      </div></div>
      <ul role="group" style="list-style: none;">${treeDirectory(child, level + 1)}</ul>
    </li>`,
      ),
      ...directory.files.map((file) => treeFile(file, level)),
    ].join('');

  return load(
    `<!DOCTYPE html><html><head></head><body class="logged-in">
      <react-app app-name="repo" data-ssr="true" class="${fixture.hydrated === false ? '' : 'loaded'}">
        <div class="fgColor-muted d-flex flex-items-center summaryContainer__6Iz7T9">
          <a data-component="Link" href="/${owner}">${owner}</a> wants to merge 3 commits into<div
            class="branches__3hqMzX"><a href="/${owner}/${repo}/tree/${html(base)}"
              class="branchName__a15saO prc-BranchName-BranchName-CMTaU"
              data-component="BranchName">${html(base)}</a><span data-component="Tooltip"
              role="tooltip">${owner}/${repo}:${html(base)}</span><span>from </span><div
              class="d-flex flex-items-center overflow-hidden gap-1"><a href="/${owner}/${repo}/tree/topic"
                class="branchName__a15saO prc-BranchName-BranchName-CMTaU"
                data-component="BranchName">topic</a><span data-component="Tooltip"
                role="tooltip">${owner}/${repo}:topic</span><button type="button"></button></div></div>
        </div>
        <div class="toolbarWrapper__Fa9aJL"><section class="stickyHeader__OQ39Id toolbar__UgdeAp">
          <button data-component="IconButton" type="button" aria-haspopup="true" aria-expanded="false"
            data-telemetry-action="pull_requests.diff_settings.open_menu" aria-labelledby="_r_12p_"
            id="_r_12m_"><svg class="octicon octicon-gear"></svg></button>
          <span data-component="Tooltip" id="_r_12p_" popover="auto">Diff settings</span>
        </section></div>
        <div id="pr-file-tree"><nav><ul role="tree" aria-label="File Tree">
          ${treeDirectory(tree(fixture.files), 1)}
        </ul></nav></div>
        <div data-testid="diff-content"><div data-testid="progressive-diffs-list"
            class="d-flex flex-column gap-3">
          ${fixture.files
            .filter((file) => !file.notLoaded)
            .map(diff)
            .join('')}
        </div></div>
      </react-app>
      <div id="__primerPortalRoot__"></div>
    </body></html>`,
    page,
    'changes',
  );
}

/** The inside of a menu item that has a description, and maybe an arrow to a submenu. */
const content = (id: string, label: string, description: string, arrow: boolean) => `
  <div class="prc-ActionList-ActionListContent-KBb8-"><span class="prc-ActionList-LeadingAction-hbWbh"
    data-component="ActionList.Selection"><svg class="octicon octicon-check"></svg></span><span
    class="prc-ActionList-ActionListSubContent-gKsFp"><div class="prc-ActionList-ItemDescriptionWrap-ujC8S"
    data-description-variant="block"><span id="${id}--label" class="prc-ActionList-ItemLabel-81ohH"
    data-component="ActionList.Item.Label">${label}</span><span id="${id}--block-description"
    class="prc-ActionList-Description-Z-EZJ" data-component="ActionList.Description">${description}</span></div>${
      arrow
        ? `<span class="prc-ActionList-TrailingVisual-jwT9C" data-component="ActionList.TrailingVisual"
             id="${id}--trailing-visual"><svg class="octicon octicon-chevron-right"></svg></span>`
        : ''
    }</span></div>`;

/** Opens the Diff settings menu of the new page, which GitHub renders only while it is open. */
export function openModernSettings(document: Document): HTMLElement {
  const item = (id: string, label: string, action: string, checked: boolean) => `
    <li tabindex="${checked ? 0 : -1}" aria-labelledby="${id}--label" aria-checked="${checked}"
        role="menuitemradio" id="${id}" data-telemetry-action="pull_requests.diff_settings.${action}"
        data-component="ActionList.Item" class="prc-ActionList-ActionListItem-So4vC"
        aria-keyshortcuts="${label[0]?.toLowerCase()}">
      <div class="prc-ActionList-ActionListContent-KBb8-"><span class="prc-ActionList-LeadingAction-hbWbh"
        data-component="ActionList.Selection"><svg class="octicon octicon-check"></svg></span><span
        class="prc-ActionList-ActionListSubContent-gKsFp"><span id="${id}--label"
        class="prc-ActionList-ItemLabel-81ohH" data-component="ActionList.Item.Label">${label}</span></span></div>
    </li>`;
  document
    .querySelector('[data-telemetry-action$="open_menu"]')
    ?.setAttribute('aria-expanded', 'true');
  const portal = document.querySelector('#__primerPortalRoot__') as HTMLElement;
  portal.innerHTML = `
    <div data-component="Portal"><div role="none" data-component="ActionMenu.Overlay">
      <div class="prc-ActionMenu-ActionMenuContainer-Om1Qz">
        <ul class="prc-ActionList-ActionList-rPFF2" role="menu" aria-labelledby="_r_12p_"
            data-component="ActionList" data-dividers="false" data-variant="inset"
            data-mixed-descriptions="true">
          <li class="prc-ActionList-Group-lMIPQ" data-component="ActionList.Group" role="none">
            <div role="presentation" aria-hidden="true" data-component="GroupHeadingWrap"
              class="prc-ActionList-GroupHeadingWrap-laXcX"><span
              class="prc-ActionList-GroupHeading-STzxi" id="_r_1ju_">Layout</span></div>
            <ul aria-label="Layout" role="group" class="prc-ActionList-GroupList-V5B3-">
              ${item('_r_1jv_', 'Unified', 'select_unified', true)}
              ${item('_r_1k0_', 'Split', 'select_split', false)}
            </ul>
          </li>
          <li class="prc-ActionList-Divider-taVfb" aria-hidden="true" data-component="ActionList.Divider"></li>
          <li class="prc-ActionList-Group-lMIPQ" data-component="ActionList.Group" role="none">
            <ul aria-label="Whitespace changes" role="group" class="prc-ActionList-GroupList-V5B3-">
              <li tabindex="-1" aria-labelledby="_r_1k2_--label _r_1k2_--trailing-visual"
                  aria-describedby="_r_1k2_--block-description" role="menuitem" id="_r_1k2_"
                  data-telemetry-action="pull_requests.diff_settings.open_whitespace_menu"
                  aria-haspopup="true" aria-expanded="false" data-component="ActionList.Item"
                  data-has-description="true" class="prc-ActionList-ActionListItem-So4vC"
                  aria-keyshortcuts="w">${content(
                    '_r_1k2_',
                    'Whitespace changes',
                    'Always show',
                    true,
                  )}</li>
            </ul>
          </li>
          <li class="prc-ActionList-Divider-taVfb" aria-hidden="true" data-component="ActionList.Divider"></li>
          <li class="prc-ActionList-Group-lMIPQ" data-component="ActionList.Group" role="none">
            <ul aria-label="Comments" role="group" class="prc-ActionList-GroupList-V5B3-">
              <li tabindex="-1" role="menuitemcheckbox" aria-checked="false" id="_r_1k7_"
                data-telemetry-action="pull_requests.diff_settings.toggle_minimize_comments"
                data-component="ActionList.Item">Minimize comments</li>
            </ul>
          </li>
        </ul>
      </div>
    </div></div>`;
  return portal.querySelector('ul[role="menu"]') as HTMLElement;
}

/** Opens the submenu of "Whitespace changes", which GitHub puts in a portal of its own. */
export function openWhitespaceSubmenu(document: Document): HTMLElement {
  document.getElementById('_r_1k2_')?.setAttribute('aria-expanded', 'true');
  const option = (id: string, label: string, description: string, checked: boolean) => `
    <li tabindex="${checked ? 0 : -1}" aria-labelledby="${id}--label"
        aria-describedby="${id}--block-description" aria-checked="${checked}" role="menuitemradio"
        id="${id}" data-telemetry-action="pull_requests.diff_settings.select_whitespace"
        data-component="ActionList.Item" data-has-description="true"
        class="prc-ActionList-ActionListItem-So4vC">${content(id, label, description, false)}</li>`;
  const portal = document.createElement('div');
  portal.setAttribute('data-component', 'Portal');
  portal.innerHTML = `
    <div role="none" data-component="ActionMenu.Overlay">
      <div class="prc-ActionMenu-ActionMenuContainer-Om1Qz">
        <ul class="prc-ActionList-ActionList-rPFF2" role="menu" data-component="ActionList"
            aria-labelledby="_r_1k2_--label _r_1k2_--trailing-visual" data-variant="inset">
          <li class="prc-ActionList-Group-lMIPQ" data-component="ActionList.Group" role="none">
            <ul aria-label="Whitespace changes" role="group" class="prc-ActionList-GroupList-V5B3-">
              ${option('_r_134_', 'Always show', 'Show in all files.', true)}
              ${option('_r_135_', 'Always hide', 'Hide in all files.', false)}
              ${option('_r_136_', 'Hide for this diff only', 'Other diffs stay unchanged.', false)}
            </ul>
          </li>
        </ul>
      </div>
    </div>`;
  document.querySelector('#__primerPortalRoot__')?.append(portal);
  return portal.querySelector('ul[role="menu"]') as HTMLElement;
}
