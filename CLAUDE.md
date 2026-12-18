# ChatGPT Local

A view-only local archive of ChatGPT conversations. The user gives Claude a chat link; Claude backs it up
with the built-in browser (where the user is signed in to chatgpt.com). `ChatGPT Local.bat` starts the portal.

## Layout

```
ChatGPT Local.bat        launcher: runs portal/server.py --open (port 8800)
portal/server.py         stdlib-only server: SPA, /chats/* files, /api/index, /api/search, /api/library, /api/prompts, /api/star
portal/context.py        "Share context": writes chats/<id>/transcript.md + a briefing for another AI session (also a CLI)
portal/static/           index.html, app.css, app.js (vanilla JS; renders the raw API JSON), dil.js (widgets), charts.js (<Chart>)
portal/vendor/           markdown-it 14.1.0, KaTeX 0.16.11, highlight.js 11.10.0, mermaid 11.17.2 (offline copies)
portal/vendor/preview/   libraries for code-block previews: vega/vega-lite/vega-embed, React 18 UMD, Babel standalone,
                         Recharts, three.js, lucide-react, Tailwind browser (see VERSIONS.txt, licenses/)
tools/receiver.py        local receiver the browser uploads backups to (port 8765); moves files into files/ afterwards
tools/collect.js         in-page collector run inside a chatgpt.com tab
tools/filestore.py       shared file store: adopt_chat() + CLI migrate | verify | prune | gc
files/<sha256[:16]>/<name>  EVERY file of every chat, stored once (content-addressed: same bytes = same folder,
                         one file per folder). Attachments, project files, sandbox outputs, generated images.
chats/<conversation_id>/
  conversation.json      raw GET /backend-api/conversation/<id>, byte-for-byte (full tree, all metadata)
  project.json           raw GET /backend-api/gizmos/<gizmo_id> (only for chats inside a project)
  files_manifest.json    every referenced file: source, kind (input = user sent, output = ChatGPT made), ids, raw
                         download metadata, status, and for saved files store_path ("files/<hash>/<name>", relative
                         to the archive root), sha256 and local_name (the file's name in this chat)
  extras/models.json     raw /backend-api/models (slug -> display name at backup time)
  extras/textdocs.json   raw canvas documents
  transcript.md          DERIVED, not part of the backup: written by "Share context" (portal/context.py); safe to delete
chats/starred_prompts.json  the user's starred prompts: {prompts: {chat id: {message id: starred at}}}. User data that
                         exists nowhere else: never delete or publish it
```

Principle: store everything raw, derive everything at view time. New portal features must read the saved
JSON, never require a re-backup.

## Share context (reading a chat or project from another Claude session)

Sidebar "…" on a project or chat → "Share context" → `POST /api/context {project|chat: id}` → portal/context.py
regenerates `transcript.md` for each chat and returns a briefing (absolute paths + how to read) that the portal
copies to the clipboard. transcript.md = current branch only; `=== USER · time ===` / `=== CHATGPT · model · time ===`
message lines; attachments and produced files linked relative to the chat folder (`<…>` link form, so names with
spaces/parentheses work); `sandbox:` links replaced by local paths; tool calls/code/reasoning summarised per turn as
"Work steps not shown: …" (full text stays in conversation.json). Without the portal running:
`python portal/context.py --list | --chat <id> | --project <id, short url or name>` prints the same briefing.
Transcript links to files point into the shared store (`../../files/<hash>/<name>`).
If you were handed such a briefing: read transcript.md first, open the files it links, and only
fall back to conversation.json for tool detail or other branches.

## How to back up a chat (do this when the user pastes a chatgpt.com/.../c/<id> link)

1. Start the receiver in the background: `python tools/receiver.py`.
2. Open the chat URL in the built-in browser (`preview_start` with `url`). The user is already signed in.
3. Paste the full contents of `tools/collect.js` with `javascript_tool`, then run
   `await cglBackup('<conversation id>')`. Large chats exceed the tool's 45 s limit; the promise keeps
   running in the page, so poll `window.__cglOut` until it is set, then read `files_manifest.json` from
   `__cglOut` and check that every file has `status: "ok"`.
4. Run `cglSubmit()`. It does a multipart form POST to `http://127.0.0.1:8765/upload`; the tab navigates
   to a "Backup saved: N files" page. The receiver writes the chat's files to chats/<id>/input_files|output_files
   and then moves them into `files/` (de-duplicated by SHA-256) and rewrites files_manifest.json
   (`local_path` -> `store_path` + `sha256` + `local_name`). Confirm N and the "Moved … into the shared files/
   store" line in the receiver's log, then stop the receiver.
5. Reload the portal; the chat appears automatically (the server re-scans `chats/`).

