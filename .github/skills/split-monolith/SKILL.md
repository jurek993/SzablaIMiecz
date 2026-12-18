---
name: split-monolith
description: Safely extract one module at a time from the legacy HTML game while preserving behavior.
---

# Safely split a monolith

1. Read the relevant section of `legacy/game-reference.html`; never edit that file.
2. Record the current observable behavior and identify the smallest cohesive module to extract.
3. Locate existing call sites and add characterization tests for the behavior being moved.
4. Define the new module boundary and data/API contract before moving logic.
5. Extract only that module, keeping the legacy implementation as the comparison reference.
6. Route callers through the new module without changing rules, names, values, or displayed text.
7. Run focused tests, the build, and any relevant flow tests; compare behavior with the reference.
8. Report extracted files, validation results, and any behavior that could not be verified.

Stop and ask for clarification if behavior is ambiguous. Do not combine unrelated extractions or redesign the game during a split.

