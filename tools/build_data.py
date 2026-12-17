"""Bundle the Deep Cut answer lists (JSON) into deepcut/data.js.

Also keeps deepcut/since.json, the daily ledger: every prompt id that can show up in a daily pressing,
in a fixed order, with the first day ("since") it may be used. dailyPrompts(day) in index.html only
draws from ids whose since <= day, in this file's order, so adding categories never changes a day
that has already been played. Rules:
  * entries are never removed, reordered or re-dated (a retired id is just skipped by the game)
  * a prompt that is daily-eligible (12+ answers) and not in the ledger yet is appended with
    since = two days after this build's UTC date. UTC is never behind New York, so that is always after
    New York's tomorrow: today's and tomorrow's pressings stay as they are (an open tab still running the
    old build and a fresh one agree on them)
  * the 195 prompts of the original game are dated 2026-01-01 in their original order
"""
import datetime, glob, json, os, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'data')
out = {}
for f in ['countries', 'us_states', 'elements', 'presidents', 'capitals_us', 'rivers', 'oceans_seas', 'national_parks']:
    p = os.path.join(src, f + '.json')
    if os.path.exists(p): out[f] = json.load(open(p))
cats = []
for f in ['nature', 'culture']:
    p = os.path.join(src, f + '.json')
    if os.path.exists(p): cats += json.load(open(p))
for p in sorted(glob.glob(os.path.join(src, 'cats_*.json'))):
    cats += json.load(open(p))
ids = [c['id'] for c in cats]
dup = {i for i in ids if ids.count(i) > 1}
if dup: sys.exit('duplicate category ids: ' + ', '.join(sorted(dup)))
out['cats'] = cats


def prompt_sizes(d):
    """id -> answer count for every prompt index.html builds (mirrors buildAll() there)."""
    res = {}
    def add(pid, answers):
        if len(answers) >= 6: res[pid] = len(answers)
    def deacc(s): return ''.join(ch for ch in unicodedata.normalize('NFD', s) if not '\u0300' <= ch <= '\u036f')
    def letters(lst, pid, mn=8):
        by = {}
        for a in lst:
            L = deacc(a.split('|')[0]).strip()[0].upper()
            by.setdefault(L, []).append(a)
        for L, arr in by.items():
            if len(arr) >= mn: add(pid + ':' + L.lower(), arr)
    C = d.get('countries', [])
    add('country', C)
    CONT = {'Africa': 'af', 'Asia': 'as', 'Europe': 'eu', 'North America': 'na', 'South America': 'sa', 'Oceania': 'oc'}
    for c, i in CONT.items(): add('country_' + i, [x for x in C if x.get('c') == c])
    add('country_ll', [x for x in C if x.get('ll')])
    add('country_isl', [x for x in C if x.get('isl')])
    letters([x['n'] for x in C], 'country_l')
    add('capital', C)
    for c, i in CONT.items():
        if i in ('eu', 'as', 'af', 'sa'): add('capital_' + i, [x for x in C if x.get('c') == c])
    if d.get('us_states'): add('us_state', d['us_states']); letters(d['us_states'], 'us_state_l')
    if d.get('capitals_us'): add('us_capital', d['capitals_us'])
    if d.get('elements'): add('element', d['elements']); letters(d['elements'], 'element_l')
    for k, pid in [('presidents', 'president'), ('rivers', 'river'), ('oceans_seas', 'sea'), ('national_parks', 'nat_park')]:
        if d.get(k): add(pid, d[k])
    for c in d['cats']: add(c['id'], c['answers'])
    return res


since_path = os.path.join(HERE, '..', 'deepcut', 'since.json')
if not os.path.exists(since_path):
    sys.exit('deepcut/since.json is missing. It is the frozen daily ledger (commit it with data.js); rebuilding it from scratch would change every past pressing.')
ledger = json.load(open(since_path))
have = {e[0] for e in ledger['pool']}
start = (datetime.datetime.now(datetime.timezone.utc).date() + datetime.timedelta(days=2)).isoformat()
fresh = sorted(pid for pid, n in prompt_sizes(out).items() if n >= 12 and pid not in have)
ledger['pool'] += [[pid, start] for pid in fresh]
ledger['_'] = 'Daily pressing ledger, kept by tools/build_data.py. Append only: never edit, reorder or remove entries.'
with open(since_path, 'w') as fh:
    fh.write('{"_":' + json.dumps(ledger['_']) + ',\n"pool":[\n' + ',\n'.join(json.dumps(e, ensure_ascii=False) for e in ledger['pool']) + '\n]}\n')
out['daily'] = {'ids': [e[0] for e in ledger['pool']], 'since': [e[1] for e in ledger['pool']]}

dst = os.path.join(HERE, '..', 'deepcut', 'data.js')
open(dst, 'w').write('window.DC_DATA=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('wrote', dst, os.path.getsize(dst), 'bytes;', len(cats), 'categories +', [k for k in out if k not in ('cats', 'daily')])
print('daily ledger:', len(ledger['pool']), 'prompts,', len(fresh), 'new from', start if fresh else '-')
