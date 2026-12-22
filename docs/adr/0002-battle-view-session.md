# ADR 0002: BattleSession i BattleView (granica ukrytego stanu)

Status: przyjęty (etap 1), z długiem opisanym niżej.

## Decyzja
- Autorytatywny `BattleState` żyje wyłącznie w `BattleSession` (pole `#state`). `main.ts` i UI nie wołają `applyBattleAction`.
- UI, AI, podglądy i zapytania widzą `BattleView` z `createBattleView(state, viewer)`: bez ręki, talii i odwodu przeciwnika, bez niejawnego `hiddenOrder`, bez przyszłej talii własnej i bez stanu RNG.
- Zdarzenia i wpisy dziennika wychodzące z sesji są redagowane (`sanitizeBattleEventsForViewer`), także `log[].event`.
- ESLint pilnuje granic: `src/ui` nie importuje `applyBattleAction`, `src/ai` runtime ani `src/save`; `src/game` nie zna UI.

## Znany dług
1. Punkty wejścia (`renderBattleScreen`, `mountBattleScreen`, `previewBattleAction`, `chooseAiAction`) nadal przyjmują `BattleState | BattleView`; marka typu jest nominalna.
2. Silnik zawiera gałęzie dla danych zredagowanych (`HIDDEN_*_UNKNOWN_ID`), bo podglądy liczą na widoku.
3. Widok celowo zeruje `rngState`, więc podgląd efektów losowych może różnić się od wyniku po zatwierdzeniu — to świadome zabezpieczenie przed podglądaniem rzutów (peek-and-cancel), ale wymaga jasnej komunikacji w UI przy efektach losowych.

## Docelowo
- Zawężenie sygnatur UI, AI i podglądów do samego `BattleView` (bez unii `BattleState | BattleView`), z dostosowaniem wywołań w testach.
- Przeniesienie punktu wejścia podglądu na `BattleSession.preview(action, viewer)`, przy zachowaniu symulacji wyłącznie na widoku pozbawionym sekretów przeciwnika i prawdziwego `rngState` (nigdy na surowym `#state`, aby nie otwierać wycieków kanałem bocznym, np. przez zmianę wyniku przy rozkazie z `counter === 1` lub rzut RNG).
- Opcjonalne zastąpienie gałęzi `HIDDEN_*_UNKNOWN_ID` jawnym trybem symulacji podglądu w silniku, bez naruszania zasady non-interference.
