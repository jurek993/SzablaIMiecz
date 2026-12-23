# Project instructions

- Do not change card, commander, or faction names.
- Game rules live only in the game engine. The UI, AI, log, and result preview must use that same engine.
- Cards are data, not classes. Card effects are handled through the effect registry.
- All randomness must use a seeded RNG. Never use `Math.random` in game rules.
- Every rules change requires tests and a balance simulation.
- Do not add cards, factions, or mechanics without a separate task.
- Saves are versioned; any save-format change requires a migration.
- Keep tasks and pull requests small; work on one module at a time.
- Treat `legacy/game-reference.html` as an immutable, read-only reference. Do not refactor or replace it.
- UI styles are split into two stylesheets: `src/ui/styles.css` (base/desktop) and `src/ui/styles-mobile.css` (mobile overrides for `max-width: 699px`). Whenever you modify UI layout, components, or styles, always review and update both files as needed, and keep mobile-specific rules in `src/ui/styles-mobile.css` so desktop gameplay is unaffected.
- Before every commit, the full CI verification must pass with zero errors: `npm run typecheck && npm run lint && npm test && npm run build`, plus `npm run test:e2e` for UI or flow changes. Never ignore or skip failing lint/check errors (even pre-existing ones in other files).

## Project structure

- `src/game/`: rules engine, game state, actions, effects, and seeded RNG.
- `src/content/`: data definitions for cards, factions, commanders, terrain, and campaigns.
- `src/ai/`: opponents and simulations.
- `src/ui/`: screens, HUD, DOM/CSS cards, and animations.
- `src/audio/`: sound and music.
- `src/save/`: saves, format versioning, and migrations.
- `tests/`: unit, simulation, and flow tests.
- `assets/`: image and audio files; do not embed base64 assets in code.
- `docs/`: rules, glossary, and architecture decision records.