Why this route: chatgpt.com's CSP `connect-src` blocks `fetch()` to localhost and the browser pane opens
popups in the same tab, but the CSP has no `form-action`, so a top-level form POST to 127.0.0.1 works.
Re-backing up a chat overwrites its manifest; files it no longer uses stay in files/ until
`python tools/filestore.py gc --delete` (run plain `gc` first to see the list). Never delete files/ entries by hand:
other chats may share them. `python tools/filestore.py verify` checks every manifest entry against its SHA-256.

Many chats (a whole project): list them with `GET /backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=0&owned_only=true`
(paged by `cursor`) and `GET /backend-api/gizmos/<gizmo_id>/conversations?cursor=0`, then in one chatgpt.com page run
`cglBackupMany([[cid, url], …], {pauseMs: 15000})` (2 parallel requests, 250 ms gap, 429/5xx retried with backoff,
session/models/project fetched once) and poll `window.__cglBatch`; `cglSubmit()` sends the whole batch. Keep batches
to ~5 chats (≈150 MB). Keep the Browser pane visible (`show_pane` "preview"): a hidden pane freezes the page and
requests then fail with `ERR_BLOCKED_BY_CLIENT`; drop a chat whose files failed with "Failed to fetch" from
`__cglOut` and redo it. To avoid re-pasting collect.js after each submit, it can be kept in the tab's sessionStorage
and re-run with `(0,eval)` (eval works on chatgpt.com); remove it when done.

Endpoints the collector uses: `/api/auth/session` (bearer token, never stored),
`/backend-api/conversation/<id>`, `/backend-api/gizmos/<gizmo_id>`, `/backend-api/files/download/<file_id>`,
`/backend-api/conversation/<id>/interpreter/download?message_id=..&sandbox_path=..`.

## Rendering notes (portal/static/app.js)

- Branch shown = path from root following `current_node`; siblings get `< 1/2 >` switchers.
- Assistant turn = messages until the next user message. Thoughts, tool calls/outputs, reasoning recap and
  mid-turn commentary go in the collapsible "Worked for…" block; text after the last tool step is the answer.
- Math: `\( \)`, `\[ \]`, `$$ $$` are lifted out before markdown, rendered with KaTeX.
- Citations: `metadata.content_references[].matched_text` (private-use `…` markers) become chips.
- `sandbox:/mnt/data/...` links resolve through `files_manifest.json` (message id + sandbox path).
- File URLs: `store_path` → `/files/<hash>/<name>` (server route, cached: content-addressed); a manifest still using
  `local_path` (not yet adopted) is served from `/chats/<id>/<local_path>`. Library cards are one per file per project.
- The raw text can hold `<CodeBlock language="mermaid" model_previewable>…</CodeBlock>`; it is converted to a
  fenced block before markdown (ChatGPT's own UI does the same). `model_previewable` is kept in the fence info.
- Preview cards (`previewKind` in app.js) follow chatgpt.com's previewLanguage rules: `svg` (or html/xml/no
  language starting with `<svg`) → drawn as an `<img>` data URL, starts as picture; `vega`/`vega-lite` (or json
  with a vega `$schema`) → starts as chart; `html` → Preview toggle; `react`/`recharts`/`threejs` and js/ts/jsx/tsx
  that import react and `export default` → Preview toggle (Babel compiles JSX/TS, the default export is rendered;
  unknown imports like shadcn/ui or framer-motion get pass-through stand-ins). A `preview` word in the fence info
  (e.g. model_previewable) starts any of them as the preview.
- Previews run in iframes sandboxed WITHOUT allow-same-origin. Such opaque-origin frames cannot load anything from
  localhost, so the portal fetches `vendor/preview/*` itself and posts the source into the frame (`previewLib`,
  `PREVIEW_SHELL`). Don't switch to `<script src>` in the frame or add allow-same-origin.
