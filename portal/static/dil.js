/* ChatGPT Local — interpreter for ChatGPT's inline interactive widgets ("DIL").
 *
 * Assistant markdown can contain blocks such as:
 *   {@body const [mode,setMode] = DIL.useState("00")}
 *   <box border radius="xl" padding={3} gap={3}>
 *     <title size="lg">…</title>
 *     <radio-group value={mode} onChange={setMode}> <radio value="00">Hold</radio> … </radio-group>
 *     {#each bits as b,i} … {/each}   {#if cond} … {:else if c2} … {:else} … {/if}
 *   </box>
 * The widget source lives verbatim in conversation.json, so nothing extra is backed up: it is parsed
 * and run here. Expressions are plain JS evaluated against the widget's state scope.
 */
(() => {
  'use strict';

  const TAGS = new Set(('box row col card text title caption badge divider icon grid grid-item table table-row table-cell ' +
    'list list-item label button radio-group radio segmented-control slider math br escape image markdown spacer svg checkbox Chart').split(' '));
  const START_RE = new RegExp('^(?:<(?:' + [...TAGS].map((t) => t.replace(/-/g, '\\-')).join('|') + ')(?=[\\s/>])|\\{@body\\b|\\{#(?:if|each)\\b)');
  const VOID = new Set(['br', 'hr', 'img', 'input']);
  const RAW = new Set(['escape', 'style', 'script']);

  let H = { md: (s) => s, inline: (s) => s, katex: (s) => s };

  // ---------------------------------------------------------------- JS scanning
  /** Index of the `}` (or `close`) that ends a JS expression starting at i, honouring strings/templates/nesting. */
  function scanJS(s, i, close = '}') {
    let depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '"' || c === "'") { i = skipStr(s, i); continue; }
      if (c === '`') { i = skipTpl(s, i); continue; }
      if (c === '/' && s[i + 1] === '/') { const n = s.indexOf('\n', i); i = n < 0 ? s.length : n; continue; }
      if (c === '/' && s[i + 1] === '*') { const n = s.indexOf('*/', i + 2); i = n < 0 ? s.length : n + 2; continue; }
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') {
        if (depth === 0 && c === close) return i;
        depth--;
      }
      i++;
    }
    throw new Error('unterminated expression');
  }
  function skipStr(s, i) {
    const q = s[i++];
    while (i < s.length && s[i] !== q) { if (s[i] === '\\') i++; i++; }
    return i + 1;
  }
  function skipTpl(s, i) {
    i++;
    while (i < s.length && s[i] !== '`') {
      if (s[i] === '\\') { i += 2; continue; }
      if (s[i] === '$' && s[i + 1] === '{') { i = scanJS(s, i + 2) + 1; continue; }
      i++;
    }
    return i + 1;
  }

  // ---------------------------------------------------------------- parser
  /**
   * An expression may hold JSX, e.g. {ok ? <code>{x}</code> : <text>no</text>}. Each element in an expression
   * position is parsed as a widget node and replaced by __jsx[k]; evaluating yields {__dilEl: node}, which
   * flatten() renders with the surrounding scope. (Elements built inside .map(x => <…>) lose x: not supported.)
   */
  function jsxExpr(code) {
    if (!/<[A-Za-z]/.test(code)) return { t: 'expr', code };
    const jsx = [];
    let out = '', i = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === '"' || c === "'") { const j = skipStr(code, i); out += code.slice(i, j); i = j; continue; }
      if (c === '`') { const j = skipTpl(code, i); out += code.slice(i, j); i = j; continue; }
      if (c === '<' && /[A-Za-z]/.test(code[i + 1] || '') && /(^|[?:(,=&|!{[]|=>|\breturn)\s*$/.test(out)) {
        try {
          const p = new Parser(code, i);
          jsx.push(p.element());
          out += `__jsx[${jsx.length - 1}]`;
          i = p.i;
          continue;
        } catch (_) { /* not an element: keep as text */ }
      }
      out += c;
      i++;
    }
    return jsx.length ? { t: 'expr', code: out, jsx } : { t: 'expr', code };
  }

  class Parser {
    constructor(src, pos) { this.s = src; this.i = pos; this.stmts = []; }
    peek(str) { return this.s.startsWith(str, this.i); }
    ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
    /** Parse nodes until a closing tag / block delimiter (not consumed). */
    nodes(rawSvg) {
      const out = [];
      while (this.i < this.s.length) {
        if (this.peek('</') || this.peek('{/') || this.peek('{:')) break;
        if (this.peek('<!--')) { const e = this.s.indexOf('-->', this.i); this.i = e < 0 ? this.s.length : e + 3; continue; }
        if (this.s[this.i] === '<' && /[A-Za-z]/.test(this.s[this.i + 1] || '')) { out.push(this.element()); continue; }
        if (this.peek('{@body')) { this.body(); continue; }
        if (this.peek('{#if')) { out.push(this.ifBlock()); continue; }
        if (this.peek('{#each')) { out.push(this.eachBlock()); continue; }
        if (this.s[this.i] === '{') {
          const e = scanJS(this.s, this.i + 1);
          out.push(jsxExpr(this.s.slice(this.i + 1, e)));
          this.i = e + 1;
          continue;
        }
        out.push({ t: 'text', v: this.text(rawSvg) });
      }
      return out;
    }
    text(svg) {
      const s = this.s, st = this.i;
      let i = this.i;
      while (i < s.length) {
        const c = s[i];
        if (c === '{') break;
        if (c === '<' && /[A-Za-z/!]/.test(s[i + 1] || '')) break;
        if (!svg) {
          if (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '[')) {
            const close = s[i + 1] === '(' ? '\\)' : '\\]';
            const e = s.indexOf(close, i + 2);
            if (e > 0) { i = e + 2; continue; }
          }
          if (c === '$' && s[i + 1] === '$') { const e = s.indexOf('$$', i + 2); if (e > 0) { i = e + 2; continue; } }
          if (c === '`') {
            let n = 0; while (s[i + n] === '`') n++;
            // fenced code block inside a widget (line starts with ```): runs to its closing fence line, blank lines included
            if (n >= 3 && /(^|\n)[ \t]*$/.test(s.slice(Math.max(0, i - 200), i))) {
              const re = new RegExp('\\n[ \\t]*`{' + n + ',}[ \\t]*(?=\\r?\\n|$)', 'g');
              re.lastIndex = i + n;
              const m = re.exec(s);
              if (m) { i = m.index + m[0].length; continue; }
            }
            const e = s.indexOf('`'.repeat(n), i + n);
            if (e > 0 && !s.slice(i, e).includes('\n\n')) { i = e + n; continue; }
          }
          if (c === '\\' && i + 1 < s.length) { i += 2; continue; }
        }
        i++;
      }
      this.i = i;
      return s.slice(st, i);
    }
    body() {
      const e = scanJS(this.s, this.i + 6);
      this.stmts.push(this.s.slice(this.i + 6, e).trim());
      this.i = e + 1;
    }
    tag(str) {
      if (!this.peek(str)) throw new Error('expected ' + str + ' at ' + this.i);
      this.i += str.length;
    }
    blockHead(prefix) {
      this.tag(prefix);
      const e = scanJS(this.s, this.i);
      const code = this.s.slice(this.i, e).trim();
      this.i = e + 1;
      return code;
    }
    ifBlock() {
      const branches = [];
      let cond = this.blockHead('{#if');
      for (;;) {
        const kids = this.nodes();
        branches.push({ cond, kids });
        if (this.peek('{:else if')) { cond = this.blockHead('{:else if'); continue; }
        if (this.peek('{:else}')) { this.i += 7; branches.push({ cond: null, kids: this.nodes() }); }
        this.tag('{/if}');
        return { t: 'if', branches };
      }
    }
    eachBlock() {
      const head = this.blockHead('{#each');
      const m = /^([\s\S]+)\s+as\s+([\s\S]+)$/.exec(head);
      if (!m) throw new Error('bad each: ' + head);
      let pat = m[2].trim(), idx = null;
      // split "item, i" at the last top-level comma
      let depth = 0, cut = -1;
      for (let k = 0; k < pat.length; k++) {
        const c = pat[k];
        if ('{[('.includes(c)) depth++; else if ('}])'.includes(c)) depth--; else if (c === ',' && depth === 0) cut = k;
      }
      if (cut >= 0) { idx = pat.slice(cut + 1).trim(); pat = pat.slice(0, cut).trim(); }
      const kids = this.nodes();
      this.tag('{/each}');
      return { t: 'each', list: m[1].trim(), pat, idx, kids };
    }
    element() {
      const s = this.s;
      this.i++;
      const nm = /^[A-Za-z][\w:.-]*/.exec(s.slice(this.i, this.i + 64))[0];
      this.i += nm.length;
      const attrs = [];
      for (;;) {
        this.ws();
        if (this.peek('/>')) { this.i += 2; return { t: 'el', name: nm, attrs, kids: [] }; }
        if (this.peek('>')) { this.i++; break; }
        if (this.s[this.i] === '{' && this.peek('{...')) { // spread
          const e = scanJS(s, this.i + 1);
          attrs.push({ spread: s.slice(this.i + 4, e) });
          this.i = e + 1; continue;
        }
        const an = /^[^\s=/>]+/.exec(s.slice(this.i, this.i + 128));
        if (!an) throw new Error('bad attribute at ' + this.i);
        this.i += an[0].length;
        this.ws();
        if (s[this.i] !== '=') { attrs.push({ n: an[0], v: true }); continue; }
        this.i++; this.ws();
        const q = s[this.i];
        if (q === '"' || q === "'") {
          const e = skipStr(s, this.i);
          const raw = s.slice(this.i, e);
          let v;
          try { v = q === '"' ? JSON.parse(raw) : JSON.parse('"' + raw.slice(1, -1).replace(/"/g, '\\"') + '"'); } catch (_) { v = raw.slice(1, -1); }
          attrs.push({ n: an[0], v });
          this.i = e;
        } else if (q === '{') {
          const e = scanJS(s, this.i + 1);
          attrs.push({ n: an[0], code: s.slice(this.i + 1, e) });
          this.i = e + 1;
        } else {
          const m = /^[^\s/>]+/.exec(s.slice(this.i));
          attrs.push({ n: an[0], v: m ? m[0] : '' });
          this.i += m ? m[0].length : 0;
        }
      }
      if (VOID.has(nm)) return { t: 'el', name: nm, attrs, kids: [] };
      let kids;
      if (RAW.has(nm)) {
        const e = s.indexOf('</' + nm, this.i);
        if (e < 0) throw new Error('unclosed ' + nm);
        kids = [{ t: 'raw', v: s.slice(this.i, e) }];
        this.i = e;
      } else kids = this.nodes(nm === 'svg' || this.inSvg);
      this.tag('</' + nm);
      this.ws();
      this.tag('>');
      return { t: 'el', name: nm, attrs, kids };
    }
  }

  /**
   * Find widget groups in markdown. Returns [{start, end, nodes, stmts}] (offsets into src).
   * A widget starts at a line beginning with a known tag / {@body / {#if / {#each, outside code fences.
   */
  function findGroups(src) {
    const groups = [];
    let i = 0, fence = null;
    while (i < src.length) {
      const nl = src.indexOf('\n', i);
      const lineEnd = nl < 0 ? src.length : nl;
      const line = src.slice(i, lineEnd);
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) { if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && !line.slice(fm[0].length).trim()) fence = null; }
      else if (fm) fence = fm[1];
      else if (START_RE.test(line)) {
        const g = parseGroup(src, i);
        if (g) { groups.push(g); i = g.end; continue; }
      }
      i = lineEnd + 1;
    }
    return groups;
  }
  /**
   * Inline widget tags inside ordinary markdown text (a table cell, a list item):
   * <icon …/> and <badge …>…</badge>, outside code fences and `code spans`. Line-start ones are groups.
   */
  const INLINE_RE = /<(?:icon|badge)\b/;
  function findInline(src) {
    const found = [];
    let i = 0, fence = null;
    while (i < src.length) {
      const nl = src.indexOf('\n', i);
      const lineEnd = nl < 0 ? src.length : nl;
      const line = src.slice(i, lineEnd);
      const fm = /^[ \t]*(`{3,}|~{3,})/.exec(line);
      if (fence) { if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && !line.slice(fm[0].length).trim()) fence = null; }
      else if (fm) fence = fm[1];
      else if (INLINE_RE.test(line)) {
        for (let k = i; k < lineEnd; k++) {
          if (src[k] === '`') { let n = 0; while (src[k + n] === '`') n++; const e = src.indexOf('`'.repeat(n), k + n); if (e > 0 && e < lineEnd) { k = e + n - 1; continue; } k += n - 1; continue; }
          if (src[k] === '\\') { k++; continue; }
          if (src[k] !== '<' || !/^<(?:icon|badge)\b/.test(src.slice(k, k + 7))) continue;
          try {
            const p = new Parser(src, k);
            const node = p.element();
            if (p.i > lineEnd) break; // tags spanning lines are left alone
            found.push({ start: k, end: p.i, node });
            k = p.i - 1;
          } catch (_) { /* not a tag */ }
        }
      }
      i = lineEnd + 1;
    }
    return found;
  }

  function parseGroup(src, start) {
    const p = new Parser(src, start);
    const nodes = [];
    let end = start;
    try {
      for (;;) {
        // one top-level construct
        if (p.peek('{@body')) p.body();
        else if (p.peek('{#if')) nodes.push(p.ifBlock());
        else if (p.peek('{#each')) nodes.push(p.eachBlock());
        else nodes.push(p.element());
        end = p.i;
        // continue while the next non-blank line starts another construct
        const rest = src.slice(p.i);
        const m = /^[ \t]*\r?\n(?:[ \t]*\r?\n)*/.exec(rest) || /^[ \t]*$/.exec(rest);
        const skip = m ? m[0].length : -1;
        if (skip < 0) break;
        const nextLine = src.slice(p.i + skip, src.indexOf('\n', p.i + skip) < 0 ? undefined : src.indexOf('\n', p.i + skip));
        if (!nextLine || !START_RE.test(nextLine)) break;
        p.i += skip;
      }
    } catch (e) {
      if (end === start) { console.warn('[dil] parse failed', e); return null; }
    }
    // swallow the rest of the closing line
    const nl = src.indexOf('\n', end);
    const tail = src.slice(end, nl < 0 ? src.length : nl);
    if (!tail.trim()) end = nl < 0 ? src.length : nl;
    return { start, end, nodes, stmts: p.stmts };
  }

  // ---------------------------------------------------------------- evaluation
  const fnCache = new Map();
  function compile(code) {
    let f = fnCache.get(code);
    if (!f) {
      try { f = new Function('__s', 'with(__s){return (' + code + '\n);}'); } catch (e) { f = () => { throw e; }; }
      fnCache.set(code, f);
    }
    return f;
  }
  function ev(code, scope) {
    try { return compile(code)(scope); } catch (e) { console.warn('[dil] eval failed:', code, e); return undefined; }
  }
  function patternNames(pat) {
    // identifiers bound by a destructuring pattern (drop default values and "key:" renames)
    const names = [];
    const clean = pat.replace(/=[^,\]}]*/g, '').replace(/[\w$]+\s*:/g, '').replace(/\.\.\./g, '');
    clean.replace(/[A-Za-z_$][\w$]*/g, (m) => { names.push(m); return m; });
    return names;
  }
  function declNames(stmt) {
    const names = [];
    const re = /(?:^|[;\n])\s*(?:const|let|var)\s+([\s\S]+?)\s*=(?!=)/g;
    let m;
    const head = /^\s*(?:const|let|var)\s+([\[{][\s\S]*?[\]}]|[A-Za-z_$][\w$]*)\s*=/.exec(stmt);
    if (head) names.push(...patternNames(head[1]));
    else while ((m = re.exec(stmt))) names.push(...patternNames(m[1]));
    const fm = /^\s*(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(stmt);
    if (fm) names.push(fm[1]);
    return [...new Set(names)];
  }
  const stmtCache = new Map();
  function compileStmt(stmt) {
    let f = stmtCache.get(stmt);
    if (!f) {
      const names = declNames(stmt);
      try { f = new Function('__s', 'DIL', 'with(__s){' + stmt + '\n;return {' + names.join(',') + '};}'); }
      catch (e) { f = () => { throw e; }; }
      stmtCache.set(stmt, f);
    }
    return f;
  }
  function bindPattern(pat, value, scope) {
    if (/^[A-Za-z_$][\w$]*$/.test(pat)) { scope[pat] = value; return; }
    try {
      const names = patternNames(pat);
      const f = new Function('__v', 'const ' + pat + ' = __v; return {' + names.join(',') + '};');
      Object.assign(scope, f(value));
    } catch (e) { console.warn('[dil] bad pattern', pat, e); }
  }

  // ---------------------------------------------------------------- tokens
  const SPACE = (v) => (v == null || v === false ? null : typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v) * 4 + 'px' : String(v));
  const LEN = (v) => (v == null || v === false ? null : typeof v === 'number' ? v + 'px' : String(v));
  const RADIUS = { none: '0', '2xs': '2px', xs: '4px', sm: '6px', md: '8px', lg: '12px', xl: '16px', '2xl': '20px', '3xl': '24px', '4xl': '32px', full: '9999px', round: '9999px' };
  const rad = (v) => (v == null ? null : v === true ? RADIUS.md : RADIUS[v] || LEN(v));
  const TEXT_COLORS = {
    default: 'var(--text)', primary: 'var(--text)', emphasis: 'var(--text)', secondary: 'var(--text-2)', tertiary: 'var(--text-3)', subtle: 'var(--text-3)',
    success: 'var(--dil-success)', danger: 'var(--dil-danger)', error: 'var(--dil-danger)', warning: 'var(--dil-warning)', caution: 'var(--dil-warning)',
    info: 'var(--dil-info)', discovery: 'var(--dil-discovery)', inverse: 'var(--bg)', white: '#fff', black: '#000',
  };
  const BG_COLORS = {
    surface: 'var(--bg)', 'surface-primary': 'var(--bg)', 'surface-secondary': 'var(--dil-surface-2)', 'surface-tertiary': 'var(--dil-surface-3)',
    'surface-elevated': 'var(--bg-elev)', 'surface-elevated-secondary': 'var(--dil-surface-2)',
    secondary: 'var(--dil-surface-2)', tertiary: 'var(--dil-surface-3)', primary: 'var(--text)',
    success: 'var(--dil-success-bg)', danger: 'var(--dil-danger-bg)', warning: 'var(--dil-warning-bg)', info: 'var(--dil-info-bg)', discovery: 'var(--dil-discovery-bg)',
  };
  const BORDER_COLORS = { default: 'var(--border)', subtle: 'var(--dil-subtle)', strong: 'var(--border-strong)', secondary: 'var(--border)' };
  const tc = (v) => (v == null ? null : TEXT_COLORS[v] || String(v));
  const bg = (v) => (v == null ? null : BG_COLORS[v] || String(v));
  const bc = (v) => (v == null ? null : BORDER_COLORS[v] || String(v));
  const SIZES = ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'];
  const ALIGN = { start: 'flex-start', end: 'flex-end', center: 'center', stretch: 'stretch', baseline: 'baseline', left: 'flex-start', right: 'flex-end', top: 'flex-start', bottom: 'flex-end' };
  const JUSTIFY = { start: 'flex-start', end: 'flex-end', center: 'center', between: 'space-between', around: 'space-around', evenly: 'space-evenly', stretch: 'stretch', left: 'flex-start', right: 'flex-end' };
  const WEIGHT = { normal: 400, regular: 400, medium: 500, semibold: 600, bold: 700 };

  const ICONS = {
    'arrow-right': 'M18.707 12.707a1 1 0 0 0 0-1.414l-5-5a1 1 0 1 0-1.414 1.414L15.586 11H6a1 1 0 1 0 0 2h9.586l-3.293 3.293a1 1 0 0 0 1.414 1.414l5-5Z',
    'chevron-right': 'M9.293 6.293a1 1 0 0 1 1.414 0l5 5a1 1 0 0 1 0 1.414l-5 5a1 1 0 0 1-1.414-1.414L13.586 12 9.293 7.707a1 1 0 0 1 0-1.414Z',
    check: 'M19.707 6.293a1 1 0 0 1 0 1.414l-10 10a1 1 0 0 1-1.414 0l-4-4a1 1 0 1 1 1.414-1.414L9 15.586l9.293-9.293a1 1 0 0 1 1.414 0Z',
    plus: 'M12 4a1 1 0 0 1 1 1v6h6a1 1 0 1 1 0 2h-6v6a1 1 0 1 1-2 0v-6H5a1 1 0 1 1 0-2h6V5a1 1 0 0 1 1-1Z',
    minus: 'M4 12a1 1 0 0 1 1-1h14a1 1 0 1 1 0 2H5a1 1 0 0 1-1-1Z',
    close: 'M6.293 6.293a1 1 0 0 1 1.414 0L12 10.586l4.293-4.293a1 1 0 1 1 1.414 1.414L13.414 12l4.293 4.293a1 1 0 0 1-1.414 1.414L12 13.414l-4.293 4.293a1 1 0 0 1-1.414-1.414L10.586 12 6.293 7.707a1 1 0 0 1 0-1.414Z',
    dot: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    info: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 7a1 1 0 0 1 1 1v4a1 1 0 1 1-2 0v-4a1 1 0 0 1 1-1Zm0-4a1.25 1.25 0 1 1 0 2.5A1.25 1.25 0 0 1 12 7Z',
  };
  const ROT = { 'arrow-left': ['arrow-right', 180], 'arrow-up': ['arrow-right', -90], 'arrow-down': ['arrow-right', 90],
    'chevron-left': ['chevron-right', 180], 'chevron-up': ['chevron-right', -90], 'chevron-down': ['chevron-right', 90], x: ['close', 0] };
  const ICON_PX = { '2xs': 10, xs: 12, sm: 14, md: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 28 };

  // ---------------------------------------------------------------- rendering
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_KEEP = new Set('viewBox preserveAspectRatio gradientUnits gradientTransform patternUnits patternContentUnits patternTransform markerWidth markerHeight markerUnits refX refY textLength lengthAdjust stdDeviation pathLength clipPathUnits spreadMethod startOffset baseFrequency numOctaves filterUnits primitiveUnits maskUnits maskContentUnits tableValues keyTimes keySplines calcMode repeatCount attributeName attributeType'.split(' '));
  let uid = 0;

  function dedent(s) {
    const lines = s.replace(/\t/g, '    ').split('\n');
    let min = Infinity;
    for (const l of lines) if (l.trim()) min = Math.min(min, /^ */.exec(l)[0].length);
    return min === Infinity ? s : lines.map((l) => l.slice(Math.min(min, /^ */.exec(l)[0].length))).join('\n');
  }
  const mdEsc = (v) => String(v).replace(/[\\`*_[\]<>|#~$]/g, '\\$&');
  const str = (v) => (v == null || v === false || v === true ? '' : Array.isArray(v) ? v.join(',') : String(v));

  function attrMap(node, scope) {
    const a = {};
    for (const at of node.attrs) {
      if (at.spread) { Object.assign(a, ev(at.spread, scope) || {}); continue; }
      a[at.n] = 'code' in at ? ev(at.code, scope) : at.v;
    }
    return a;
  }

  /** Make an element whose handlers can be swapped during morphing. */
  function handlers(el, map) {
    el.__dil = map;
    return el;
  }
  function listen(el, type, key) {
    el.addEventListener(type, (e) => { const h = el.__dil && el.__dil[key]; if (typeof h === 'function') h(e); });
  }

  /**
   * Render a list of nodes into DOM nodes.
   * cx: { svg, mode: 'block'|'inline'|'svg', dir: 'col'|'row', radio, scope, key (message id, passed to H.md / H.inline) }
   */
  function toList(v) {
    if (v == null) return [];
    if (typeof v === 'number') return Array.from({ length: v }, (_, k) => k);
    return Array.isArray(v) ? v : Array.from(v);
  }
  /** Walk nodes, expanding {#if}/{#each}; emit text chunks and elements in document order. */
  function flatten(nodes, scope, cx, emit) {
    const fmt = (v) => (cx.mode === 'svg' ? str(v) : mdEsc(str(v)));
    for (const n of nodes) {
      if (n.t === 'text' || n.t === 'raw') emit({ s: n.v });
      else if (n.t === 'expr') {
        const v = ev(n.code, n.jsx ? Object.assign(Object.create(scope), { __jsx: n.jsx.map((el) => ({ __dilEl: el })) }) : scope);
        const items = Array.isArray(v) && v.some((x) => x && x.__dilEl) ? v : [v];
        for (const x of items) {
          if (x && x.__dilEl) emit({ el: x.__dilEl, scope });
          else emit(x instanceof Node ? { node: x } : { s: fmt(x) });
        }
      }
      else if (n.t === 'if') { const br = n.branches.find((b) => b.cond == null || ev(b.cond, scope)); if (br) flatten(br.kids, scope, cx, emit); }
      else if (n.t === 'each') {
        toList(ev(n.list, scope)).forEach((item, k) => {
          const s2 = Object.create(scope);
          bindPattern(n.pat, item, s2);
          if (n.idx) s2[n.idx] = k;
          flatten(n.kids, s2, cx, emit);
        });
      } else if (n.t === 'el' && n.name === 'escape') emit({ s: fmt(n.kids.map((k) => k.v).join('')) });
      else if (n.t === 'el') emit({ el: n, scope });
    }
  }
  /**
   * Render nodes to DOM. cx.mode: 'block' (text runs = markdown blocks), 'inline' (inline markdown),
   * 'svg' (plain text). Text and {expr} runs are merged first so "**Q{x}**" renders as one bold run.
   */
  function renderNodes(nodes, scope, cx) {
    const out = [];
    let buf = '';
    const flush = () => {
      if (!buf) return;
      const s = buf; buf = '';
      if (cx.mode === 'svg') { if (s.trim()) out.push(document.createTextNode(s.replace(/\s+/g, ' ').trim())); return; }
      if (!s.trim()) return;
      const d = document.createElement(cx.mode === 'inline' ? 'span' : 'div');
      d.className = cx.mode === 'inline' ? 'dil-in' : 'dil-md';
      d.innerHTML = cx.mode === 'inline' ? H.inline(s.replace(/\s*\n\s*/g, ' ').trim(), cx.key) : H.md(dedent(s).trim(), cx.key);
      out.push(d);
    };
    flatten(nodes, scope, cx, (it) => {
      if ('s' in it) { buf += it.s; return; }
      flush();
      if (it.node) out.push(it.node);
      else { const el = renderEl(it.el, it.scope, cx); if (el) out.push(el); }
    });
    flush();
    return out;
  }

  function make(tag, cls, style) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (style) for (const k in style) if (style[k] != null && style[k] !== '') el.style.setProperty(k, style[k]);
    return el;
  }
  function append(el, kids) { for (const k of kids) el.appendChild(k); return el; }
  function boxStyle(a, isRow) {
    const st = {
      gap: SPACE(a.gap), padding: SPACE(a.padding), 'border-radius': rad(a.radius), background: bg(a.background),
      width: LEN(a.width), height: LEN(a.height), 'min-width': LEN(a.minWidth), 'max-width': LEN(a.maxWidth),
      'min-height': LEN(a.minHeight), 'max-height': LEN(a.maxHeight), 'text-align': a.textAlign || null,
      'align-items': a.align ? ALIGN[a.align] || a.align : null, 'justify-content': a.justify ? JUSTIFY[a.justify] || a.justify : null,
      'flex-wrap': a.wrap === true ? 'wrap' : a.wrap || null, color: a.color ? tc(a.color) : null,
      'aspect-ratio': a.aspectRatio != null ? String(a.aspectRatio) : null,
    };
    if (a.flex != null) st.flex = /^\d+(\.\d+)?$/.test(String(a.flex)) ? a.flex + ' 1 0%' : String(a.flex);
    if (a.paddingX != null) { st['padding-left'] = st['padding-right'] = SPACE(a.paddingX); }
    if (a.paddingY != null) { st['padding-top'] = st['padding-bottom'] = SPACE(a.paddingY); }
    if (a.margin != null) st.margin = SPACE(a.margin);
    if (a.border) {
      const b = a.border === true ? {} : typeof a.border === 'object' ? a.border : { size: Number(a.border) || 1 };
      st.border = `${b.size ?? 1}px ${b.style || 'solid'} ${bc(b.color) || 'var(--border)'}`;
    }
    if (isRow && !a.align) st['align-items'] = 'center';
    return st;
  }
  function textStyle(a, def) {
    const size = SIZES.includes(a.size) ? a.size : def;
    return {
      cls: 'dil-sz-' + size,
      st: {
        color: tc(a.color), 'font-weight': a.weight ? WEIGHT[a.weight] || a.weight : null, 'text-align': a.textAlign || a.align || null,
        'font-style': a.italic ? 'italic' : null, 'text-decoration': a.lineThrough ? 'line-through' : null,
        'font-variant-numeric': a.tabularNums ? 'tabular-nums' : null, width: LEN(a.width),
        '-webkit-line-clamp': a.maxLines ? String(a.maxLines) : null,
      },
    };
  }

  function renderEl(n, scope, cx) {
    const a = attrMap(n, scope);
    const name = n.name;
    if (cx.mode === 'svg' || name === 'svg') return renderSvg(n, a, scope, cx);
    const kidsBlock = (dir) => renderNodes(n.kids, scope, { ...cx, mode: 'block', dir });
    const kidsInline = (extra) => renderNodes(n.kids, scope, { ...cx, mode: 'inline', ...extra });
    let el;
    switch (name) {
      case 'box': case 'col': case 'card': {
        const isRowDir = a.direction === 'row';
        el = make('div', 'dil-box' + (isRowDir ? ' dil-row' : '') + (name === 'card' ? ' dil-card' : ''), boxStyle(a, isRowDir));
        append(el, kidsBlock(isRowDir ? 'row' : 'col'));
        break;
      }
      case 'row':
        el = make('div', 'dil-row', boxStyle(a, true));
        append(el, kidsBlock('row'));
        break;
      case 'grid': {
        const st = boxStyle(a, false);
        const cols = a.columns;
        st['grid-template-columns'] = typeof cols === 'number' || /^\d+$/.test(String(cols ?? '')) ? `repeat(${cols}, minmax(0, 1fr))` : cols ? String(cols) : null;
        if (a.rows) st['grid-template-rows'] = typeof a.rows === 'number' ? `repeat(${a.rows}, minmax(0, 1fr))` : String(a.rows);
        el = make('div', 'dil-grid', st);
        append(el, kidsBlock('col'));
        break;
      }
      case 'grid-item': {
        const st = boxStyle(a, false);
        if (a.span) st['grid-column'] = 'span ' + a.span;
        if (a.rowSpan) st['grid-row'] = 'span ' + a.rowSpan;
        el = make('div', 'dil-box', st);
        append(el, kidsBlock('col'));
        break;
      }
      case 'spacer': el = make('div', 'dil-spacer', { 'min-height': LEN(a.minSize), 'min-width': LEN(a.minSize) }); break;
      case 'text': case 'title': case 'caption': case 'label': {
        const def = { text: 'md', title: 'md', caption: 'sm', label: 'sm' }[name];
        const t = textStyle(a, def);
        el = make(name === 'title' ? 'h2' : name === 'label' ? 'label' : 'p', 'dil-' + name + ' ' + t.cls + (a.maxLines ? ' dil-clamp' : ''), t.st);
        append(el, kidsInline());
        break;
      }
      case 'markdown': {
        el = make('div', 'dil-md');
        el.innerHTML = H.md(a.value != null ? String(a.value) : dedent(n.kids.map((k) => k.v || '').join('')).trim(), cx.key);
        break;
      }
      case 'badge': {
        el = make('span', 'dil-badge dil-badge-' + (a.color || 'secondary') + (a.variant ? ' dil-badge-' + a.variant : '') + (a.size ? ' dil-badge-' + a.size : ''));
        if (a.label != null) el.textContent = str(a.label); else append(el, kidsInline());
        break;
      }
      case 'code': // inline code, literal text (from JSX in expressions)
        el = make('code', 'dil-code');
        el.textContent = n.kids.map((k) => (k.t === 'text' ? k.v : k.t === 'expr' ? str(ev(k.code, scope)) : '')).join('');
        break;
      case 'divider':
        el = make('div', 'dil-divider', { background: bc(a.color) || 'var(--dil-subtle)', margin: a.spacing != null ? `${SPACE(a.spacing)} 0` : null, 'align-self': 'stretch' });
        if (cx.dir === 'row') { el.classList.add('dil-divider-v'); }
        break;
      case 'icon': el = iconEl(a); break;
      case 'math': {
        el = make(a.block ? 'div' : 'span', 'dil-math');
        el.innerHTML = H.katex(str(a.value ?? n.kids.map((k) => k.v || '').join('')), !!a.block);
        break;
      }
      case 'br': el = document.createElement('br'); break;
      case 'image': {
        el = make('img', 'dil-image', { width: LEN(a.width || a.size), height: LEN(a.height || a.size), 'border-radius': rad(a.radius), 'object-fit': a.fit || null });
        if (a.src) el.src = a.src;
        el.alt = a.alt || '';
        break;
      }
      case 'button': {
        const variant = a.variant || 'solid', color = a.color || 'primary';
        el = make('button', `dil-btn dil-btn-${variant} dil-btn-c-${color} dil-btn-${a.size || 'md'}` + (a.block ? ' dil-btn-block' : '') + (a.pill === false ? ' dil-btn-square' : ''));
        el.type = 'button';
        if (a.disabled) el.setAttribute('disabled', '');
        if (a.label != null) el.textContent = str(a.label);
        append(el, kidsInline());
        if (a.iconStart) el.prepend(iconEl({ name: a.iconStart, size: 'sm' }));
        if (a.iconEnd) el.appendChild(iconEl({ name: a.iconEnd, size: 'sm' }));
        handlers(el, { click: a.onClick || a.onClickAction });
        listen(el, 'click', 'click');
        break;
      }
      case 'radio-group': {
        el = make('div', 'dil-radios dil-radios-' + (a.direction === 'row' ? 'row' : 'col'), { gap: SPACE(a.gap) });
        el.setAttribute('role', 'radiogroup');
        const group = { value: a.value, onChange: a.onChange, disabled: !!a.disabled };
        if (Array.isArray(a.options)) {
          for (const o of a.options) el.appendChild(radioEl({ value: o.value, disabled: o.disabled }, group, [document.createTextNode(str(o.label))]));
        }
        append(el, renderNodes(n.kids, scope, { ...cx, mode: 'block', dir: 'col', radio: group }));
        break;
      }
      case 'radio': {
        el = radioEl(a, cx.radio || {}, kidsInline());
        break;
      }
      case 'checkbox': {
        el = make('button', 'dil-check' + (a.checked ? ' on' : ''));
        el.type = 'button';
        el.setAttribute('role', 'checkbox');
        el.setAttribute('aria-checked', a.checked ? 'true' : 'false');
        el.appendChild(make('span', 'dil-check-box'));
        if (a.label != null) el.appendChild(document.createTextNode(str(a.label)));
        append(el, kidsInline());
        handlers(el, { click: () => a.onChange && a.onChange(!a.checked) });
        listen(el, 'click', 'click');
        break;
      }
      case 'segmented-control': {
        el = make('div', 'dil-seg dil-seg-' + (a.size || 'md') + (a.block ? ' dil-seg-block' : ''));
        el.setAttribute('role', 'radiogroup');
        for (const o of a.options || []) {
          const v = o && typeof o === 'object' ? o.value : o;
          const b = make('button', 'dil-seg-opt' + (String(v) === String(a.value) ? ' on' : ''));
          b.type = 'button';
          b.setAttribute('aria-checked', String(v) === String(a.value) ? 'true' : 'false');
          b.textContent = str(o && typeof o === 'object' ? o.label ?? o.value : o);
          if (a.disabled || (o && o.disabled)) b.setAttribute('disabled', '');
          handlers(b, { click: () => a.onChange && String(v) !== String(a.value) && a.onChange(v) });
          listen(b, 'click', 'click');
          el.appendChild(b);
        }
        break;
      }
      case 'slider': {
        el = make('div', 'dil-slider');
        const min = Number(a.min ?? 0), max = Number(a.max ?? 100), step = a.step ?? 1;
        const inp = document.createElement('input');
        inp.type = 'range';
        inp.min = String(min); inp.max = String(max); inp.step = String(step);
        inp.setAttribute('value', String(a.value ?? min));
        inp.value = String(a.value ?? min);
        const pct = max > min ? ((Number(a.value ?? min) - min) / (max - min)) * 100 : 0;
        inp.style.setProperty('--pct', pct + '%');
        if (a.disabled) inp.setAttribute('disabled', '');
        handlers(inp, { input: (e) => a.onChange && a.onChange(Number(e.target.value)) });
        listen(inp, 'input', 'input');
        el.appendChild(inp);
        if (Array.isArray(a.marks) && a.marks.length) {
          const mk = make('div', 'dil-marks');
          for (const m of a.marks) {
            const v = typeof m === 'object' ? m.value : m;
            const s = make('span', 'dil-mark');
            const p = max > min ? ((Number(v) - min) / (max - min)) * 100 : 0;
            s.style.left = `calc(${p}% + ${(8 - p * 0.16).toFixed(2)}px)`;
            s.textContent = str(typeof m === 'object' ? m.label ?? m.value : m);
            mk.appendChild(s);
          }
          el.appendChild(mk);
        }
        break;
      }
      case 'table': {
        el = make('div', 'dil-table-wrap');
        const t = make('table', 'dil-table');
        append(t, renderNodes(n.kids, scope, { ...cx, mode: 'block', dir: 'col', table: true }).filter((k) => k.nodeType === 1));
        el.appendChild(t);
        break;
      }
      case 'table-row': {
        el = make('tr', 'dil-tr', { background: bg(a.background) });
        append(el, renderNodes(n.kids, scope, { ...cx, mode: 'block' }).filter((k) => k.nodeName === 'TD' || k.nodeName === 'TH'));
        break;
      }
      case 'table-cell': {
        el = make(a.header ? 'th' : 'td', 'dil-td', { 'text-align': a.align || null, padding: SPACE(a.padding), width: LEN(a.width), color: tc(a.color), 'font-weight': a.weight ? WEIGHT[a.weight] || a.weight : null, background: bg(a.background) });
        if (a.colSpan) el.colSpan = a.colSpan;
        append(el, kidsInline());
        break;
      }
      case 'list': {
        const ordered = a.marker === 'number' || a.marker === 'decimal' || a.ordered;
        el = make(ordered ? 'ol' : 'ul', 'dil-list' + (a.marker === 'none' ? ' dil-list-none' : '') + (a.connector ? ' dil-list-connector' : ''), { gap: SPACE(a.gap) });
        append(el, renderNodes(n.kids, scope, { ...cx, mode: 'block', dir: 'col' }).filter((k) => k.nodeName === 'LI'));
        break;
      }
      case 'list-item': {
        el = make('li', 'dil-li', { gap: SPACE(a.gap) });
        append(el, kidsBlock('col'));
        break;
      }
      case 'Chart': {
        // <Chart content={{chartType, xKey, series, data, ...}}/> - drawn by charts.js (Recharts), like chatgpt.com
        el = make('div', 'dil-chart');
        let spec = a.content;
        if (typeof spec === 'string') { try { spec = JSON.parse(spec); } catch (_) { spec = null; } }
        el.dataset.dilExt = JSON.stringify(spec); // morph() keeps an already drawn chart while this is unchanged
        if (H.chart) H.chart(el, spec); else el.textContent = 'Chart';
        break;
      }
      default: {
        el = make('div', 'dil-box dil-unknown', boxStyle(a, false));
        el.dataset.tag = name;
        append(el, kidsBlock('col'));
      }
    }
    if (el && el.classList && (name === 'badge' || (name === 'button' && !a.block)) && cx.dir !== 'row' && cx.mode === 'block') el.classList.add('dil-self-start');
    return el;
  }

  function radioEl(a, group, kids) {
    const on = group.value != null && String(group.value) === String(a.value);
    const el = make('button', 'dil-radio' + (on ? ' on' : ''));
    el.type = 'button';
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', on ? 'true' : 'false');
    if (group.disabled || a.disabled) el.setAttribute('disabled', '');
    el.appendChild(make('span', 'dil-radio-dot'));
    const lab = make('span', 'dil-radio-label');
    append(lab, kids);
    el.appendChild(lab);
    handlers(el, { click: () => group.onChange && !on && group.onChange(a.value) });
    listen(el, 'click', 'click');
    return el;
  }

  function iconEl(a) {
    const px = ICON_PX[a.size] || (typeof a.size === 'number' ? a.size : 16);
    let nm = a.name, rot = 0;
    if (ROT[nm]) { [nm, rot] = ROT[nm]; }
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', px); svg.setAttribute('height', px);
    svg.setAttribute('class', 'dil-icon');
    svg.setAttribute('aria-hidden', 'true');
    if (a.color) svg.style.color = tc(a.color);
    const d = ICONS[nm];
    if (d) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', 'currentColor');
      if (rot) p.setAttribute('transform', `rotate(${rot} 12 12)`);
      svg.appendChild(p);
    } else {
      const c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('cx', 12); c.setAttribute('cy', 12); c.setAttribute('r', 3); c.setAttribute('fill', 'currentColor');
      svg.appendChild(c);
      svg.dataset.icon = a.name || '';
    }
    return svg;
  }

  function svgAttrName(k) {
    if (k === 'className') return 'class';
    if (k === 'htmlFor') return 'for';
    if (k === 'xlinkHref') return 'href';
    if (SVG_KEEP.has(k) || k.startsWith('data-') || k.startsWith('aria-')) return k;
    return k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  }
  function renderSvg(n, a, scope, cx) {
    const el = document.createElementNS(SVG_NS, n.name);
    for (const k in a) {
      const v = a[k];
      if (k === 'key' || k === 'ref' || v == null || v === false || typeof v === 'function') continue;
      if (k === 'style' && typeof v === 'object') { for (const s in v) el.style.setProperty(s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), v[s]); continue; }
      el.setAttribute(svgAttrName(k), v === true ? '' : String(v));
    }
    if (n.name === 'svg') {
      el.setAttribute('id', el.getAttribute('id') || 'dilsvg' + ++uid);
      el.classList.add('dil-svg');
      if (!a.width && !a.height && !a.style) el.setAttribute('width', '100%');
    }
    if (n.name === 'style') {
      const root = cx.svgId ? '#' + cx.svgId + ' ' : '';
      const css = n.kids.map((k) => k.v || '').join('');
      el.textContent = root ? css.replace(/(^|\})\s*([^{}@]+)\{/g, (m, b, sel) => b + sel.split(',').map((x) => root + x.trim()).join(',') + '{') : css;
      return el;
    }
    const kids = renderNodes(n.kids, scope, { ...cx, mode: 'svg', svgId: n.name === 'svg' ? el.getAttribute('id') : cx.svgId });
    append(el, kids);
    if (a.onClick) { handlers(el, { click: a.onClick }); listen(el, 'click', 'click'); el.style.cursor = 'pointer'; }
    return el;
  }

  // ---------------------------------------------------------------- morph (keep DOM, swap changes)
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || a.namespaceURI !== b.namespaceURI) { a.replaceWith(b); return; }
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    // elements drawn by another library (charts): keep while their input is unchanged, else swap in the new one
    if (a.dataset && a.dataset.dilExt != null) { if (a.dataset.dilExt !== b.dataset.dilExt) a.replaceWith(b); return; }
    for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    if (b.__dil) a.__dil = b.__dil;
    if (a.nodeName === 'INPUT' && a.value !== b.value) a.value = b.value;
    if (a.nodeName === 'STYLE') { if (a.textContent !== b.textContent) a.textContent = b.textContent; return; }
    const ac = [...a.childNodes], bcs = [...b.childNodes];
    for (let i = 0; i < bcs.length; i++) { if (i < ac.length) morph(ac[i], bcs[i]); else a.appendChild(bcs[i]); }
    for (let i = bcs.length; i < ac.length; i++) ac[i].remove();
  }

  // ---------------------------------------------------------------- registry / state
  const HOOKS = new Map(); // "<msgKey>#<k>" -> hooks array (survives re-renders of the thread)
  let MSGS = new Map(); // msgKey -> [group]  (current render only)
  const pending = new Set();

  function runMessage(key) {
    const groups = MSGS.get(key) || [];
    const scope = {};
    for (const g of groups) {
      const hooks = HOOKS.get(g.id) || (HOOKS.set(g.id, []), HOOKS.get(g.id));
      let cursor = 0;
      const api = {
        useState(init) {
          const k = cursor++;
          let h = hooks[k];
          if (!h) {
            h = hooks[k] = { v: typeof init === 'function' ? init() : init };
            h.set = (val) => { h.v = typeof val === 'function' ? val(h.v) : val; schedule(key); };
          }
          return [h.v, h.set];
        },
        useMemo: (f) => f(),
        useEffect: () => {},
        useRef: (v) => ({ current: v }),
      };
      for (const st of g.stmts) {
        try { Object.assign(scope, compileStmt(st)(scope, api)); } catch (e) { console.warn('[dil] statement failed:', st, e); }
      }
      if (!g.el || !g.el.isConnected) continue;
      let kids;
      try { kids = renderNodes(g.nodes, scope, { mode: g.inline ? 'inline' : 'block', dir: g.inline ? 'row' : 'col', key }); }
      catch (e) { console.warn('[dil] render failed', e); kids = [make('div', 'dil-error')]; kids[0].textContent = 'Could not render this interactive element.'; }
      const fresh = make(g.inline ? 'span' : 'div', g.inline ? 'dil-root dil-root-inline' : 'dil-root');
      append(fresh, kids);
      if (!g.root) { g.el.replaceChildren(fresh); g.root = fresh; }
      else morph(g.root, fresh);
    }
  }
  function schedule(key) {
    if (pending.has(key)) return;
    pending.add(key);
    queueMicrotask(() => { pending.delete(key); runMessage(key); });
  }

  window.CGLDil = {
    configure(h) { H = { ...H, ...h }; },
    /** Start a new thread render: forget mounted groups (state is kept per message+index). */
    begin() { MSGS = new Map(); },
    /**
     * Replace widget groups in src with placeholders. ph(html) must return a token that ends up as html.
     * key identifies the message, so state survives re-rendering the same message.
     */
    extract(src, key, ph) {
      if (!src || !/[<{]/.test(src)) return src;
      const groups = findGroups(src);
      if (!groups.length && !INLINE_RE.test(src)) return src;
      const list = MSGS.get(key) || (MSGS.set(key, []), MSGS.get(key));
      const inl = (s) => findInline(s).reduceRight((acc, g) => {
        const id = key + '#' + list.length;
        list.push({ id, nodes: [g.node], stmts: [], el: null, root: null, inline: true });
        return acc.slice(0, g.start) + ph(`<span class="dil-mount dil-mount-inline" data-dil="${id.replace(/[&"<>]/g, '')}"></span>`) + acc.slice(g.end);
      }, s);
      let out = '', last = 0;
      for (const g of groups) {
        out += inl(src.slice(last, g.start));
        const id = key + '#' + list.length;
        list.push({ id, nodes: g.nodes, stmts: g.stmts, el: null, root: null });
        out += '\n\n' + ph(`<div class="dil-mount" data-dil="${id.replace(/[&"<>]/g, '')}"></div>`) + '\n\n';
        last = g.end;
      }
      return out + inl(src.slice(last));
    },
    /** Attach every registered widget whose placeholder is inside root, then render it. */
    mount(root) {
      for (const [key, groups] of MSGS) {
        let any = false;
        for (const g of groups) {
          if (g.el && g.el.isConnected) continue;
          const el = root.querySelector(`.dil-mount[data-dil="${CSS.escape(g.id.replace(/[&"<>]/g, ''))}"]`);
          if (el) { g.el = el; g.root = null; any = true; }
        }
        if (any) runMessage(key);
      }
    },
  };
})();
