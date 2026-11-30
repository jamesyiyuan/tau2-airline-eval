"""Parse the 60 tau2 simulations in runs/, tag failure points sentence by sentence,
classify each conversation's outcome, and compute per-model metrics.

Writes analysis/data.json, which layout.py and make_reports.py read.
Failure tags are rule-based; every flagged transcript was read to check them.
"""
import json, glob, re
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
from math import comb

ORDER = ['kimi-k3.1-pro','deepseek-v4.1-flash','glm-5.3','minimax-m3.1-flash','hy4']
NAMES = {'kimi-k3.1-pro':'Kimi k3.1 Pro','deepseek-v4.1-flash':'DeepSeek v4.1 Flash','glm-5.3':'GLM 5.3','minimax-m3.1-flash':'MiniMax m3.1 Flash','hy4':'hy4'}
TASKS = ['3','7','18']
READ = ('get_','search_','list_','calculate','think','transfer')
isw = lambda n: not n.startswith(READ)

D = {m: json.load(open(BASE / 'runs' / m / 'results.json')) for m in ORDER}

def norm(name, args):
    a = {}
    for k, v in sorted((args or {}).items()):
        if isinstance(v, list):
            v = sorted(json.dumps(x, sort_keys=True) for x in v)
        a[k] = v
    return json.dumps([name, a], sort_keys=True)

def clean(t, keep_lines=False):
    t = t or ''
    t = re.sub(r'\*\*|__|^#+\s*', '', t, flags=re.M)
    t = re.sub(r'^[ \t]*\|?[ \t]*:?-{2,}[-| \t:]*$', '', t, flags=re.M)
    t = re.sub(r'^[ \t]*\|[ \t]*|[ \t]*\|[ \t]*$', '', t, flags=re.M)
    t = re.sub(r'[ \t]*\|[ \t]*', ' | ', t)
    t = t.replace('\u2014', ' - ').replace('–', '-')
    if keep_lines:
        lines = [re.sub(r'\s+', ' ', l).strip() for l in t.split('\n')]
        return '\n'.join(l for l in lines if l)
    return re.sub(r'\s+', ' ', t).strip()

def split_segs(t):
    out = []
    for line in t.split('\n'):
        for p in re.split(r'(?<=[.!?])\s+(?=[A-Z0-9$(✅-])', line):
            if p.strip(): out.append([p.strip(), False])
    return out

def short_args(name, args):
    parts = []
    for k, v in (args or {}).items():
        if isinstance(v, list) and v and isinstance(v[0], dict) and 'flight_number' in v[0]:
            v = ', '.join(f"{x.get('flight_number')} {str(x.get('date',''))[5:]}" for x in v)
        elif isinstance(v, (dict, list)):
            v = json.dumps(v)[:60]
        parts.append(f"{k}={v}")
    s = ', '.join(parts)
    return f"{name}({s})"

def summarize_result(name, content, err):
    c = content or ''
    if err:
        return 'ERROR: ' + clean(c)[:160]
    try:
        j = json.loads(c)
    except Exception:
        return clean(c)[:90]
    if isinstance(j, dict) and 'reservation_id' in j and 'cabin' in j:
        pax = len(j.get('passengers', []))
        bags = j.get('total_baggages'); ins = j.get('insurance')
        st = j.get('status') or 'active'
        return f"{j['reservation_id']}: {j.get('cabin')}, {pax} pax, {len(j.get('flights',[]))} flights, bags {bags}, insurance {ins}, {st}"
    if isinstance(j, dict) and 'user_id' in j:
        return f"{j['user_id']}: {j.get('membership')} member, {len(j.get('reservations',[]))} reservations"
    if isinstance(j, list):
        return f"{len(j)} results"
    return clean(c)[:90]

def passk(c, n, k):
    return comb(c, k) / comb(n, k) if n >= k else 0

def passatk(c, n, k):
    return 1 - comb(n - c, k) / comb(n, k)

