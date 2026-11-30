"""Condense each conversation into two columns of paragraphs that fit one slide."""
import json, math, re
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]

D = json.load(open(BASE / 'analysis' / 'data.json'))

CPL = 96            # chars per line at 10pt Calibri in a 6.0in column (conservative)
LINE_PT = 11.8      # 10pt * 1.2
PARA_PT = 2.0       # space after each paragraph
COL_PT = 4.4 * 72  # column height in points
LABEL = {'customer': 'Customer: ', 'agent': 'Agent: ', 'tool': 'Tool: '}


def para_lines(chars):
    return max(1, math.ceil(chars / CPL))


def para_pt(p):
    n = sum(len(r['t']) for r in p['runs'])
    return para_lines(n) * LINE_PT + PARA_PT


def trim(t, n):
    if n is None or len(t) <= n:
        return t
    cut = t[:n].rsplit(' ', 1)[0]
    return cut.rstrip(' ,;:-') + ' …'


def agent_runs(segs, ctx_budget, red_cap):
    runs = []
    used = 0
    skipped = False
    for text, red in segs:
        text = re.sub(r'\s+', ' ', text)
        if red:
            if skipped:
                runs.append(dict(t='… ', k='n')); skipped = False
            runs.append(dict(t=trim(text, red_cap) + ' ', k='r'))
        else:
            if ctx_budget is None:
                runs.append(dict(t=text + ' ', k='n'))
            elif used < ctx_budget:
                room = ctx_budget - used
                tt = trim(text, max(room, 25))
                runs.append(dict(t=tt + ' ', k='n'))
                used += len(tt)
                if tt.endswith('…'):
                    skipped = False
            else:
                skipped = True
    if skipped and runs and not runs[-1]['t'].rstrip().endswith('…'):
        runs.append(dict(t='…', k='n'))
    # merge adjacent runs of the same kind
    out = []
    for r in runs:
        if out and out[-1]['k'] == r['k']:
            out[-1]['t'] += r['t']
        else:
            out.append(dict(r))
    if out:
        out[-1]['t'] = out[-1]['t'].rstrip()
    return out


def build_paras(items, lvl):
    ctx = [None, 420, 300, 220, 160, 120, 90, 60][lvl['ctx']]
    redc = [None, 420, 320, 240, 180, 140][lvl['red']]
    toolc = [220, 150, 110, 80, 60][lvl['tool']]
    paras = []
    # merge identical consecutive tool items
    merged = []
    for it in items:
        if it['kind'] == 'tool' and merged and merged[-1]['kind'] == 'tool' and merged[-1]['text'] == it['text'] and merged[-1]['result'] == it['result']:
            merged[-1]['count'] = merged[-1].get('count', 1) + 1
            continue
        merged.append(dict(it))
    items = merged
    # optionally collapse runs of non-red tool calls
    if lvl['collapse']:
        col = []
        buf = []
        def flush():
            if len(buf) >= 3:
                names = {}
                for b in buf:
                    nm = b['text'].split('(')[0]
                    names[nm] = names.get(nm, 0) + b.get('count', 1)
                desc = ', '.join(f"{k} ×{v}" if v > 1 else k for k, v in names.items())
                col.append(dict(kind='tool', text=f"{sum(names.values())} lookups: {desc}", result='', red=False, collapsed=True))
            else:
                col.extend(buf)
            buf.clear()
        for it in items:
            if it['kind'] == 'tool' and not it['red']:
                buf.append(it)
            else:
                flush(); col.append(it)
        flush()
        items = col
    for it in items:
        k = it['kind']
        if k == 'customer':
            t = it['text'].replace('\n', ' ')
            t = t if ctx is None else trim(t, max(ctx, 90))
            paras.append(dict(role='customer', runs=[dict(t=LABEL[k], k='lc'), dict(t=t, k='n')], red=False))
        elif k == 'agent':
            runs = agent_runs(it['segs'], ctx, redc)
            if not runs:
                continue
            paras.append(dict(role='agent', runs=[dict(t=LABEL[k], k='la')] + runs, red=it['red'], why=it.get('why', '')))
        else:
            cnt = it.get('count', 1)
            label = trim(re.sub(r'\s+', ' ', it['text']), toolc)
            res = re.sub(r'\s+', ' ', it.get('result') or '')
            res = trim(res, 110 if it['red'] else 70)
            txt = label + (f'  ×{cnt}' if cnt > 1 else '') + (f'  →  {res}' if res else '')
            paras.append(dict(role='tool', runs=[dict(t=LABEL[k], k='lt'), dict(t=txt, k='r' if it['red'] else 't')], red=it['red'], why=it.get('why', '')))
    return paras


