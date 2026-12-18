"""ChatGPT Local - view-only portal server (Python standard library only).

    python portal/server.py [--port 8800] [--open]

Serves the single-page UI from portal/static, the backed-up chats from chats/,
and a few JSON endpoints (index, search, library) computed from the raw
conversation.json files, so new features never require re-downloading chats.
"""
import argparse
import json
import mimetypes
import os
import re
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import context  # noqa: E402  (portal/context.py: "Share context" transcripts + briefings)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHATS = os.path.join(ROOT, "chats")
FILES = os.path.join(ROOT, "files")  # shared, de-duplicated file store (tools/filestore.py)
STATIC = os.path.join(HERE, "static")
VENDOR = os.path.join(HERE, "vendor")


def _code_version():
    return max(os.path.getmtime(os.path.join(HERE, f)) for f in ("server.py", "context.py"))


BUILD = _code_version()  # of the code this process runs; a newer launch replaces an older running portal

MIME_OVERRIDES = {
    ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css",
    ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2",
    ".woff": "font/woff", ".ttf": "font/ttf", ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8",
    ".py": "text/plain; charset=utf-8", ".webp": "image/webp", ".pdf": "application/pdf",
}

CITE_RE = re.compile("(\\w+)(.*?)", re.S)
PUA_RE = re.compile("[-]")


def clean_text(s):
    def repl(m):
        kind, body = m.group(1), m.group(2)
        if kind == "entity":
            try:
                arr = json.loads(body)
                return str(arr[1]) if len(arr) > 1 else ""
            except Exception:
                return ""
        return ""
    return PUA_RE.sub("", CITE_RE.sub(repl, s))


WIDGET_RE = re.compile(r"(?m)^[ \t]*(?:<[A-Za-z]|\{[@#])")


def _strip_widgets(s):
    """Plain text of a message that holds interactive-widget markup (dil.js): drop tags and {…} blocks.
    Attribute values may contain '>' inside {…} or quotes, so this scans instead of using a regex."""
    s = re.sub(r"<[a-z][\w-]*(?:\s[^<>]*)?/>", " ", s)  # inline self-closing tags such as <icon …/>
    if not WIDGET_RE.search(s):
        return s
    out, i, n = [], 0, len(s)
    while i < n:
        ch = s[i]
        if (ch == "<" and i + 1 < n and (s[i + 1].isalpha() or s[i + 1] == "/")) or ch == "{":
            depth, quote, j = 0, None, i
            while j < n:
                c = s[j]
                if quote:
                    if c == "\\":
                        j += 1
                    elif c == quote:
                        quote = None
                elif c in "\"'`":
                    quote = c
                elif c == "{":
                    depth += 1
                elif c == "}":
                    depth -= 1
                    if ch == "{" and depth == 0:
                        break
                elif c == ">" and ch == "<" and depth == 0:
                    break
                j += 1
            out.append(" ")
            i = j + 1
            continue
        out.append(ch)
        i += 1
    return "".join(out).replace("<escape>", "").replace("</escape>", "")


def visible_messages(conv):
    """Messages on the current branch that ChatGPT would show as chat text."""
    mapping = conv.get("mapping") or {}
    path, nid, seen = [], conv.get("current_node"), set()
    while nid and nid in mapping and nid not in seen:
        seen.add(nid)
        path.append(nid)
        nid = mapping[nid].get("parent")
    path.reverse()
    out = []
    for nid in path:
        m = mapping[nid].get("message")
        if not m:
            continue
        role = (m.get("author") or {}).get("role")
        md = m.get("metadata") or {}
        content = m.get("content") or {}
        if role not in ("user", "assistant") or md.get("is_visually_hidden_from_conversation"):
            continue
        if content.get("content_type") not in ("text", "multimodal_text") or m.get("recipient", "all") != "all":
            continue
        text = "\n".join(p for p in content.get("parts") or [] if isinstance(p, str))
        text = clean_text(text).strip()
        if text:
            out.append({"id": m.get("id"), "role": role, "text": text, "time": m.get("create_time"),
                        "model": md.get("model_slug")})
    return out


TEX_SIGNS = {"rightarrow": "→", "to": "→", "Rightarrow": "⇒", "implies": "⇒", "leftrightarrow": "↔", "iff": "⇔",
             "land": "∧", "wedge": "∧", "lor": "∨", "vee": "∨", "neg": "¬", "lnot": "¬", "forall": "∀", "exists": "∃",
             "vdash": "⊢", "models": "⊨", "le": "≤", "leq": "≤", "ge": "≥", "geq": "≥", "ne": "≠", "neq": "≠",
             "times": "×", "cdot": "·", "oplus": "⊕", "in": "∈", "quad": " ", "qquad": " ", "left": "", "right": ""}