- LaTeX documents are not previewed (ChatGPT compiles them server-side; offline would need a TeX engine).
- `client_defined_widget` content refs wrap ordinary fenced code blocks (incl. ```` ```mermaid ````); keep their
  source. Mermaid blocks render lazily from `portal/vendor/mermaid` (mermaid 11.17.2 + the complete
  `@mermaid-js/layout-elk` 0.2.3 build) with a code/diagram toggle. chatgpt.com renders through its own layout that
  wraps ELK layered; ours (`cgl-flowchart` in app.js) reproduces its behaviour: decision shapes → rect + class
  `mermaid-decision`, box shapes padding 16 / labelPaddingX 36 / min height 60, arrowed edge ends pulled back ≤ 8px,
  edge labels in pills, open chevron markers; plus base theme, SVG labels, `curve: 'rounded'`, `useMaxWidth: false`
  and its theme CSS. Node sizes match chatgpt.com exactly. Do not move to mermaid 12: its new defaults (neo look,
  fixed-width nodes) no longer match.

## Running / stopping

Only one portal runs (port 8800). Launching again while it runs just opens the browser and exits after a few
seconds, unless server.py/context.py changed since it started (`build` in /api/ping): then the new one replaces it. Stop it by closing its window, Ctrl+C, the power button at the bottom of the sidebar (`POST
/api/shutdown`, refused for foreign `Origin`s), `Stop ChatGPT Local.bat`, or `python portal/server.py --stop`.
- Sidebar project folders collapse like chatgpt.com's: the folder icon (chevron on hover) toggles that project's
  chat list without navigating; collapsed project ids live in localStorage `cgl-proj-collapsed`.
  Each project lists its 5 newest chats (plus the open one); "See more (N)" / "Show less" expands it in place,
  expanded project ids in localStorage `cgl-proj-expanded`.
- Sidebar Recents = most recently opened first (localStorage `cgl-opened`, chat id → ms, recorded in `route()`);
  a chat's `backed_up_at` counts as an opening, so a fresh backup starts at the top. The home page's "Recent"
  cards stay in last-updated order (they show that date).
- `<escape>X</escape>` means a literal X (ChatGPT uses it for `<` in tables and widgets).

## Prompts Gallery (/prompts, Ctrl+Shift+K)

- `GET /api/prompts` (`user_prompts` in server.py) = every user message on every branch, with the start of its answer;
  `current: false` = on a version the user later edited ("Earlier version"). Derived, cached with the chat summary.
- Branched chats repeat their original's messages with the same ids: the gallery lists each once (the original's), except
  in the Chats view; stars are per message id, so one star covers all copies.
- Search runs in the page (`searchPrompts`): all words, any order; a word may match the chat/project name if another
  matches the prompt; typo matches (`within`, 1 edit from 4 letters, 2 from 8) are listed last as "Close matches".
- Stars: `POST /api/star {chat, message, starred}` → chats/starred_prompts.json; star button on cards and on prompts in chats.
- Opening `?m=<message id>`: `showBranchOf` switches to the branch holding it, `holdInView` keeps it in place while
  images/diagrams load. Scroll only `#scroll`; `scrollIntoView` also shifts the app shell.

## Interactive widgets (portal/static/dil.js)

ChatGPT's interactive UI is a JSX/Svelte-like DSL written inline in the assistant markdown, so it is already in
`conversation.json`; no extra backup step. A widget group starts on a line beginning with a known tag
(`<box`, `<row`, `<grid`, `<text`, `<svg`, …), `{@body`, `{#if` or `{#each`, outside code fences.
- `{@body const [x,setX] = DIL.useState(init)}` statements run in order against a per-message scope; setters
  re-run the message's widgets and morph the DOM (so slider drags and focus survive). State is kept per
  message across thread re-renders.
- `{expr}` / `attr={expr}` are plain JS; `attr="..."` is a JS string literal. `{#each list as item, i}`,
  `{#if}{:else if}{:else}{/if}`. SVG children use camelCase attributes, converted to kebab-case.
- Text inside box/row/grid-item renders as markdown (dedented); inside text/title/badge/button/radio/… as inline
  markdown + KaTeX. Tokens: spacing n×4px, radius xs4/sm6/md8/lg12/xl16/full, colors map to `--dil-*` vars.
- Unknown tags render as a plain box (dashed outline) instead of failing.
- `<icon …/>` and `<badge>…</badge>` in the middle of a markdown line (table cells, list items) become inline mounts
  (`findInline`). Fenced code inside widget text may contain blank lines (skipped to its closing fence). JSX inside
  an expression (`{c ? <code>{x}</code> : …}`) is parsed into widget nodes (`jsxExpr`); `<code>` = literal inline code.
  chatgpt.com rendered that JSX case as empty, so the portal shows more there.
- `<Chart content={{chartType, xKey, series, data, layout, axes, meta, ...}}/>` is a DIL tag drawn by
  `static/charts.js` with the Recharts UMD from `vendor/preview` (loaded on first chart). It reproduces chatgpt.com's
  ChartWidget: line (linear, width 2, dots r4 when ≤ 40 points) / bar (stack, layout "vertical" = horizontal bars) /
  scatter / pie (donut 40–78%); palette #539af8 #6bc67f #ef8b57 #f8d45d #b897f4 #f68ebc (dark variants in dark
  mode); dashed "3 3" grid, no axis lines, 27rem box, legend only with > 1 series, `xAxisLabel` not drawn (chatgpt.com
  ignores it too). Other chartTypes show a data table. Geometry matches chatgpt.com pixel for pixel (checked against
  a real chart). `morph()` leaves elements with `data-dil-ext` alone while their input is unchanged.
- Widget text is rendered with its message's context (`cx.key` → `dilCtx` in app.js), so `sandbox:` links and
  file links inside `<row>`/`<box>` resolve exactly like ones in normal message text.

## Known gaps in backups

- Sandbox files whose container expired return `ace_pod_expired` / 404; they stay in the manifest with
  `status: "error"` and cannot be recovered. Image-generation outputs come from tool `t2uay3k.sj1i4kz`.
