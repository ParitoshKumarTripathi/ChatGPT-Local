// ChatGPT Local - in-page backup collector.
// Run inside a logged-in https://chatgpt.com tab (Claude pastes this via its
// browser tool). It saves the conversation exactly as the backend API returns
// it, plus project info, model list, canvas docs and every input/output file.
//
//   const summary = await cglBackup('<conversation id>');   // collects into memory
//   cglSubmit();   // multipart POST to tools/receiver.py (navigates the tab)
//
// Several chats without reloading the page (paced to stay clear of rate limits):
//   cglBackupMany([[cid, url], ...], {pauseMs: 15000});   // progress in window.__cglBatch
//   cglSubmit();   // one form POST for the whole batch
//
// Pacing options (both functions): concurrency (default 6 single / 2 batch), gap (ms before each request).
// 429 and 5xx responses are retried with backoff (Retry-After honoured); a 401 refreshes the session once.
//
// Output layout (under chats/):
//   <cid>/conversation.json      raw /backend-api/conversation/<cid>
//   <cid>/project.json           raw /backend-api/gizmos/<gizmo_id> (if in a project)
//   <cid>/extras/models.json     raw /backend-api/models (slug -> display name)
//   <cid>/extras/textdocs.json   raw canvas documents (if any)
//   <cid>/files_manifest.json    every referenced file, its origin and local path
//   <cid>/input_files/           files you sent (+ project files that were cited)
//   <cid>/output_files/          files ChatGPT generated / sandbox outputs
// The receiver then moves input_files/ + output_files/ into the shared, de-duplicated files/ store and rewrites
// files_manifest.json (local_path -> store_path, sha256, local_name); see tools/filestore.py.
window.cglSleep = (ms) => new Promise((r) => setTimeout(r, ms));
window.cglBackup = async function (CID, opts = {}) {
  const cache = opts.cache || {};
  const gap = opts.gap || 0;
  const refresh = async () => {
    const sess = await fetch('/api/auth/session').then((r) => r.json());
    if (!sess.accessToken) throw new Error('not signed in to chatgpt.com');
    cache.H = { Authorization: 'Bearer ' + sess.accessToken };
  };
  if (!cache.H) await refresh();
  // fetch with pacing + retries; own=true sends the bearer token (same-origin API calls)
  const pfetch = async (u, own = true) => {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      if (gap) await cglSleep(gap);
      const r = await fetch(u, own ? { headers: cache.H } : {});
      if (r.status === 401 && own && !renewed) { renewed = true; await refresh(); continue; }
      if ((r.status === 429 || r.status >= 500) && attempt < 5) {
        const ra = parseFloat(r.headers.get('retry-after'));
        const wait = Math.min(ra > 0 ? ra * 1000 : 8000 * 2 ** attempt, 180000);
        (window.__cglLog = window.__cglLog || []).push(`${new Date().toISOString()} HTTP ${r.status}, waiting ${wait / 1000}s: ${String(u).slice(0, 90)}`);
        await cglSleep(wait);
        continue;
      }
      return r;
    }
  };
  const get = async (u) => {
    const r = await pfetch(u);
    return { ok: r.ok, status: r.status, text: await r.text() };
  };
  const conv = await get(`/backend-api/conversation/${CID}`);
  if (!conv.ok) throw new Error('conversation fetch failed: ' + conv.status);
  const c = JSON.parse(conv.text);
  const base = CID + '/';
  const out = opts.out || [];
  const firstPart = out.length;
  const addText = (p, t) => out.push({ path: base + p, blob: new Blob([t], { type: 'application/json' }) });
  addText('conversation.json', conv.text);

  if (c.gizmo_id) {
    cache.gizmos = cache.gizmos || {};
    const g = cache.gizmos[c.gizmo_id] || await get(`/backend-api/gizmos/${c.gizmo_id}`);
    if (g.ok) { cache.gizmos[c.gizmo_id] = g; addText('project.json', g.text); }
  }
  const td = await get(`/backend-api/conversation/${CID}/textdocs`);
  if (td.ok) addText('extras/textdocs.json', td.text);
  const models = cache.models || await get('/backend-api/models?history_and_training_disabled=false');
  if (models.ok) { cache.models = models; addText('extras/models.json', models.text); }

  // ---- collect every file reference ----
  const refs = new Map();
  const add = (key, ref) => { if (!refs.has(key)) refs.set(key, ref); };
  const ptrId = (p) => {
    if (!p || p.includes('#')) return null; // '#...#p_0.jpg' = internal page renders
    const m = p.match(/(file[-_][A-Za-z0-9]+)/);
    return m && m[1];
  };
  const msgs = Object.values(c.mapping).map((n) => n.message).filter(Boolean)
    .sort((a, b) => (a.create_time || 0) - (b.create_time || 0));
  for (const m of msgs) {
    const role = m.author.role;
    const kind = role === 'user' ? 'input' : 'output';
    for (const a of m.metadata?.attachments || [])
      add(a.id, { file_id: a.id, kind, source: role === 'user' ? 'user_attachment' : 'tool_attachment',
        name: a.name, mime: a.mime_type || a.mimeType, size: a.size, message_id: m.id });
    for (const p of m.content?.parts || [])
      if (p && typeof p === 'object' && p.asset_pointer) {
        const id = ptrId(p.asset_pointer);
        if (id) add(id, { file_id: id, kind, source: 'asset_pointer', asset_pointer: p.asset_pointer, message_id: m.id });
      }
    for (const am of m.metadata?.aggregate_result?.messages || [])
      if (am.image_url) {
        const id = ptrId(am.image_url);
        if (id) add(id, { file_id: id, kind: 'output', source: 'code_output_image', asset_pointer: am.image_url, message_id: m.id });
      }
    for (const cr of m.metadata?.content_references || [])
      if (cr.type === 'file' && cr.id)
        add(cr.id, { file_id: cr.id, kind: 'input', source: 'project_file', name: cr.name,
          library_file_id: cr.library_file_id, message_id: m.id });
    for (const ci of m.metadata?.citations || []) {
      const md = ci.metadata;
      if (md?.type === 'file' && md.id)
        add(md.id, { file_id: md.id, kind: 'input', source: 'project_file', name: md.name, message_id: m.id });
    }
    if (role === 'assistant')
      for (const p of m.content?.parts || [])
        if (typeof p === 'string')
          for (const mm of p.matchAll(/sandbox:(\/mnt\/data\/[^\s)\]"']+)/g)) {
            let sp = mm[1];
            try { sp = decodeURIComponent(sp); } catch (_) {}
            add('sandbox:' + m.id + ':' + sp, { kind: 'output', source: 'sandbox', sandbox_path: sp,
              name: sp.split('/').pop(), message_id: m.id });
          }
  }

  // ---- download ----
  const used = new Set();
  const uniq = (dir, name) => {
    name = (name || 'file').split('/').pop().replace(/[<>:"\\|?*\x00-\x1f]/g, '_') || 'file';
    let n = name, i = 1;
    while (used.has(dir + '/' + n.toLowerCase())) {
      const dot = name.lastIndexOf('.');
      n = dot > 0 ? `${name.slice(0, dot)} (${i})${name.slice(dot)}` : `${name} (${i})`;
      i++;
    }
    used.add(dir + '/' + n.toLowerCase());
    return n;
  };
  const list = [...refs.values()];
  const manifest = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const idx = next++;
      const ref = list[idx];
      const e = { ...ref };
      try {
        const meta = ref.source === 'sandbox'
          ? await get(`/backend-api/conversation/${CID}/interpreter/download?message_id=${ref.message_id}&sandbox_path=${encodeURIComponent(ref.sandbox_path)}`)
          : await get(`/backend-api/files/download/${ref.file_id}?conversation_id=${CID}&inline=false`);
        try { e.download_meta = JSON.parse(meta.text); } catch (_) { e.download_meta = meta.text.slice(0, 500); }
        const url = e.download_meta && e.download_meta.download_url;
        if (!meta.ok || !url) throw new Error('no download url (HTTP ' + meta.status + ')');
        const abs = new URL(url, location.origin);
        const r = await pfetch(abs, abs.origin === location.origin);
        if (!r.ok) throw new Error('download HTTP ' + r.status);
        const blob = await r.blob();
        const dir = ref.kind === 'input' ? 'input_files' : 'output_files';
        e.local_path = dir + '/' + uniq(dir, e.download_meta.file_name || ref.name || ref.file_id);
        e.mime = e.mime || e.download_meta.mime_type || blob.type || null;
        e.downloaded_bytes = blob.size;
        e.status = 'ok';
        out.push({ path: base + e.local_path, blob });
      } catch (err) {
        e.status = 'error';
        e.error = String(err && err.message || err);
      }
      manifest[idx] = e;
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency || 6, list.length || 1) }, worker));

  addText('files_manifest.json', JSON.stringify({
    conversation_id: CID,
    backed_up_at: new Date().toISOString(),
    source_url: opts.sourceUrl || location.href,
    collector_version: 1,
    files: manifest,
  }, null, 2));
  window.__cglOut = out;
  const mine = out.slice(firstPart);
  const bytes = mine.reduce((s, o) => s + o.blob.size, 0);
  return {
    title: c.title, parts: mine.length, mb: +(bytes / 1048576).toFixed(1),
    ok: manifest.filter((m) => m.status === 'ok').length,
    errors: manifest.filter((m) => m.status !== 'ok').map((m) => [m.source, m.name || m.file_id, m.error]),
    bySource: manifest.reduce((a, m) => ((a[m.source] = (a[m.source] || 0) + 1), a), {}),
  };
};

