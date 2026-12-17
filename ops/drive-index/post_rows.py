#!/usr/bin/env python3
"""Sends rows made by build_rows.py to the portal. Usage: DRIVE_SYNC_KEY=... post_rows.py ROOT_KEY ROWS.json
The key is read from the environment only; never write it into a file in this repository."""
import json, os, sys, uuid, urllib.request
URL = "https://vlnkonohruekslfoazzx.supabase.co/rest/v1/rpc/drive_sync"
ANON = "sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"
root, rows = sys.argv[1], json.load(open(sys.argv[2]))
key = os.environ["DRIVE_SYNC_KEY"]
run = str(uuid.uuid4())
if not rows:
    print(json.dumps({"root": root, "error": "no rows, nothing sent"})); sys.exit(1)
chunks = [rows[i:i + 500] for i in range(0, len(rows), 500)]
saved = removed = 0
for n, c in enumerate(chunks):
    body = json.dumps({"p_key": key, "p_root": root, "p_run": run, "p_rows": c, "p_final": n == len(chunks) - 1}).encode()
    req = urllib.request.Request(URL, data=body, headers={"apikey": ANON, "Authorization": "Bearer " + ANON, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.loads(r.read())
    saved += out.get("saved", 0); removed += out.get("removed", 0)
print(json.dumps({"root": root, "run": run, "saved": saved, "removed": removed}))