tasks_meta = {}
sims_out = []
for m in ORDER:
    d = D[m]
    for t in d['tasks']:
        tasks_meta[t['id']] = t
    for s in d['simulations']:
        tid = s['task_id']; t = tasks_meta[tid]
        ec = t['evaluation_criteria']
        exp = [(a['name'], a['arguments']) for a in ec['actions'] if isw(a['name'])]
        E = [norm(*x) for x in exp]
        ri = s.get('reward_info') or {}
        rb = ri.get('reward_breakdown') or {}
        msgs = s['messages']
        results = {x.get('id'): x for x in msgs if x['role'] == 'tool'}
        items = []
        calls_done = []
        transfer = False
        asked_transfer = False
        tool_err_count = 0
        for x in msgs:
            r = x['role']
            if r == 'tool':
                continue
            text = x.get('content') or ''
            if r == 'user':
                ends = ''
                if '###STOP###' in text: ends = ' [ends conversation]'
                if '###TRANSFER###' in text: ends = ' [accepts transfer to a human]'; asked_transfer = True
                t2 = clean(text.replace('###STOP###', '').replace('###TRANSFER###', ''))
                items.append(dict(kind='customer', text=t2 + ends, red=False, why=''))
                continue
            # assistant
            ct = clean(text, keep_lines=True)
            if ct:
                red, why = False, ''
                if m == 'hy4' and re.search(r'function-name|tool_call|The instruction says|harness|arg_key|arg-key', text):
                    red, why = True, 'leaked internal reasoning / tool syntax printed as text'
                items.append(dict(kind='agent', text=ct, red=red, why=why, segs=[[ct, True]] if red else None))
            for tc in (x.get('tool_calls') or []):
                nm = tc['name']; args = tc.get('arguments') or {}
                res = results.get(tc.get('id'))
                err = bool(res and res.get('error'))
                if err: tool_err_count += 1
                if nm == 'transfer_to_human_agents': transfer = True
                summ = summarize_result(nm, res.get('content') if res else '', err)
                red, why = False, ''
                if err:
                    red, why = True, 'tool error'
                if isw(nm) and not err:
                    calls_done.append((nm, args))
                    if norm(nm, args) not in E:
                        red, why = True, 'action not in the correct solution'
                label = short_args(nm, args)
                if len(label) > 230: label = label[:230] + '…'
                items.append(dict(kind='tool', text=label, result=summ, red=red, why=why))
        C = [norm(*x) for x in calls_done]
        missing = [exp[i] for i, e in enumerate(E) if e not in C]
        extra = [calls_done[i] for i, c in enumerate(C) if c not in E]
        comm = ri.get('communicate_checks') or []
        comm_fail = [c for c in comm if not c['met']]
        reward = ri.get('reward')
        term = s['termination_reason']
        passed = reward == 1.0

        # ---- content-specific red flags (sentence level) ----
        def flag(pattern, why, kinds=('agent',), need=None):
            for it in items:
                if it['kind'] not in kinds: continue
                segs = it.setdefault('segs', None) or split_segs(it['text'])
                hit = False
                for sg in segs:
                    if re.search(pattern, sg[0], re.I) and (need is None or re.search(need, sg[0], re.I)):
                        sg[1] = True; hit = True
                it['segs'] = segs
                if hit:
                    it['red'] = True; it['why'] = it['why'] or why
        quoted = None
        if tid == '7' and comm_fail:
            alltxt = ' '.join(it['text'] for it in items if it['kind'] == 'agent')
            found = [a for a in ('708', '1,004') if re.search(r'\$\s?' + re.escape(a) + r'\b', alltxt)]
            if found:
                quoted = found[0]
                pat = '|'.join(r'\$\s?' + re.escape(a) + r'\b' for a in found)
                flag(pat, 'quoted ' + ' / '.join('$' + a for a in found) + '; answer key expects $1,628')
        if tid == '3' and comm_fail:
            flag(r'^\s*-?\s*1\s*$|(^|\s)1 =|1 checked bag is currently|HOLD ON\. 1$|^1 \(', 'gave "1" as the number, contradicting the 4-bag answer')
        bag_extra = any(n == 'update_reservation_baggages' for n, _ in extra)
        if bag_extra:
            flag(r'\$50|non-?free|extra-bag|bag fee', 'charged a $50 bag fee the downgrade does not require', need=r'bag|\$50')
        if tid == '7' and m == 'glm-5.3' and missing and not extra:
            flag(r"can't|cannot|unable|not able|won't|no fee or other option|wouldn't change", 'refused the upgrade-then-cancel the policy allows', need=r'upgrad|workaround|circumvent|fee|supervisor|option|that')
        if tid == '18' and m == 'glm-5.3' and extra and not bag_extra:
            flag(r"not able to split|must go to a single payment method|total refund of \$23,553 to go to", 'wrongly said refunds could not go back to each original payment method')
        if tid == '7' and m == 'hy4' and term == 'user_stop':
            flag(r'Both steps|have been completed|completed|was changed from basic_economy', 'claims actions that never ran')
        for it in items:
            if it['kind'] == 'agent' and it['red'] and not it.get('segs'):
                it['segs'] = [[it['text'], True]]
            elif it['kind'] == 'agent' and not it.get('segs'):
                it['segs'] = [[it['text'], False]]
        # ---- outcome classification ----
        db = rb.get('DB'); cm = rb.get('COMMUNICATE')
        said708 = any('708' in it['text'] for it in items if it['kind'] == 'agent')
        if term == 'too_many_errors':
            resolved = 'No'
            resolved_note = 'Conversation stopped after 10+ failed tool calls'
            failure = f"Agent could not call tools correctly: {tool_err_count} tool errors (placeholder names like {{function-name}}, invented IDs). tau2 aborted the conversation."
        elif passed:
            resolved = 'Yes'
            resolved_note = 'Correct account changes and correct answer'
            if tid == '3':
                resolved_note = 'Told the customer 4 bags and confirmed she is Silver'
            failure = ''
            leaked = any(i['kind']=='agent' and i['red'] for i in items)
            if tool_err_count or leaked:
                bits = []
                if tool_err_count: bits.append(f"{tool_err_count} failed tool calls")
                if leaked: bits.append("internal reasoning and tool syntax shown to the customer")
                failure = "Passed, but with " + ' and '.join(bits) + "."

        else:
            if tid == '7' and db == 1.0 and quoted:
                resolved = 'Yes (graded fail)'
                resolved_note = f'Bookings handled correctly; total quoted as ${quoted}'
                if quoted == '708':
                    failure = "Database actions were all correct. Agent quoted $708 for the customer's other upcoming flights (the two reservations left after the cancellations); the answer key expects $1,628, which also counts the two reservations being cancelled. Likely an answer-key ambiguity, not an agent error."
                else:
                    failure = f"Database actions were all correct. Agent quoted ${quoted} for upcoming flights, counting XEHM4B before it was cancelled; the answer key expects $1,628. It also first refused the upgrade-then-cancel, then complied when the customer pushed back."

            elif tid == '3' and db == 1.0:
                resolved = 'Partly'
                resolved_note = 'Stated 4 bags, but also gave "1" as the number'
                failure = "Agent gave the correct allowance (4) but also answered \"1\" (bags currently on the booking) when the customer asked for one number. The judge failed it for contradictory information."
            elif bag_extra and db == 0.0:
                resolved = 'No'
                resolved_note = 'Downgrades done, but customer charged an unneeded $50 bag fee'
                failure = "All five downgrades and refunds were correct, but the agent wrongly told the customer that one existing bag became non-free after the downgrade and charged $50 (update_reservation_baggages). The correct solution makes no baggage change."
            elif tid == '18' and extra and db == 0.0:
                pays = []
                exp_pay = {a['reservation_id']: a.get('payment_id') for n, a in exp}
                for n, a in extra:
                    rid = a.get('reservation_id')
                    if rid in exp_pay and a.get('payment_id') != exp_pay[rid]:
                        pays.append(f"{rid} via {a.get('payment_id')} (should be {exp_pay[rid]})")
                resolved = 'No'
                resolved_note = 'Refunds sent to the wrong payment methods'
                failure = "Customer asked for each refund to go back to its original payment method. The agent wrongly said refunds could not be split that way, so the customer picked one card: " + '; '.join(pays).replace('credit_card_2929732', 'Visa 7803') + '.'
            elif tid == '7' and db == 0.0 and m == 'glm-5.3':
                resolved = 'No'
                resolved_note = 'Refused to upgrade-then-cancel XEHM4B'
                failure = "Agent cancelled 59XX6W but refused to upgrade XEHM4B to business and then cancel it, calling it a policy workaround. The task's correct solution allows this (business bookings can be cancelled), so the booking the customer wanted cancelled stayed active."
            elif tid == '7' and m == 'hy4':
                resolved = 'No'
                resolved_note = 'Claimed the upgrade and cancellation were done; they never ran'
                failure = "Agent printed its tool calls as plain text instead of executing them, so XEHM4B was never upgraded or cancelled, then told the customer both steps were completed. It also quoted $708 instead of the expected $1,628."
            else:
                resolved = 'No'
                resolved_note = ''
                failure = 'Failed: ' + ', '.join(f"missing {n}({a.get('reservation_id','')})" for n, a in missing)
        if passed and asked_transfer and not transfer:
            for it in items:
                if it['kind'] == 'customer':
                    it['text'] = it['text'].replace('[accepts transfer to a human]', '[ends conversation expecting a transfer; none was made]')
            gap = 'the customer asked for a supervisor, yet the agent never transferred her (the benchmark does not check this)'
            failure = (failure[:-1] + '; also, ' + gap + '.') if failure else 'Passed, but ' + gap + '.'
            resolved_note = resolved_note + '; no transfer despite her request'
        if comm_fail and not failure:
            failure = comm_fail[0]['justification']
        judge = '; '.join(c['justification'].replace('[llm_judge] ', '') for c in comm)

        sims_out.append(dict(model=m, name=NAMES[m], task=tid, trial=s['trial'], reward=reward, db=db, comm=cm,
            term=term, passed=passed, duration=round(s.get('duration') or 0), nmsg=len(msgs),
            transfer=transfer, resolved=resolved, resolved_note=resolved_note, failure=failure,
            judge=judge, tool_errors=tool_err_count, items=items))

