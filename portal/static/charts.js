/*
 * ChatGPT Local - <Chart content={{...}}/> widgets.
 *
 * ChatGPT writes charts into the assistant markdown as
 *   <Chart content={{"chartType":"line","xKey":"x","series":[{"dataKey":"y","label":"Y"}],"data":[...]}}/>
 * and draws them with Recharts through its ChartWidget. This file reproduces that widget from the saved JSON,
 * using the Recharts 2 UMD build in /vendor/preview (loaded on first use). Mapping taken from chatgpt.com's
 * ChartWidget:
 *   chartType line | bar | scatter | pie   (anything else: shown as a data table)
 *   series[]: dataKey, label, stack (bar), valueFormat, valuePrefix, valueSuffix
 *   xKey, layout ("vertical" = horizontal bars), xAxisScale ("linear" = numeric x for line charts)
 *   axes[{dimension:"y", domain, ticks:[{value,label}]}], meta {title, description, footer}
 *   pie: nameKey, valueKey (default series[0].dataKey)
 *   Line: linear curve, width 2, dots (r 4) when <= 40 points. Legend only with > 1 series.
 *   Grid: dashed "3 3", horizontal lines (vertical lines for horizontal bars). No axis lines/tick marks.
 *   xAxisLabel is not drawn (chatgpt.com ignores it too). Box height 27rem.
 */
