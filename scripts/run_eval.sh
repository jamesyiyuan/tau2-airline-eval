#!/usr/bin/env bash
# Reproduce the 60-conversation run (3 airline tasks x 4 trials x 5 agent models).
#
# Run from inside a clone of https://github.com/sierra-research/tau2-bench (tested at commit 768f3d8),
# after `uv sync`. Requires:
#   - the Ollama desktop app running and signed in (serves cloud models at localhost:11434)
#   - OPENAI_API_KEY in tau2-bench/.env (the communicate-info judge defaults to OpenAI gpt-5.5)
#
# Agents and the customer simulator are called through LiteLLM's OpenAI-compatible route:
# the `openai/` prefix selects the request format, and api_base points it at the local Ollama server.
# Nothing is sent to OpenAI except the judge calls.
set -euo pipefail

OLLAMA='{"temperature":0,"api_base":"http://localhost:11434/v1","api_key":"ollama"}'
CUSTOMER="openai/deepseek-v4.1-flash:cloud"   # held constant so every agent faces the same customer

for MODEL in kimi-k3.1-pro deepseek-v4.1-flash minimax-m3.1-flash glm-5.3 hy4; do
  uv run tau2 run --domain airline \
    --agent-llm "openai/${MODEL}:cloud" --agent-llm-args "$OLLAMA" \
    --user-llm "$CUSTOMER" --user-llm-args "$OLLAMA" \
    --task-ids 3 7 18 --num-trials 4 --max-concurrency 1 \
    --save-to "task4-${MODEL}"
done
# Results land in data/simulations/task4-<model>/results.json; copy them to runs/<model>/ in this repo.