def _plain(s):
    """Short plain-text preview of an assistant message (no markdown, math or widget markup)."""
    s = re.sub(r"```[\w-]*", " ", s)
    s = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", _strip_widgets(s))
    s = re.sub(r"\\(?:text|textbf|mathbf|mathrm|mathit|boxed|overline|operatorname)\{([^{}]*)\}", r"\1", s)
    s = re.sub(r"\\([A-Za-z]+)", lambda m: TEX_SIGNS.get(m.group(1), m.group(1)), s)
    return re.sub(r"\s+", " ", re.sub(r"[#*`>\\$\[\]()]", "", s)).strip()


def user_prompts(conv):
    """Every prompt the user sent, on all branches (an edited prompt keeps its earlier versions), in chat order,
    each with the start of the answer it got."""
    mapping = conv.get("mapping") or {}
    current, nid = set(), conv.get("current_node")
    while nid in mapping and nid not in current:
        current.add(nid)
        nid = mapping[nid].get("parent")

    def msg(nid):
        return mapping[nid].get("message") or {}

    def role(nid):
        m = msg(nid)
        return None if (m.get("metadata") or {}).get("is_visually_hidden_from_conversation") else (m.get("author") or {}).get("role")

    def text_of(nid):
        parts = (msg(nid).get("content") or {}).get("parts") or []
        return clean_text("\n".join(x for x in parts if isinstance(x, str))).strip()

    def answer(nid):
        # follow the shown branch (else the newest reply) down to the next prompt; the last text is the answer
        out, seen = "", set()
        while nid not in seen:
            seen.add(nid)
            kids = [k for k in mapping[nid].get("children") or [] if k in mapping]
            if not kids:
                break
            nid = next((k for k in kids if k in current), kids[-1])
            if role(nid) == "user":
                break
            m = msg(nid)
            if (role(nid) == "assistant" and m.get("recipient", "all") == "all"
                    and (m.get("content") or {}).get("content_type") in ("text", "multimodal_text")):
                out = text_of(nid) or out
        return _plain(out)[:260]

    out = []
    for nid in mapping:
        if role(nid) != "user" or (msg(nid).get("content") or {}).get("content_type") not in ("text", "multimodal_text"):
            continue
        m = msg(nid)
        text = text_of(nid)
        images = [x for x in m["content"].get("parts") or [] if isinstance(x, dict) and x.get("asset_pointer")]
        names = [a.get("name") or "file" for a in (m.get("metadata") or {}).get("attachments") or []]
        files = max(len(names), len(images))
        if text or files:
            out.append({"id": m.get("id") or nid, "text": text, "time": m.get("create_time"), "files": files,
                        "file_names": names[:3], "current": nid in current, "answer": answer(nid)})
    out.sort(key=lambda x: x["time"] or 0)
    return out


class Stars:
    """Starred prompts, kept in chats/starred_prompts.json (next to the backups, so it is private like them).
    {"version": 1, "prompts": {"<conversation id>": {"<message id>": <starred at, unix seconds>}}}"""
    PATH = os.path.join(CHATS, "starred_prompts.json")

    def __init__(self):
        self.lock = threading.Lock()

    def load(self):
        if not os.path.exists(self.PATH):
            return {}
        with open(self.PATH, encoding="utf-8") as f:
            return json.load(f)["prompts"]

    def set(self, chat, message, on):
        with self.lock:
            prompts = self.load()  # an unreadable file raises here, so it is never overwritten
            for m in prompts.values():  # a branched chat repeats its original's messages: one star covers both
                m.pop(message, None)
            if on:
                prompts.setdefault(chat, {})[message] = int(time.time())
            prompts = {c: m for c, m in prompts.items() if m}
            tmp = self.PATH + ".tmp"
            with open(tmp, "w", encoding="utf-8", newline="\n") as f:
                json.dump({"version": 1, "prompts": prompts}, f, indent=1)
            os.replace(tmp, self.PATH)

    def safe(self):
        try:
            return self.load()
        except Exception as e:
            print(f"[warn] could not read {self.PATH}: {e}", file=sys.stderr)
            return {}


STARS = Stars()


