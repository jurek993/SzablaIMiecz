# Instructions for Muse

- Do not change card, commander, or faction names.
- Game rules live only in the game engine. The UI, AI, log, and result preview must use that same engine.
- Cards are data, not classes. Card effects are handled through the effect registry.
- All randomness must use a seeded RNG. Never use `Math.random` in game rules.
- Every rules change requires tests and a balance simulation.
- Do not add cards, factions, or mechanics without a separate task.
- Saves are versioned; any save-format change requires a migration.
- Keep tasks and pull requests small; work on one module at a time.
- Treat `legacy/game-reference.html` as an immutable, read-only reference. Do not refactor or replace it.

