import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiffRoute, routeKey } from '../src/routes.ts';

test('recognizes the pages of a pull request that show a diff', () => {
  const route = { owner: 'octo', repo: 'demo', number: 7 };
  for (const path of [
    '/octo/demo/pull/7/files',
    '/octo/demo/pull/7/files/',
    '/octo/demo/pull/7/changes',
    '/octo/demo/pull/7/files/0123abc..4567def',
    '/octo/demo/pull/7/changes/0123abc',
    '/octo/demo/pull/7/commits/0123456789abcdef0123456789abcdef01234567',
  ]) {
    assert.deepEqual(parseDiffRoute(path), route, path);
  }
});

test('ignores every other page', () => {
  for (const path of [
    '/',
    '/octo/demo',
    '/octo/demo/pulls',
    '/octo/demo/pull/7',
    '/octo/demo/pull/7/commits',
    '/octo/demo/pull/7/checks',
    '/octo/demo/pull/7/filesystem',
    '/octo/demo/issues/7/files',
    '/octo/demo/blob/main/pull/7/files',
  ]) {
    assert.equal(parseDiffRoute(path), undefined, path);
  }
});

test('names a pull request uniquely', () => {
  assert.equal(routeKey({ owner: 'octo', repo: 'demo', number: 7 }), 'octo/demo#7');
});
