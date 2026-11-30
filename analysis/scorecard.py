#!/usr/bin/env python3
"""tau2-bench scorecard: pass^k per model plus a 0-100 reliability score.

Usage (from the tau2-bench folder):
  python3 scorecard.py data/simulations/compare-kimi-k3.1-pro/results.json \
                       data/simulations/compare-glm-5.3/results.json ...
Options:
  --common   score only tasks that have valid runs for EVERY model (fair comparison)
  --k N      highest k for pass^k (default: smallest trial count across models)

Definitions
  success   = reward == 1.0 (tau-bench convention)
  pass^k    = for each task with n valid trials and c successes, C(c,k)/C(n,k);
              averaged over tasks. pass^1 equals average success rate (pass@1).
  score     = mean(pass^1 ... pass^K) x 100. Rewards models that succeed
              consistently, not just once. 100 = never failed.
  Runs that ended in infrastructure_error are excluded and counted separately:
  they are grader/setup failures, not agent failures.
"""
import json, sys, statistics, csv, os
from math import comb
from collections import defaultdict

args = [a for a in sys.argv[1:]]
common = "--common" in args
K = None
if "--k" in args:
    K = int(args[args.index("--k") + 1])
paths = [a for i, a in enumerate(args) if a.endswith(".json")]
if not paths:
    sys.exit(__doc__)

models = defaultdict(lambda: {"runs": defaultdict(list), "errors": 0, "dur": [], "msgs": [], "tools": []})
for p in paths:
    d = json.load(open(p))
    name = d["info"]["agent_info"]["llm"].replace("openai/", "").replace(":cloud", "")
    for s in d["simulations"]:
        m = models[name]
        r = s.get("reward_info") or {}
        if s.get("termination_reason") == "infrastructure_error" or r.get("reward") is None:
            m["errors"] += 1
            continue
        m["runs"][str(s["task_id"])].append(1 if r["reward"] >= 1.0 - 1e-9 else 0)
        tid = str(s["task_id"])
        m["dur"].append((tid, s.get("duration") or 0))
        m["msgs"].append((tid, len(s.get("messages") or [])))
        m["tools"].append((tid, sum(len(x.get("tool_calls") or []) for x in s.get("messages") or [] if x.get("role") == "assistant")))

task_sets = [set(m["runs"]) for m in models.values()]
keep = set.intersection(*task_sets) if common else None
if K is None:
    K = min(len(v) for m in models.values() for t, v in m["runs"].items() if keep is None or t in keep)

rows = []
for name, m in models.items():
    tasks = {t: v for t, v in m["runs"].items() if keep is None or t in keep}
    sel = lambda xs: [v for t, v in xs if keep is None or t in keep]
    dur, msgs, tools = sel(m["dur"]), sel(m["msgs"]), sel(m["tools"])
    pk = []
    for k in range(1, K + 1):
        vals = [comb(sum(v), k) / comb(len(v), k) for v in tasks.values() if len(v) >= k]
        pk.append(sum(vals) / len(vals) if vals else float("nan"))
    rows.append({
        "model": name,
        "tasks": len(tasks),
        "valid_runs": sum(len(v) for v in tasks.values()),
        "errored_runs": m["errors"],
        **{f"pass^{k}": round(pk[k - 1] * 100, 1) for k in range(1, K + 1)},
        "score_0_100": round(sum(pk) / len(pk) * 100, 1),
        "median_sec": round(statistics.median(dur), 1) if dur else None,
        "avg_messages": round(statistics.mean(msgs), 1) if msgs else None,
        "avg_tool_calls": round(statistics.mean(tools), 1) if tools else None,
    })
rows.sort(key=lambda r: (-r["score_0_100"], r["median_sec"] or 0))

cols = list(rows[0].keys())
lines = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
lines += ["| " + " | ".join(str(r[c]) for c in cols) + " |" for r in rows]
scope = f"tasks {sorted(keep, key=lambda x: int(x) if x.isdigit() else x)}" if keep is not None else "all valid tasks per model"
out = f"# tau2-bench scorecard\n\nScope: {scope}. pass^k and score in %, k up to {K}.\n\n" + "\n".join(lines) + "\n"
print(out)
open("scorecard.md", "w").write(out)
with open("scorecard.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)
print("Saved scorecard.md and scorecard.csv")
