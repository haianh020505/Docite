from pathlib import Path
import json
D=json.loads(Path('graphify-out/.graphify_detect.json').read_text(encoding='utf-8'))
fs=[f for c in ('document','paper','image') for f in D['files'].get(c,[])]
Path('graphify-out/.graphify_uncached.txt').write_text('\n'.join(fs),encoding='utf-8')
groups=[]; cur=[]; lines=0
for f in fs:
    n=sum(1 for _ in Path(f).open(encoding='utf-8',errors='replace')) if Path(f).is_file() else 0
    if cur and (len(cur)>=20 or lines+n>6000): groups.append(cur); cur=[]; lines=0
    cur.append(f); lines+=n
if cur: groups.append(cur)
Path('graphify-out/.graphify_chunks.json').write_text(json.dumps(groups,ensure_ascii=False),encoding='utf-8')
print('chunks',len(groups))
for i,g in enumerate(groups): print(i,len(g),sum(sum(1 for _ in Path(f).open(encoding='utf-8',errors='replace')) for f in g if Path(f).is_file()))
