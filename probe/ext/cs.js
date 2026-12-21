(async () => {
  const out = {};
  const [, owner, repo] = location.pathname.split('/');
  const base = `https://github.com/${owner}/${repo}`;
  const tryFetch = async (name, url, init) => {
    try {
      const r = await fetch(url, init);
      const t = await r.text();
      out[name] = { status: r.status, host: new URL(r.url).host, type: r.headers.get('content-type'), length: t.length, head: t.slice(0, 120) };
    } catch (e) { out[name] = { error: String(e) }; }
  };
  const xhr = { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } };
  await tryFetch('treeListBranch', `${base}/tree-list/master`, xhr);
  await tryFetch('rawRoot', `${base}/raw/master/.prignore`);
  await tryFetch('rawNested', `${base}/raw/master/packages/app/.prignore`);
  await tryFetch('rawMissing', `${base}/raw/master/src/.prignore`);
  document.documentElement.setAttribute('data-probe', JSON.stringify(out));
})();
