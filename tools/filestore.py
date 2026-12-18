"""Shared, de-duplicated file store for ChatGPT Local.

Every file a chat refers to (attachments, project files, sandbox outputs, generated images) lives once in
`files/<sha256 prefix>/<name>` at the archive root, however many chats use it. Each chat's files_manifest.json
points at it per entry:

    "store_path": "files/3fa2c0d19b7e4a61/notes.pdf"   (relative to the archive root)
    "sha256":     full SHA-256 of the bytes
    "local_name": the file's name in this chat (what the chat shows)

The collector still uploads a chat's files as chats/<id>/input_files/... and output_files/...; the receiver calls
adopt_chat() afterwards, which moves them into files/ and rewrites the manifest. Existing backups are converted
the same way:

    python tools/filestore.py migrate          copy files into files/, rewrite manifests (old manifest kept as
                                               files_manifest.v1.json, input_files/ output_files/ left in place)
    python tools/filestore.py verify           every manifest entry resolves to a file whose SHA-256 matches
    python tools/filestore.py prune            after verify: delete input_files/, output_files/, *.v1.json
    python tools/filestore.py gc [--delete]    list (or delete) store files no manifest refers to
"""
import argparse
import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
CHATS = os.path.join(ROOT, "chats")
FILES = os.path.join(ROOT, "files")
LEGACY_DIRS = ("input_files", "output_files")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _stored_file(folder):
    """The single file inside a store folder, or None."""
    try:
        names = [n for n in os.listdir(folder) if os.path.isfile(os.path.join(folder, n))]
    except OSError:
        return None
    return os.path.join(folder, names[0]) if names else None


def put(src, name, digest=None, move=False):
    """Place the bytes of `src` in the store (once) and return (store_path relative to ROOT, sha256).
    `name` is used only when the content is new; an existing copy keeps its name."""
    digest = digest or sha256_file(src)
    for n in (16, 32, 64):  # a 16-hex prefix is plenty; longer only on a (theoretical) prefix clash
        folder = os.path.join(FILES, digest[:n])
        existing = _stored_file(folder)
        if existing:
            if sha256_file(existing) != digest:
                continue
            if move:
                os.remove(src)
            return os.path.relpath(existing, ROOT).replace("\\", "/"), digest
        os.makedirs(folder, exist_ok=True)
        dest = os.path.join(folder, name)
        tmp = dest + ".part"
        if move:
            os.replace(src, tmp)
        else:
            shutil.copy2(src, tmp)
        if sha256_file(tmp) != digest:
            os.remove(tmp)
            raise IOError(f"copy of {src} does not match its hash")
        os.replace(tmp, dest)
        return os.path.relpath(dest, ROOT).replace("\\", "/"), digest
    raise IOError(f"no free store folder for {digest}")


def _write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def adopt_chat(cid, move=True, keep_old_manifest=False, log=print):
    """Move/copy a chat's input_files/ + output_files/ into the store and point its manifest at them.
    Entries that already have store_path are left alone. Returns (adopted, missing)."""
    folder = os.path.join(CHATS, cid)
    mpath = os.path.join(folder, "files_manifest.json")
    if not os.path.isfile(mpath):
        return 0, 0
    with open(mpath, encoding="utf-8") as f:
        manifest = json.load(f)
    todo = [e for e in manifest.get("files") or [] if e and e.get("status") == "ok" and e.get("local_path")]
    if not todo:
        return 0, 0
    if keep_old_manifest and not os.path.exists(os.path.join(folder, "files_manifest.v1.json")):
        shutil.copy2(mpath, os.path.join(folder, "files_manifest.v1.json"))
    adopted = missing = 0
    done = {}  # one chat can list the same local file twice (same attachment in two messages)
    for e in todo:
        rel = e["local_path"].replace("\\", "/")
        src = os.path.normpath(os.path.join(folder, rel))
        if rel in done:
            e["store_path"], e["sha256"] = done[rel]
        elif os.path.isfile(src):
            done[rel] = put(src, os.path.basename(rel), move=move)
            e["store_path"], e["sha256"] = done[rel]
        else:
            missing += 1
            log(f"  [missing] {cid}/{rel}")
            continue
        e["local_name"] = os.path.basename(rel)
        del e["local_path"]
        adopted += 1
    manifest["file_store"] = "files/"  # marks a manifest whose files live in the shared store
    _write_json(mpath, manifest)
    if move:
        for d in LEGACY_DIRS:
            p = os.path.join(folder, d)
            if os.path.isdir(p) and not any(os.scandir(p)):
                os.rmdir(p)
    return adopted, missing


