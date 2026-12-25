# Benevolent House: nightly copy of each foster home's document due dates (Trackers) for the family dashboard.
# Usage (in the unzipped toolkit folder, Trackers at data/trackers/bh_trackers.xlsx): python3 docs_sync.py > rows.json
import sys, json, datetime
sys.path.insert(0, '.')
import reminders, weekly, engine
from urllib.parse import urlencode
today = datetime.date.today()
hs = [h for h in reminders.homes()]
import inspect
# uploads made in the portal are read live by the portal itself; this copy only needs the ones sent through the Jotform
done = reminders.uploads(portal=False) if "portal" in inspect.signature(reminders.uploads).parameters else reminders.uploads()
rows, seen = [], set()
import re
HOME_INS = re.compile(r"home\s*-?\s*owner|renter", re.I)   # Dec 24, 2026 (Ms. Orr): home insurance is no longer collected
for d, who, what, kind in weekly.due_items(400, today, staff=False):
    if kind in ('training', 'nodate'): continue
    if HOME_INS.search(what): continue
    home = reminders.home_of(who, hs)
    if not home: continue
    k = reminders.key(home, who, what, d)
    if k in seen: continue
    seen.add(k)
    name = reminders.pretty(what) if '&' in who else f"{who}: {reminders.pretty(what)}"
    url = f'https://form.jotform.com/{reminders.UPLOAD_FORM}?' + urlencode({'fosterHome': f'{home} Home', 'docItem': f'{who}: {reminders.pretty(what)}', 'dueDate': d.strftime('%m/%d/%Y'), 'reminderId': k})
    rows.append({'home_key': engine.norm(home.split('-')[0]), 'home': home, 'item': name, 'due': d.isoformat(), 'received_on': done.get(k), 'upload_url': url, 'rkey': k})

# Dec 21, 2026 (Ms. Orr): the staff copy. Every document cell for every active home, however far off, plus blanks and
# items marked not needed. These rows carry "staff": true and go to a staff-only table; families never see them.
import re, calendar
wb = weekly.trackers()['FP & Staff Renewing Documents']
grid = list(wb.iter_rows(values_only=True)); hdr = [str(h or '') for h in grid[0]]
ups = {}
for k, day in done.items():
    parts = k.split('|')
    if len(parts) == 4: ups[tuple(parts[:3])] = max(day, ups.get(tuple(parts[:3]), ''))
NOT_NEEDED = re.compile(r"\bnot (?:a )?(?:requir|needed|applicable)", re.I)
def mdays(x):
    return [d for d, _, bad in weekly.cell_dates(str(x)) if d] if not isinstance(x, datetime.datetime) else [x.date()]
staff, used = [], set()
for r in grid[1:]:
    if not r or not r[1]: continue
    who = re.sub(r'\s+', ' ', f"{r[2] or ''} {r[1]}".strip())
    if reminders.staff_home(who): continue
    home = reminders.home_of(who, hs)
    if not home: continue
    for i, h in enumerate(hdr):
        if i < 4 or not h or 'Reminder' in h or 'Verified' in h or 'Ombudsman' in h or HOME_INS.search(h): continue
        x = r[i] if i < len(r) else None
        what = re.sub(r'\s*-\s*Tab \d+', '', h).strip().replace('Backgound', 'Background')
        raw = re.sub(r'\s*-\s*Tab \d+', '', h).strip()
        eom = 'Fire Extinguisher' in h or 'Vehicle Insp' in h
        sent = mdays(r[i + 1]) if i + 1 < len(r) and 'Reminder' in hdr[i + 1] and r[i + 1] else []
        cells = []
        if isinstance(x, datetime.datetime): cells = [(x.date(), '', None)]
        elif x not in (None, ''):
            if re.fullmatch(r'\s*(n/?a|none|no|-)\.?\s*', str(x), re.I): cells = [('nn', '', None)]
            elif NOT_NEEDED.search(str(x)): cells = [('nn', '', str(x).strip())]
            else: cells = weekly.cell_dates(str(x))
        if not cells: cells = [('missing', '', None)]
        for d, label, bad in cells:
            item, rawitem = (f'{what} ({label})', f'{raw} ({label})') if label else (what, raw)
            row = {'staff': True, 'home_key': engine.norm(home.split('-')[0]), 'home': home, 'item': reminders.pretty(item), 'due': None, 'note': None,
                   'reminded_on': None, 'uploaded_on': ups.get((engine.norm(home), engine.norm(who), rawitem.lower())), 'awaiting': False, 'pos': i, 'reminders': [], 'reminders_past': []}
            if d == 'nn': row.update(state='not_needed', note=bad)
            elif d == 'missing': row.update(state='missing')
            elif bad or not d: row.update(state='unreadable', note=bad)
            else:
                if eom: d = d.replace(day=calendar.monthrange(d.year, d.month)[1])
                near = [z for z in sent if z >= d - datetime.timedelta(days=75)]
                k = reminders.key(home, who, rawitem, d)
                row.update(state='dated', due=d.isoformat(), reminded_on=max(near).isoformat() if near else None, awaiting=k in done, reminders=sorted({z.isoformat() for z in near}))
            if len(cells) == 1: row['reminders_past'] = sorted({z.isoformat() for z in sent} - set(row['reminders']))   # sent before the last renewal
            base = f"{engine.norm(home)}|{engine.norm(who)}|{rawitem.lower()}|{row['due'] or row['state']}"; k2, n = base, 2
            while k2 in used: k2 = f'{base}|{n}'; n += 1
            used.add(k2); row['rkey'] = k2; staff.append(row)
rows += staff
print(json.dumps({'today': today.isoformat(), 'rows': rows}))