class Store:
    """Caches per-conversation summaries, invalidated by file mtimes."""

    def __init__(self):
        self.lock = threading.Lock()
        self.cache = {}

    def _load(self, cid):
        folder = os.path.join(CHATS, cid)
        conv_path = os.path.join(folder, "conversation.json")
        files = [conv_path, os.path.join(folder, "project.json"), os.path.join(folder, "files_manifest.json")]
        key = tuple(os.path.getmtime(f) if os.path.exists(f) else 0 for f in files)
        hit = self.cache.get(cid)
        if hit and hit["key"] == key:
            return hit
        with open(conv_path, encoding="utf-8") as f:
            conv = json.load(f)
        project = None
        if os.path.exists(files[1]):
            with open(files[1], encoding="utf-8") as f:
                g = (json.load(f) or {}).get("gizmo") or {}
            project = {"id": g.get("id"), "short_url": g.get("short_url"),
                       "name": (g.get("display") or {}).get("name"),
                       "emoji": (g.get("display") or {}).get("emoji"),
                       "theme": (g.get("display") or {}).get("theme"),
                       "instructions": g.get("instructions"),
                       "created_at": g.get("created_at"), "updated_at": g.get("updated_at")}
        manifest = {}
        if os.path.exists(files[2]):
            with open(files[2], encoding="utf-8") as f:
                manifest = json.load(f)
        msgs = visible_messages(conv)
        models = []
        for node in (conv.get("mapping") or {}).values():
            m = node.get("message") or {}
            slug = (m.get("metadata") or {}).get("model_slug")
            if slug and m.get("author", {}).get("role") == "assistant" and slug not in models:
                models.append(slug)
        last_assistant = _strip_widgets(next((m["text"] for m in reversed(msgs) if m["role"] == "assistant"), ""))
        summary = {
            "id": conv.get("conversation_id") or cid,
            "folder": cid,
            "title": conv.get("title") or "Untitled",
            "create_time": conv.get("create_time"),
            "update_time": conv.get("update_time"),
            "gizmo_id": conv.get("gizmo_id"),
            "gizmo_type": conv.get("gizmo_type"),
            "project": project,
            "default_model_slug": conv.get("default_model_slug"),
            "models": models,
            "is_archived": conv.get("is_archived"),
            "is_starred": conv.get("is_starred"),
            "pinned_time": conv.get("pinned_time"),
            "message_count": len(msgs),
            "preview": re.sub(r"\s+", " ", re.sub(r"[#*`>\\$\[\]()]", "",
                                                  re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", last_assistant)))[:220],
            "backed_up_at": manifest.get("backed_up_at"),
            "source_url": manifest.get("source_url"),
            "file_count": len([x for x in manifest.get("files", []) if x.get("status") == "ok"]),
        }
        entry = {"key": key, "summary": summary, "messages": msgs, "files": manifest.get("files", []),
                 "prompts": user_prompts(conv)}
        self.cache[cid] = entry
        return entry

    def all(self):
        out = []
        if not os.path.isdir(CHATS):
            return out
        with self.lock:
            for cid in os.listdir(CHATS):
                if os.path.exists(os.path.join(CHATS, cid, "conversation.json")):
                    try:
                        out.append(self._load(cid))
                    except Exception as e:  # keep the portal up if one backup is broken
                        print(f"[warn] could not load {cid}: {e}", file=sys.stderr)
        out.sort(key=lambda e: e["summary"].get("update_time") or 0, reverse=True)
        return out


STORE = Store()


def prompts():
    """All prompts of all chats for the Prompts Gallery."""
    return [{**p, "chat": e["summary"]["id"]} for e in STORE.all() for p in e["prompts"]]


def search(q, limit=60):
    terms = [t for t in re.split(r"\s+", q.lower().strip()) if t]
    if not terms:
        return []
    results = []
    for e in STORE.all():
        s = e["summary"]
        title_hit = all(t in s["title"].lower() for t in terms)
        hits = []
        for m in e["messages"]:
            low = m["text"].lower()
            if all(t in low for t in terms):
                i = low.find(terms[0])
                start = max(0, i - 70)
                snippet = m["text"][start:i + 160]
                snippet = re.sub(r"\*\*|__|`+|^#+\s*|(?<=\s)#+\s|-{3,}", "", snippet)
                snippet = re.sub(r"\s+", " ", snippet).strip()
                hits.append({"message_id": m["id"], "role": m["role"], "time": m["time"],
                             "snippet": ("…" if start else "") + snippet + "…"})
        if title_hit or hits:
            results.append({"conversation": s, "title_hit": title_hit, "hits": hits[:5], "hit_count": len(hits)})
    results.sort(key=lambda r: (not r["title_hit"], -(r["conversation"].get("update_time") or 0)))
    return results[:limit]


def file_url(folder, f):
    """URL of a manifest entry's bytes: the shared files/ store (store_path) or an older per-chat copy (local_path)."""
    if f.get("store_path"):
        return "/" + urllib.request.quote(f["store_path"])
    if f.get("local_path"):
        return f"/chats/{urllib.request.quote(folder)}/{urllib.request.quote(f['local_path'])}"
    return None


def library():
    """One card per file per project (newest chat first): a file used in several chats of a project shows once."""
    items, seen = [], set()
    for e in STORE.all():
        s = e["summary"]
        for f in e["files"]:
            url = file_url(s["folder"], f) if f.get("status") == "ok" else None
            key = (url, (s["project"] or {}).get("id"))
            if not url or key in seen:
                continue
            seen.add(key)
            path = f.get("store_path") or f.get("local_path") or ""
            items.append({"conversation_id": s["id"], "folder": s["folder"], "title": s["title"],
                          "project": s["project"], "kind": f.get("kind"), "source": f.get("source"),
                          "name": f.get("local_name") or os.path.basename(path), "url": url,
                          "mime": f.get("mime"), "bytes": f.get("downloaded_bytes"),
                          "message_id": f.get("message_id"), "file_id": f.get("file_id")})
    return items


class Handler(BaseHTTPRequestHandler):
    server_version = "ChatGPTLocal/1.0"

    def log_message(self, fmt, *args):
        pass

    def _json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path, cache=False):
        if not os.path.isfile(path):
            self.send_error(404)
            return
        ext = os.path.splitext(path)[1].lower()
        ctype = MIME_OVERRIDES.get(ext) or mimetypes.guess_type(path)[0] or "application/octet-stream"
        size = os.path.getsize(path)
        start, end, status = 0, size - 1, 200
        rng = self.headers.get("Range")
        if rng:
            m = re.match(r"bytes=(\d*)-(\d*)", rng)
            if m:
                if m.group(1):
                    start = int(m.group(1))
                    end = int(m.group(2)) if m.group(2) else size - 1
                elif m.group(2):
                    start = max(0, size - int(m.group(2)))
                end = min(end, size - 1)
                if start <= end:
                    status = 206
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        q = parse_qs(urlparse(self.path).query, keep_blank_values=True)
        if "download" in q:  # ?download=<name in the chat> (a shared store file may be named differently there)
            name = os.path.basename(q["download"][0] or path).replace('"', "")
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{urllib.request.quote(name)}")
        self.send_header("Cache-Control", "public, max-age=86400" if cache else "no-cache")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(path, "rb") as f:
            f.seek(start)
            remaining = end - start + 1
            while remaining > 0:
                chunk = f.read(min(1 << 20, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    return
                remaining -= len(chunk)

    @staticmethod
    def _safe(base, rel):
        p = os.path.abspath(os.path.join(base, rel))
        return p if p.startswith(os.path.abspath(base) + os.sep) else None

    def do_HEAD(self):
        self.do_GET()

    def _foreign(self):
        # Only the portal's own pages (or a local tool sending no Origin) may use POST endpoints.
        origin = self.headers.get("Origin")
        return bool(origin and origin.split("://", 1)[-1] != self.headers.get("Host", ""))

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/api/context":
            # "Share context": write transcript.md for the chat(s) and return a briefing for another AI session.
            if self._foreign():
                return self.send_error(403)
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 65536)) or b"{}")
                if body.get("chat"):
                    cid = os.path.basename(str(body["chat"]))
                    text = context.build_chat_context(cid)
                elif body.get("project"):
                    text = context.build_project_context(str(body["project"]))
                else:
                    return self._json({"error": "give chat or project"}, 400)
            except KeyError:
                return self._json({"error": "not found"}, 404)
            except Exception as e:
                return self._json({"error": str(e)}, 500)
            return self._json({"text": text})
        if path == "/api/star":  # {chat, message, starred}: star or unstar a prompt
            if self._foreign():
                return self.send_error(403)
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 65536)) or b"{}")
                chat, message = str(body.get("chat")), str(body.get("message"))
                if not any(p["id"] == message and p["chat"] == chat for p in prompts()):
                    return self._json({"error": "no such prompt"}, 404)
                STARS.set(chat, message, bool(body.get("starred")))
            except Exception as e:
                return self._json({"error": str(e)}, 500)
            return self._json({"ok": True, "starred": bool(body.get("starred"))})
        if path == "/api/shutdown":
            if self._foreign():
                return self.send_error(403)
            self._json({"ok": True, "stopping": True})
            print("Stop requested. Shutting down...")
            threading.Thread(target=HTTPD.shutdown, daemon=True).start() if HTTPD else None
            return
        self.send_error(404)

    def do_GET(self):
        u = urlparse(self.path)
        path = unquote(u.path)
        q = parse_qs(u.query)
        try:
            if path == "/api/ping":
                return self._json({"app": "chatgpt-local", "ok": True, "build": BUILD, "root": ROOT})
            if path == "/api/index":
                return self._json({"conversations": [e["summary"] for e in STORE.all()], "root": ROOT,
                                   "starred": STARS.safe()})
            if path == "/api/search":
                return self._json({"results": search((q.get("q") or [""])[0])})
            if path == "/api/prompts":
                return self._json({"items": prompts()})
            if path == "/api/library":
                return self._json({"items": library()})
            if path.startswith("/chats/"):
                p = self._safe(CHATS, path[len("/chats/"):])
                return self._file(p) if p else self.send_error(403)
            if path.startswith("/files/"):  # shared store: content-addressed, so it never changes under a URL
                p = self._safe(FILES, path[len("/files/"):])
                return self._file(p, cache=True) if p else self.send_error(403)
            if path.startswith("/vendor/"):
                p = self._safe(VENDOR, path[len("/vendor/"):])
                return self._file(p, cache=True) if p else self.send_error(403)
            if path.startswith("/static/"):
                p = self._safe(STATIC, path[len("/static/"):])
                return self._file(p) if p else self.send_error(403)
            if path == "/favicon.ico":
                return self._file(os.path.join(STATIC, "favicon.svg"))
            if path.startswith("/api/"):
                return self._json({"error": "unknown request"}, 404)
            # Everything else is a client-side route (/, /c/<id>, /g/<slug>/c/<id>, ...)
            return self._file(os.path.join(STATIC, "index.html"))
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


