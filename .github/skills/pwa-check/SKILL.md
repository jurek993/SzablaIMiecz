---
name: pwa-check
description: Checks manifest, service-worker, offline, and update behavior for a PWA.
---

# Check PWA behavior

1. Inspect the web app manifest, icons, service-worker registration, and cache/version strategy.
2. Verify installability and that app metadata and asset paths work at the deployed base path.
3. Test first load, offline reload, cached navigation/assets, and recovery after connectivity returns.
4. Verify an update replaces stale cached assets and that users are not left on a mixed application version.
5. Record browser/device, network conditions, steps, and results; report gaps without silently changing caching policy.

Do not add a manifest, service worker, or offline behavior unless the task requests it.

