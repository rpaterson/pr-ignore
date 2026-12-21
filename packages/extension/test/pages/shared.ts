/**
 * Shared parts of the pages that tests run against. These are marked up like GitHub's two
 * "Files changed" pages, reduced to what PR Ignore reads and touches; the markup follows
 * pages saved from github.com.
 */
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';

export interface FileFixture {
  path: string;
  /** Makes the change a rename from this path. */
  previousPath?: string;
  /** Adds a review conversation to the diff. */
  comment?: boolean;
  /** Adds a check annotation to the diff. */
  annotation?: boolean;
  /** Leaves the diff out, as for files GitHub has not loaded yet. */
  notLoaded?: boolean;
}

export interface PageFixture {
  owner?: string;
  repo?: string;
  number?: number;
  base?: string;
  files: FileFixture[];
}

export function digest(path: string): string {
  return createHash('sha256').update(path).digest('hex');
}

export const html = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Groups paths into the nested directories of a file tree. */
export interface Directory {
  name: string;
  path: string;
  directories: Directory[];
  files: FileFixture[];
}

export function tree(files: FileFixture[]): Directory {
  const root: Directory = { name: '', path: '', directories: [], files: [] };
  for (const file of files) {
    let directory = root;
    for (const name of file.path.split('/').slice(0, -1)) {
      let child = directory.directories.find((candidate) => candidate.name === name);
      if (!child) {
        child = { name, path: `${directory.path}${name}/`, directories: [], files: [] };
        directory.directories.push(child);
      }
      directory = child;
    }
    directory.files.push(file);
  }
  return root;
}

export const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function load(
  html: string,
  { owner, repo, number }: Required<Omit<PageFixture, 'files'>>,
  tab: string,
) {
  return new JSDOM(html, {
    url: `https://github.com/${owner}/${repo}/pull/${number}/${tab}`,
    pretendToBeVisual: true,
  });
}

export function defaults(fixture: PageFixture): Required<Omit<PageFixture, 'files'>> {
  return {
    owner: fixture.owner ?? 'octo',
    repo: fixture.repo ?? 'demo',
    number: fixture.number ?? 7,
    base: fixture.base ?? 'main',
  };
}
