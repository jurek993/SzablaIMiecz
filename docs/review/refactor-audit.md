# Audyt refaktoru 3b–12

Audyt obejmuje modularny silnik bitwy, efekty kart, podgląd i log, AI, UI, kampanię, zapis oraz ścieżkę wdrożenia. W audycie nie znaleziono problemów krytycznych. Zarejestrowano trzy problemy wysokiego priorytetu:

## Wysoki

1. **Migracja zapisu kampanii może nadpisać postęp historyczny.**  
   W [campaign-save.ts](../../src/save/campaign-save.ts) migracja V1/V2 bezwarunkowo podstawiała odblokowania startowe oraz czyściła podmiany talii i oczekującą nagrodę. Parsowanie dopuszczało te pola w payloadzie starszej wersji, więc mogły zostać utracone przy wznowieniu.

2. **Anulowanie szturmu mogło pozostawić zużyty rozkaz ruchu w zapisie.**  
   W [main.ts](../../src/main.ts) wejście do Narady zapisywało stan po rozpoczęciu ataku. Powrót przez oba przyciski „Cofnij” odtwarzał stan bazowy tylko w pamięci, bez zapisu; po odświeżeniu armia miała już `movedThisTurn: true`.

3. **Nie było konfiguracji wdrożenia GitHub Pages ani ścieżki bazowej repozytorium.**  
   [vite.config.ts](../../vite.config.ts) używał domyślnego `/`, a w repozytorium był tylko workflow CI bez buildu produkcyjnego i testów przeglądarkowych. Oczekiwany adres repozytorium `https://jurek993.github.io/SzablaIMiecz/` zwracał 404 podczas audytu.

Nie zgłoszono innych problemów wysokiego priorytetu.
