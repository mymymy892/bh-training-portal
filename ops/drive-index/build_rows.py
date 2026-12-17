#!/usr/bin/env python3
"""Benevolent House Drive index: turns Google Drive search pages into rows for the portal's Child and Family files.
Usage: build_rows.py ROOT_KEY ROOT_FOLDER_ID OUT.json PAGE.json [PAGE.json ...]
Pages are Google Drive search_files results (JSON with a "files" list). Extra metadata results for single files
can be added as pages too (a JSON object with "id" and "parentId" is accepted).
Prints the parent folder IDs it could not place (fetch their metadata and run again with those added).
No child information is stored in this script; it only reshapes what Drive returned."""
import json, sys
root_key, root_id, out = sys.argv[1], sys.argv[2], sys.argv[3]
items = {}
for p in sys.argv[4:]:
    d = json.load(open(p))
    for x in (d.get("files") if isinstance(d, dict) and "files" in d else [d]):
        if x.get("id") and not x.get("trashed"):
            items[x["id"]] = x
def chain(i):
    path = []
    seen = set()
    while i in items and i not in seen:
        seen.add(i)
        x = items[i]
        path.append(x)
        if x.get("parentId") == root_id:
            return path
        i = x.get("parentId")
    return None
rows, missing = [], set()
for i, x in items.items():
    if i == root_id:
        continue
    c = chain(i)
    if c is None:
        p = x.get("parentId")
        while p in items:
            p = items[p].get("parentId")
        if p and p != root_id:
            missing.add(p)
        continue
    top = c[-1]
    sub = [f["title"].strip() for f in reversed(c[1:-1])] if len(c) > 2 else []
    if x is top:
        sub = []
    rows.append({
        "id": i, "title": x.get("title", ""), "mime": x.get("mimeType", ""), "parent_id": x.get("parentId"),
        "root": root_key, "top_id": top["id"], "top_title": top.get("title", "").strip(),
        "folder_path": " / ".join(sub), "is_folder": x.get("mimeType") == "application/vnd.google-apps.folder",
        "modified_at": x.get("modifiedTime"), "created_at": x.get("createdTime"),
        "size": int(x["fileSize"]) if str(x.get("fileSize", "")).isdigit() else None,
    })
json.dump(rows, open(out, "w"))
print(json.dumps({"rows": len(rows), "missing_parents": sorted(missing)}))
