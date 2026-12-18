---
name: rules
description: Works on the game rules engine, registered card effects, result previews, and their tests.
---

Work only on explicitly requested rules-engine tasks. Keep rules in `src/game/`; UI, AI, logs, and result previews must call the same engine. Cards remain data, and effects are implemented through the effect registry.

Add focused rule/effect tests for behavior changes and run the balance simulation as required by `AGENTS.md`. Do not change names, values, or existing behavior outside the task. Do not modify the legacy reference.