def chat_ids():
    if not os.path.isdir(CHATS):
        return []
    return sorted(d for d in os.listdir(CHATS) if os.path.isfile(os.path.join(CHATS, d, "files_manifest.json")))


def manifests():
    for cid in chat_ids():
        with open(os.path.join(CHATS, cid, "files_manifest.json"), encoding="utf-8") as f:
            yield cid, json.load(f)


def cmd_migrate(a):
    tot = miss = 0
    for cid in chat_ids():
        n, m = adopt_chat(cid, move=False, keep_old_manifest=True)
        tot, miss = tot + n, miss + m
        if n or m:
            print(f"{cid}: {n} file references moved to the store" + (f", {m} missing" if m else ""))
    print(f"Done: {tot} references, {miss} missing, {count_store()} distinct files in {FILES}")


def count_store():
    return sum(1 for d in os.scandir(FILES) if d.is_dir()) if os.path.isdir(FILES) else 0


def cmd_verify(a):
    bad = refs = legacy = 0
    seen = {}
    for cid, m in manifests():
        for e in m.get("files") or []:
            if not e or e.get("status") != "ok":
                continue
            if e.get("local_path") and not e.get("store_path"):
                legacy += 1
                continue
            refs += 1
            sp = e.get("store_path") or ""
            p = os.path.normpath(os.path.join(ROOT, sp))
            if not sp.startswith("files/") or not os.path.isfile(p):
                bad += 1
                print(f"[missing] {cid}: {sp}")
                continue
            if p not in seen:
                seen[p] = sha256_file(p)
            if seen[p] != e.get("sha256"):
                bad += 1
                print(f"[hash mismatch] {cid}: {sp}")
    print(f"{refs} references -> {len(seen)} distinct files, {bad} problems, {legacy} not yet in the store")
    return bad == 0 and legacy == 0


def cmd_prune(a):
    if not cmd_verify(a):
        sys.exit("verify failed; nothing deleted")
    n = 0
    for cid in chat_ids():
        folder = os.path.join(CHATS, cid)
        for d in LEGACY_DIRS:
            p = os.path.join(folder, d)
            if os.path.isdir(p):
                n += sum(len(fs) for _, _, fs in os.walk(p))
                shutil.rmtree(p)
        v1 = os.path.join(folder, "files_manifest.v1.json")
        if os.path.exists(v1):
            os.remove(v1)
    print(f"Deleted {n} per-chat copies (input_files/, output_files/) and the old manifests")


def cmd_gc(a):
    used = {os.path.normpath(os.path.join(ROOT, e["store_path"])).lower()
            for _, m in manifests() for e in m.get("files") or [] if e and e.get("store_path")}
    unused = []
    if os.path.isdir(FILES):
        for d in os.scandir(FILES):
            f = _stored_file(d.path) if d.is_dir() else None
            if not f or os.path.normpath(f).lower() not in used:
                unused.append(d.path)
    for p in unused:
        print(("deleting " if a.delete else "unused ") + p)
        if a.delete:
            shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    print(f"{len(unused)} unused store entr{'y' if len(unused) == 1 else 'ies'}" + ("" if a.delete else " (use --delete to remove)"))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("migrate")
    sub.add_parser("verify")
    sub.add_parser("prune")
    g = sub.add_parser("gc")
    g.add_argument("--delete", action="store_true")
    a = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    {"migrate": cmd_migrate, "verify": cmd_verify, "prune": cmd_prune, "gc": cmd_gc}[a.cmd](a)


if __name__ == "__main__":
    main()
