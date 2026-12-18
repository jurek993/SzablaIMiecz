# ADR 0001: Granice projektu i modułów

- Status: zaakceptowana
- Kontekst: przygotowanie repozytorium do stopniowego wydzielania gry z monolitu HTML

## Decyzja

Oryginalny HTML pozostaje w `legacy/` jako niemodyfikowany punkt odniesienia. Nowa implementacja jest podzielona na `src/game/`, `src/content/`, `src/ai/`, `src/ui/`, `src/audio/` i `src/save/`; testy, zasoby oraz dokumentacja mają osobne katalogi. Reguły należą wyłącznie do silnika, a karty są danymi.

## Konsekwencje

Wydzielanie odbywa się moduł po module, z testami i bez zmiany zachowania. Nie wdrażamy ani nie publikujemy gry w ramach tej decyzji.