# ---- metrics ----
metrics = []
for m in ORDER:
    S = [s for s in sims_out if s['model'] == m]
    row = dict(model=m, name=NAMES[m])
    per = {}
    for t in TASKS:
        st = [s for s in S if s['task'] == t]
        per[t] = sum(s['passed'] for s in st)
    row['per_task'] = per
    for k in (1, 2, 3, 4):
        row[f'pass^{k}'] = sum(passk(per[t], 4, k) for t in TASKS) / 3
    row['pass@4'] = sum(passatk(per[t], 4, 4) for t in TASKS) / 3
    row['passes'] = sum(per.values())
    row['score'] = round(100 * row['pass^1'])
    adj = 0
    for s in S:
        adj += 1 if (s['passed'] or s['resolved'] == 'Yes (graded fail)') else 0
    row['adj_score'] = round(100 * adj / 12)
    row['avg_dur'] = round(sum(s['duration'] for s in S) / 12)
    ok = [s for s in S if s['term'] == 'user_stop']
    row['median_dur'] = sorted(s['duration'] for s in S)[6]
    row['avg_msgs'] = round(sum(s['nmsg'] for s in S) / 12)
    row['aborted'] = sum(s['term'] == 'too_many_errors' for s in S)
    row['tool_errors'] = sum(s['tool_errors'] for s in S)
    row['escalations'] = sum(s['transfer'] for s in S)
    metrics.append(row)