window.cglBackupMany = async function (items, opts = {}) {
  const st = window.__cglBatch = { total: items.length, done: [], failed: [], current: null, finished: false, results: {} };
  const cache = {}, out = [];
  window.__cglOut = out;
  for (let i = 0; i < items.length; i++) {
    const [cid, url] = Array.isArray(items[i]) ? items[i] : [items[i]];
    st.current = cid;
    try {
      st.results[cid] = await cglBackup(cid, { concurrency: 2, gap: 250, ...opts, cache, out, sourceUrl: url });
      st.done.push(cid);
    } catch (e) {
      st.failed.push([cid, String((e && e.message) || e)]);
    }
    st.mb = +(out.reduce((s, o) => s + o.blob.size, 0) / 1048576).toFixed(1);
    if (i < items.length - 1) await cglSleep(opts.pauseMs ?? 15000);
  }
  st.current = null;
  st.finished = true;
  return st;
};

window.cglSubmit = function (port = 8765) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.enctype = 'multipart/form-data';
  form.action = `http://127.0.0.1:${port}/upload`;
  for (const { path, blob } of window.__cglOut) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.name = path;
    const dt = new DataTransfer();
    dt.items.add(new File([blob], path.split('/').pop(), { type: blob.type || 'application/octet-stream' }));
    inp.files = dt.files;
    form.appendChild(inp);
  }
  document.body.appendChild(form);
  form.submit();
};
