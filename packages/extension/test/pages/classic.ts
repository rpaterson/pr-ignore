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

/** The classic page, as visitors who are not signed in get it. */
export function classicPage(fixture: PageFixture): JSDOM {
  const page = defaults(fixture);
  const { owner, repo, number, base } = page;

  const diff = (file: FileFixture) => {
    const id = `diff-${digest(file.path)}`;
    const title = file.previousPath ? `${file.previousPath} → ${file.path}` : file.path;
    const comment = file.comment
      ? `<tr class="inline-comments js-inline-comments-container"><td class="line-comments">
           <div class="comment-holder js-line-comments"><review-thread-collapsible data-resolved="false">
           </review-thread-collapsible></div></td></tr>`
      : '';
    const annotation = file.annotation
      ? `<tr class="js-inline-annotations"><td><div class="check-annotation"></div></td></tr>`
      : '';
    return `
      <copilot-diff-entry data-file-path="${html(file.path)}">
        <div id="${id}" class="file js-file js-details-container" data-file-deleted="false"
             data-tagsearch-path="${html(file.path)}">
          <div class="file-header js-file-header" data-path="${html(file.path)}" data-anchor="${id}">
            <div class="file-info flex-auto min-width-0">
              <button type="button" class="btn-octicon js-details-target"></button>
              <span class="diffstat">2</span>
              <span class="Truncate">
                <a title="${html(title)}" class="Link--primary Truncate-text" href="#${id}">${html(title)}</a>
                <span><clipboard-copy value="${html(file.path)}"></clipboard-copy></span>
              </span>
            </div>
            <div class="file-actions"></div>
          </div>
          <div class="js-file-content"><table class="diff-table"><tbody>
            <tr><td class="blob-code">changed</td></tr>${comment}${annotation}
          </tbody></table></div>
        </div>
      </copilot-diff-entry>`;
  };

  const treeFile = (file: FileFixture) => `
    <li id="file-tree-item-diff-${digest(file.path)}" class="ActionList-item js-tree-node"
        role="treeitem" data-tree-entry-type="file">
      <span data-filterable-item-text hidden>${html(file.path)}</span>
      <a class="ActionList-content" href="#diff-${digest(file.path)}">
        <span class="ActionList-item-label"> ${html(basename(file.path))} </span>
        <span class="ActionList-item-visual"><svg class="octicon ${
          file.previousPath ? 'octicon-diff-renamed' : 'octicon-diff-modified'
        }"></svg></span>
      </a>
    </li>`;
  const treeDirectory = (directory: Directory): string =>
    [
      ...directory.directories.map(
        (child) => `
    <li class="ActionList-item ActionList-item--hasSubItem js-tree-node" role="treeitem"
        data-tree-entry-type="directory" data-test-path="${html(child.path)}">
      <button class="ActionList-content" aria-expanded="true" type="button">
        <span class="ActionList-item-label"> ${html(child.name)} </span>
      </button>
      <ul class="ActionList ActionList--subGroup" role="group">${treeDirectory(child)}</ul>
    </li>`,
      ),
      ...directory.files.map(treeFile),
    ].join('');

  const settings = (size: string) => `
    <details class="diffbar-item details-reset details-overlay position-relative text-center">
      <summary role="button" aria-expanded="false">
        <svg aria-label="Diff settings" role="img" class="octicon octicon-gear"></svg>
      </summary>
      <div><div class="Popover position-absolute"><div class="Popover-message Box">
        <h5>Diff view</h5>
        <form action="/${owner}/${repo}/pull/${number}/diffview" method="post">
          <input type="radio" name="diff" id="diff_unified${size}" value="unified" checked> Unified
          <input type="radio" name="diff" id="diff_split${size}" value="split"> Split
          <button type="submit" class="btn-sm btn">Apply and reload</button>
        </form>
      </div></div></div>
    </details>`;

  return load(
    `<!DOCTYPE html><html><head></head><body class="logged-out">
      <div class="gh-header-meta">
        <a class="author" href="/${owner}">${owner}</a> wants to merge 3 commits into
        <span title="${owner}/${repo}:${html(base)}" class="commit-ref css-truncate base-ref">
          <a title="${owner}/${repo}:${html(base)}" href="/${owner}/${repo}/tree/${html(base)}">
            <span class="css-truncate-target">${html(base)}</span></a></span>
        from
        <span title="${owner}/${repo}:topic" class="commit-ref css-truncate head-ref">
          <a title="${owner}/${repo}:topic" href="/${owner}/${repo}/tree/topic">
            <span class="css-truncate-target">topic</span></a></span>
      </div>
      <div class="pr-toolbar"><div class="diffbar">
        <div class="hide-sm hide-md">${settings('_lg')}</div>
        <div class="hide-lg hide-xl">${settings('')}</div>
      </div></div>
      <file-tree><nav><ul class="ActionList ActionList--tree" role="tree">
        ${treeDirectory(tree(fixture.files))}
      </ul></nav></file-tree>
      <div id="files" class="diff-view js-diff-container">
        <div class="js-file-filter-blankslate" hidden></div>
        <div class="js-diff-progressive-container">
          ${fixture.files
            .filter((file) => !file.notLoaded)
            .map(diff)
            .join('')}
        </div>
      </div>
    </body></html>`,
    page,
    'files',
  );
}
