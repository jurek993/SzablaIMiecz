---
name: balance-sim
description: Runs reproducible AI-versus-AI simulations and writes a concise balance report.
---

# Run a balance simulation

1. Confirm the matchup, decks, engine version, sample size, and question the simulation should answer.
2. Use the same game engine as normal play and provide an explicit RNG seed.
3. Run AI-versus-AI games without changing game data or rules for the experiment.
4. Report wins, draws, win rates, and the agreed swing metric, with sample size and seed.
5. Note limitations and compare against a prior baseline only when the inputs are equivalent.

Never use `Math.random`. A simulation report is evidence, not authorization to change cards or rules.

