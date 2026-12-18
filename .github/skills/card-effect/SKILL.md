---
name: card-effect
description: Adds or changes one card effect as validated data, a registered handler, and focused tests.
---

# Add or change a card effect

1. Confirm the task explicitly authorizes the card/effect change; preserve all existing names and values not in scope.
2. Define or update the card as data in `src/content/` and validate it with the existing Zod schema.
3. Implement the effect in the game engine and register its handler in the effect registry.
4. Keep UI, AI, logs, and result previews on the shared engine path; do not duplicate effect logic.
5. Add focused tests for the effect, its relevant edge cases, and invalid content.
6. Run unit tests, typecheck, and a seeded balance simulation; include the simulation setup and results.

Do not add a card, faction, or mechanic as an incidental part of another task.

