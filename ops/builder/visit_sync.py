#!/usr/bin/env python3
"""Send the visit note list to the staff portal (Ms. Orr, December 23, 2026).
Usage: python3 visit_sync.py CONFIG.json [--dry]
CONFIG.json (made with umask 077, deleted after): {"calendar": address, "jotform_key": key, "portal_key": key}
Reads the visit calendar, the note, sign-off and approval forms and the portal's own placements, then replaces the portal's list.
It only reads those sources, and it sends nothing if any of them could not be read. Needs: pip install icalendar recurring-ical-events
"""
import sys, json, re, urllib.request, datetime as dt
from zoneinfo import ZoneInfo
CT = ZoneInfo("America/Chicago"); START = dt.date(2026, 12, 1)
API = "https://vlnkonohruekslfoazzx.supabase.co/rest/v1/rpc/"; PUB = "sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"
NOTE, SIGN, APPR = "263359113237052", "263358346486065", "263365628779172"
OFF = {dt.date.fromisoformat(d) for d in "2026-12-24 2026-12-25 2027-01-01 2027-05-31 2027-07-05 2027-09-06 2027-11-25 2027-11-26 2027-12-24".split()}
NOSIGN_BEFORE = dt.date(2026, 12, 3)  # visits before the sign-off form began
# questions only the case manager answers (never filled in ahead of time); any answer here means she has started
MINE = [39, 40, 43, 44, 77, 78, 91, 92, 93, 94, 95, 96, 102, 103, 105, 106, 108, 109, 111, 115, 116, 117, 119, 120, 214] + list(range(216, 243, 2))
cfg = json.load(open(sys.argv[1])); dry = "--dry" in sys.argv; today = dt.datetime.now(CT).date()
def get(u, body=None):
    r = urllib.request.Request(u, data=json.dumps(body).encode() if body is not None else None, headers={"content-type": "application/json", "apikey": PUB} if body is not None else {"user-agent": "Mozilla/5.0"})
    return urllib.request.urlopen(r, timeout=90).read()
def form(f):
    out, n = [], 0
    while True:
        j = json.loads(get(f"https://api.jotform.com/form/{f}/submissions?apiKey={cfg['jotform_key']}&limit=1000&offset={n}"))
        if j.get("responseCode") != 200: raise SystemExit("STOP: a form could not be read")
        out += [s for s in j["content"] if s.get("status") == "ACTIVE"]; n += 1000
        if len(j["content"]) < 1000: return out
def ans(s, q):
    v = s["answers"].get(str(q)) if isinstance(s["answers"], dict) else None
    return v.get("answer") if isinstance(v, dict) else None
def due(d, n=3):
    while n:
        d += dt.timedelta(1)
        if d.weekday() < 5 and d not in OFF: n -= 1
    return d
words = lambda s: " ".join(re.findall(r"[a-z0-9]+", str(s or "").lower().replace("'", "").replace("\u2019", "")))
key = lambda n: " ".join(sorted(words(n).split()))
utc = lambda s: dt.datetime.strptime(s, "%Y-%m-%d %H:%M:%S").replace(tzinfo=ZoneInfo("America/New_York")).isoformat() if s else ""  # the forms keep Eastern time
import icalendar, recurring_ical_events
cal = icalendar.Calendar.from_ical(get(cfg["calendar"]))
feed = json.load(open(cfg["feed"])) if cfg.get("feed") else json.loads(get(API + "visit_feed", {"p_key": cfg["portal_key"]})); P = feed["placements"]; CN = {}
for c in feed["notes"]:
    if c["visit_id"] not in CN or c["draft"] > CN[c["visit_id"]]["draft"]: CN[c["visit_id"]] = c
notes, signs, apprs = form(NOTE), form(SIGN), form(APPR)
homes = {p["home"]: words(p["home"].split(",")[0]) for p in P}
care = lambda h, d: [p for p in P if p["home"] == h and (p["placed"] or "") <= str(d) and (not p["left"] or p["left"] > str(d))]
# visits on the calendar: a home's last name with "monthly" or "7-day"
EV = {}
for e in recurring_ical_events.of(cal).between(START, today + dt.timedelta(62)):
    t = words(e.get("SUMMARY")); st = e.start; m = re.search(r"\b(monthly|7 ?day|seven ?day)\b", t)
    if not m: continue
    st = (st if st.tzinfo else st.replace(tzinfo=CT)).astimezone(CT) if isinstance(st, dt.datetime) else dt.datetime(st.year, st.month, st.day, 12, tzinfo=CT)
    hs = [h for h, k in homes.items() if k and re.search(rf"\b{re.escape(k)}\b", t)]
    if len(hs) > 1: hs = [max(hs, key=lambda h: len(homes[h]))]
    if hs: EV[(hs[0], st.date())] = ("monthly" if m[1] == "monthly" else "seven", st)
