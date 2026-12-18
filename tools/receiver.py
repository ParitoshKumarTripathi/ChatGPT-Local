"""Local backup receiver.

Run this while backing up a chat. The ChatGPT tab (driven by Claude's browser)
POSTs raw bytes to http://127.0.0.1:8765/save?path=<relative path>, and they are
written under the project's `chats/` folder. Paths are confined to `chats/`.
After a chat arrives, its input_files/ and output_files/ are moved into the shared,
de-duplicated `files/` store and its files_manifest.json is pointed at them (filestore.py).

    python tools/receiver.py
"""
import email.policy
import html
import os
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import filestore

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "chats"))
ALLOWED_ORIGINS = {"https://chatgpt.com", "https://chat.openai.com"}
PORT = int(os.environ.get("RECEIVER_PORT", "8765"))

BRIDGE_HTML = """<!doctype html><meta charset=utf-8><title>ChatGPT Local bridge</title>
<body style="font:14px system-ui;background:#212121;color:#ececec;padding:20px">
<h3>ChatGPT Local - backup bridge</h3><div id=log>waiting for data...</div>
<script>
const ALLOWED = %s;
let n = 0;
window.addEventListener('message', async (e) => {
  if (!ALLOWED.includes(e.origin)) return;
  const {id, path, data} = e.data || {};
  if (!path) return;
  try {
    const r = await fetch('/save?path=' + encodeURIComponent(path), {method: 'POST', body: data});
    const t = await r.text();
    e.source.postMessage({id, ok: r.ok, msg: t}, e.origin);
    document.getElementById('log').textContent = (++n) + ' files saved. Last: ' + path;
  } catch (err) {
    e.source.postMessage({id, ok: false, msg: String(err)}, e.origin);
  }
});
if (window.opener) for (const o of ALLOWED) { try { window.opener.postMessage({bridgeReady: true}, o); } catch (_) {} }
</script>""" % (str(sorted(ALLOWED_ORIGINS)).replace("'", '"'))


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_GET(self):
        # Bridge page: chatgpt.com's CSP blocks fetch() to localhost, so the
        # ChatGPT tab opens this page with window.open() and postMessage()s
        # {id, path, data: ArrayBuffer|string}; this page POSTs it to /save.
        if urlparse(self.path).path != "/bridge":
            self.send_response(404)
            self.end_headers()
            return
        body = BRIDGE_HTML.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _upload_multipart(self):
        # Multipart form POST (chatgpt.com's CSP has no form-action rule, so a
        # top-level form submit to localhost works). Each part's field name is
        # the relative destination path under chats/.
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        msg = BytesParser(policy=email.policy.HTTP).parsebytes(
            b"Content-Type: " + self.headers["Content-Type"].encode() + b"\r\n\r\n" + raw
        )
        saved, errors = [], []
        for part in msg.iter_parts():
            rel = (part.get_param("name", header="content-disposition") or "").replace("\\", "/").lstrip("/")
            dest = os.path.abspath(os.path.join(ROOT, rel))
            if not rel or not dest.startswith(ROOT + os.sep):
                errors.append(rel)
                continue
            data = part.get_payload(decode=True) or b""
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(data)
            saved.append((rel, len(data)))
            print(f"saved {rel} ({len(data)} bytes)", flush=True)
        stored = self._adopt({r.split("/", 1)[0] for r, _ in saved})
        rows = "".join(f"<li>{html.escape(r)} - {n:,} bytes</li>" for r, n in saved)
        body = (
            "<!doctype html><meta charset=utf-8><title>Backup saved</title>"
            "<body style='font:14px system-ui;background:#212121;color:#ececec;padding:24px'>"
            f"<h2 id=done>Backup saved: {len(saved)} files</h2>"
            f"<p>Rejected paths: {len(errors)}</p><p>{html.escape(stored)}</p><ol>{rows}</ol>"
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    @staticmethod
    def _adopt(cids):
        n = m = 0
        for cid in sorted(cids):
            try:
                a, b = filestore.adopt_chat(cid, move=True)
            except Exception as e:  # keep the upload; the files stay in the chat folder until migrate is re-run
                print(f"[warn] could not move {cid} files into files/: {e}", flush=True)
                continue
            n, m = n + a, m + b
        msg = f"Moved {n} file reference(s) into the shared files/ store" + (f", {m} missing" if m else "")
        print(msg, flush=True)
        return msg

    def do_POST(self):
        if urlparse(self.path).path == "/upload":
            return self._upload_multipart()
        q = parse_qs(urlparse(self.path).query)
        rel = (q.get("path") or [""])[0].replace("\\", "/").lstrip("/")
        dest = os.path.abspath(os.path.join(ROOT, rel))
        if not rel or not dest.startswith(ROOT + os.sep):
            self.send_response(400)
            self._cors()
            self.end_headers()
            self.wfile.write(b"bad path")
            return
        length = int(self.headers.get("Content-Length", "0"))
        data = self.rfile.read(length)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(f"saved {len(data)} bytes".encode())
        print(f"saved {rel} ({len(data)} bytes)", flush=True)
        if rel.endswith("/files_manifest.json"):  # the collector sends the manifest after the chat's files
            self._adopt({rel.split("/", 1)[0]})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    os.makedirs(ROOT, exist_ok=True)
    print(f"Receiver writing to {ROOT} on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
