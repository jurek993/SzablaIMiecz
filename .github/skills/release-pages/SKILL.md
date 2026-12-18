---
name: release-pages
description: Builds the project and verifies a separately authorized GitHub Pages deployment.
---

# Release to GitHub Pages

1. Confirm that deployment is explicitly in scope; this repository intentionally has no deploy workflow by default.
2. Check the configured Vite base path, repository Pages settings, and expected public URL.
3. Run typecheck, lint, unit tests, and `npm run build`.
4. Deploy only through an explicitly approved workflow; do not add or trigger deployment as part of routine CI.
5. Verify the deployed URL, page load, static assets, and browser console after deployment.
6. Report the build and deployment commit, URL, and verification outcome.