signed = {str(v.get("answer")) for s in signs for v in s["answers"].values() if isinstance(v, dict) and re.match(r"V-\d{8}-", str(v.get("answer") or "")) and any(isinstance(x, dict) and x.get("type") == "control_signature" and x.get("answer") for x in s["answers"].values())}
yes = {}
for s in sorted(apprs, key=lambda s: s["created_at"]):
    A = [str(v.get("answer")) for v in s["answers"].values() if isinstance(v, dict) and v.get("answer")]
    v = next((a for a in A if re.match(r"V-\d{8}-", a)), None)
    if v: yes[v] = "Approve" in A
byname = {}
for p in sorted(P, key=lambda p: p["placed"] or ""): byname[key(p["child"])] = p
def find(child, home, d):  # the full name first; else the same first name in that home on that day (last names are sometimes shortened)
    if key(child) in byname: return byname[key(child)]
    f = words(child).split()[:1]; L = [p for p in P if words(p["child"].split(",")[-1]).split()[:1] == f and homes[p["home"]] and words(home).startswith(homes[p["home"]]) and (p["placed"] or "") <= str(d) and (not p["left"] or p["left"] >= str(d))]
    return L[0] if len(L) == 1 else None
R, have = {}, set()
for s in sorted(notes, key=lambda s: s["created_at"]):
    v = str(ans(s, 114) or ""); m = re.match(r"V-(\d{8})-(.+)-[A-Za-z]+$", v)
    if not m or v.startswith(("TEST", "EXAMPLE")) or str(ans(s, 31) or "").upper().startswith("TEST"): continue
    d = dt.datetime.strptime(m[1], "%Y%m%d").date()
    if d < START: continue
    child = str(ans(s, 31) or "").strip(); p = find(child, str(ans(s, 33) or ""), d); home = p["home"] if p else str(ans(s, 33) or "")
    got = bool(ans(s, 119) and ans(s, 120) and ans(s, 214)); seven = "-7D-" in v; hv = v.rsplit("-", 1)[0]; ev = EV.get((home, d))
    # a visit that moved leaves unused entries behind; only entries still on the calendar count, unless the note was turned in
    if not got and not ev and any(h == home for h, _ in EV): continue
    if got: ok = CN.get(v); state = "approved" if (ok and ok["decision"] == "Approve") or (not ok and (yes.get(v) or d <= dt.date(2026, 12, 3))) else "signoff" if not seven and d >= NOSIGN_BEFORE and hv not in signed and not ok else "writing"
    else: state = "waiting"
    at = ev[1] if ev else dt.datetime(d.year, d.month, d.day, 12, tzinfo=CT)
    R[v] = dict(visit_id=v, kind="seven" if seven else "monthly", child=child, placement_id=str(p["id"]) if p else "", home=home, visit_at=at.isoformat(), visit_on=str(d), due_on=str(due(d)), state=state, started=not got and any(ans(s, q) for q in MINE), entry_id=s["id"], received_at=utc(s.get("updated_at") or s["created_at"]) if got else "")
    have.add((home, d, p["id"] if p else child))
# visits on the calendar with no entry yet: later visits, or one whose links are about to go out
for (h, d), (kind, at) in EV.items():
    for p in care(h, d):
        if (h, d, p["id"]) in have: continue
        if d < today - dt.timedelta(14): continue
        v = f"C-{d:%Y%m%d}-{p['id']}"
        R[v] = dict(visit_id=v, kind=kind, child=" ".join(reversed([x.strip() for x in p["child"].split(",", 1)])), placement_id=str(p["id"]), home=h, visit_at=at.isoformat(), visit_on=str(d), due_on=str(due(d)), state="upcoming" if d >= today else "waiting", started=False, entry_id="", received_at="")
# children in care today with no visit this month, held or planned
first = today.replace(day=1); seen = {(r["placement_id"]) for r in R.values() if r["visit_on"][:7] == f"{today:%Y-%m}"}
miss = {}
for p in P:
    if not p["left"] and str(p["id"]) not in seen and (p["placed"] or "") <= str(today): miss.setdefault(p["home"], []).append(" ".join(reversed([x.strip() for x in p["child"].split(",", 1)])))
rows = list(R.values()); missing = [dict(home=h, kids=k) for h, k in sorted(miss.items())]
from collections import Counter
print("visits", len(rows), dict(Counter(r["state"] for r in rows)), "| no visit this month:", sum(len(k) for k in miss.values()))
if dry: json.dump(dict(rows=rows, missing=missing), open("visit_rows.json", "w"), indent=1); sys.exit()
if not rows: raise SystemExit("STOP: no visits found, nothing sent")
print(get(API + "visit_sync", {"p_key": cfg["portal_key"], "p_rows": rows, "p_missing": missing, "p_month": f"{today:%Y-%m}"}).decode())
