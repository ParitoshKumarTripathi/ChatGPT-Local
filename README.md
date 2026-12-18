<img src="portal/static/favicon.svg" width="96" alt="ChatGPT Local flower icon">

# ChatGPT Local

A view-only copy of your ChatGPT chats that runs entirely on your computer.

## Open it

Double-click **`ChatGPT Local.bat`**. It starts a small local server and opens
`http://127.0.0.1:8800/` in your browser. Keep the black window open while you use it. Requires Python 3.

Only one copy ever runs: double-clicking again while it's running just opens the browser (that window shows a
short message and closes by itself). To stop the portal, do any one of:

- close the black window,
- click the power button at the bottom of the sidebar, or
- double-click **`Stop ChatGPT Local.bat`**.

## What you get

- The chat exactly as in ChatGPT: markdown, math (KaTeX), code blocks with copy and word wrap, tables,
  "Worked for…" thinking panels (thoughts, code that ran, tool output), file citation chips, and
  `< 1/2 >` switchers if you edited or regenerated messages.
- Interactive elements (radio buttons, sliders, step-through simulators, live SVG diagrams) work just like
  in ChatGPT, offline. Mermaid diagrams render too.
- Code-block previews like ChatGPT's: SVG drawings and Vega charts show as pictures; HTML pages and React
  components (incl. Recharts charts, three.js scenes, Tailwind styling) get a Preview button. They run in a
  locked-down frame, offline. LaTeX documents show as code (compiling them needs a TeX engine).
- Projects in the sidebar and their own page (Chats / Files tabs).
- Search (Ctrl+K) across every message in every backed-up chat. Picking a result jumps to the match.
- Click any image, PDF, text or code file to preview it. Downloads work too.
- The model and timestamp under each answer (hover it for the raw model slug and thinking effort).
- Library: every file you sent and every file ChatGPT generated, across all chats.
- Prompts Gallery (sidebar, or Ctrl+Shift+K): every prompt you sent, with the start of the answer it got. Search by any
  words you remember (typos are fine), view by newest, project, chat or starred, and click one to open it in its chat.
  Copy a prompt to reuse it, or star the good ones (also from inside a chat).
- Light/dark theme follows your system, or switch it with the button at the bottom of the sidebar.
- Share context: hover a project or chat in the sidebar, click **…** → **Share context**. It copies a short note
  you can paste into another Claude session; Claude can then read that project's or chat's transcript and files
  straight from this folder (no browser or login). It also writes a readable `transcript.md` into each chat folder.

## Backing up a chat

Give Claude (in this folder) a ChatGPT chat link and ask it to back it up. Each chat is saved under
`chats/<conversation id>/` as the raw API response; every input and output file is kept once in the shared
`files/` folder (a file used by several chats is stored only once). See `CLAUDE.md` for the details.

Your backups stay on your computer: `chats/` and `files/` are listed in `.gitignore`, so git never picks them up.

## License

The code in this repository is under the [MIT License](LICENSE). The bundled libraries in `portal/vendor/` keep
their own licenses, included next to them. The Mermaid ELK layout contains [elkjs](https://github.com/kieler/elkjs),
which is under the Eclipse Public License 2.0; its source code is at that link.

This is an unofficial personal tool, not affiliated with OpenAI.
