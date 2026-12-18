/* ChatGPT Local — view-only portal. Renders raw ChatGPT backend JSON (chats/<id>/conversation.json). */
(() => {
  'use strict';

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
  const getJSON = async (u) => {
    const r = await fetch(u);
    // a portal started before an update answers new /api/ requests with its page instead of data
    if (u.startsWith('/api/') && (r.status === 404 || /text\/html/.test(r.headers.get('content-type') || ''))) throw new Error('the portal was updated while it was running. Double-click “ChatGPT Local.bat” to load the new version, then refresh this page.');
    if (!r.ok) throw new Error(u + ' ' + r.status);
    return r.json();
  };

  const P = {
    panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    library: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.2h7.4A2.5 2.5 0 0 1 21 9.7v7.8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.2c-.5.4-1.3 0-1.3-.6V17A2.5 2.5 0 0 1 4 14.5z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.2"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    file: '<path d="M7 3h7l5 5v11.5A1.5 1.5 0 0 1 17.5 21h-10A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3z"/><path d="M14 3v5h5"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 9 3 3-3 3M12.5 15H17"/>',
    tool: '<path d="M14.5 6.5a4 4 0 0 0-5.4 5.1L4 16.7V20h3.3l5.1-5.1a4 4 0 0 0 5.1-5.4l-2.4 2.4-2.6-.4-.4-2.6z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4"/>',
    wrap: '<path d="M4 6h16M4 12h12.5a3.5 3.5 0 0 1 0 7H13m0 0 2-2m-2 2 2 2M4 18h5"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    dots: '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    share: '<path d="M12 3.5v11"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 12.5v5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-5"/>',
    folderOpen: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.2h6.4A2.5 2.5 0 0 1 20 9.7V11"/><path d="M3.2 18.4 5.6 12a2 2 0 0 1 1.9-1.3h12.4a1.2 1.2 0 0 1 1.1 1.6l-2.2 6.1A2.4 2.4 0 0 1 16.5 20h-12a1.4 1.4 0 0 1-1.3-1.6z"/>',
    star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/>',
    prompts: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.2c-.5.4-1.3 0-1.3-.6V17A2.5 2.5 0 0 1 4 14.5z"/><path d="M8 8.8h8M8 12.2h5"/>',
    power: '<path d="M12 3v8"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  };
  const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

  const fmtTime = (ts) => (ts ? new Date(ts * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const fmtDate = (ts) => {
    if (!ts) return '';
    const d = new Date(ts * 1000), now = new Date();
    return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const fmtBytes = (n) => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const dateGroup = (ts) => {
    const d = new Date(ts * 1000), now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = (day(now) - day(d)) / 86400000;
    if (diff < 1) return 'Today';
    if (diff < 2) return 'Yesterday';
    if (diff < 7) return 'Previous 7 Days';
    if (diff < 30) return 'Previous 30 Days';
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  };
  function toast(msg, ms = 1400) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }
  async function copyText(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    if (btn) { const old = btn.innerHTML; btn.innerHTML = icon('check', 'i-sm'); setTimeout(() => (btn.innerHTML = old), 1500); }
  }

  const ext = (name) => ((name || '').split('.').pop() || '').toLowerCase();
  const TEXT_EXT = new Set('txt md markdown py js mjs ts tsx jsx json csv tsv html htm css scss c h cpp hpp cc java kt rs go rb php sh bash zsh ps1 bat yaml yml toml xml tex log ini cfg sql r m swift lua pl dart vue svelte'.split(' '));
  function kindOf(name, mime) {
    const e = ext(name); mime = mime || '';
    if (mime.startsWith('image/') || /^(png|jpe?g|gif|webp|bmp|svg|avif)$/.test(e)) return 'image';
    if (mime === 'application/pdf' || e === 'pdf') return 'pdf';
    if (mime.startsWith('video/') || /^(mp4|webm|mov|m4v)$/.test(e)) return 'video';
    if (mime.startsWith('audio/') || /^(mp3|wav|ogg|m4a|flac|aac)$/.test(e)) return 'audio';
    if (mime.startsWith('text/') || TEXT_EXT.has(e)) return 'text';
    return 'other';
  }
  function fileBadge(name, mime) {
    const e = ext(name), k = kindOf(name, mime);
    if (k === 'pdf') return ['pdf', 'PDF'];
    if (/^(docx?|odt|rtf|pages)$/.test(e)) return ['doc', 'Document'];
    if (/^(xlsx?|csv|tsv|ods|numbers)$/.test(e)) return ['sheet', 'Spreadsheet'];
    if (/^(pptx?|key|odp)$/.test(e)) return ['doc', 'Presentation'];
    if (/^(zip|tar|gz|7z|rar)$/.test(e)) return ['zip', 'Archive'];
    if (k === 'image') return ['img', 'Image'];
    if (k === 'text') return ['code', e ? e.toUpperCase() : 'Text'];
    return ['other', e ? e.toUpperCase() : 'File'];
  }

  // ---------- state ----------
  const S = { convs: [], byId: {}, cache: new Map(), branchSel: {}, root: '', stars: new Set() };
  let REG = []; // files referenced by rendered DOM (data-file = index)
  const reg = (f) => (REG.push(f), REG.length - 1);

  // ---------- markdown + math ----------
  const md = window.markdownit({ html: false, linkify: true, breaks: false, typographer: false });
  md.renderer.rules.fence = (tokens, idx) => {
    const t = tokens[idx];
    const info = (t.info || '').trim();
    return codeBlock(t.content, info.split(/\s+/)[0], { info });
  };
  md.renderer.rules.code_block = (tokens, idx) => codeBlock(tokens[idx].content, '');
  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>';
  md.renderer.rules.table_close = () => '</table></div>';
  const linkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
    const t = tokens[idx];
    const href = t.attrGet('href') || '';
    if (href.startsWith('sandbox:')) {
      const f = env && env.resolveSandbox ? env.resolveSandbox(href.slice(8)) : null;
      if (f) { t.attrSet('href', f.url); t.attrSet('data-file', String(reg(f))); t.attrJoin('class', 'sandbox-link'); }
      else { t.attrSet('href', '#'); t.attrSet('title', 'File not in backup: ' + href); t.attrSet('data-missing', '1'); t.attrJoin('class', 'sandbox-link'); }
      return linkOpen(tokens, idx, opts, env, self) + icon(f && kindOf(f.name, f.mime) === 'image' ? 'image' : 'file', 'i-sm');
    } else if (/^https?:/i.test(href)) {
      t.attrSet('target', '_blank'); t.attrSet('rel', 'noopener noreferrer');
    }
    return linkOpen(tokens, idx, opts, env, self);
  };
  const imageRule = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const t = tokens[idx];
    const src = t.attrGet('src') || '';
    if (src.startsWith('sandbox:') && env && env.resolveSandbox) {
      const f = env.resolveSandbox(src.slice(8));
      if (f) { t.attrSet('src', f.url); t.attrSet('data-file', String(reg(f))); }
    }
    t.attrSet('loading', 'lazy');
    return imageRule(tokens, idx, opts, env, self);
  };

  function codeBlock(code, lang, opts = {}) {
    code = code.replace(/\n$/, '');
    if (lang === 'mermaid') {
      return `<div class="codeblock mermaid-block"><div class="mermaid-tools"><button class="cb-btn" data-mermaid-toggle title="Show code">${icon('code', 'i-sm')}</button><button class="cb-btn" data-copy-code title="Copy code">${icon('copy', 'i-sm')}</button></div><div class="mermaid-view" data-mermaid="${esc(code)}"><div class="mermaid-loading">Rendering diagram…</div></div><pre hidden><code class="hljs">${esc(code)}</code></pre></div>`;
    }
    let html, label = lang || '';
    try {
      if (lang && hljs.getLanguage(lang)) html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      else if (code.length < 20000) {
        const r = hljs.highlightAuto(code, ['python', 'bash', 'javascript', 'typescript', 'json', 'c', 'cpp', 'java', 'sql', 'xml', 'css', 'verilog', 'latex', 'markdown', 'yaml']);
        html = r.value;
        if (!label && r.language && r.relevance >= 6) label = r.language;
      } else html = esc(code);
    } catch (_) { html = esc(code); }
    const tools = `<button class="cb-btn" data-wrap title="Enable word wrap">${icon('wrap', 'i-sm')}</button><button class="cb-btn" data-copy-code title="Copy code">${icon('copy', 'i-sm')}</button>`;
    const kind = previewKind(lang, code);
    if (kind) {
      // ChatGPT-style preview card: svg/vega/mermaid start as the picture, the rest start as code
      const info = opts.info || '';
      const auto = AUTO_PREVIEW.has(kind) || /preview/i.test(info.split(/\s+/).slice(1).join(' '));
      const label = PREVIEW_LABEL[kind] || lang || kind;
      return `<div class="codeblock preview-block pv-${kind}" data-preview-kind="${kind}" data-code="${esc(code)}"${auto ? ' data-auto' : ''}>`
        + `<div class="cb-head"><span class="pv-label">${icon('code', 'i-sm')}${esc(label)}</span><span class="cb-tools">`
        + `<button class="cb-btn cb-preview-btn" data-code-preview title="${auto ? 'Show code' : 'Show preview'}">${auto ? 'Code' : 'Preview'}</button>${tools}</span></div>`
        + `<div class="pv-view"${auto ? '' : ' hidden'}></div><pre${auto ? ' hidden' : ''}><code class="hljs">${html}</code></pre></div>`;
    }
    return `<div class="codeblock"><div class="cb-head"><span>${esc(label || 'plaintext')}</span><span class="cb-tools"><button class="cb-btn" data-wrap title="Enable word wrap">${icon('wrap', 'i-sm')}</button><button class="cb-btn" data-copy-code title="Copy code">${icon('copy', 'i-sm')}</button></span></div><pre><code class="hljs">${html}</code></pre></div>`;
  }

  // ---------- code-block previews (same rules as chatgpt.com's previewLanguage) ----------
  const SVG_START = /^\uFEFF?\s*(?:<\?xml\b[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+svg\b[^>]*>\s*)?<svg\b/i;
  const VEGA_SCHEMA = /"\$schema"\s*:\s*"https:\/\/vega\.github\.io\/schema\/(vega-lite|vega)\/v\d+[^"]*\.json"/;
  const AUTO_PREVIEW = new Set(['svg', 'vega', 'vega-lite']);
  const PREVIEW_LABEL = { svg: 'svg', html: 'html', react: 'react', recharts: 'recharts', threejs: 'three.js', vega: 'vega', 'vega-lite': 'vega-lite' };
  /** Which preview a fenced block gets: svg | html | react | recharts | threejs | vega | vega-lite | null. */
  function previewKind(lang, code) {
    const l = (lang || '').toLowerCase();
    const isSvg = SVG_START.test(code);
    if (l === 'html' || l === 'xhtml' || l === 'htm') return isSvg ? 'svg' : 'html';
    if (l === 'xml' || l === '') return isSvg ? 'svg' : null;
    if (['svg', 'recharts', 'threejs', 'vega', 'vega-lite'].includes(l)) return l;
    if (l === 'vegalite') return 'vega-lite';
    if (l === 'json') { const m = VEGA_SCHEMA.exec(code); return m ? m[1] : null; }
    const exportsDefault = /\bexport\s+default\b/.test(code);
    if (l === 'react') return exportsDefault ? 'react' : null;
    if (/^(js|jsx|mjs|cjs|javascript|ts|tsx|cts|mts|typescript)$/.test(l)) {
      return exportsDefault && /\bfrom\s+['"]react['"]|\brequire\(\s*['"]react['"]\s*\)/.test(code) ? 'react' : null;
    }
    return null;
  }

  // Previews run in an iframe sandboxed WITHOUT allow-same-origin, so they can't reach the portal page or its API.
  // Such an opaque-origin frame is also not allowed to load anything from localhost, so the portal fetches the
  // offline libraries itself and hands their source to the frame with postMessage; the frame runs them inline.
  const PREVIEW_LIBS = {
    vega: ['vega.min.js', 'vega-lite.min.js', 'vega-embed.min.js'],
    react: ['react.production.min.js', 'react-dom.production.min.js', 'prop-types.min.js', '=window.react=window.React;',
      'Recharts.js', 'lucide-react.min.js', 'three.min.js', 'babel.min.js', 'tailwind.browser.js'],
  };
  const libCache = new Map();
  function previewLib(f) {
    if (f[0] === '=') return Promise.resolve(f.slice(1));
    if (!libCache.has(f)) {
      libCache.set(f, fetch('/vendor/preview/' + f).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${f}: HTTP ${r.status}`)))));
      libCache.get(f).catch(() => libCache.delete(f));
    }
    return libCache.get(f);
  }
  const inlineData = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const PREVIEW_SHELL = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0}'
    + 'body{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#fff;color:#0d0d0d}'
    + '#cgl-err{white-space:pre-wrap;color:#b42318;background:#fef3f2;border:1px solid #fecdca;border-radius:8px;padding:10px 12px;margin:12px;font:12px/1.5 ui-monospace,Consolas,monospace}'
    + '#cgl-wait{color:#8f8f8f;font-size:13px;padding:16px}</style>'
    + '<script>window.__cglErr=function(e){var d=document.getElementById("cgl-err")||document.body.appendChild(Object.assign(document.createElement("pre"),{id:"cgl-err"}));'
    + 'd.textContent+=(d.textContent?"\\n\\n":"")+String(e&&e.stack||e&&e.message||e)};'
    + 'addEventListener("error",function(e){__cglErr(e.error||e.message)});addEventListener("unhandledrejection",function(e){__cglErr(e.reason)});'
    + 'addEventListener("message",function m(e){var d=e.data;if(!d||d.cgl!==1)return;removeEventListener("message",m);'
    + 'var w=document.getElementById("cgl-wait");if(w)w.remove();if(d.error)return __cglErr(d.error);'
    + 'd.libs.concat([d.run]).forEach(function(t){var s=document.createElement("script");s.textContent=t;document.head.appendChild(s)})});</script>';

  /** What runs in the frame once the libraries are in: [body html, library list, runner script]. */
  function previewProgram(kind, code) {
    if (kind === 'vega' || kind === 'vega-lite') {
      return ['<style>#v{width:100%}#v.vega-embed{display:block}</style><div style="padding:12px 16px"><div id="v"></div></div>', PREVIEW_LIBS.vega,
        `(function(){var src=${inlineData(code)},spec;try{spec=JSON.parse(src)}catch(e){spec=(0,eval)('('+src+')')}`
        + `vegaEmbed('#v',spec,{mode:${inlineData(kind)},actions:false,renderer:'svg'}).catch(__cglErr)})()`];
    }
    // react / recharts / threejs: compile with Babel (JSX + TypeScript + ES modules -> CommonJS), then render the
    // default export. Imports resolve to the offline libraries; anything else (shadcn/ui, framer-motion, ...) gets
    // a pass-through stand-in so the rest of the component still renders.
    return ['<div id="root"></div>', PREVIEW_LIBS.react, `(function(){
var src=${inlineData(code)};
var R=window.React;
function passthrough(tag){return function(p){var q=Object.assign({},p);var as=q.asChild?R.Fragment:tag;['asChild','initial','animate','exit','transition','variants','whileHover','whileTap','whileInView','layout','layoutId'].forEach(function(k){delete q[k]});return R.createElement(as,as===R.Fragment?null:q,p&&p.children)}}
function stub(name){var cache={};return new Proxy({__esModule:true},{get:function(t,k){if(k in t)return t[k];if(typeof k!=='string')return undefined;
  if(k==='default')return t.default=stub(name+'.default');
  if(k==='motion'||k==='m')return t[k]=new Proxy({},{get:function(_,tag){return cache[tag]=cache[tag]||passthrough(tag)}});
  if(k==='AnimatePresence')return function(p){return R.createElement(R.Fragment,null,p.children)};
  if(/^use[A-Z]/.test(k))return function(){return {}};
  if(/^[a-z]/.test(k))return function(){return ''};
  return cache[k]=cache[k]||passthrough('div')}})}
var mods={'react':R,'react-dom':ReactDOM,'react-dom/client':ReactDOM,'prop-types':window.PropTypes,'recharts':window.Recharts,'lucide-react':window.LucideReact,'three':window.THREE};
function req(n){if(mods[n])return mods[n];console.warn('[preview] not available offline: '+n);return mods[n]=stub(n)}
try{
  var out=Babel.transform(src,{filename:'App.tsx',presets:[['react',{runtime:'classic'}],['typescript',{isTSX:true,allExtensions:true}]],plugins:['transform-modules-commonjs']}).code;
  var module={exports:{}};
  new Function('require','module','exports','React',out)(req,module,module.exports,R);
  var C=module.exports.default||(typeof module.exports==='function'?module.exports:null);
  if(typeof C==='function'||(C&&C.$$typeof))ReactDOM.createRoot(document.getElementById('root')).render(R.createElement(C));
}catch(e){__cglErr(e)}
})()`];
  }

  /** Fill a preview card's view (lazily: only when it is shown). */
  function fillPreview(cb) {
    const view = cb.querySelector('.pv-view');
    if (!view || view.dataset.done) return;
    view.dataset.done = '1';
    const kind = cb.dataset.previewKind, code = cb.dataset.code || '';
    if (kind === 'svg') {
      // drawn as an image like chatgpt.com does (an <img> never runs the SVG's scripts)
      let svg = code;
      if (!/<svg\b[^>]*\bxmlns\s*=/.test(svg)) svg = svg.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
      view.innerHTML = `<img class="pv-svg" alt="Image generated by the assistant" src="data:image/svg+xml;utf8,${encodeURIComponent(svg)}">`;
      return;
    }
    const fr = document.createElement('iframe');
    fr.className = 'pv-frame';
    fr.setAttribute('sandbox', 'allow-scripts allow-modals allow-popups allow-forms');
    fr.setAttribute('referrerpolicy', 'no-referrer');
    fr.title = (PREVIEW_LABEL[kind] || kind) + ' preview';
    if (kind === 'html') fr.srcdoc = code;
    else {
      const [body, libs, run] = previewProgram(kind, code);
      fr.srcdoc = PREVIEW_SHELL + body + '<div id="cgl-wait">Loading preview…</div>';
      fr.addEventListener('load', () => {
        Promise.all(libs.map(previewLib))
          .then((texts) => ({ cgl: 1, libs: texts, run }), (e) => ({ cgl: 1, error: 'Preview libraries failed to load: ' + e.message }))
          .then((msg) => fr.contentWindow && fr.contentWindow.postMessage(msg, '*'));
      }, { once: true });
    }
    view.appendChild(fr);
  }
  function renderPreviews(root) { $$('.preview-block[data-auto]', root).forEach(fillPreview); }

  const CITE_RE = /(\w+)([\s\S]*?)/g;
  function cleanMarkers(s) {
    return s.replace(CITE_RE, (m, kind, body) => {
      if (kind === 'entity') { try { const a = JSON.parse(body); return a[1] != null ? String(a[1]) : ''; } catch (_) { return ''; } }
      return '';
    }).replace(/[-]/g, '');
  }

  function renderKatex(tex, display) {
    try { return katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false, strict: 'ignore', trust: false }); }
    catch (_) { return `<code>${esc(tex)}</code>`; }
  }

  /**
   * Render ChatGPT markdown: citations -> pills, math (\( \), \[ \], $$ $$) -> KaTeX,
   * sandbox: links -> local files. Math is lifted out before markdown so backslashes survive.
   */
  function sandboxEnv(ctx) {
    return { resolveSandbox: ctx && ctx.d ? (p) => { const f = resolveSandbox(ctx.d, ctx.msg, p); if (f && ctx.collect && !ctx.collect.includes(f)) ctx.collect.push(f); return f; } : null };
  }

  function renderMarkdown(src, ctx = {}) {
    if (!src) return '';
    const store = [];
    const ph = (html) => `MDPH${store.push(html) - 1}X`;

    // 1) content references (citations etc.) → placeholders / alt text
    const refs = (ctx.msg && ctx.msg.metadata && ctx.msg.metadata.content_references) || [];
    for (const r of refs) {
      // matched_text is replaced everywhere it occurs, so skip whitespace-only ones (a sources_footnote can be ' ')
      if (!r || !r.matched_text || !r.matched_text.trim() || !src.includes(r.matched_text)) continue;
      if (r.type === 'client_defined_widget') continue; // wraps a normal fenced block; keep the source
      let rep = '';
      if (r.type === 'file') {
        const f = ctx.d && ctx.d.fileById[r.id];
        const tip = (r.name || '') + (r.snippet ? '\n\n' + r.snippet.trim() : '');
        rep = ph(`<a class="cite" href="${f ? esc(f.url) : '#'}" ${f ? `data-file="${reg(f)}"` : ''} title="${esc(tip)}">${icon('file', 'i-sm')}${esc(r.name || 'file')}</a>`);
      } else if (r.type === 'webpage' || r.type === 'grouped_webpages' || r.type === 'webpage_extended') {
        const item = r.items && r.items[0] ? r.items[0] : r;
        const url = item.url || r.url || '';
        let label = item.attribution || r.attribution || '';
        if (!label && url) { try { label = new URL(url).hostname.replace(/^www\./, ''); } catch (_) {} }
        rep = url ? ph(`<a class="cite" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(item.title || url)}">${esc(label || 'source')}</a>`) : '';
      } else if (r.alt && !['sources_footnote', 'hidden', 'image_v2', 'image_group', 'nav_list'].includes(r.type)) {
        rep = r.alt;
      }
      src = src.split(r.matched_text).join(rep);
    }
    src = cleanMarkers(src);

    // 1a) <CodeBlock language="x" ...>body</CodeBlock> (ChatGPT's raw form of code/mermaid blocks) → fenced code
    src = src.replace(/^([ \t]*)<CodeBlock\b([^>]*)>[ \t]*\n?([\s\S]*?)\n?[ \t]*<\/CodeBlock>[ \t]*$/gm, (m, ind, attrs, body) => {
      const lang = (/\blanguage\s*=\s*["']([^"']*)["']/.exec(attrs) || [])[1] || '';
      const ticks = Math.max(3, ...(body.match(/`+/g) || []).map((t) => t.length + 1));
      const fence = '`'.repeat(ticks);
      const extra = /\bmodel_previewable\b/.test(attrs) ? ' model_previewable' : '';
      return `\n${fence}${lang}${extra}\n${body}\n${fence}\n`;
    });

    // 1b) interactive widgets (DIL) -> mount points, rendered once the HTML is in the DOM
    if (!ctx.noDil && window.CGLDil) {
      if (ctx.msg) dilCtx.set(ctx.msg.id, { d: ctx.d, msg: ctx.msg }); // so widget text resolves sandbox: links too
      src = CGLDil.extract(src, ctx.msg ? ctx.msg.id : 'doc', ph);
    }

    // 2) protect code (fences + inline) so math extraction ignores it
    const codes = [];
    const cph = (s) => `MDCODE${codes.push(s) - 1}X`;
    src = src.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, cph);
    src = src.replace(/(`+)([^`\n]|[^`\n][^\n]*?[^`\n])\1(?!`)/g, cph);
    // <escape>X</escape> = literal X (ChatGPT uses it for "<" and friends)
    src = src.replace(/<escape>([\s\S]*?)<\/escape>/g, (m, t) => t.replace(/[\\`*_[\]<>|#~$]/g, '\\$&'));
    // 3) math → placeholders
    src = src.replace(/\\\[([\s\S]+?)\\\]/g, (m, t) => ph(renderKatex(t, true)));
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, (m, t) => ph(renderKatex(t, true)));
    src = src.replace(/\\\(([\s\S]+?)\\\)/g, (m, t) => ph(renderKatex(t, false)));
    src = src.replace(/MDCODE(\d+)X/g, (m, i) => codes[+i]);

    // 4) markdown
    let html = md.render(src, sandboxEnv(ctx));
    // a lone display-math placeholder becomes its own block
    html = html.replace(/<p>(MDPH\d+X)<\/p>/g, '$1');
    for (let k = 0; k < 3 && /MDPH\d+X/.test(html); k++) html = html.replace(/MDPH(\d+)X/g, (m, i) => store[+i]);
    return html;
  }

  /** Inline markdown + math (no paragraphs), for text inside interactive widgets. */
  function renderInline(src, ctx = {}) {
    const store = [];
    const ph = (html) => `MDPH${store.push(html) - 1}X`;
    const codes = [];
    src = src.replace(/(`+)([^`\n]|[^`\n][^\n]*?[^`\n])\1(?!`)/g, (m) => `MDCODE${codes.push(m) - 1}X`);
    src = src.replace(/\\\[([\s\S]+?)\\\]/g, (m, t) => ph(renderKatex(t, true)));
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, (m, t) => ph(renderKatex(t, true)));
    src = src.replace(/\\\(([\s\S]+?)\\\)/g, (m, t) => ph(renderKatex(t, false)));
    src = src.replace(/MDCODE(\d+)X/g, (m, i) => codes[+i]);
    let html = md.renderInline(src, sandboxEnv(ctx));
    for (let k = 0; k < 3 && /MDPH\d+X/.test(html); k++) html = html.replace(/MDPH(\d+)X/g, (m, i) => store[+i]);
    return html;
  }
  const dilCtx = new Map(); // message id -> { d, msg } for markdown inside interactive widgets
  if (window.CGLDil) CGLDil.configure({
    md: (s, key) => renderMarkdown(s, { ...(dilCtx.get(key) || {}), noDil: true }),
    inline: (s, key) => renderInline(s, dilCtx.get(key)),
    katex: renderKatex,
    chart: (el, spec) => window.CGLChart && CGLChart.mount(el, spec),
  });

  // ---------- mermaid (loaded lazily: the library is ~3 MB) ----------
  // Matches how chatgpt.com draws diagrams: mermaid "base" theme with SVG (non-HTML) labels, laid out by ELK
  // through a small wrapper layout ("cgl-flowchart") that, like ChatGPT's own wrapper, turns decisions into
  // dashed rounded boxes, pads box nodes (min height 60), trims edges for the arrowheads, puts edge labels in
  // pills and draws thin open chevron arrowheads.
  let mermaidLoad = null, mermaidLayout = 'dagre';
  const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  if (window.CGLChart) CGLChart.configure({ isDark });
  const MERMAID_PAL = {
    light: { bg: '#fcfcfc', text: '#0d0d0d', node: '#e5f3ff', nodeStroke: 'rgba(0,0,0,0.1)', nodeText: '#004f99', line: '#8f8f8f',
      soft: '#f5faff', softStroke: '#cedbe5', cluster: '#f3f3f3' },
    dark: { bg: '#212121', text: '#ececec', node: '#1b3350', nodeStroke: 'rgba(255,255,255,0.12)', nodeText: '#a8d1ff', line: '#8f8f8f',
      soft: '#182636', softStroke: '#33506d', cluster: '#2a2a2a' },
  };
  function mermaidConfig() {
    const c = MERMAID_PAL[isDark() ? 'dark' : 'light'];
    const font = getComputedStyle(document.body).fontFamily;
    const noMax = { useMaxWidth: false }; // natural size; CSS caps it at the column width
    return {
      startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'base', look: 'classic',
      fontFamily: font, htmlLabels: false, layout: mermaidLayout,
      flowchart: { ...noMax, htmlLabels: false, curve: 'rounded' },
      sequence: noMax, gantt: noMax, journey: noMax, class: noMax, state: noMax, er: noMax, pie: noMax, quadrantChart: noMax,
      xyChart: noMax, requirement: noMax, mindmap: noMax, kanban: noMax, timeline: noMax, gitGraph: noMax, c4: noMax,
      sankey: noMax, block: noMax, packet: noMax, architecture: noMax, radar: noMax,
      themeVariables: {
        darkMode: isDark(), background: c.bg, fontFamily: font, fontSize: '16px', textColor: c.text,
        primaryColor: c.node, primaryTextColor: c.text, primaryBorderColor: c.nodeStroke, lineColor: c.line,
        secondaryColor: c.soft, tertiaryColor: c.cluster, clusterBkg: c.cluster, clusterBorder: c.nodeStroke,
        edgeLabelBackground: c.bg, mainBkg: c.node, nodeBorder: c.nodeStroke,
      },
      themeCSS: `
        .node text { font-size: 14px; font-weight: 600; letter-spacing: normal; fill: ${c.nodeText}; }
        .edgeLabels text { font-size: 13px; font-weight: 600; letter-spacing: -0.08px; fill: ${c.nodeText}; }
        .node tspan[font-weight="normal"], .edgeLabels tspan[font-weight="normal"] { font-weight: 600; }
        .edgeLabel .label rect { opacity: 1; rx: 13px; ry: 13px; fill: ${c.soft}; stroke: ${c.softStroke}; stroke-width: 1px; }
        .node rect, .node circle, .node ellipse, .node polygon, .node path { fill: ${c.node}; stroke: ${c.nodeStroke}; stroke-width: 1px; }
        .node rect { rx: 16px; ry: 16px; }
        .mermaid-decision .label-container { fill: ${c.soft}; stroke: ${c.softStroke}; stroke-dasharray: 2,2; }
        .edgePaths .flowchart-link { stroke: ${c.line}; stroke-width: 1px; stroke-linecap: round; stroke-linejoin: round; }
        .marker { fill: ${c.line}; stroke: ${c.line}; }
        .cluster rect { fill: ${c.cluster}; stroke: ${c.nodeStroke}; }
        .cluster text, .cluster span { fill: ${c.text}; color: ${c.text}; }`,
    };
  }

  const DECISION_SHAPES = new Set(['diamond', 'diam', 'decision', 'question']);
  const BOX_SHAPES = new Set(['rect', 'squareRect', 'proc', 'process', 'rectangle', 'rounded', 'roundedRect', 'event']);
  /** Wrap ELK's layered layout with ChatGPT-style node, edge, label and arrowhead treatment. */
  function chatgptStyleLayout(elkLoaders) {
    const base = elkLoaders.find((l) => l.algorithm === 'elk.layered') || elkLoaders[0];
    return {
      ...base,
      name: 'cgl-flowchart',
      loader: async () => {
        const impl = await base.loader();
        return {
          async render(data, svg, helpers, ...rest) {
            for (const n of data.nodes || []) {
              if (n.isGroup) continue;
              if (DECISION_SHAPES.has(n.shape)) { n.shape = 'rect'; n.cssClasses = `${n.cssClasses || ''} mermaid-decision`; }
              if (BOX_SHAPES.has(n.shape)) { n.shape = 'rect'; n.padding = 16; n.labelPaddingX = 36; n.height = Math.max(n.height || 0, 60); }
            }
            await impl.render(data, svg, {
              ...helpers,
              // pull arrowed edge ends back (≤ 8px) so the open chevron's tip meets the node
              insertEdge(el, edge, ...more) {
                const pts = edge.points || [];
                const np = pts.map((p) => ({ ...p }));
                for (const [i, j, type] of [[0, 1, edge.arrowTypeStart], [pts.length - 1, pts.length - 2, edge.arrowTypeEnd]]) {
                  const a = pts[i], b = pts[j];
                  if (type !== 'arrow_point' || !a || !b) continue;
                  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
                  if (!len) continue;
                  const k = Math.min(8, Math.max(0, len / 2 - 4));
                  np[i] = { x: a.x + (dx / len) * k, y: a.y + (dy / len) * k };
                }
                return helpers.insertEdge(el, { ...edge, points: np }, ...more);
              },
              // edge labels sit in a pill sized around the text
              async insertEdgeLabel(el, edge) {
                const g = await helpers.insertEdgeLabel(el, edge);
                if (!edge.label || !g) return g;
                const bgRect = g.querySelector('rect.background'), text = g.querySelector('text');
                if (bgRect && text) {
                  const bb = text.getBBox(), h = Math.max(26, bb.height + 8), pad = (h - bb.height) / 2;
                  bgRect.setAttribute('x', String(bb.x - 12)); bgRect.setAttribute('y', String(bb.y - pad));
                  bgRect.setAttribute('width', String(bb.width + 24)); bgRect.setAttribute('height', String(h));
                  bgRect.style.removeProperty('stroke');
                  const box = g.getBBox();
                  edge.width = box.width; edge.height = box.height;
                  if (g.parentElement) g.parentElement.setAttribute('transform', `translate(${-box.x - box.width / 2},${-box.y - box.height / 2})`);
                }
                return g;
              },
            }, ...rest);
            mermaidChevrons(svg.node ? svg.node() : svg);
          },
        };
      },
    };
  }
  /** Thin open chevrons instead of mermaid's filled triangles. */
  function mermaidChevrons(root) {
    if (!root || !root.querySelectorAll) return;
    const g = 4.5 / Math.SQRT2, h = 4 - g;
    for (const mk of root.querySelectorAll('marker[id$="-pointEnd"], marker[id*="-pointEnd_"], marker[id$="-pointStart"], marker[id*="-pointStart_"]')) {
      const start = /pointStart/.test(mk.id);
      mk.setAttribute('viewBox', '-5 -5 10 10');
      mk.setAttribute('markerWidth', '10'); mk.setAttribute('markerHeight', '10');
      mk.setAttribute('refX', '0'); mk.setAttribute('refY', '0');
      for (const p of mk.querySelectorAll('path')) {
        p.setAttribute('d', start ? `M 0 0 L -4 0 M ${-h} ${-g} L -4 0 L ${-h} ${g}` : `M 0 0 L 4 0 M ${h} ${-g} L 4 0 L ${h} ${g}`);
        Object.assign(p.style, { fill: 'none', strokeWidth: '1', strokeDasharray: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' });
      }
    }
  }
  function mermaidFallback(v) { v.hidden = true; const cb = v.closest('.mermaid-block'); if (cb) cb.querySelector('pre').hidden = false; }
  function renderMermaid(root) {
    const views = $$('.mermaid-view:not([data-done])', root);
    if (!views.length) return;
    mermaidLoad = mermaidLoad || new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = '/vendor/mermaid/mermaid.min.js?v=11.17.2';
      sc.onload = async () => {
        try {
          const elk = (await import('/vendor/mermaid/layout-elk/mermaid-layout-elk.esm.min.mjs')).default;
          window.mermaid.registerLayoutLoaders([...elk, chatgptStyleLayout(elk)]);
          mermaidLayout = 'cgl-flowchart';
        } catch (e) { console.warn('[mermaid] ELK layout unavailable, using dagre', e); }
        res(window.mermaid);
      };
      sc.onerror = () => rej(new Error('mermaid failed to load'));
      document.head.appendChild(sc);
    });
    mermaidLoad.then(async (mm) => {
      mm.initialize(mermaidConfig());
      for (const v of views) {
        if (v.dataset.done) continue;
        v.dataset.done = '1';
        try { v.innerHTML = (await mm.render('mmd' + Math.random().toString(36).slice(2), v.dataset.mermaid)).svg; }
        catch (e) { console.warn('[mermaid]', e); mermaidFallback(v); }
      }
    }).catch(() => views.forEach(mermaidFallback));
  }

  function resolveSandbox(d, msg, p) {
    let path = p;
    try { path = decodeURIComponent(p); } catch (_) {}
    const exact = msg && d.sandbox[msg.id + '|' + path];
    if (exact) return exact;
    const base = path.split('/').pop();
    return d.sandboxByPath[path] || d.outputByName[base] || null;
  }

  // ---------- conversation model ----------
  async function loadConv(id) {
    if (S.cache.has(id)) return S.cache.get(id);
    const s = S.byId[id];
    const base = `/chats/${encodeURIComponent(s.folder)}/`;
    const [conv, manifest, models] = await Promise.all([
      getJSON(base + 'conversation.json'),
      getJSON(base + 'files_manifest.json').catch(() => ({ files: [] })),
      getJSON(base + 'extras/models.json').catch(() => null),
    ]);
    const fileById = {}, sandbox = {}, sandboxByPath = {}, outputByName = {};
    for (const f of manifest.files || []) {
      if (f.status !== 'ok' || !(f.store_path || f.local_path)) continue;
      // store_path = shared de-duplicated files/ folder (tools/filestore.py); local_path = older per-chat copy
      f.url = f.store_path ? '/' + encPath(f.store_path) : base + encPath(f.local_path);
      f.name = f.local_name || (f.store_path || f.local_path).split('/').pop();
      f.chat = s.id;
      if (f.file_id && !fileById[f.file_id]) fileById[f.file_id] = f;
      if (f.source === 'sandbox') { sandbox[f.message_id + '|' + f.sandbox_path] = f; sandboxByPath[f.sandbox_path] = f; }
      if (f.kind === 'output') outputByName[f.name] = f;
    }
    const modelTitles = {};
    for (const m of (models && models.models) || []) modelTitles[m.slug] = m.title;
    const d = { conv, manifest, fileById, sandbox, sandboxByPath, outputByName, modelTitles, base, s };
    S.cache.set(id, d);
    return d;
  }

  // If a message is not on the version of the chat being shown (an edited prompt), switch to the version that has it.
  function showBranchOf(d, mid) {
    const map = d.conv.mapping || {}, sel = S.branchSel[d.s.id] || (S.branchSel[d.s.id] = {});
    if (!map[mid] || computePath(d.conv, sel).includes(mid)) return;
    for (let n = mid; map[n] && map[map[n].parent]; n = map[n].parent) {
      const kids = (map[map[n].parent].children || []).filter((k) => map[k]);
      sel[map[n].parent] = kids.indexOf(n);
    }
  }

  function computePath(conv, sel) {
    const map = conv.mapping || {};
    const onCurrent = new Set();
    for (let n = conv.current_node, guard = 0; n && map[n] && guard < 100000; n = map[n].parent, guard++) onCurrent.add(n);
    let cur = Object.keys(map).find((k) => !map[k].parent || !map[map[k].parent]);
    const path = [];
    while (cur && map[cur] && path.length < 100000) {
      path.push(cur);
      const kids = (map[cur].children || []).filter((k) => map[k]);
      if (!kids.length) break;
      let idx = sel[cur];
      if (idx == null || idx >= kids.length) { idx = kids.findIndex((k) => onCurrent.has(k)); if (idx < 0) idx = kids.length - 1; }
      cur = kids[idx];
    }
    return path;
  }

  const ct = (m) => m && m.content && m.content.content_type;
  const partsText = (m) => ((m.content && m.content.parts) || []).filter((p) => typeof p === 'string').join('\n');
  const ptrId = (p) => { if (!p || p.includes('#')) return null; const x = p.match(/(file[-_][A-Za-z0-9]+)/); return x && x[1]; };

  function isHidden(m) {
    if (!m) return true;
    const md0 = m.metadata || {};
    if (m.author.role === 'system' || md0.is_visually_hidden_from_conversation) return true;
    return ['user_editable_context', 'model_editable_context'].includes(ct(m));
  }
  const isAnswerText = (m) => m.author.role === 'assistant' && (m.recipient || 'all') === 'all' && ['text', 'multimodal_text'].includes(ct(m)) && cleanMarkers(partsText(m)).trim() !== '';
  function genImages(m) {
    if (m.author.role === 'user') return [];
    return ((m.content && m.content.parts) || []).filter((p) => p && typeof p === 'object' && p.content_type === 'image_asset_pointer' && p.metadata && (p.metadata.dalle || p.metadata.generation));
  }

  function buildTurns(conv, path) {
    const turns = [];
    let cur = null;
    for (const nid of path) {
      const node = conv.mapping[nid];
      const m = node.message;
      if (isHidden(m)) continue;
      if (m.author.role === 'user') { cur = null; turns.push({ type: 'user', node, msg: m }); }
      else { if (!cur) { cur = { type: 'assistant', nodes: [] }; turns.push(cur); } cur.nodes.push(node); }
    }
    return turns;
  }

  function branchNav(conv, node) {
    const parent = node.parent && conv.mapping[node.parent];
    if (!parent) return '';
    const kids = (parent.children || []).filter((k) => conv.mapping[k]);
    if (kids.length < 2) return '';
    const i = kids.indexOf(node.id);
    return `<span class="branch-nav"><button data-branch="${esc(parent.id)}" data-to="${i - 1}" ${i <= 0 ? 'disabled' : ''} aria-label="Previous response">${icon('left', 'i-sm')}</button>${i + 1}/${kids.length}<button data-branch="${esc(parent.id)}" data-to="${i + 1}" ${i >= kids.length - 1 ? 'disabled' : ''} aria-label="Next response">${icon('right', 'i-sm')}</button></span>`;
  }

  function imgTile(f, w, h, extraCls = '') {
    if (!f) return `<div class="att-img ${extraCls}" title="Not in backup" style="display:grid;place-items:center;width:120px;height:120px;color:var(--text-3)">${icon('image')}</div>`;
    const dims = w && h ? ` width="${w}" height="${h}"` : '';
    return `<a class="att-img ${extraCls}" href="${esc(f.url)}" data-file="${reg(f)}" title="${esc(f.name)}"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy" decoding="async"${dims}></a>`;
  }
  function fileChip(f, name, mime) {
    const [cls, label] = fileBadge(name, mime);
    const inner = `<span class="file-icon ${cls}">${icon('file')}</span><span class="txt"><div class="fn">${esc(name)}</div><div class="ft">${esc(label)}${f && f.downloaded_bytes ? ' · ' + fmtBytes(f.downloaded_bytes) : f ? '' : ' · not in backup'}</div></span>`;
    return f ? `<a class="file-chip" href="${esc(f.url)}" data-file="${reg(f)}">${inner}</a>` : `<div class="file-chip">${inner}</div>`;
  }

  // ---------- starred prompts (saved by the server in chats/starred_prompts.json) ----------
  function starBtn(chat, mid) {
    const on = S.stars.has(mid);
    return `<button type="button" class="act star${on ? ' on' : ''}" data-star="${esc(mid)}" data-star-chat="${esc(chat)}" aria-pressed="${on}" title="${on ? 'Remove star' : 'Star this prompt'}">${icon('star', 'i-sm')}</button>`;
  }
  async function toggleStar(btn) {
    const mid = btn.dataset.star, chat = btn.dataset.starChat, on = !S.stars.has(mid);
    const paint = (v) => {
      if (v) S.stars.add(mid); else S.stars.delete(mid);
      for (const b of $$(`[data-star="${CSS.escape(mid)}"]`)) {
        b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); b.title = v ? 'Remove star' : 'Star this prompt';
      }
      if (location.pathname === '/prompts' && showPrompts.redraw) showPrompts.redraw(true);
    };
    paint(on);
    try {
      const r = await fetch('/api/star', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat, message: mid, starred: on }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
      toast(on ? 'Prompt starred' : 'Star removed');
    } catch (e) { paint(!on); toast('Could not save the star: ' + e.message, 4000); }
  }

  function renderUserTurn(turn, d) {
    const m = turn.msg;
    const images = [], files = [];
    for (const p of m.content.parts || []) {
      if (p && typeof p === 'object' && p.content_type === 'image_asset_pointer') {
        const id = ptrId(p.asset_pointer);
        images.push({ id, f: d.fileById[id], w: p.width, h: p.height });
      }
    }
    for (const a of (m.metadata && m.metadata.attachments) || []) {
      if (images.some((i) => i.id === a.id)) continue;
      const f = d.fileById[a.id];
      if (kindOf(a.name, a.mime_type) === 'image') images.push({ id: a.id, f, w: a.width, h: a.height });
      else files.push({ f, name: a.name || (f && f.name) || 'file', mime: a.mime_type });
    }
    const text = cleanMarkers(partsText(m));
    let html = `<div class="turn user" data-mid="${esc(m.id)}">`;
    if (images.length || files.length) {
      html += `<div class="user-attachments ${images.length === 1 && !files.length ? 'single' : 'multi'}">`;
      html += files.map((x) => fileChip(x.f, x.name, x.mime)).join('');
      html += images.map((x) => imgTile(x.f, images.length === 1 ? x.w : null, images.length === 1 ? x.h : null)).join('');
      html += '</div>';
    }
    if (text.trim()) {
      const long = text.length > 1200 || text.split('\n').length > 16;
      html += `<div class="user-bubble${long ? ' collapsed' : ''}">${esc(text)}</div>`;
      if (long) html += `<button class="show-more" data-expand>Show more</button>`;
    }
    html += `<div class="msg-actions"><span class="msg-meta">${esc(fmtTime(m.create_time))}</span>${branchNav(d.conv, turn.node)}${starBtn(d.s.id, m.id)}<button class="act" data-copy-msg="${esc(m.id)}" title="Copy">${icon('copy', 'i-sm')}</button></div></div>`;
    return html;
  }

  const TOOL_NAMES = { python: 'Python', 'container.exec': 'Terminal', 'container.open_image': 'Viewed image', api_tool: 'Files', web: 'Web search', browser: 'Browser', file_search: 'File search', myfiles_browser: 'File search', 'web.run': 'Web search', bio: 'Memory', 'canmore.create_textdoc': 'Canvas', 'canmore.update_textdoc': 'Canvas' };
  const toolName = (n) => TOOL_NAMES[n] || (n ? n.replace(/^[a-z]+\./, '').replace(/[_.]/g, ' ') : 'Tool');

  function stepImages(m, d) {
    const md0 = m.metadata || {}, imgs = [];
    for (const a of md0.attachments || []) if (d.fileById[a.id]) imgs.push(d.fileById[a.id]);
    for (const am of (md0.aggregate_result && md0.aggregate_result.messages) || []) { const f = d.fileById[ptrId(am.image_url)]; if (f && !imgs.includes(f)) imgs.push(f); }
    for (const p of (m.content && m.content.parts) || []) if (p && typeof p === 'object' && p.asset_pointer) { const f = d.fileById[ptrId(p.asset_pointer)]; if (f && !imgs.includes(f)) imgs.push(f); }
    return imgs;
  }
  function toolOutput(m, d) {
    const type = ct(m);
    let text = type === 'execution_output' ? (m.content.text || '') : type === 'tether_browsing_display' ? (m.content.summary || m.content.result || '') : cleanMarkers(partsText(m));
    text = text.trim();
    const imgs = stepImages(m, d);
    if (text === '<<ImageDisplayed>>') text = '';
    let h = '';
    if (text) h += /^The output of this plugin was redacted\.?$/.test(text) ? `<div class="muted" style="font-size:14px">${esc(text)}</div>` : `<pre class="out">${esc(text.length > 8000 ? text.slice(0, 8000) + '\n…' : text)}</pre>`;
    if (imgs.length) h += `<div class="act-imgs">${imgs.map((f) => imgTile(f)).join('')}</div>`;
    return h;
  }
  const step = (summary, ic, body, open) => `<details class="act-item act-step"${open ? ' open' : ''}><summary>${icon(ic, 'i-sm')}<span>${esc(summary)}</span>${body ? icon('right', 'i-sm chev') : ''}</summary>${body ? `<div class="step-body">${body}</div>` : ''}</details>`;

  /** The collapsible "Worked for 23s / Thought for 9s" block: thoughts, commentary, tool steps. */
  function renderActivity(msgs, d) {
    const items = [];
    let recap = null, hasThoughts = false, hasCode = false;
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const type = ct(m), role = m.author.role, md0 = m.metadata || {};
      if (type === 'reasoning_recap') { recap = m.content.content; continue; }
      if (type === 'thoughts') {
        hasThoughts = true;
        for (const t of m.content.thoughts || []) items.push(`<div class="act-item">${t.summary ? `<div class="act-title">${esc(t.summary)}</div>` : ''}<div class="md">${renderMarkdown(t.content || '', { d, msg: m })}</div></div>`);
        continue;
      }
      if (type === 'code') {
        hasCode = true;
        const lang = m.content.language && m.content.language !== 'unknown' ? m.content.language : m.recipient === 'python' ? 'python' : m.recipient === 'container.exec' ? 'bash' : '';
        let body = codeBlock(m.content.text || '', lang);
        // pair with the tool's reply(ies) that directly follow
        while (i + 1 < msgs.length && msgs[i + 1].author.role === 'tool' && ct(msgs[i + 1]) !== 'reasoning_recap') body += toolOutput(msgs[++i], d);
        const summary = md0.reasoning_title || (m.recipient === 'container.exec' ? 'Ran a command' : m.recipient === 'python' ? 'Ran Python code' : 'Called ' + toolName(m.recipient));
        items.push(step(summary, m.recipient === 'container.exec' ? 'terminal' : 'code', body));
        continue;
      }
      if (role === 'assistant' && (type === 'text' || type === 'multimodal_text')) {
        const t = partsText(m);
        if (cleanMarkers(t).trim()) items.push(`<div class="act-item commentary"><div class="md">${renderMarkdown(t, { d, msg: m })}</div></div>`);
        continue;
      }
      if (role === 'tool') {
        const body = toolOutput(m, d);
        if (!body) continue;
        const imgsOnly = !/<pre|muted/.test(body);
        items.push(step(imgsOnly ? 'Viewed image' : toolName(m.author.name), imgsOnly ? 'image' : 'tool', body, imgsOnly));
        continue;
      }
      if (type) items.push(`<div class="act-item">${esc(toolName(m.author.name || m.recipient))} · ${esc(type)}</div>`);
    }
    if (!items.length && !recap) return '';
    const label = recap || (hasThoughts ? 'Thought' : hasCode ? 'Analyzed' : 'Used tools');
    return `<div class="activity"><button class="activity-toggle" data-toggle-activity>${esc(label)}${icon('right', 'i-sm chev')}</button><div class="activity-body">${items.join('') || '<div class="act-item">No details were recorded.</div>'}<div class="act-done">Done</div></div></div>`;
  }

  function resList(files) {
    return `<div class="res-list">${files.map((f) => {
      const [cls, label] = fileBadge(f.name, f.mime);
      return `<a class="res-row" href="${esc(f.url)}" data-file="${reg(f)}"><span class="res-ic ${cls}">${icon(kindOf(f.name, f.mime) === 'image' ? 'image' : 'file')}</span><span class="res-txt"><span class="res-name">${esc(f.name)}</span><span class="res-type">${esc(label)}</span></span><span class="res-dl" data-download="${esc(f.url)}?download=${encodeURIComponent(f.name)}" title="Download">${icon('download', 'i-sm')}</span></a>`;
    }).join('')}</div>`;
  }

  function modelMeta(m, d) {
    const md0 = (m && m.metadata) || {};
    const slug = md0.model_slug || md0.resolved_model_slug || md0.default_model_slug;
    if (!slug && !m.create_time) return '';
    const title = slug && d.modelTitles[slug];
    const tip = [
      slug && 'model_slug: ' + slug,
      md0.resolved_model_slug && 'resolved_model_slug: ' + md0.resolved_model_slug,
      md0.default_model_slug && 'default_model_slug: ' + md0.default_model_slug,
      md0.thinking_effort && 'thinking_effort: ' + md0.thinking_effort,
      md0.finish_details && md0.finish_details.type && 'finish: ' + md0.finish_details.type,
      m.create_time && 'created: ' + new Date(m.create_time * 1000).toISOString(),
    ].filter(Boolean).join('\n');
    return `<span class="msg-meta" title="${esc(tip)}">${title ? esc(title) + ' · ' : ''}${slug ? `<span class="slug">${esc(slug)}</span> · ` : ''}${esc(fmtTime(m.create_time))}</span>`;
  }

  function renderAssistantTurn(turn, d) {
    const msgs = turn.nodes.map((n) => n.message);
    const isMain = (m) => isAnswerText(m) || genImages(m).length > 0;
    let lastAct = -1;
    msgs.forEach((m, i) => { if (!isMain(m)) lastAct = i; });
    // Answers are main-flow messages after the last tool/thinking step (or explicit end_turn);
    // earlier assistant text is mid-turn commentary, which ChatGPT shows inside the activity block.
    const isFinal = (m, i) => isMain(m) && (i > lastAct || m.end_turn === true);
    const activity = msgs.filter((m, i) => !isFinal(m, i));
    const blocks = [];
    const act = renderActivity(activity, d);
    if (act) blocks.push(act);
    const answers = [];
    msgs.forEach((m, i) => {
      if (!isFinal(m, i)) return;
      answers.push(m);
      const gimgs = genImages(m);
      if (gimgs.length) {
        blocks.push(`<div class="user-attachments single" style="justify-content:flex-start;max-width:100%" data-mid="${esc(m.id)}">${gimgs.map((p) => imgTile(d.fileById[ptrId(p.asset_pointer)], p.width, p.height)).join('')}</div>`);
        return;
      }
      const collect = [];
      blocks.push(`<div class="md" data-mid="${esc(m.id)}">${renderMarkdown(partsText(m), { d, msg: m, collect })}</div>`);
      if (collect.length) blocks.push(resList(collect));
    });
    if (!blocks.length) return '';
    const first = turn.nodes[0];
    const last = answers[answers.length - 1] || msgs[msgs.length - 1];
    const ids = turn.nodes.map((n) => n.id).join(' ');
    return `<div class="turn assistant" data-mid="${esc(first.id)}" data-nodes="${esc(ids)}">${blocks.join('')}<div class="msg-actions"><button class="act" data-copy-turn title="Copy">${icon('copy', 'i-sm')}</button>${branchNav(d.conv, first)}${modelMeta(last, d)}</div></div>`;
  }

  function renderThread(d, keepScroll) {
    const box = $('#thread');
    const scroller = $('#scroll');
    if (!box) return;
    REG = [];
    if (window.CGLDil) CGLDil.begin();
    const sel = S.branchSel[d.s.id] || (S.branchSel[d.s.id] = {});
    const path = computePath(d.conv, sel);
    const turns = buildTurns(d.conv, path);
    d.turns = turns;
    const prev = scroller ? scroller.scrollTop : 0;
    box.innerHTML = turns.map((t) => (t.type === 'user' ? renderUserTurn(t, d) : renderAssistantTurn(t, d))).join('') || '<div class="empty">This conversation has no visible messages.</div>';
    if (window.CGLDil) CGLDil.mount(box);
    renderMermaid(box);
    renderPreviews(box);
    if (keepScroll && scroller) scroller.scrollTop = prev;
  }

  // ---------- views ----------
  const main = () => $('#main');
  const chatUrl = (s) => (s.project && s.project.short_url ? `/g/${s.project.short_url}/c/${s.id}` : `/c/${s.id}`);
  const projUrl = (p) => `/g/${p.short_url || p.id}/project`;

  function projects() {
    const map = new Map();
    for (const s of S.convs) {
      if (!s.project || !s.project.id) continue;
      if (!map.has(s.project.id)) map.set(s.project.id, { ...s.project, convs: [] });
      map.get(s.project.id).convs.push(s);
    }
    return [...map.values()];
  }
  const projIcon = (p) => (p.emoji ? `<span style="width:20px;text-align:center">${esc(p.emoji)}</span>` : icon('folder'));

  // Project folders in the sidebar collapse like chatgpt.com's: the folder icon toggles the project's chat list
  // (several can be open at once); collapsed project ids are remembered in localStorage.
  function collapsedProjects() {
    try { return new Set(JSON.parse(localStorage.getItem('cgl-proj-collapsed') || '[]')); } catch (_) { return new Set(); }
  }
  const projToggle = (p, shut) =>
    `<span class="sb-proj-toggle" role="button" tabindex="0" data-proj-toggle aria-expanded="${!shut}" title="${shut ? 'Show chats' : 'Hide chats'}">` +
    `<span class="pt-ico">${p.emoji ? `<span class="pt-emoji">${esc(p.emoji)}</span>` : icon(shut ? 'folder' : 'folderOpen')}</span>` +
    `<span class="pt-chev">${icon('chevronDown')}</span></span>`;
  const PROJ_SHOWN = 5;
  function expandedProjects() {
    try { return new Set(JSON.parse(localStorage.getItem('cgl-proj-expanded') || '[]')); } catch (_) { return new Set(); }
  }
  function toggleProjectMore(id) {
    const set = expandedProjects();
    if (set.has(id)) set.delete(id); else set.add(id);
    try { localStorage.setItem('cgl-proj-expanded', JSON.stringify([...set])); } catch (_) {}
    renderSidebar();
    const b = document.querySelector(`[data-proj-more="${CSS.escape(id)}"]`);
    if (b) b.focus();
  }
  function toggleProject(el) {
    const id = el.dataset.proj;
    const shut = !el.classList.contains('collapsed');
    el.classList.toggle('collapsed', shut);
    const set = collapsedProjects();
    if (shut) set.add(id); else set.delete(id);
    try { localStorage.setItem('cgl-proj-collapsed', JSON.stringify([...set])); } catch (_) {}
    const p = projects().find((x) => x.id === id);
    const tg = el.querySelector('[data-proj-toggle]');
    if (p && tg) tg.outerHTML = projToggle(p, shut);
  }

  // Recents = most recently opened first, like chatgpt.com. Open times live in localStorage `cgl-opened`
  // (chat id -> ms); a chat's backup time counts as an opening, so a fresh backup starts at the top.
  function openedTimes() {
    try { return JSON.parse(localStorage.getItem('cgl-opened') || '{}') || {}; } catch (_) { return {}; }
  }
  function markOpened(id) {
    const o = openedTimes();
    o[id] = Date.now();
    try { localStorage.setItem('cgl-opened', JSON.stringify(o)); } catch (_) {}
  }
  function recentChats() {
    const o = openedTimes();
    const at = (s) => Math.max(o[s.id] || 0, Date.parse(s.backed_up_at || '') || 0);
    return S.convs.map((s, i) => [s, at(s), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]);
  }

  // "…" menu on sidebar projects and chats. "Share context" writes transcript.md for the chat(s) (server side,
  // portal/context.py) and copies a briefing with absolute paths, so another AI session can read them from disk.
  const moreBtn = (kind, id, name) =>
    `<span class="sb-more" role="button" tabindex="0" data-item-menu="${kind}" data-id="${esc(id)}" title="More options" aria-label="More options for ${esc(name || kind)}">${icon('dots', 'i-sm')}</span>`;
  function closeItemMenu() {
    const m = $('#item-menu');
    if (m) m.remove();
    $$('.sb-item.menu-open').forEach((a) => a.classList.remove('menu-open'));
  }
  function openItemMenu(btn) {
    const same = $('#item-menu') && $('#item-menu').dataset.for === btn.dataset.itemMenu + ':' + btn.dataset.id;
    closeItemMenu();
    if (same) return; // second click on the same button closes it
    const kind = btn.dataset.itemMenu, id = btn.dataset.id;
    const m = document.createElement('div');
    m.id = 'item-menu';
    m.className = 'item-menu';
    m.setAttribute('role', 'menu');
    m.dataset.for = kind + ':' + id;
    m.innerHTML = `<button role="menuitem" data-share-context="${kind}" data-id="${esc(id)}">${icon('share', 'i-sm')}<span>Share context</span></button>`;
    document.body.appendChild(m);
    const r = (btn.offsetParent ? btn : btn.closest('.sb-item')).getBoundingClientRect();
    const top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8);
    m.style.top = top + 'px';
    m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px';
    btn.closest('.sb-item').classList.add('menu-open');
    m.querySelector('button').focus();
  }
  addEventListener('resize', closeItemMenu);
  document.addEventListener('scroll', (e) => { if (!(e.target.closest && e.target.closest('#item-menu'))) closeItemMenu(); }, true);
  async function shareContext(kind, id) {
    closeItemMenu();
    toast(kind === 'project' ? 'Preparing project context…' : 'Preparing chat context…', 1200);
    let text;
    try {
      const r = await fetch('/api/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [kind]: id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      text = j.text;
    } catch (e) { toast('Could not prepare the context: ' + (e.message || e), 3000); return; }
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      ta.remove();
    }
    if (ok) toast(`${kind === 'project' ? 'Project' : 'Chat'} context copied. Paste it into your Claude session.`, 2600);
    else { window.prompt('Copy this and paste it into your Claude session:', text); }
  }

  function renderSidebar() {
    const path = location.pathname;
    const activeChat = (path.match(/\/c\/([^/?#]+)/) || [])[1];
    const projs = projects();
    const item = (href, ic, label, active, extra = '') => `<a class="sb-item${active ? ' active' : ''}" href="${esc(href)}">${ic}<span class="label">${esc(label)}</span>${extra}</a>`;
    let h = `<div class="sb-head"><a class="sb-brand" href="/"><img src="/static/favicon.svg" alt="">ChatGPT Local</a><span class="sb-tools"><button class="icon-btn" data-open-search title="Search chats (Ctrl K)">${icon('search')}</button><button class="icon-btn" data-toggle-sidebar title="Close sidebar">${icon('panel')}</button></span></div><div class="sb-scroll">`;
    h += item('/library', icon('library'), 'Library', path === '/library');
    h += item('/prompts', icon('prompts'), 'Prompts Gallery', path === '/prompts');
    h += `<div class="sb-section"><div class="sb-section-title">Projects</div>`;
    if (!projs.length) h += `<div class="sb-empty">No projects backed up</div>`;
    const collapsed = collapsedProjects();
    for (const p of projs) {
      const isActive = path.startsWith(`/g/${p.short_url}`) || path.startsWith(`/g/${p.id}`);
      const shut = collapsed.has(p.id);
      h += `<div class="sb-proj${shut ? ' collapsed' : ''}" data-proj="${esc(p.id)}">`;
      h += item(projUrl(p), projToggle(p, shut), p.name || 'Project', isActive && path.endsWith('/project'), moreBtn('project', p.id, p.name));
      // first PROJ_SHOWN chats, the rest behind "See more" (remembered per project); the open chat always shows
      const more = expandedProjects().has(p.id);
      const shown = more ? p.convs : p.convs.filter((s, i) => i < PROJ_SHOWN || s.id === activeChat);
      h += `<div class="sb-sub">${shown.map((s) => item(chatUrl(s), '', s.title, s.id === activeChat, moreBtn('chat', s.id, s.title))).join('')}`;
      if (p.convs.length > PROJ_SHOWN)
        h += `<button type="button" class="sb-item sb-seemore" data-proj-more="${esc(p.id)}" aria-expanded="${more}">` +
          `<span class="label">${more ? 'Show less' : `See more (${p.convs.length - shown.length})`}</span></button>`;
      h += `</div></div>`;
    }
    h += `</div><div class="sb-section"><div class="sb-section-title">Recents</div>`;
    h += S.convs.length ? recentChats().map((s) => item(chatUrl(s), '', s.title, s.id === activeChat, moreBtn('chat', s.id, s.title))).join('') : `<div class="sb-empty">No chats backed up yet</div>`;
    h += `</div></div>`;
    const theme = getTheme();
    h += `<div class="sb-foot"><div class="who"><span class="avatar">${icon('archive', 'i-sm')}</span><span class="meta"><b>Local archive</b><span>${S.convs.length} chat${S.convs.length === 1 ? '' : 's'}</span></span></div><button class="icon-btn" data-theme-cycle title="Theme: ${theme}">${icon(theme === 'light' ? 'sun' : theme === 'dark' ? 'moon' : 'monitor')}</button><button class="icon-btn" data-stop-portal title="Stop portal">${icon('power')}</button></div>`;
    $('#sidebar').innerHTML = h;
  }

  const topbar = (inner, right = '') => `<header class="topbar"><button class="icon-btn show-sb" data-toggle-sidebar title="Open sidebar">${icon('panel')}</button>${inner}<div class="spacer"></div>${right}</header>`;

  function showHome() {
    document.title = 'ChatGPT Local';
    const recent = S.convs.slice(0, 12);
    main().innerHTML = topbar(`<div class="topbar-title"><span class="model">ChatGPT Local</span></div>`) +
      `<div class="scroll"><div class="page"><div class="home-hero"><h1>What would you like to revisit?</h1><p>${S.convs.length} backed-up chat${S.convs.length === 1 ? '' : 's'} across ${projects().length} project${projects().length === 1 ? '' : 's'} · view-only copy</p>` +
      `<button class="fake-composer" data-open-search>${icon('search')} Search your chats</button></div>` +
      (recent.length ? `<div class="list-title">Recent</div>` + recent.map(convRow).join('') : `<div class="empty">No chats backed up yet. Ask Claude to back up a ChatGPT link.</div>`) +
      `</div></div>`;
  }

  function convRow(s) {
    return `<a class="row" href="${esc(chatUrl(s))}"><div class="r-main"><div class="r-title">${esc(s.title)}</div><div class="r-sub">${esc(s.preview || '')}</div></div><div class="r-date">${esc(fmtDate(s.update_time))}</div></a>`;
  }

  // Scroll to an element and keep it there while images, diagrams and widgets above it finish loading
  // (until the reader scrolls, or 8 s).
  function holdInView(el, block) {
    const sc = $('#scroll');
    const place = () => { // moves only the chat: scrollIntoView would also shift the page around it
      const h = sc.clientHeight, top0 = sc.getBoundingClientRect().top;
      let r = el.getBoundingClientRect(), gap = block === 'start' ? 16 : Math.max(16, (h - r.height) / 2);
      const bubble = block === 'start' && el.querySelector('.user-bubble');
      if (bubble && bubble.getBoundingClientRect().top - r.top > h * 0.5) { r = bubble.getBoundingClientRect(); gap = h * 0.35; } // tall attachments above the text
      sc.scrollTop += r.top - top0 - gap;
    };
    place();
    const ro = new ResizeObserver(() => (el.isConnected ? place() : stop()));
    const evs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const stop = () => { ro.disconnect(); clearTimeout(timer); evs.forEach((n) => document.removeEventListener(n, stop, true)); };
    const timer = setTimeout(stop, 8000);
    evs.forEach((n) => document.addEventListener(n, stop, true));
    for (const t of sc.querySelectorAll('.turn')) ro.observe(t);
  }

  async function showChat(id, opts = {}) {
    const s = S.byId[id];
    if (!s) {
      main().innerHTML = topbar('') + `<div class="scroll"><div class="page"><div class="empty">This chat isn't in your local backup.</div></div></div>`;
      return;
    }
    document.title = s.title + ' · ChatGPT Local';
    const title = s.project
      ? `<div class="topbar-title"><a class="proj" href="${esc(projUrl(s.project))}">${projIcon(s.project)}${esc(s.project.name || 'Project')}</a><span class="sep">/</span><span class="ttl">${esc(s.title)}</span></div>`
      : `<div class="topbar-title"><span class="ttl">${esc(s.title)}</span></div>`;
    const right = `<button class="pill-btn" data-chat-info title="Backup details">${icon('info')}<span>Details</span></button>` +
      (s.source_url ? `<a class="pill-btn" href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer" title="Open the original on chatgpt.com">${icon('ext')}<span>Original</span></a>` : '');
    main().innerHTML = topbar(title, right) +
      `<div class="scroll" id="scroll"><div class="thread"><div class="thread-inner" id="thread"><div class="empty">Loading…</div></div></div></div>` +
      `<div class="view-only-note">View-only local backup${s.backed_up_at ? ' · saved ' + esc(new Date(s.backed_up_at).toLocaleString()) : ''}</div>`;
    let d;
    try { d = await loadConv(id); } catch (e) { $('#thread').innerHTML = `<div class="empty">Could not load this chat: ${esc(e.message)}</div>`; return; }
    if (S.current !== id + location.search) return; // navigated away meanwhile
    if (opts.m) showBranchOf(d, opts.m);
    renderThread(d);
    const sc = $('#scroll');
    if (opts.m) {
      const target = $(`[data-mid="${CSS.escape(opts.m)}"]`) || $$('[data-nodes]').find((el) => el.dataset.nodes.split(' ').includes(opts.m));
      if (target) {
        const hit = opts.q && markHit(target, opts.q);
        if (hit) { holdInView(hit, 'center'); return; }
        holdInView(target, target.matches('.turn.user') ? 'start' : 'center'); // a prompt goes to the top, its answer below it
        target.classList.add('flash');
        setTimeout(() => target.classList.remove('flash'), 2400);
        return;
      }
    }
    sc.scrollTop = sc.scrollHeight;
  }

  /** Highlight the first occurrence of the search query's first term inside el; returns the <mark>. */
  function markHit(el, q) {
    const term = q.trim().split(/\s+/)[0].toLowerCase();
    if (!term) return null;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.katex, .activity, script') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let n;
    while ((n = walker.nextNode())) {
      const i = n.data.toLowerCase().indexOf(term);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + term.length);
      const mk = document.createElement('mark');
      mk.className = 'hit';
      r.surroundContents(mk);
      return mk;
    }
    return null;
  }

  async function showProject(slug, tab) {
    const p = projects().find((x) => x.short_url === slug || x.id === slug || slug.startsWith(x.id));
    if (!p) { main().innerHTML = topbar('') + `<div class="scroll"><div class="page"><div class="empty">Project not found in backup.</div></div></div>`; return; }
    document.title = (p.name || 'Project') + ' · ChatGPT Local';
    tab = tab === 'files' ? 'files' : 'chats';
    const base = projUrl(p);
    let body = '';
    if (tab === 'chats') body = p.convs.map(convRow).join('') || '<div class="empty">No chats</div>';
    else body = '<div id="proj-files"><div class="empty">Loading…</div></div>';
    main().innerHTML = topbar(`<div class="topbar-title"><span class="proj">${projIcon(p)}${esc(p.name || 'Project')}</span></div>`) +
      `<div class="scroll"><div class="page"><div class="proj-head"><div class="pi">${p.emoji ? esc(p.emoji) : icon('folder')}</div><div><h1>${esc(p.name || 'Project')}</h1><div class="sub">${p.convs.length} backed-up chat${p.convs.length === 1 ? '' : 's'}${p.created_at ? ' · created ' + esc(new Date(p.created_at).toLocaleDateString()) : ''}</div></div></div>` +
      (p.instructions ? `<div class="act-item" style="border:1px solid var(--border);border-radius:14px;padding:12px 14px"><div class="act-title">Instructions</div><div style="white-space:pre-wrap">${esc(p.instructions)}</div></div>` : '') +
      `<div class="tabs"><a class="tab${tab === 'chats' ? ' active' : ''}" href="${esc(base)}">Chats</a><a class="tab${tab === 'files' ? ' active' : ''}" href="${esc(base)}?tab=files">Files</a></div>${body}</div></div>`;
    if (tab === 'files') {
      const { items } = await getJSON('/api/library');
      const mine = items.filter((it) => it.project && it.project.id === p.id);
      const el = $('#proj-files');
      if (el) el.innerHTML = libGrid(mine);
    }
  }

  let LIB_FILTER = { type: 'all', origin: 'all' };
  function libGrid(items) {
    if (!items.length) return '<div class="empty">No files</div>';
    REG = [];
    return `<div class="lib-grid">${items.map((it) => {
      const f = { url: it.url, name: it.name, mime: it.mime, chat: it.conversation_id, message_id: it.message_id, downloaded_bytes: it.bytes, kind: it.kind };
      const k = kindOf(it.name, it.mime);
      const [cls, label] = fileBadge(it.name, it.mime);
      const inner = k === 'image' ? `<img src="${esc(f.url)}" alt="${esc(it.name)}" loading="lazy">` : `<div class="doc"><span class="file-icon ${cls}">${icon('file')}</span><div class="n">${esc(it.name)}</div></div>`;
      return `<a class="lib-card" href="${esc(f.url)}" data-file="${reg(f)}" title="${esc(it.name + ' — ' + it.title)}">${inner}<span class="badge">${it.kind === 'input' ? 'Uploaded' : 'Generated'}${k === 'image' ? '' : ' · ' + esc(label)}</span></a>`;
    }).join('')}</div>`;
  }
  async function showLibrary() {
    document.title = 'Library · ChatGPT Local';
    main().innerHTML = topbar(`<div class="topbar-title"><span class="model">Library</span></div>`) + `<div class="scroll"><div class="page" id="lib"><div class="empty">Loading…</div></div></div>`;
    const all = (await getJSON('/api/library')).items;
    const items = all.filter((it, k) => all.findIndex((x) => x.url === it.url) === k); // a file shared by several projects shows once
    const draw = () => {
      const f = LIB_FILTER;
      const list = items.filter((it) => {
        const k = kindOf(it.name, it.mime);
        if (f.type === 'images' && k !== 'image') return false;
        if (f.type === 'docs' && k === 'image') return false;
        if (f.origin !== 'all' && it.kind !== f.origin) return false;
        return true;
      });
      const chip = (key, val, label) => `<button class="chip${f[key] === val ? ' active' : ''}" data-lib="${key}:${val}">${label}</button>`;
      const el = $('#lib');
      if (!el) return;
      el.innerHTML = `<h1 style="font-size:24px;font-weight:500;margin:12px 0 4px">Library</h1><div style="color:var(--text-2)">Every file you sent and every file ChatGPT generated, across all backed-up chats.</div>` +
        `<div class="chips">${chip('type', 'all', 'All')}${chip('type', 'images', 'Images')}${chip('type', 'docs', 'Documents')}<span style="width:12px"></span>${chip('origin', 'all', 'Any source')}${chip('origin', 'input', 'Uploaded')}${chip('origin', 'output', 'Generated')}</div>` +
        libGrid(list);
    };
    showLibrary.redraw = draw;
    draw();
  }

  // ---------- prompts gallery ----------
  const PG = { items: [], q: '', view: 'new', project: '', short: false, shut: new Set(), scroll: 0, vocab: null };
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

  // Typos: at most `max` single-letter edits (insert, delete, replace, swap neighbours)
  function within(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    let p2 = [], p1 = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], p2[j - 2] + 1);
      }
      p2 = p1; p1 = cur;
    }
    return p1[b.length] <= max;
  }

  // Returns {exact, close, marks}. Every word must match, in any order, somewhere in the prompt (or its chat/project
  // name, as long as one word is in the prompt itself). `close` = needs a typo-tolerant match for some word.
  function searchPrompts(items, q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const near = terms.map((t) => {
      const max = t.length >= 8 ? 2 : t.length >= 4 ? 1 : 0;
      if (!max || !/^[\p{L}]+$/u.test(t)) return null;
      const set = new Set();
      for (const w of PG.vocab) {
        if (w[0] !== t[0] && !(w[0] === t[1] && w[1] === t[0])) continue;
        if (within(t, w, max) || (t.length >= 6 && w.length > t.length && within(t, w.slice(0, t.length), 1))) set.add(w);
      }
      return set;
    });
    const exact = [], byName = [], close = [], marks = new Set(terms);
    for (const p of items) {
      const name = p.where.toLowerCase();
      let own = 0, fuzzy = 0, ok = true;
      const used = [];
      terms.forEach((t, i) => {
        if (!ok) return;
        if (p.low.includes(t)) { own++; return; }
        const w = near[i] && [...near[i]].find((x) => p.words.has(x));
        if (name.includes(t)) return;
        if (w) { own++; fuzzy++; used.push(w); } else ok = false;
      });
      if (!ok || !own) continue;
      if (fuzzy) { close.push(p); used.forEach((w) => marks.add(w)); } else (own === terms.length ? exact : byName).push(p);
    }
    return { exact: exact.concat(byName), close, marks: [...marks] }; // all words in the prompt itself come first
  }

  function markTerms(text, terms) {
    const ts = terms.filter(Boolean).sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!ts.length) return esc(text);
    return text.split(new RegExp(`(${ts.join('|')})`, 'gi')).map((x, i) => (i % 2 ? `<mark>${esc(x)}</mark>` : esc(x))).join('');
  }

  function promptCard(p, marks) {
    let text = p.text.replace(/\s*\n\s*/g, '\n');
    if (marks.length) { // long prompt: start near the first match so the match is visible
      const low = text.toLowerCase(), at = Math.min(...marks.map((m) => low.indexOf(m)).filter((i) => i >= 0));
      if (Number.isFinite(at) && at > 140) text = '…' + text.slice(at - 50).replace(/^\S*\s+/, '');
    }
    text = text.slice(0, 600);
    const href = `${chatUrl(p.s)}?m=${encodeURIComponent(p.id)}`;
    const where = (p.s.project ? `${esc(p.s.project.name)} <span class="sep">/</span> ` : '') + esc(p.s.title);
    const files = p.files ? `<span class="pg-tag" title="${esc(p.file_names.join(', ') + (p.files > p.file_names.length ? ', …' : ''))}">${icon('file', 'i-sm')}${p.files}</span>` : '';
    return `<div class="pg-card"><a class="pg-text" href="${esc(href)}">${text ? markTerms(text, marks) : `<span class="pg-none">${esc(p.file_names.length ? p.file_names.join(', ') : p.files === 1 ? 'A file' : p.files + ' files')}</span>`}</a>` +
      (p.answer ? `<div class="pg-ans">${esc(p.answer)}</div>` : '') +
      `<div class="pg-foot"><div class="pg-info"><div class="pg-where" title="${esc(p.where)}">${where}</div><div class="pg-date">${esc(fmtDate(p.time))}${files}${p.current ? '' : '<span class="pg-tag" title="You later edited this prompt. Opening it shows that earlier version of the chat.">Earlier version</span>'}</div></div>` +
      `${p.text ? `<button type="button" class="act" data-pg-copy="${esc(p.id)}" title="Copy prompt">${icon('copy', 'i-sm')}</button>` : ''}${starBtn(p.chat, p.id)}</div></div>`;
  }

  function promptGroups(list) {
    const groups = new Map();
    const add = (key, title, href, p) => { if (!groups.has(key)) groups.set(key, { key, title, href, items: [] }); groups.get(key).items.push(p); };
    if (PG.view === 'projects') {
      const order = [...projects().map((x) => x.id), ''];
      for (const p of list) { const pr = p.s.project; add('p:' + (pr ? pr.id : ''), pr ? pr.name : 'No project', pr && projUrl(pr), p); }
      return [...groups.values()].sort((a, b) => order.indexOf(a.key.slice(2)) - order.indexOf(b.key.slice(2)));
    }
    if (PG.view === 'chats') {
      for (const p of list) add('c:' + p.chat, p.s.title, chatUrl(p.s), p);
      for (const g of groups.values()) g.items.reverse(); // in the order you sent them
      return [...groups.values()]; // chat with the newest prompt first
    }
    return list.length ? [{ key: '', items: list }] : [];
  }

  async function showPrompts(back) {
    document.title = 'Prompts Gallery · ChatGPT Local';
    if (!back) PG.scroll = 0;
    main().innerHTML = topbar(`<div class="topbar-title"><span class="model">Prompts Gallery</span></div>`) + `<div class="scroll" id="pg-scroll"><div class="page pg-page"><div class="empty">Loading…</div></div></div>`;
    let items;
    try { items = (await getJSON('/api/prompts')).items; } catch (e) { const el = $('.pg-page'); if (el) el.innerHTML = `<div class="empty">Could not load your prompts: ${esc(e.message)}</div>`; return; }
    const page = $('.pg-page'), scroller = $('#pg-scroll');
    if (!page) return; // navigated away meanwhile
    PG.items = items.filter((p) => S.byId[p.chat]).sort((a, b) => (b.time || 0) - (a.time || 0) || (S.byId[a.chat].create_time || 0) - (S.byId[b.chat].create_time || 0));
    const vocab = new Set();
    for (const p of PG.items) {
      p.s = S.byId[p.chat]; p.low = p.text.toLowerCase(); p.words = new Set(words(p.text));
      p.where = (p.s.project ? p.s.project.name + ' / ' : '') + p.s.title;
      p.words.forEach((w) => vocab.add(w));
    }
    PG.vocab = [...vocab];
    // a branched chat repeats its original's prompts: list each once (the original's), except when viewing by chat
    const seen = new Set(), unique = PG.items.filter((p) => !seen.has(p.id) && seen.add(p.id));
    page.innerHTML = `<h1 class="pg-h1">Prompts Gallery</h1><div style="color:var(--text-2)">Every prompt you sent, across all backed-up chats. Click one to open it in its chat.</div>` +
      `<div class="pg-search">${icon('search')}<input id="pg-q" type="search" placeholder="Search your prompts" aria-label="Search your prompts" autocomplete="off" spellcheck="false" value="${esc(PG.q)}"></div>` +
      `<div class="chips" id="pg-chips"></div><div id="pg-list" aria-live="off"></div>`;
    const draw = (keep) => {
      const top = scroller.scrollTop, chip = (v, label) => `<button type="button" class="chip${PG.view === v ? ' active' : ''}" data-pg="view:${v}" aria-pressed="${PG.view === v}">${label}</button>`;
      const projs = projects();
      let list = PG.view === 'chats' ? PG.items : unique;
      $('#pg-chips').innerHTML = chip('new', 'Newest') + chip('projects', 'Projects') + chip('chats', 'Chats') + chip('starred', `Starred (${unique.filter((p) => S.stars.has(p.id)).length})`) +
        `<span class="pg-gap"></span><select class="chip" id="pg-project" aria-label="Show prompts from"><option value="">All projects</option>${projs.map((p) => `<option value="${esc(p.id)}"${PG.project === p.id ? ' selected' : ''}>${esc(p.name || 'Project')}</option>`).join('')}${S.convs.some((s) => !s.project) ? `<option value="none"${PG.project === 'none' ? ' selected' : ''}>No project</option>` : ''}</select>` +
        `<button type="button" class="chip${PG.short ? ' active' : ''}" data-pg="short:1" aria-pressed="${PG.short}" title="Hide prompts under 25 characters, like “continue”">Hide short prompts</button>`;
      if (PG.view === 'starred') list = list.filter((p) => S.stars.has(p.id));
      if (PG.project) list = list.filter((p) => (p.s.project ? p.s.project.id : 'none') === PG.project);
      if (PG.short) list = list.filter((p) => p.text.length >= 25);
      const q = PG.q.trim();
      let close = [], marks = [];
      if (q) ({ exact: list, close, marks } = searchPrompts(list, q));
      const cards = (a) => `<div class="pg-grid">${a.map((p) => promptCard(p, marks)).join('')}</div>`;
      let h = promptGroups(list).map((g) => {
        if (!g.key) return cards(g.items);
        const shut = PG.shut.has(g.key) && !q;
        return `<section class="pg-group"><div class="pg-ghead"><button type="button" data-pg-fold="${esc(g.key)}" aria-expanded="${!shut}">${icon(shut ? 'right' : 'chevronDown', 'i-sm')}<span class="t">${esc(g.title)}</span><span class="n">${g.items.length}</span></button>${g.href ? `<a href="${esc(g.href)}" title="${PG.view === 'chats' ? 'Open chat' : 'Open project'}">Open</a>` : ''}</div>${shut ? '' : cards(g.items)}</section>`;
      }).join('');
      if (close.length) h += `<div class="pg-close">Close matches (different spelling)</div>${cards(close)}`;
      if (!h) {
        h = `<div class="empty">${q ? `No prompts match “${esc(q)}”` : PG.view === 'starred' && !S.stars.size ? 'No starred prompts yet. Click the star on any prompt to keep it here.' : 'No prompts here'}</div>`;
      } else {
        const n = list.length + close.length;
        h = `<div class="pg-count" role="status">${n} prompt${n === 1 ? '' : 's'}</div>` + h;
      }
      $('#pg-list').innerHTML = h;
      scroller.scrollTop = keep ? top : 0;
    };
    showPrompts.redraw = draw;
    draw();
    scroller.scrollTop = PG.scroll;
    scroller.addEventListener('scroll', () => { PG.scroll = scroller.scrollTop; }, { passive: true });
    const input = $('#pg-q');
    input.addEventListener('input', () => { PG.q = input.value; draw(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = $('#pg-list .pg-text'); if (a && PG.q.trim()) navigate(a.getAttribute('href')); } });
    $('#pg-chips').addEventListener('change', (e) => { if (e.target.id === 'pg-project') { PG.project = e.target.value; draw(); $('#pg-project').focus(); } });
    if (!back && !isMobile()) input.focus();
  }

  // ---------- overlays ----------
  const overlay = () => $('#overlay-root');
  function closeOverlay() { overlay().innerHTML = ''; document.removeEventListener('keydown', overlayKeys, true); }
  let overlayKeys = () => {};

  function openSearch() {
    overlay().innerHTML = `<div class="modal-back" data-close-overlay><div class="modal" role="dialog" aria-label="Search chats"><div class="search-head">${icon('search')}<input id="sq" placeholder="Search chats..." autocomplete="off"><button class="icon-btn" data-close-overlay-btn>${icon('close')}</button></div><div class="search-body" id="sres"></div></div></div>`;
    const input = $('#sq'), res = $('#sres');
    let items = [], sel = 0, timer, seq = 0;
    const paint = () => {
      $$('.s-item', res).forEach((el, i) => el.classList.toggle('sel', i === sel));
      const cur = $$('.s-item', res)[sel];
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    };
    const markup = (text, terms) => {
      let h = esc(text);
      for (const t of terms) { if (!t) continue; const re = new RegExp(esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); h = h.replace(re, (m) => `<mark>${m}</mark>`); }
      return h;
    };
    const recent = () => {
      let h = '', last = '';
      items = S.convs.map((s) => ({ href: chatUrl(s) }));
      S.convs.forEach((s) => {
        const g = dateGroup(s.update_time || 0);
        if (g !== last) { h += `<div class="s-group">${esc(g)}</div>`; last = g; }
        h += `<a class="s-item" href="${esc(chatUrl(s))}">${icon(s.project ? 'folder' : 'chat')}<div class="s-main"><div class="s-title">${esc(s.title)}</div>${s.project ? `<div class="s-snip">${esc(s.project.name)}</div>` : ''}</div><div class="s-date">${esc(fmtDate(s.update_time))}</div></a>`;
      });
      res.innerHTML = h || '<div class="empty">No chats yet</div>';
      sel = 0; paint();
    };
    const run = async (q) => {
      const my = ++seq;
      if (!q.trim()) return recent();
      const { results } = await getJSON('/api/search?q=' + encodeURIComponent(q));
      if (my !== seq) return;
      const terms = q.trim().split(/\s+/);
      items = [];
      let h = '';
      for (const r of results) {
        const s = r.conversation;
        if (r.hits.length) {
          for (const hit of r.hits) {
            const href = chatUrl(s) + '?m=' + encodeURIComponent(hit.message_id) + '&q=' + encodeURIComponent(q.trim());
            items.push({ href });
            h += `<a class="s-item" href="${esc(href)}">${icon(s.project ? 'folder' : 'chat')}<div class="s-main"><div class="s-title">${markup(s.title, terms)}</div><div class="s-snip">${hit.role === 'user' ? '<b>You:</b> ' : ''}${markup(hit.snippet, terms)}</div></div><div class="s-date">${esc(fmtDate(hit.time))}</div></a>`;
          }
          if (r.hit_count > r.hits.length) h += `<div class="s-group" style="padding-top:2px">+${r.hit_count - r.hits.length} more matches in “${esc(s.title)}”</div>`;
        } else {
          items.push({ href: chatUrl(s) });
          h += `<a class="s-item" href="${esc(chatUrl(s))}">${icon(s.project ? 'folder' : 'chat')}<div class="s-main"><div class="s-title">${markup(s.title, terms)}</div></div><div class="s-date">${esc(fmtDate(s.update_time))}</div></a>`;
        }
      }
      res.innerHTML = h || `<div class="empty">No results for “${esc(q)}”</div>`;
      sel = 0; paint();
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(input.value), 140); });
    overlayKeys = (e) => {
      const els = $$('.s-item', res);
      if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(els.length - 1, sel + 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
      else if (e.key === 'Enter' && els[sel]) { e.preventDefault(); closeOverlay(); navigate(els[sel].getAttribute('href')); }
    };
    document.addEventListener('keydown', overlayKeys, true);
    recent();
    input.focus();
  }

  async function openChatInfo() {
    const id = (location.pathname.match(/\/c\/([^/?#]+)/) || [])[1];
    const s = S.byId[id];
    if (!s) return;
    const d = await loadConv(id);
    const c = d.conv;
    const nodes = Object.values(c.mapping || {});
    const branches = nodes.filter((n) => (n.children || []).length > 1).length;
    const files = (d.manifest.files || []);
    const inN = files.filter((f) => f.kind === 'input' && f.status === 'ok').length;
    const outN = files.filter((f) => f.kind === 'output' && f.status === 'ok').length;
    const errN = files.filter((f) => f.status !== 'ok').length;
    const models = s.models.map((m) => (d.modelTitles[m] ? `${d.modelTitles[m]} (<code>${esc(m)}</code>)` : `<code>${esc(m)}</code>`)).join(', ');
    const folder = (S.root ? S.root.replace(/[\\/]$/, '') + '\\chats\\' : 'chats/') + s.folder;
    const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
    overlay().innerHTML = `<div class="modal-back" data-close-overlay><div class="modal"><div class="info-modal"><h2>${esc(s.title)}</h2><dl class="kv">` +
      row('Conversation ID', `<code>${esc(c.conversation_id)}</code>`) +
      (s.project ? row('Project', `${esc(s.project.name)} · <code>${esc(s.project.id)}</code>`) : '') +
      row('Created', esc(fmtTime(c.create_time))) +
      row('Last updated', esc(fmtTime(c.update_time))) +
      row('Default model', c.default_model_slug ? `<code>${esc(c.default_model_slug)}</code>` : '—') +
      row('Models used', models || '—') +
      row('Messages', `${s.message_count} visible · ${nodes.length} nodes in tree · ${branches} branch point${branches === 1 ? '' : 's'}`) +
      row('Files', `${inN} sent · ${outN} generated${errN ? ` · <span style="color:#e5484d">${errN} failed</span>` : ''}`) +
      row('Backed up', s.backed_up_at ? esc(new Date(s.backed_up_at).toLocaleString()) : '—') +
      row('Original link', s.source_url ? `<a class="md" style="font-size:14px;color:var(--link)" href="${esc(s.source_url)}" target="_blank" rel="noopener noreferrer">${esc(s.source_url)}</a>` : '—') +
      row('Local folder', `<code>${esc(folder)}</code>`) +
      `</dl><div class="info-links"><a class="pill-btn outline" href="${esc(d.base)}conversation.json" target="_blank">${icon('code', 'i-sm')} Raw conversation.json</a><a class="pill-btn outline" href="${esc(d.base)}files_manifest.json" target="_blank">${icon('file', 'i-sm')} files_manifest.json</a>${s.project ? `<a class="pill-btn outline" href="${esc(d.base)}project.json" target="_blank">${icon('folder', 'i-sm')} project.json</a>` : ''}</div></div></div></div>`;
    overlayKeys = (e) => { if (e.key === 'Escape') closeOverlay(); };
    document.addEventListener('keydown', overlayKeys, true);
  }

  function openViewer(list, idx) {
    let i = idx;
    const draw = () => {
      const f = list[i];
      const k = kindOf(f.name, f.mime);
      const chatS = f.chat && S.byId[f.chat];
      const goChat = chatS && !location.pathname.includes(f.chat) ? `<a class="icon-btn" href="${esc(chatUrl(chatS) + (f.message_id ? '?m=' + encodeURIComponent(f.message_id) : ''))}" data-viewer-go title="Go to chat">${icon('chat')}</a>` : '';
      let body;
      if (k === 'image') body = `<img src="${esc(f.url)}" alt="${esc(f.name)}">`;
      else if (k === 'pdf') body = `<iframe src="${esc(f.url)}#view=FitH" title="${esc(f.name)}"></iframe>`;
      else if (k === 'video') body = `<video src="${esc(f.url)}" controls autoplay></video>`;
      else if (k === 'audio') body = `<audio src="${esc(f.url)}" controls autoplay></audio>`;
      else if (k === 'text') body = `<div class="text-view" id="tv"><div class="empty">Loading…</div></div>`;
      else body = `<div class="no-prev"><div style="font-size:16px;font-weight:600;margin-bottom:6px">${esc(f.name)}</div><div style="color:var(--text-2);margin-bottom:16px">No preview available for this file type.</div><a class="pill-btn outline" href="${esc(f.url)}?download=${encodeURIComponent(f.name)}">${icon('download', 'i-sm')} Download</a></div>`;
      overlay().innerHTML = `<div class="viewer" data-viewer-back><div class="viewer-head"><div class="vh-name">${esc(f.name)}<div class="vh-sub">${esc([f.kind === 'input' ? 'Uploaded' : f.kind === 'output' ? 'Generated' : '', fmtBytes(f.downloaded_bytes)].filter(Boolean).join(' · '))}</div></div>${list.length > 1 ? `<span class="viewer-count">${i + 1} / ${list.length}</span>` : ''}${goChat}<a class="icon-btn" href="${esc(f.url)}" target="_blank" title="Open in new tab">${icon('ext')}</a><a class="icon-btn" href="${esc(f.url)}?download=${encodeURIComponent(f.name)}" title="Download">${icon('download')}</a><button class="icon-btn" data-close-overlay-btn title="Close">${icon('close')}</button></div><div class="viewer-body" data-viewer-back>${body}${list.length > 1 ? `<button class="viewer-nav prev" data-vnav="-1">${icon('left')}</button><button class="viewer-nav next" data-vnav="1">${icon('right')}</button>` : ''}</div></div>`;
      if (k === 'text') {
        fetch(f.url).then((r) => r.text()).then((t) => {
          const tv = $('#tv');
          if (!tv) return;
          if (/^(md|markdown)$/.test(ext(f.name))) tv.innerHTML = `<div class="md" style="padding:20px 24px">${renderMarkdown(t)}</div>`;
          else {
            const lang = hljs.getLanguage(ext(f.name)) ? ext(f.name) : null;
            const h = t.length < 300000 ? (lang ? hljs.highlight(t, { language: lang, ignoreIllegals: true }).value : esc(t)) : esc(t);
            tv.innerHTML = `<pre><code class="hljs">${h}</code></pre>`;
          }
        });
      }
    };
    overlayKeys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); }
      else if (e.key === 'ArrowRight' && list.length > 1) { i = (i + 1) % list.length; draw(); }
      else if (e.key === 'ArrowLeft' && list.length > 1) { i = (i - 1 + list.length) % list.length; draw(); }
    };
    document.addEventListener('keydown', overlayKeys, true);
    openViewer.step = (dlt) => { i = (i + dlt + list.length) % list.length; draw(); };
    draw();
  }

  // ---------- theme / sidebar ----------
  async function stopPortal() {
    if (!confirm('Stop ChatGPT Local?\n\nThe portal closes for every open tab. Double-click "ChatGPT Local.bat" to start it again.')) return;
    let logo = '';
    try { logo = await (await fetch('/static/favicon.svg')).text(); } catch (_) {} // inline: the server is about to go away
    try { await fetch('/api/shutdown', { method: 'POST' }); } catch (_) {}
    document.body.innerHTML = `<div class="stopped"><span class="stopped-logo">${logo}</span><h1>ChatGPT Local has stopped</h1><p>Double-click <b>ChatGPT Local.bat</b> to start it again. You can close this tab.</p></div>`;
  }
  function getTheme() { try { return localStorage.getItem('cgl-theme') || 'system'; } catch (_) { return 'system'; } }
  function applyTheme(t) {
    if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    try { localStorage.setItem('cgl-theme', t); } catch (_) {}
    const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    $('#hljs-dark').disabled = !dark;
    $('#hljs-light').disabled = dark;
    // mermaid bakes colours into the SVG: redraw diagrams in the new theme
    if (mermaidLoad) { for (const v of $$('.mermaid-view[data-done]')) { if (!v.hidden) delete v.dataset.done; } renderMermaid(document); }
    if (window.CGLChart) CGLChart.refresh(); // chart colours follow the theme too
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(getTheme()));
  const isMobile = () => matchMedia('(max-width: 767px)').matches;
  function toggleSidebar() {
    if (isMobile()) document.body.classList.toggle('sb-open');
    else {
      document.body.classList.toggle('sb-collapsed');
      try { localStorage.setItem('cgl-sb', document.body.classList.contains('sb-collapsed') ? '0' : '1'); } catch (_) {}
    }
  }

  // ---------- routing ----------
  function navigate(href) {
    if (href === location.pathname + location.search) return;
    history.pushState(null, '', href);
    route();
  }
  function route(isBack) {
    closeOverlay();
    closeItemMenu();
    document.body.classList.remove('sb-open');
    const p = location.pathname, q = new URLSearchParams(location.search);
    S.current = null;
    const opened = (p.match(/^\/(?:g\/[^/]+\/)?c\/([^/?#]+)/) || [])[1];
    if (opened && S.byId[opened]) markOpened(opened);
    renderSidebar();
    let m;
    if ((m = p.match(/^\/(?:g\/[^/]+\/)?c\/([^/]+)/))) { S.current = m[1] + location.search; return showChat(m[1], { m: q.get('m'), q: q.get('q') }); }
    if ((m = p.match(/^\/g\/([^/]+)\/project/))) return showProject(m[1], q.get('tab'));
    if (p === '/library') return showLibrary();
    if (p === '/prompts') return showPrompts(isBack === true);
    return showHome();
  }

  // ---------- global events ----------
  document.addEventListener('click', (e) => {
    const t = e.target;
    const shareBtn = t.closest('[data-share-context]');
    if (shareBtn) { e.preventDefault(); shareContext(shareBtn.dataset.shareContext, shareBtn.dataset.id); return; }
    const moreB = t.closest('[data-item-menu]');
    if (moreB) { e.preventDefault(); e.stopPropagation(); openItemMenu(moreB); return; }
    if ($('#item-menu') && !t.closest('#item-menu')) closeItemMenu();
    const pt = t.closest('[data-proj-toggle]');
    if (pt) { e.preventDefault(); e.stopPropagation(); toggleProject(pt.closest('.sb-proj')); return; }
    const pm = t.closest('[data-proj-more]');
    if (pm) { e.preventDefault(); toggleProjectMore(pm.dataset.projMore); return; }
    const dl = t.closest('[data-download]');
    if (dl) { e.preventDefault(); e.stopPropagation(); const x = document.createElement('a'); x.href = dl.dataset.download; document.body.appendChild(x); x.click(); x.remove(); return; }
    if (t.closest('[data-code-preview]')) {
      const btn = t.closest('[data-code-preview]'), cb = btn.closest('.preview-block');
      const view = cb.querySelector('.pv-view'), pre = cb.querySelector('pre');
      const show = view.hidden;
      if (show) fillPreview(cb);
      view.hidden = !show; pre.hidden = show;
      btn.textContent = show ? 'Code' : 'Preview'; btn.title = show ? 'Show code' : 'Show preview';
      return;
    }
    if (t.closest('[data-mermaid-toggle]')) {
      const btn = t.closest('[data-mermaid-toggle]'), cb = btn.closest('.mermaid-block');
      const pre = cb.querySelector('pre'), view = cb.querySelector('.mermaid-view');
      const showCode = pre.hidden;
      pre.hidden = !showCode; view.hidden = showCode;
      btn.title = showCode ? 'Show diagram' : 'Show code';
      return;
    }
    if (t.closest('[data-wrap]')) { const cb = t.closest('.codeblock'); cb.classList.toggle('wrap'); return; }
    const fileEl = t.closest('[data-file]');
    if (fileEl && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      const f = REG[+fileEl.dataset.file];
      if (!f) return;
      const scope = fileEl.closest('.user-attachments, .act-imgs, .lib-grid, .turn') || document;
      let list = [f], idx = 0;
      if (kindOf(f.name, f.mime) === 'image' || scope.classList.contains('lib-grid')) {
        const all = $$('[data-file]', scope).map((el) => REG[+el.dataset.file]).filter(Boolean);
        list = scope.classList.contains('lib-grid') ? all : all.filter((x) => kindOf(x.name, x.mime) === 'image');
        list = list.filter((x, k) => list.findIndex((y) => y.url === x.url) === k);
        idx = Math.max(0, list.findIndex((x) => x.url === f.url));
      }
      return openViewer(list, idx);
    }
    if (t.closest('[data-missing]')) { e.preventDefault(); toast('This file was not included in the backup'); return; }
    if (t.closest('[data-vnav]')) { openViewer.step(+t.closest('[data-vnav]').dataset.vnav); return; }
    if (t.closest('[data-close-overlay-btn]') || (t.matches('[data-close-overlay]')) || t.matches('[data-viewer-back]')) { closeOverlay(); return; }
    if (t.closest('[data-viewer-go]')) { e.preventDefault(); const h = t.closest('a').getAttribute('href'); closeOverlay(); navigate(h); return; }
    if (t.closest('[data-open-search]')) { openSearch(); return; }
    if (t.closest('[data-toggle-sidebar]')) { toggleSidebar(); return; }
    if (t.closest('#scrim')) { document.body.classList.remove('sb-open'); return; }
    if (t.closest('[data-stop-portal]')) { stopPortal(); return; }
    if (t.closest('[data-theme-cycle]')) { const order = ['system', 'light', 'dark']; applyTheme(order[(order.indexOf(getTheme()) + 1) % 3]); renderSidebar(); return; }
    if (t.closest('[data-chat-info]')) { openChatInfo(); return; }
    if (t.closest('[data-toggle-activity]')) { t.closest('.activity').classList.toggle('open'); return; }
    if (t.closest('[data-expand]')) { const b = t.closest('[data-expand]'); const bub = b.previousElementSibling; const c = bub.classList.toggle('collapsed'); b.textContent = c ? 'Show more' : 'Show less'; return; }
    if (t.closest('[data-copy-code]')) { const b = t.closest('[data-copy-code]'); copyText(b.closest('.codeblock').querySelector('code').innerText, b); return; }
    if (t.closest('[data-copy-msg]')) {
      const b = t.closest('[data-copy-msg]'); const d = S.cache.get((location.pathname.match(/\/c\/([^/?#]+)/) || [])[1]);
      const node = d && d.conv.mapping[b.dataset.copyMsg]; if (node) copyText(cleanMarkers(partsText(node.message)), b); return;
    }
    if (t.closest('[data-copy-turn]')) {
      const b = t.closest('[data-copy-turn]'); const d = S.cache.get((location.pathname.match(/\/c\/([^/?#]+)/) || [])[1]);
      const ids = b.closest('.turn').dataset.nodes.split(' ');
      const txt = ids.map((id) => d.conv.mapping[id].message).filter((m) => m && isAnswerText(m)).map((m) => cleanMarkers(partsText(m))).join('\n\n');
      copyText(txt, b); return;
    }
    if (t.closest('[data-branch]')) {
      const b = t.closest('[data-branch]'); const id = (location.pathname.match(/\/c\/([^/?#]+)/) || [])[1]; const d = S.cache.get(id);
      S.branchSel[id][b.dataset.branch] = +b.dataset.to; renderThread(d, true); return;
    }
    if (t.closest('[data-star]')) { e.preventDefault(); toggleStar(t.closest('[data-star]')); return; }
    if (t.closest('[data-pg]')) { const [k, v] = t.closest('[data-pg]').dataset.pg.split(':'); PG[k] = k === 'short' ? !PG.short : v; showPrompts.redraw(); return; }
    if (t.closest('[data-pg-fold]')) { const k = t.closest('[data-pg-fold]').dataset.pgFold; if (!PG.shut.delete(k)) PG.shut.add(k); showPrompts.redraw(true); return; }
    if (t.closest('[data-pg-copy]')) { const b = t.closest('[data-pg-copy]'), p = PG.items.find((x) => x.id === b.dataset.pgCopy); if (p) { copyText(p.text, b); toast('Prompt copied'); } return; }
    if (t.closest('[data-lib]')) { const [k, v] = t.closest('[data-lib]').dataset.lib.split(':'); LIB_FILTER[k] = v; showLibrary.redraw && showLibrary.redraw(); return; }
    const a = t.closest('a[href]');
    if (a && !a.target && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
      const href = a.getAttribute('href');
      if (href.startsWith('/') && !href.startsWith('/chats/') && !href.startsWith('/static/') && !href.startsWith('/vendor/')) { e.preventDefault(); navigate(href); }
      else if (href === '#') e.preventDefault();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); closeOverlay(); navigate('/prompts'); const i = $('#pg-q'); if (i) { i.focus(); i.select(); } return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    if (e.key === 'Escape' && $('#item-menu')) { const f = $('.sb-item.menu-open .sb-more'); closeItemMenu(); if (f) f.focus(); return; }
    const mb = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-item-menu]');
    if (mb) { e.preventDefault(); openItemMenu(mb); return; }
    const pt = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-proj-toggle]');
    if (pt) { e.preventDefault(); const el = pt.closest('.sb-proj'); toggleProject(el); el.querySelector('[data-proj-toggle]').focus(); }
  });
  window.addEventListener('popstate', () => route(true));

  // ---------- boot ----------
  async function boot() {
    try { if (localStorage.getItem('cgl-sb') === '0' && !isMobile()) document.body.classList.add('sb-collapsed'); } catch (_) {}
    applyTheme(getTheme());
    const idx = await getJSON('/api/index');
    S.convs = idx.conversations;
    S.root = idx.root;
    for (const m of Object.values(idx.starred || {})) for (const id of Object.keys(m)) S.stars.add(id);
    for (const s of S.convs) S.byId[s.id] = s;
    route();
  }
  boot().catch((e) => { main().innerHTML = `<div class="page"><div class="empty">Failed to start: ${esc(e.message)}</div></div>`; });
})();
