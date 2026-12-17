# Benevolent House: nightly copy of each foster home's document due dates (Trackers) for the family dashboard.
# Usage (in the unzipped toolkit folder, Trackers at data/trackers/bh_trackers.xlsx): python3 docs_sync.py > rows.json
import sys, json, datetime
sys.path.insert(0, '.')
import reminders, weekly, engine
from urllib.parse import urlencode
today = datetime.date.today()
hs = [h for h in reminders.homes()]
done = reminders.uploads()
rows, seen = [], set()
for d, who, what, kind in weekly.due_items(400, today, staff=False):
    if kind in ('training', 'nodate'): continue
    home = reminders.home_of(who, hs)
    if not home: continue
    k = reminders.key(home, who, what, d)
    if k in seen: continue
    seen.add(k)
    name = reminders.pretty(what) if '&' in who else f"{who}: {reminders.pretty(what)}"
    url = f'https://form.jotform.com/{reminders.UPLOAD_FORM}?' + urlencode({'fosterHome': f'{home} Home', 'docItem': f'{who}: {reminders.pretty(what)}', 'dueDate': d.strftime('%m/%d/%Y'), 'reminderId': k})
    rows.append({'home_key': engine.norm(home.split('-')[0]), 'home': home, 'item': name, 'due': d.isoformat(), 'received_on': done.get(k), 'upload_url': url, 'rkey': k})
print(json.dumps({'today': today.isoformat(), 'rows': rows}))
