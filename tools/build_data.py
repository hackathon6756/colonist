"""Bundle the Deep Cut answer lists (JSON) into deepcut/data.js."""
import json, os, sys
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'data')
out = {}
for f in ['countries', 'us_states', 'elements', 'presidents', 'capitals_us', 'rivers', 'oceans_seas', 'national_parks']:
    p = os.path.join(src, f + '.json')
    if os.path.exists(p): out[f] = json.load(open(p))
cats = []
import glob
for f in ['nature', 'culture']:
    p = os.path.join(src, f + '.json')
    if os.path.exists(p): cats += json.load(open(p))
for p in sorted(glob.glob(os.path.join(src, 'cats_*.json'))):
    cats += json.load(open(p))
ids = [c['id'] for c in cats]
dup = {i for i in ids if ids.count(i) > 1}
if dup: sys.exit('duplicate category ids: ' + ', '.join(sorted(dup)))
out['cats'] = cats
dst = os.path.join(os.path.dirname(__file__), '..', 'deepcut', 'data.js')
open(dst, 'w').write('window.DC_DATA=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('wrote', dst, os.path.getsize(dst), 'bytes;', len(cats), 'categories +', [k for k in out if k != 'cats'])
