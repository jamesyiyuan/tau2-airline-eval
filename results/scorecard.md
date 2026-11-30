# Scorecard

5 agent models × 3 airline tasks (3, 7, 18) × 4 trials = 60 conversations. Customer simulator: deepseek-v4.1-flash. Judge: OpenAI gpt-5.5.

| Model | Score (0-100) | Score if Task 7 $708 accepted | Pass@1 | Pass^2 | Pass^4 | Pass@4 | Task 3 | Task 7 | Task 18 | Avg time / conv. | Aborted runs |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Kimi k3.1 Pro | **58** | 92 | 58% | 50% | 33% | 67% | 3/4 | 0/4 | 4/4 | 1m 47s | 0/12 |
| DeepSeek v4.1 Flash | **58** | 92 | 58% | 50% | 33% | 67% | 4/4 | 0/4 | 3/4 | 18s | 0/12 |
| GLM 5.3 | **50** | 75 | 50% | 39% | 33% | 67% | 4/4 | 0/4 | 2/4 | 32s | 0/12 |
| MiniMax m3.1 Flash | **33** | 67 | 33% | 33% | 33% | 33% | 4/4 | 0/4 | 0/4 | 38s | 0/12 |
| hy4 | **25** | 25 | 25% | 6% | 0% | 67% | 2/4 | 0/4 | 1/4 | 6m 50s | 8/12 |

**Definitions.** Success = reward 1.0 (database check and communicate check both pass). **Score** = Pass@1 × 100, the share of conversations passed, as reported on the τ-bench leaderboard. **Pass^k** = for each task with c successes in n = 4 trials, C(c,k)/C(n,k), averaged over the three tasks: the chance that k independent tries all succeed. **Pass@4** = share of tasks passed at least once in 4 tries. **Score if Task 7 $708 accepted** counts Task 7 runs where every database change was correct and the agent gave a defensible total (see the README).

`analysis/scorecard.py` computes a second, stricter "reliability score" (the mean of pass^1 to pass^4); it is not the headline number here.
