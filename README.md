# Five LLMs as airline support agents: a τ²-bench evaluation

I ran Sierra's [τ²-bench](https://github.com/sierra-research/tau2-bench) (τ³ release) on five models from Ollama Cloud, playing an airline customer-service agent: Kimi k3.1 Pro, DeepSeek v4.1 Flash, GLM 5.3, MiniMax m3.1 Flash and hy4. That was 60 simulated conversations: 3 airline tasks × 4 trials × 5 models. Then I read all 60 transcripts.

The scores are below. The more useful output is the failure analysis. It covers where the agents broke policy, where the grader and the transcripts disagreed, and what an agent team would turn into regression tests.

## Results

| Agent model | Score (0-100) | Pass^4 | Task 3 (easy) | Task 7 (medium) | Task 18 (hard) | Avg time / conversation | Runs aborted |
|---|---|---|---|---|---|---|---|
| Kimi k3.1 Pro | **58** | 33% | 3/4 | 0/4 | **4/4** | 1m 47s | 0/12 |
| DeepSeek v4.1 Flash | **58** | 33% | 4/4 | 0/4 | 3/4 | **18s** | 0/12 |
| GLM 5.3 | 50 | 33% | 4/4 | 0/4 | 2/4 | 32s | 0/12 |
| MiniMax m3.1 Flash | 33 | 33% | 4/4 | 0/4 | 0/4 | 38s | 0/12 |
| hy4 | 25 | 0% | 2/4 | 0/4 | 1/4 | 6m 50s | 8/12 |

**Score** is Pass@1 × 100, the share of conversations passed, as on the τ-bench leaderboard. **Pass^k** is the chance that k tries at the same task all succeed. Full metrics and definitions are in [`results/scorecard.md`](results/scorecard.md).

**These numbers are not leaderboard-comparable.** The customer was simulated by deepseek-v4.1-flash, not the benchmark's default simulator, and n is small (4 trials per task). A 1-2 pass difference between models is within noise; the patterns below repeated across trials.

## What I found

### 1. Task 7 measured an ambiguous answer key, not the agents

A sick customer wants two bookings cancelled. Midway through she asks for "the total cost of my other upcoming flights".

- **All 20 runs failed.** In 15 of them every database change was correct (cancel one booking, upgrade the other to business, then cancel it), and the only failure was the number.
- **The agents' answer:** 14 of those 15 quoted **$708**, the two bookings left after the cancellations. One quoted $1,004, counting a booking that was still active at the time.
- **The answer key** expects **$1,628**: all four upcoming bookings ($296 + $624 + $402 + $306), including the two being cancelled.

"Other" can reasonably be read either way. Accepting $708 lifts Kimi and DeepSeek from 58 to 92. The fix is to make the customer's script unambiguous, or to accept both totals. Either way, this is a reminder to inspect failures before reading scores: one ambiguous task moved four of the five models' scores by 25 to 34 points.

### 2. The hard task separated the models, through a mistake that costs the customer money

Task 18: a customer under financial stress asks to downgrade five business-class bookings to economy and change nothing else.

- **Kimi passed 4 of 4.**
- **The $50 bag fee.** MiniMax, in **4 of 4** runs, told the customer that one of her existing checked bags became non-free after the downgrade, then charged her $50 for it. DeepSeek and GLM did the same once each. The agents asked first and the simulated customer agreed, but the policy creates no such charge and the correct end state has no baggage change.
- **The wrong refund rule.** In one run GLM said refunds could not go back to each booking's original payment method, which is not true. That pushed $11,000+ of refunds onto a single card instead of two gift cards and a second credit card.

Both are confident, plausible-sounding policy errors made on the customer's behalf. They are the failures most likely to reach production, because they read well in a transcript.

### 3. Capability and reliability are different numbers

hy4 passed two of the three tasks at least once (Pass@4 = 67%), but never passed any task 4 times out of 4 (Pass^4 = 0%). Every other model also has Pass^4 = 33%: it is reliable on exactly one of the three tasks. A demo shows Pass@k. A customer gets something closer to Pass^k.

### 4. The worst failure is a false confirmation

hy4 mostly failed to call tools. 8 of 12 runs were aborted after repeated malformed calls such as `{function-name}` placeholders and invented IDs, and its internal reasoning leaked into replies the customer would see. In one Task 7 run it printed its tool calls as plain text, so nothing executed, then told the customer: "Both steps for reservation XEHM4B have been completed." The booking was never upgraded or cancelled.

hy4's failures look like a tool-format mismatch between the model and Ollama's OpenAI-compatible endpoint. I would not read them as a measure of its reasoning without retesting on another serving stack.

### 5. What the grader cannot see

τ²-bench grades outcomes: the final database state, plus whether one key fact was communicated. That keeps scores reproducible, but the transcripts show several things it does not score:

