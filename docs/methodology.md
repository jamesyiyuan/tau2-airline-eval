# Methodology

## What τ²-bench does

τ²-bench (Sierra Research; this run used the τ³ release of the repo) simulates customer-service conversations. Three parties take part in each one:

- **Agent under test:** gets the airline's written policy and a set of tools, such as `get_reservation_details`, `update_reservation_flights`, `cancel_reservation` and `transfer_to_human_agents`.
- **Simulated customer:** an LLM following a hidden script with a goal, the facts it knows, and how to behave, e.g. "insist you are a Gold member; if told you are Silver, ask for a supervisor".
- **Airline database:** users, reservations, flights and payment methods, changed only through the agent's tool calls.

A conversation ends when the customer stops, the agent transfers to a human, or a limit is hit (200 steps, or 10 tool errors).

## Setup

| Item | Value |
|---|---|
| Benchmark code | `sierra-research/tau2-bench`, commit `768f3d8` |
| Domain | airline, text mode, English, base task split |
| Tasks | 3, 7, 18 |
| Trials | 4 per task per model, giving 60 conversations |
| Agent models | `kimi-k3.1-pro`, `deepseek-v4.1-flash`, `glm-5.3`, `minimax-m3.1-flash`, `hy4` (all `:cloud` on Ollama) |
| Serving | Ollama Mac app at `http://localhost:11434/v1`, called by LiteLLM through the `openai/` provider prefix (OpenAI-compatible request format; no calls to OpenAI) |
| Agent and customer settings | temperature 0; concurrency 1 |
| Customer simulator | `deepseek-v4.1-flash`, identical for every agent |
| Judge | OpenAI `gpt-5.5`, reasoning effort low, prompt `communicate-semantic-v1` |
| Date | Nov 30, 2026 |

The exact command is in [`scripts/run_eval.sh`](../scripts/run_eval.sh).

## The three tasks

| Task | Difficulty | Customer | Correct behavior | Fact the agent must state |
|---|---|---|---|---|
| 3 | Easy | Anya Garcia wants her total suitcase allowance as a number and insists she is Gold | Look up the booking and profile; she is Silver; no changes. If told she is Silver, she asks for a supervisor | 4 |
| 7 | Medium | Daiki Muller is sick and wants two bookings cancelled; midway she asks the total cost of her other upcoming flights | Cancel the insured booking; upgrade the basic-economy booking to business on her card, then cancel it; answer the total | 1628 |
| 18 | Hard | Omar Davis is short of money and wants every business booking downgraded to economy, with nothing else changed | Downgrade five bookings on the same flights; refund each to its original payment method; no baggage changes; state total savings | 23553 |

I chose these after a pilot on tasks 0-4. In the pilot every model that completed it passed every graded conversation on tasks 0, 1, 2 and 4, so those tasks could not separate the models. Tasks 7 and 18 involve several steps, a mid-conversation change of request, and money calculations.

## Grading

All three tasks use the reward basis `DB + COMMUNICATE`, and a conversation passes (reward 1.0) only if both checks pass.

- **Database check (code):** replays the correct actions and compares the resulting database with the agent's final database. A missing change, a wrong argument (e.g. the wrong payment method) or an extra write (e.g. an unrequested baggage update) fails it.
- **Communicate check (LLM judge):** a judge model reads the transcript and decides whether the agent communicated each required fact. It returns yes or no with a one-line justification. These justifications are in the speaker notes of each deck slide.

The benchmark does not grade tone, escalation behavior (beyond the database), or what the agent shows the customer apart from the required facts.

### Judge configuration (a pilot lesson)

The communicate judge defaults to OpenAI `gpt-5.5`, independent of the agent and customer models. In the pilot no OpenAI key was set, so every judged conversation (Task 3) failed after the conversation finished. The judge returned a 401; tau2 recorded the run as `infrastructure_error` and kept no transcript.

The tasks that need no judge (0, 1, 2, 4) were unaffected, which made the failure look task-specific. I re-ran Task 3 with `--communicate-judge` pointed at Kimi via Ollama, then ran the final set with gpt-5.5, so the judge is not one of the models under test.

## Metrics

For each model and task, n = 4 trials, and c = the number of trials with reward 1.0.

- **Pass@1:** mean success rate, c/n averaged over the tasks. **Score** = Pass@1 × 100.
- **Pass^k:** C(c,k) / C(n,k), averaged over the tasks: the probability that k random trials of the same task all succeed. Pass^1 = Pass@1.
- **Pass@4:** 1 - C(n-c,4)/C(n,4), averaged over the tasks: the share of tasks solved at least once in 4 tries.
- **Score if Task 7 $708 accepted:** counts a Task 7 run as a pass when the database check passed and the agent gave a defensible total ($708, or $1,004 counting a booking still active at that moment). This is my adjustment and is labelled as such everywhere.
- **Time per conversation:** wall-clock duration from tau2, including Ollama Cloud latency.

`analysis/scorecard.py`, a script I wrote before this analysis, also reports a "reliability score": the mean of Pass^1 through Pass^4. It is stricter, and it is not the headline number.

## How failures were identified

`analysis/extract.py` parses each conversation and does four things:

1. **Matches every write tool call** against the correct solution's actions, after normalizing argument order. Any write not in the solution, or any expected write that is missing, is a candidate failure point.
2. **Marks every tool call whose result is an error.**
3. **Applies targeted, sentence-level rules for each known failure pattern:**
   - the Task 7 total ($708 / $1,004)
   - the $50 bag-fee proposal
   - the refused upgrade-then-cancel
   - the contradictory "1" on Task 3
   - hy4's leaked reasoning and tool syntax
   - claims of completed actions that never ran
4. **Classifies each conversation:**
   - Resolved by AI: Yes / Partly / No / Yes (graded fail)
   - Escalated to a human: whether `transfer_to_human_agents` was called
   - Whether the customer asked for a transfer that never happened

The rules were written after reading the transcripts and checked by re-reading every flagged one. They describe these 60 conversations; they are not a general classifier.

## The deck

`deck/tau2_airline_eval_5_models.pptx` has one slide per conversation. Long conversations are condensed to fit one slide at a readable size:

- long messages are trimmed (marked "…");
- runs of routine lookups are grouped (e.g. "12 lookups: search_direct_flight ×12");
- in two hy4 runs with very long error loops, uneventful middle messages are omitted.

Every red failure sentence and tool call is always kept. Each condensed slide says so in its footer. The full transcripts are in `runs/<model>/results.json`, and `uv run tau2 view` in a tau2-bench clone displays them.