(() => {
  'use strict';

  const LIBS = ['react.production.min.js', 'react-dom.production.min.js', 'prop-types.min.js', 'Recharts.js'];
  const PALETTE = {
    light: ['#539af8', '#6bc67f', '#ef8b57', '#f8d45d', '#b897f4', '#f68ebc'],
    dark: ['#1f4e94', '#3a843f', '#ac4f23', '#d9a337', '#7849d1', '#ab4f7a'],
  };
  let load = null;
  let isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
  const live = new Set(); // { el, root, spec }

  function loadLibs() {
    if (window.Recharts && window.ReactDOM) return Promise.resolve();
    return (load = load || LIBS.reduce((p, f) => p.then(() => new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = '/vendor/preview/' + f;
      s.onload = res;
      s.onerror = () => rej(new Error('could not load ' + f));
      document.head.appendChild(s);
    })), Promise.resolve()));
  }

  // ---------------------------------------------------------------- helpers
  const clean = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  function sanitize(spec) {
    let rows = Array.isArray(spec.data) ? spec.data : [];
    if (!rows.length) { const r = { [spec.xKey]: spec.chartType === 'scatter' ? 0 : '' }; for (const s of spec.series) r[s.dataKey] = null; rows = [r]; }
    return rows.map((row) => {
      const o = {};
      for (const [k, v] of Object.entries(row || {})) o[k] = v == null ? null : typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' || typeof v === 'boolean' ? v : String(v);
      return o;
    });
  }
  function fmtValue(v, s) {
    const n = num(v);
    if (n == null) return v == null ? '' : String(v);
    const f = s && s.valueFormat;
    let out;
    try {
      if (f === 'compact') out = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
      else if (f === 'percent') out = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(n);
      else if (f === 'integer') out = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);
      else out = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
    } catch (_) { out = String(n); }
    return `${(s && s.valuePrefix) || ''}${out}${(s && s.valueSuffix) || ''}`;
  }
  function axisFmt(series) {
    // y ticks: compact numbers, with the series' prefix/suffix when every series shares it
    const same = (k) => series.length && series.every((s) => (s[k] || '') === (series[0][k] || '')) ? series[0][k] || '' : '';
    const pre = same('valuePrefix'), suf = same('valueSuffix');
    const pct = series.length && series.every((s) => s.valueFormat === 'percent');
    return (v) => {
      const n = num(v);
      if (n == null) return String(v ?? '');
      let s;
      try { s = pct ? new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 }).format(n)
        : new Intl.NumberFormat(undefined, { notation: Math.abs(n) >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(n); }
      catch (_) { s = String(n); }
      return pre + s + suf;
    };
  }
  let ctx2d = null;
  function textWidth(s) {
    ctx2d = ctx2d || document.createElement('canvas').getContext('2d');
    ctx2d.font = '14px ' + getComputedStyle(document.body).fontFamily;
    return ctx2d.measureText(String(s)).width;
  }
  function niceCeil(v) {
    if (!v) return v;
    const a = Math.abs(v), p = Math.pow(10, Math.floor(Math.log10(a)));
    return Math.sign(v) * Math.ceil(a / p) * p;
  }
  function yAxisConf(spec) {
    const ys = (spec.axes || []).filter((a) => a && a.dimension === 'y');
    if (ys.length !== 1) return {};
    const c = ys[0], out = {};
    if (Array.isArray(c.domain)) out.domain = c.domain;
    if (Array.isArray(c.ticks)) {
      const t = c.ticks.filter((x) => x && Number.isFinite(x.value));
      if (t.length) { out.ticks = t.map((x) => x.value); const lab = {}; for (const x of t) if (x.label != null) lab[x.value] = x.label; if (Object.keys(lab).length) out.labels = lab; }
    }
    return out;
  }

  // ---------------------------------------------------------------- React pieces
  function build(spec, el) {
    const R = window.Recharts, h = window.React.createElement;
    const dark = isDark();
    const pal = PALETTE[dark ? 'dark' : 'light'];
    const tickFill = dark ? '#afafaf' : '#666';
    const gridStroke = dark ? 'rgba(255,255,255,0.16)' : '#ccc';
    const surface = 'var(--bg)';
    const type = spec.chartType;
    const series = (spec.series || []).filter((s) => s && s.dataKey != null);
    const data = sanitize({ ...spec, series });
    const color = {};
    series.forEach((s, i) => { color[s.dataKey] = pal[i % pal.length]; });
    const tick = { fill: tickFill, fontSize: 14 };

    const Tip = ({ active, payload, label }) => {
      if (!active || !payload || !payload.length) return null;
      const rows = payload.filter((p) => p && p.value != null);
      if (!rows.length) return null;
      const head = type === 'pie' ? null : (type === 'scatter' ? null : clean(xLabels[String(label)] ?? label));
      return h('div', { className: 'cgl-chart-tip' },
        head != null && head !== '' ? h('div', { className: 'cgl-chart-tip-h' }, head) : null,
        rows.map((p, i) => {
          let s = series.find((x) => x.dataKey === p.dataKey) || series[0];
          let name = s ? s.label || s.dataKey : p.name, val = fmtValue(p.value, s), c = color[p.dataKey] || p.color;
          if (type === 'pie') {
            const total = data.reduce((a, r) => a + (num(r[valueKey]) || 0), 0);
            name = clean(p.name); c = p.payload && p.payload.fill;
            val = total ? `${((p.value / total) * 100).toFixed(1).replace(/\.0$/, '')}%` : fmtValue(p.value, s);
          } else if (type === 'scatter') {
            if (p.dataKey === spec.xKey) return null;
            name = s.label || s.dataKey;
          }
          return h('div', { className: 'cgl-chart-tip-row', key: i },
            h('span', { className: 'cgl-chart-dot', style: { background: c } }),
            h('span', { className: 'cgl-chart-tip-l' }, name),
            h('span', { className: 'cgl-chart-tip-v' }, val));
        }));
    };
    const LegendBox = ({ payload }) => h('div', { className: 'cgl-chart-legend' },
      (payload || []).map((p, i) => h('span', { key: i, className: 'cgl-chart-legend-i' },
        h('span', { className: 'cgl-chart-dot', style: { background: p.color } }), clean(p.value))));

    const valueKey = spec.valueKey || (series[0] && series[0].dataKey) || 'value';
    if (type === 'pie') {
      const cells = data.map((r, i) => h(R.Cell, { key: i, fill: pal[i % pal.length], stroke: surface }));
      return h(R.ResponsiveContainer, { width: '100%', height: '100%' },
        h(R.PieChart, null,
          h(R.Pie, { data, dataKey: valueKey, nameKey: spec.nameKey || spec.xKey, innerRadius: '40%', outerRadius: '78%', paddingAngle: 0.5,
            isAnimationActive: false, stroke: surface }, cells),
          h(R.Tooltip, { content: h(Tip), isAnimationActive: false, offset: 10 }),
          h(R.Legend, { content: h(LegendBox) })));
    }

    const horiz = type === 'bar' && spec.layout === 'vertical'; // horizontal bars
    const lineNumericX = type === 'line' && spec.xAxisScale === 'linear' && data.length > 0 && data.every((r) => num(r[spec.xKey]) != null);
    var xLabels = {};
    for (const r of data) { const v = r[spec.xKey]; if (v != null) { let s = clean(v); if (horiz && s.length > 20) s = s.slice(0, 19).trimEnd() + '…'; xLabels[String(v)] = s; } }
    const yc = yAxisConf(spec);
    const yFmt = yc.labels ? ((v) => (yc.labels[v] != null ? yc.labels[v] : axisFmt(series)(v))) : axisFmt(series);
    const xFmt = (v) => (xLabels[String(v)] != null ? xLabels[String(v)] : (num(v) != null ? axisFmt([])(v) : clean(v)));

    // value axis width (Recharts 2 has no "auto"): widest label + tick offset
    const vals = [];
    for (const r of data) for (const s of series) { const n = num(r[s.dataKey]); if (n != null) vals.push(n); }
    if (type === 'scatter') for (const r of data) { const n = num(r[spec.xKey]); if (n != null && horiz) vals.push(n); }
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const cand = yc.ticks ? yc.ticks : [lo, hi, niceCeil(hi), niceCeil(lo)];
    const valueAxisW = Math.ceil(Math.max(...cand.map((v) => textWidth(yFmt(v))), 8)) + 10;
    const catAxisW = Math.min(Math.ceil(Math.max(...Object.values(xLabels).map(textWidth), 8)) + 10, 180);

    const nSlots = (() => { const st = new Set(); let c = 0; for (const s of series) (s.stack == null ? c++ : st.add(s.stack)); return Math.max(1, st.size + c); })();
    const width = el.clientWidth || 640;
    const est = (horiz ? (el.clientHeight || 400) : width) / Math.max(1, data.length) / nSlots * 0.65;
    const barR = est >= 40 ? 8 : est >= 24 ? 6 : est >= 12 ? 4 : 2;
    const maxBar = data.length === 2 && nSlots === 2 ? undefined : horiz ? 48 : 120;

    const grid = h(R.CartesianGrid, { strokeDasharray: '3 3', stroke: gridStroke, vertical: horiz, horizontal: !horiz });
    const common = { tick, tickLine: false, axisLine: false, tickMargin: 4 };
    let xAxis, yAxis;
    if (horiz) {
      xAxis = h(R.XAxis, { ...common, type: 'number', domain: yc.domain || ['auto', 'auto'], ticks: yc.ticks, tickFormatter: yFmt });
      yAxis = h(R.YAxis, { ...common, type: 'category', dataKey: spec.xKey, width: catAxisW, interval: 0, tickFormatter: xFmt });
    } else {
      const xp = { ...common, dataKey: spec.xKey, tickFormatter: xFmt, minTickGap: 10 };
      if (type === 'scatter' || lineNumericX) { xp.type = 'number'; xp.domain = lineNumericX ? ['dataMin', 'dataMax'] : ['auto', 'auto']; }
      if (type === 'line') xp.padding = { left: 12, right: 12 };
      xAxis = h(R.XAxis, xp);
      yAxis = h(R.YAxis, { ...common, type: 'number', domain: yc.domain || ['auto', 'auto'], ticks: yc.ticks, tickFormatter: yFmt, width: valueAxisW,
        dataKey: type === 'scatter' ? '__y' : undefined });
    }
    const tip = h(R.Tooltip, { content: h(Tip), isAnimationActive: false, offset: 10,
      cursor: type === 'bar' ? { fill: 'rgba(127,127,127,0.08)' } : type === 'line' ? { stroke: 'rgba(127,127,127,0.16)', strokeWidth: 1 } : false });
    const legend = series.length > 1 ? h(R.Legend, { content: h(LegendBox) }) : null;

    if (type === 'line') {
      const dots = data.length <= 40;
      return h(R.ResponsiveContainer, { width: '100%', height: '100%' },
        h(R.LineChart, { data, margin: { top: 5, right: 5, bottom: 5, left: 5 } }, grid, xAxis, yAxis, tip, legend,
          series.map((s) => h(R.Line, { key: s.dataKey, dataKey: s.dataKey, name: s.label || s.dataKey, type: s.curveType || 'linear', stroke: color[s.dataKey],
            strokeWidth: 2, isAnimationActive: false, connectNulls: false,
            dot: dots ? { r: 4, fill: color[s.dataKey], stroke: surface, strokeWidth: 2 } : false,
            activeDot: { r: 5, fill: color[s.dataKey], stroke: surface, strokeWidth: 2 } }))));
    }
    if (type === 'bar') {
      return h(R.ResponsiveContainer, { width: '100%', height: '100%' },
        h(R.BarChart, { data, layout: horiz ? 'vertical' : 'horizontal', barCategoryGap: horiz ? '12%' : '20%', margin: { top: 5, right: 5, bottom: 5, left: 5 } },
          grid, xAxis, yAxis, tip, legend,
          series.map((s) => {
            const top = s.stack == null || series.filter((x) => x.stack === s.stack).pop() === s;
            const bot = s.stack == null || series.find((x) => x.stack === s.stack) === s;
            const r = horiz ? [bot ? barR : 0, top ? barR : 0, top ? barR : 0, bot ? barR : 0] : [top ? barR : 0, top ? barR : 0, bot ? barR : 0, bot ? barR : 0];
            return h(R.Bar, { key: s.dataKey, dataKey: s.dataKey, name: s.label || s.dataKey, stackId: s.stack, fill: color[s.dataKey], radius: r,
              maxBarSize: maxBar, isAnimationActive: false });
          })));
    }
    // scatter: one <Scatter> per series, each with its own {x, __y} points
    return h(R.ResponsiveContainer, { width: '100%', height: '100%' },
      h(R.ScatterChart, { margin: { top: 5, right: 5, bottom: 5, left: 5 } }, grid, xAxis, yAxis, tip, legend,
        series.map((s) => h(R.Scatter, { key: s.dataKey, name: s.label || s.dataKey, fill: color[s.dataKey], isAnimationActive: false,
          data: data.filter((r) => num(r[spec.xKey]) != null && num(r[s.dataKey]) != null).map((r) => ({ [spec.xKey]: r[spec.xKey], __y: r[s.dataKey], dataKey: s.dataKey })) }))));
  }

  function table(spec) {
    const cols = [spec.xKey, ...(spec.series || []).map((s) => s.dataKey)].filter((c) => c != null);
    const t = document.createElement('table');
    t.innerHTML = '<thead><tr>' + cols.map((c, i) => `<th>${esc(i ? ((spec.series[i - 1] || {}).label || c) : c)}</th>`).join('') + '</tr></thead><tbody>' +
      (spec.data || []).map((r) => '<tr>' + cols.map((c) => `<td>${esc(r && r[c])}</td>`).join('') + '</tr>').join('') + '</tbody>';
    return t;
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- mount
  function frame(el, spec) {
    el.textContent = '';
    el.classList.add('cgl-chart');
    const m = spec.meta || {};
    const head = (cls, txt) => { if (!txt) return; const d = document.createElement('div'); d.className = cls; d.textContent = clean(txt); el.appendChild(d); };
    head('cgl-chart-title', m.title);
    head('cgl-chart-desc', m.description);
    const plot = document.createElement('div');
    plot.className = 'cgl-chart-plot';
    el.appendChild(plot);
    head('cgl-chart-foot', m.footer);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${clean(m.title) || 'Chart'} chart`);
    if (spec.chartType === 'bar' && spec.layout === 'vertical') {
      const slots = (spec.series || []).length || 1, n = (spec.data || []).length * slots;
      if (n > 20) el.style.height = `${27 + (n - 20) * 1.5}rem`;
    }
    return plot;
  }

  function draw(rec) {
    const { el, spec } = rec;
    const plot = el.querySelector('.cgl-chart-plot') || frame(el, spec);
    if (!['line', 'bar', 'scatter', 'pie'].includes(spec.chartType) || !Array.isArray(spec.series)) {
      plot.classList.add('cgl-chart-table');
      plot.textContent = '';
      plot.appendChild(table(spec));
      return;
    }
    if (!rec.root) rec.root = window.ReactDOM.createRoot(plot);
    try { rec.root.render(build(spec, plot)); }
    catch (e) { console.warn('[chart]', e); plot.textContent = 'Could not draw this chart.'; }
  }

  function prune() { for (const r of live) if (!r.el.isConnected) { try { r.root && r.root.unmount(); } catch (_) {} live.delete(r); } }

  window.CGLChart = {
    configure(o) { if (o && o.isDark) isDark = o.isDark; },
    /** Draw spec into el once el is in the document. Safe to call on detached elements (they are skipped). */
    mount(el, spec) {
      if (!spec || typeof spec !== 'object') { el.textContent = 'Invalid chart'; return; }
      const rec = { el, spec, root: null };
      frame(el, spec);
      requestAnimationFrame(() => {
        if (!el.isConnected) return; // a re-render kept the existing chart; this copy was thrown away
        prune();
        live.add(rec);
        loadLibs().then(() => draw(rec), (e) => { el.querySelector('.cgl-chart-plot').textContent = String(e.message || e); });
      });
    },
    /** Redraw every chart (theme change). */
    refresh() { prune(); for (const r of live) if (r.root) draw(r); },
  };
})();