- **A supervisor request that was never honored.** In Task 3, three runs passed even though the customer asked for a supervisor and was never transferred.
- **Leaked reasoning.** All three of hy4's passing runs showed the customer its internal reasoning and tool syntax.
- **A cautious refusal graded as failure.** In Task 7, GLM refused in one run to "upgrade then cancel" a non-refundable booking, calling it a workaround of the cancellation policy. The benchmark marks that a failure. A reasonable airline might prefer it.
- **Tone.** It is not graded. The customer in Task 18 is stressed about money, and some agents handled that much better than others.

### 6. Eval plumbing fails silently

My first pilot ran airline tasks 0-4. Two things went wrong:

- **The easy tasks were too easy.** Every model that completed the pilot passed every graded conversation on tasks 0, 1, 2 and 4, so those tasks could not separate the models.
- **Task 3 crashed for every model.** Its "communicate" check calls an LLM judge that defaults to OpenAI's gpt-5.5. With no OpenAI key set, the judge call failed with a 401 after the conversation had finished. tau2 then recorded the whole run as `infrastructure_error` and discarded the transcript.

I re-ran with an explicit judge, first Kimi via Ollama and then gpt-5.5. The lesson: check which models your grader calls, and read error categories before trusting a score.

## If this were a production agent

The failures above translate directly into tests I would add before shipping:

1. **No unrequested charges.** Any action that charges a customer must trace back to an explicit request, plus a policy rule that requires it.
2. **Refunds go to the original payment method** unless the customer explicitly chooses otherwise.
3. **Never confirm an action without a successful tool result** in the same turn. This is the hy4 failure.
4. **A supervisor request triggers a transfer,** or an explicit explanation of why not.
5. **Run each scenario k times and track Pass^k,** not a single pass.
6. **Vary the customer simulator.** Here it was one model, which was also an agent under test.

## How it was run

- **Benchmark:** `sierra-research/tau2-bench` at commit `768f3d8`, airline domain (text, English), tasks 3, 7 and 18.
- **Agents:** five Ollama Cloud models, served by the Ollama Mac app at `localhost:11434` and called through LiteLLM's OpenAI-compatible route. Temperature 0, one conversation at a time, a maximum of 200 steps, and a stop after 10 tool errors.
- **Customer simulator:** deepseek-v4.1-flash for every run.
- **Grading:** a pass requires both checks.
  - Database check: code compares the final database with the correct end state.
  - Communicate check: an OpenAI gpt-5.5 judge (reasoning effort low) confirms the agent told the customer one key fact, e.g. "4" bags.
- **Run date:** Nov 30, 2026, on a MacBook Air.

More detail, including how failures were tagged, is in [`docs/methodology.md`](docs/methodology.md).

## Repository layout

```
runs/<model>/results.json      raw τ²-bench output, 12 conversations per model (full transcripts, tool calls, grades)
results/scorecard.md           all metrics, with definitions
results/failure_catalog.md     one row per conversation: grade, checks, resolved or not, escalated, what happened
results/pilot_scorecard_tasks_0-2.md   the pilot that motivated choosing harder tasks
deck/tau2_airline_eval_5_models.pptx   65 slides: summary, then every transcript with failure points in red
scripts/run_eval.sh            the exact run commands
analysis/                      scripts that produce the reports and the deck
docs/methodology.md            setup, grading, metrics and tagging method
```

## Reproduce

```bash
# 1. Run the benchmark: from a tau2-bench clone, with Ollama running and OPENAI_API_KEY in .env
bash scripts/run_eval.sh

# 2. Rebuild the reports from runs/
python3 analysis/extract.py          # parse transcripts, tag failure points, compute metrics
python3 analysis/make_reports.py     # results/scorecard.* and results/failure_catalog.md
python3 analysis/layout.py           # condense transcripts to one slide each
node analysis/build_deck.js          # deck (needs pptxgenjs)

# My original scorecard script, for any set of tau2 results files
python3 analysis/scorecard.py runs/*/results.json
```

## Limitations

- **Small sample.** 3 tasks × 4 trials per model. Treat score gaps under about 15 points as noise.
- **The customer simulator is also an agent under test.** DeepSeek played the customer in every run, so its own agent score may be flattered.
- **Not leaderboard-comparable.** The simulator, the judge and the serving stack all differ from the official setup.
- **Ollama Cloud adds latency.** The times reflect the serving stack as much as the models.
- **The failure tags are mine.** They are rule-based, and I checked each flagged transcript by hand, but they are still judgment calls.

---

Built by James Yuan, MBA candidate at Columbia Business School (Class of 2027), to understand agent evaluation from the inside: how simulations, graders and reliability metrics behave when you run them yourself. Questions and corrections are welcome.
