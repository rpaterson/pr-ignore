(async () => {
  if (!document.documentElement.hasAttribute('data-probe-loaded')) document.documentElement.setAttribute('data-probe-loaded', String(Date.now()));
  const out = {};
  const [, owner, repo] = location.pathname.split('/');
  const base = `https://github.com/${owner}/${repo}`;
  try {
    const r = await fetch(`${base}/tree/master`, { headers: { Accept: 'application/json' } });
    const j = await r.json();
    const refInfo = j?.payload?.codeViewTreeRoute?.refInfo ?? j?.payload?.refInfo;
    out.treeJson = { status: r.status, payloadKeys: Object.keys(j?.payload ?? {}), refInfo };
    const oid = refInfo?.currentOid;
    if (oid) {
      const t = await fetch(`${base}/tree-list/${oid}`, { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
      const tj = await t.json();
      out.treeList = { status: t.status, count: tj.paths?.length, prignores: tj.paths?.filter((p) => p.endsWith('.prignore')) };
      const raw = await fetch(`${base}/raw/${oid}/packages/app/.prignore`);
      out.rawByOid = { status: raw.status, host: new URL(raw.url).host, text: (await raw.text()).slice(0, 80) };
    }
  } catch (e) { out.error = String(e); }
  document.documentElement.setAttribute('data-probe', JSON.stringify(out));
})();
