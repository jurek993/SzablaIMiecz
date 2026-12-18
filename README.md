# Szablą i muszkietem

Przygotowany szkielet projektu TypeScript + Vite. Oryginalny monolit HTML znajduje się w `legacy/game-reference.html` jako niezmieniany punkt odniesienia; kod gry nie został jeszcze wydzielony.

## Wymagania

- Node.js 22 lub nowszy
- npm

## Polecenia

```sh
npm install
npm run dev
npm run build
npm test
npm run test:sim
npm run test:e2e
npm run lint
npm run typecheck
npm run preview
```

Testy przepływu używają Playwright. Przed pierwszym uruchomieniem w nowym środowisku zainstaluj przeglądarkę poleceniem `npx playwright install chromium`.

## Moduły

- `src/game/` — silnik zasad, stan, akcje, efekty i RNG z ziarnem
- `src/content/` — dane kart, frakcji, dowódców, terenów i kampanii
- `src/ai/` — przeciwnicy i symulacje
- `src/ui/` — ekrany, HUD, karty DOM/CSS i animacje
- `src/audio/` — dźwięk i muzyka
- `src/save/` — zapis, wersjonowanie i migracje
- `tests/` — testy jednostkowe, symulacje i przepływy
- `assets/` — grafiki i audio jako pliki
- `docs/` — dokumentacja zasad, słownik i ADR

Obowiązują zasady z [AGENTS.md](./AGENTS.md) oraz instrukcje Muse w `.github/muse-instructions.md`.