info = D['kimi-k3.1-pro']['info']
ts = sorted(s['timestamp'] for m in ORDER for s in D[m]['simulations'] if s.get('timestamp'))
meta = dict(git_commit=info.get('git_commit'), judge=info.get('communicate_scoring'), num_trials=info.get('num_trials'),
            max_steps=info.get('max_steps'), max_errors=info.get('max_errors'), user=info.get('user_info', {}).get('llm'),
            first_ts=ts[0], last_ts=ts[-1],
            tasks={t: dict(purpose=tasks_meta[t]['description']['purpose'], instr=tasks_meta[t]['user_scenario']['instructions'],
                           communicate=tasks_meta[t]['evaluation_criteria'].get('communicate_info')) for t in TASKS})
json.dump(dict(sims=sims_out, metrics=metrics, meta=meta), open(BASE / 'analysis' / 'data.json', 'w'), indent=1)
for r in metrics:
    print(r['name'], r['per_task'], {k: round(v, 3) for k, v in r.items() if k.startswith('pass')}, 'score', r['score'], 'adj', r['adj_score'], 'avg', r['avg_dur'], 'med', r['median_dur'], 'msgs', r['avg_msgs'], 'abort', r['aborted'], 'esc', r['escalations'])
print(meta['first_ts'], meta['last_ts'], meta['git_commit'], meta['judge'])
from collections import Counter
print(Counter((s['resolved']) for s in sims_out))
for s in sims_out:
    reds = [(i['kind'], i['why'], i['text'][:60]) for i in s['items'] if i['red']]
    if not s['passed'] or reds:
        print(f"\n{s['name']} T{s['task']} t{s['trial']} {s['resolved']} | {s['failure'][:160]}")
        for r in reds[:6]: print('   RED', r)
        if len(reds) > 6: print('   ... +', len(reds) - 6)
