import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type PreferenceStorage, Settings } from '../src/settings.ts';

function stores() {
  const saved: Record<string, unknown> = {};
  const preferences: PreferenceStorage = {
    get: async () => ({ ...saved }),
    set: async (items) => void Object.assign(saved, items),
  };
  const tab = new Map<string, string>();
  const tabStorage = {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => void tab.set(key, value),
    removeItem: (key: string) => void tab.delete(key),
  };
  return { saved, preferences, tabStorage };
}

test('hides ignored files unless told otherwise', async () => {
  const { preferences, tabStorage } = stores();
  const settings = new Settings(preferences, tabStorage);
  await settings.load();
  assert.equal(settings.mode('octo/demo#7'), 'hide');
});

test('remembers "Always show" for every pull request', async () => {
  const { saved, preferences, tabStorage } = stores();
  const settings = new Settings(preferences, tabStorage);
  await settings.select('octo/demo#7', 'show');
  assert.equal(settings.mode('octo/demo#7'), 'show');
  assert.equal(settings.mode('octo/demo#8'), 'show');

  const later = new Settings(preferences, stores().tabStorage);
  await later.load();
  assert.equal(later.mode('octo/other#1'), 'show');
  assert.deepEqual(saved, { ignoredFiles: 'show' });
});

test('shows the files of one pull request only, and only in this tab', async () => {
  const { saved, preferences, tabStorage } = stores();
  const settings = new Settings(preferences, tabStorage);
  await settings.select('octo/demo#7', 'show');
  await settings.select('octo/demo#7', 'show-once');
  assert.equal(settings.mode('octo/demo#7'), 'show-once');
  assert.equal(settings.mode('octo/demo#8'), 'hide');
  assert.deepEqual(saved, { ignoredFiles: 'hide' });

  const otherTab = new Settings(preferences, stores().tabStorage);
  await otherTab.load();
  assert.equal(otherTab.mode('octo/demo#7'), 'hide');
});

test('"Always hide" ends the exception for a pull request', async () => {
  const { preferences, tabStorage } = stores();
  const settings = new Settings(preferences, tabStorage);
  await settings.select('octo/demo#7', 'show-once');
  await settings.select('octo/demo#7', 'hide');
  assert.equal(settings.mode('octo/demo#7'), 'hide');
});

test('works for the page when the preference cannot be saved or read', async () => {
  const broken: PreferenceStorage = {
    get: () => Promise.reject(new Error('Extension context invalidated')),
    set: () => Promise.reject(new Error('Extension context invalidated')),
  };
  const settings = new Settings(broken, stores().tabStorage);
  await settings.load();
  assert.equal(settings.mode('octo/demo#7'), 'hide');
  await settings.select('octo/demo#7', 'show');
  assert.equal(settings.mode('octo/demo#7'), 'show');
});