HTTPD = None


def stop_running(port):
    """Ask a running portal to shut down. Returns True if one was stopped."""
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/api/shutdown", data=b"", method="POST")
        with urllib.request.urlopen(req, timeout=3) as r:
            return json.load(r).get("ok", False)
    except Exception:
        return False


def already_running(port):
    """The running portal's ping answer, or None."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=1) as r:
            info = json.load(r)
            return info if info.get("app") == "chatgpt-local" else None
    except Exception:
        return None


def replace_outdated(port, info):
    """Stop a running portal of this folder that was started before the code was updated. True if it is gone."""
    if info.get("root", ROOT) != ROOT or info.get("build", 0) >= BUILD:
        return False
    print("An older version of the portal is running. Replacing it with the updated one...")
    stop_running(port)
    for _ in range(40):
        if not already_running(port):
            return True
        time.sleep(0.25)
    print("The older one did not stop. Close its window, then start ChatGPT Local again.")
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("CHATGPT_LOCAL_PORT", "8800")))
    ap.add_argument("--open", action="store_true", help="open the portal in the default browser")
    ap.add_argument("--stop", action="store_true", help="stop a portal that is already running")
    args = ap.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    if args.stop:
        if stop_running(args.port):
            print("ChatGPT Local has been stopped.")
        else:
            print("ChatGPT Local is not running.")
        return
    running = already_running(args.port)
    if running and not replace_outdated(args.port, running):
        # Only one portal ever runs: this launch just opens the existing one and exits.
        print(f"ChatGPT Local is already running at {url}")
        if args.open:
            webbrowser.open(url)
            print("Opened it in your browser.")
        print("To stop it, use 'Stop portal' at the bottom of the sidebar, or double-click 'Stop ChatGPT Local.bat'.")
        time.sleep(6)
        return
    global HTTPD
    os.makedirs(CHATS, exist_ok=True)
    HTTPD = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    n = len(STORE.all())
    print(f"ChatGPT Local is running at {url}  ({n} backed-up chats)")
    print("Keep this window open while you use it. To stop the portal: close this window, press Ctrl+C,")
    print("or use 'Stop portal' at the bottom of the sidebar.")
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        HTTPD.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        HTTPD.server_close()
    print("ChatGPT Local stopped.")


if __name__ == "__main__":
    main()