def pack(paras):
    hs = [para_pt(p) for p in paras]
    tot = sum(hs)
    if tot > 2 * COL_PT:
        return None
    best = None
    acc = 0.0
    for i in range(len(paras) + 1):
        left, right = acc, tot - acc
        if left <= COL_PT and right <= COL_PT:
            score = max(left, right)
            if best is None or score < best[0]:
                best = (score, i)
        if i < len(paras):
            acc += hs[i]
    if best is None:
        return pack_greedy(paras)
    i = best[1]
    return [paras[:i], paras[i:]]


def pack_greedy(paras):
    cols = [[], []]
    h = [0.0, 0.0]
    c = 0
    for p in paras:
        ph = para_pt(p)
        if h[c] + ph > COL_PT:
            if c == 0:
                c = 1
            else:
                return None
        cols[c].append(p); h[c] += ph
    return cols


def elide(paras, keep_budget):
    """Drop non-red middle paragraphs, keeping the start, the end and every red one."""
    n = len(paras)
    keep = set(range(min(4, n))) | set(range(max(0, n - 4), n)) | {i for i, p in enumerate(paras) if p['red']}
    # also keep the paragraph before each red one for context
    keep |= {i - 1 for i, p in enumerate(paras) if p['red'] and i > 0}
    out = []
    gap = 0
    for i, p in enumerate(paras):
        if i in keep:
            if gap:
                out.append(dict(role='gap', runs=[dict(t=f'[… {gap} messages omitted …]', k='g')], red=False))
                gap = 0
            out.append(p)
        else:
            gap += 1
    if gap:
        out.append(dict(role='gap', runs=[dict(t=f'[… {gap} messages omitted …]', k='g')], red=False))
    return out


LEVELS = []
STEPS = [(0, 0, 0), (1, 1, 0), (2, 1, 1), (3, 2, 1), (4, 2, 2), (5, 3, 2), (6, 3, 3), (7, 4, 4)]
LEVELS.append(dict(ctx=0, red=0, tool=0, collapse=False))
LEVELS.append(dict(ctx=1, red=1, tool=0, collapse=False))
for ctx, red, tool in STEPS:
    LEVELS.append(dict(ctx=ctx, red=red, tool=tool, collapse=True))


def fit(items):
    for lvl in LEVELS:
        cols = pack(build_paras(items, lvl))
        if cols:
            return cols, lvl, False
    # elide middle messages at the tightest level, progressively
    lvl = LEVELS[-1]
    paras = build_paras(items, lvl)
    for red_cap_lvl in (4, 5):
        lvl2 = dict(lvl, red=red_cap_lvl)
        paras = elide(build_paras(items, lvl2), 0)
        cols = pack(paras)
        if cols:
            return cols, lvl2, True
    # last resort: keep only reds that fit
    paras = elide(build_paras(items, dict(lvl, red=5)), 0)
    while not pack(paras):
        # drop the middle-most red paragraph and mark as omitted
        reds = [i for i, p in enumerate(paras) if p['role'] != 'gap']
        mid = reds[len(reds) // 2]
        paras[mid] = dict(role='gap', runs=[dict(t='[… 1 message omitted …]', k='g')], red=False)
        # merge consecutive gaps
        merged = []
        for p in paras:
            if p['role'] == 'gap' and merged and merged[-1]['role'] == 'gap':
                a = int(re.search(r'(\d+)', merged[-1]['runs'][0]['t']).group(1))
                b = int(re.search(r'(\d+)', p['runs'][0]['t']).group(1))
                merged[-1] = dict(role='gap', runs=[dict(t=f'[… {a + b} messages omitted …]', k='g')], red=False)
            else:
                merged.append(p)
        paras = merged
    return pack(paras), lvl, True


TASK_ORDER = ['3', '7', '18']
MODEL_ORDER = ['kimi-k3.1-pro', 'deepseek-v4.1-flash', 'glm-5.3', 'minimax-m3.1-flash', 'hy4']
slides = []
stats = []
for t in TASK_ORDER:
    for m in MODEL_ORDER:
        for s in sorted([x for x in D['sims'] if x['task'] == t and x['model'] == m], key=lambda x: x['trial']):
            cols, lvl, elided = fit(s['items'])
            full_msgs = sum(1 for i in s['items'] if i['kind'] != 'tool')
            condensed = lvl != LEVELS[0] or elided
            slides.append(dict({k: v for k, v in s.items() if k != 'items'}, cols=cols, condensed=condensed, elided=elided))
            stats.append((s['name'], t, s['trial'], LEVELS.index(lvl) if lvl in LEVELS else 'x', elided, len(s['items'])))
json.dump(dict(slides=slides, metrics=D['metrics'], meta=D['meta']), open(BASE / 'analysis' / 'slides.json', 'w'), indent=1)
print(f'{len(slides)} transcript slides laid out; {sum(1 for x in slides if x["condensed"])} condensed to fit')
