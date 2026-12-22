import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
} from '../../src/game/battle';
import { battleEventsToLog } from '../../src/game/log';
import { scoreBattleRow, scoreBattleSide } from '../../src/game/scoring';
import { renderBattleScreen } from '../../src/ui/battle-screen';

describe('artillery controls', () => {
  it('shows charges, a disabled-aware shot button and the target preview', () => {
    const gun = CARD_DEFINITIONS.find((card) => card.id === 'hist_nt_dziala_szw');
    const enemy = CARD_DEFINITIONS.find((card) => card.row === 'close' && !card.hero && !card.special && !card.traitor);
    if (!gun || !enemy) throw new Error('Expected artillery and a unit target');
    const initial = createBattleState({ seed: 912, terrainId: 'plain', player: { factionId: 'poland', leaderId: 'pl_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const state = { ...initial, sides: { ...initial.sides, player: { ...initial.sides.player, powder: 1, board: { ...initial.sides.player.board, siege: [{ uid: 'gun', definitionId: gun.id, damage: 0, bonus: 0, charges: 2 }] } }, ai: { ...initial.sides.ai, board: { ...initial.sides.ai.board, close: [{ uid: 'target', definitionId: enemy.id, damage: 0, bonus: 0 }] } } } };
    const board = renderBattleScreen(state);
    expect(board).toContain('🎯 Celuj');
    expect(board).toContain('Ładunki 2');
    const targeting = renderBattleScreen(state, null, '', { row: 'siege', artillerySourceUid: 'gun' });
    expect(targeting).toContain('Wybierz cel');
    expect(targeting).toContain(`${enemy.name}`);
    expect(targeting).toContain('artillery-target-card');
    expect(targeting).toContain('Anuluj');
  });
});

describe('engine-backed battle screen', () => {
  it('renders the legacy board structure with scores from the engine', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'player-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
    });
    const played = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-unit',
      row: 'close',
    }).state;
    const html = renderBattleScreen(played);

    expect(html).toContain(
      '<section id="gameScreen" class="screen active board-theme-poland" data-board-theme="poland"',
    );
    expect(html).toContain('id="cards-player-close"');
    expect(html).toContain(unit.name);
    expect(html).toContain(`id="playerTotalScore" data-score="${scoreBattleSide(played, 'player')}">${scoreBattleSide(played, 'player')}</div>`);
    expect(html).toContain(`id="pts-player-close" data-score="${scoreBattleRow(played, 'player', 'close').total}">${scoreBattleRow(played, 'player', 'close').total}</span>`);
  });

  it('does not render inline event handlers', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(renderBattleScreen(state)).not.toMatch(/\bon(?:click|input|change)\s*=/i);
  });

  it('shows the legacy descriptions for all orders before selection', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const html = renderBattleScreen(state);

    expect(html).toContain(
      'Pierwsza nie-bohaterska jednostka zagrana do Walki Wręcz w tej rundzie otrzymuje +3 siły.',
    );
    expect(html).toContain(
      'Pierwsza jednostka zagrana do Dystansu albo Oblężenia w tej rundzie zadaje 2 obrażenia wybranej nie-bohaterskiej wrogiej jednostce',
    );
    expect(html).toContain(
      'Raz w tej rundzie (nie zużywa zagrania karty): przenieś własną przesuwalną nie-bohaterską jednostkę',
    );
  });

  it('shows match round results separately from the last round points', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const finalState = {
      ...state,
      phase: 'MATCH_END' as const,
      round: 2,
      roundResult: {
        round: 2,
        scores: { player: 18, ai: 12 },
        winner: 'player' as const,
      },
      sides: {
        ...state.sides,
        ai: { ...state.sides.ai, gems: 0 },
      },
    };
    const logEntries = battleEventsToLog(
      [
        {
          type: 'round-resolved',
          round: 1,
          scores: { player: 14, ai: 12 },
          winner: 'player',
          gems: { player: 2, ai: 1 },
          matchOver: false,
        },
        {
          type: 'round-resolved',
          round: 2,
          scores: { player: 18, ai: 12 },
          winner: 'player',
          gems: { player: 2, ai: 0 },
          matchOver: true,
        },
      ],
      finalState,
    );

    const html = renderBattleScreen(finalState, null, '', null, logEntries);

    expect(html).toContain('Wynik meczu (rundy): Gracz 2 : 0 AI (remisy: 0).');
    expect(html).toContain('Ostatnia runda: Gracz 18 : 12 AI.');
  });

  it('shows the commander horn bonus as +2 rather than a multiplier', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const hornState = {
      ...state,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          horn: { ...state.sides.player.horn, close: true },
        },
      },
    };

    expect(renderBattleScreen(hornState)).toContain(
      'class="lane-pill lane-horn">📯 +2</span>',
    );
  });

  it('shows named morale tiers for all rows, including stable morale', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const card = (row: 'close' | 'ranged' | 'siege', uid: string) => {
      const definition = CARD_DEFINITIONS.find(
        (candidate) =>
          candidate.row === row &&
          !candidate.hero &&
          !candidate.special &&
          !candidate.traitor,
      );
      if (!definition) throw new Error(`Expected a playable ${row} unit`);
      return { uid, definitionId: definition.id, damage: 0, bonus: 0 };
    };
    const withMorale = {
      ...state,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          board: {
            close: [card('close', 'player-close')],
            ranged: [card('ranged', 'player-ranged')],
            siege: [card('siege', 'player-siege')],
          },
          morale: { close: -2, ranged: -1, siege: 0 },
        },
        ai: {
          ...state.sides.ai,
          board: {
            close: [card('close', 'ai-close')],
            ranged: [card('ranged', 'ai-ranged')],
            siege: [card('siege', 'ai-siege')],
          },
          morale: { close: 1, ranged: 2, siege: 0 },
        },
      },
    };
    const html = renderBattleScreen(withMorale);

    expect(html).toContain('>Panika -3</span>');
    expect(html).toContain('>Chwiejne -1</span>');
    expect(html).toContain('>Stabilne</span>');
    expect(html).toContain('>Pewne +1</span>');
    expect(html).toContain('>Zapał +3</span>');
  });

  it('labels the battle phase and campaign target for the player', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const context = 'Bitwa kampanijna o Kraków · 1650';
    const html = renderBattleScreen(
      state,
      null,
      '',
      null,
      [],
      'Powrót do Kampanii',
      'poland',
      context,
    );

    expect(html).toContain('data-battle-context="Bitwa kampanijna o Kraków · 1650"');
    expect(html).toContain('class="phase-label" data-phase="PLAYER_TURN">Twoja tura');
    expect(html).toContain(`⚔️ ${context}`);
  });

  it('renders distinct layers for every active weather effect', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const weatherState = {
      ...state,
      weather: { frost: true, fog: true, rain: true },
    };
    const html = renderBattleScreen(weatherState);

    expect(html).toContain('class="weather-effects"');
    expect(html).toContain('class="weather-effect snow-effect"');
    expect(html).toContain('class="weather-effect fog-effect"');
    expect(html).toContain('class="weather-effect rain-effect"');
    expect(html).toContain('lane player-lane weather-frost');
    expect(html).toContain('lane player-lane weather-fog');
    expect(html).toContain('lane player-lane weather-rain');
  });

  it('highlights damaged and boosted unit strengths, AI turn status, and grouped battle log entries', () => {
    const base = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'ottoman', leaderId: 'os_l1' },
    });
    const state = {
      ...base,
      phase: 'AI_TURN' as const,
      activePlayer: 'ai' as const,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            close: [
              { uid: 'wounded', definitionId: 'pl_husaria', damage: 2, bonus: 0 },
              { uid: 'boosted', definitionId: 'pl_szlachcic', damage: 0, bonus: 2 },
            ],
            ranged: [],
            siege: [],
          },
        },
      },
    };
    const entries = battleEventsToLog(
      [
        {
          type: 'card-played',
          actor: 'player',
          cardUid: 'wounded',
          definitionId: 'pl_husaria',
          row: 'close',
        },
        {
          type: 'damage-applied',
          actor: 'ai',
          target: 'player',
          row: 'close',
          cardUid: 'wounded',
          amount: 2,
        },
      ],
      state,
    );
    const html = renderBattleScreen(state, null, '', null, entries);

    expect(html).toContain('card-str str-damaged');
    expect(html).toContain('obrażenia −2');
    expect(html).toContain('card-str str-boosted');
    expect(html).toContain('⏳ Wróg wykonuje ruch…');
    expect(html).toContain('log-turn-group log-side-player');
    expect(html).toContain('battle-log-latest');
  });

  it('renders HUD accurately for Powder 0..3, Fire 0..3, and Gems 0..2 without floating resource pills', () => {
    const base = createBattleState({
      seed: 1,
      terrainId: 'forest',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    for (const powder of [0, 1, 2, 3]) {
      for (const fireTokens of [0, 1, 2, 3]) {
        const gems = Math.min(2, powder);
        const state = {
          ...base,
          sides: {
            ...base.sides,
            player: { ...base.sides.player, powder, fireTokens, gems },
            ai: { ...base.sides.ai, powder: 3 - powder, fireTokens: 3 - fireTokens, gems: 2 - gems },
          },
        };
        const html = renderBattleScreen(state);
        expect(html).not.toContain('tactical-res-bar');
        expect(html).toContain(`data-powder="${powder}"`);
        expect(html).toContain(`<b>${powder}/3</b>`);
        expect(html).toContain(`id="hudFireBtn" data-fire="${fireTokens}"`);
        expect(html).toContain(`<span class="hud-fire-count">${fireTokens}</span>`);
        const playerGemsMatch = html.match(/id="playerGems"[^>]*>(.*?)<\/div>/);
        expect(playerGemsMatch).not.toBeNull();
        const lostCount = (playerGemsMatch![1].match(/gem lost/g) ?? []).length;
        expect(lostCount).toBe(2 - gems);
      }
    }
  });

  it('renders counter-1 order warning, owner mini-hint, and panel bluff button with disabled reason', () => {
    const base = createBattleState({
      seed: 42,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'u1', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
          { uid: 'o1', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hiddenOrder: {
            uid: 'active-ord',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: { uid: 'active-ord', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
          },
        },
      },
    };
    const html = renderBattleScreen(state, 'u1', '', { row: 'close' });
    expect(html).toContain('Rozkaz aktywuje się po następnym ruchu przeciwnika');
    expect(html).toContain('order-owner-hint');
    expect(html).toContain('Slot rozkazu jest już zajęty');
    expect(html).not.toContain('hand-bluff-btn');

    const orderSelectedHtml = renderBattleScreen(
      { ...base, sides: { ...base.sides, player: { ...base.sides.player, hiddenOrder: null } } },
      'o1',
      '',
      { row: 'close' },
    );
    expect(orderSelectedHtml).toContain('Zagraj jako Ukryty rozkaz');
  });

  it('renders placeholder with card name and strength immediately', () => {
    const base = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'p1', definitionId: 'pl_husaria', damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const html = renderBattleScreen(base);
    expect(html).toContain('card-art-placeholder');
    expect(html).toContain('card-skeleton-shimmer');
    expect(html).toContain('Husaria');
    expect(html).toContain('card-str');
  });

  it('uses board-card targeting with interception preview equal to engine result for hidden order activation', () => {
    const base = createBattleState({
      seed: 101,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      pendingHiddenOrderActivation: {
        owner: 'player' as const,
        cardUid: 'ord-ambush',
        definitionId: 'hist_pl_zasadzka_las',
        resumeActivePlayer: 'player' as const,
      },
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hiddenOrder: {
            uid: 'ord-ambush',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 0,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: { uid: 'ord-ambush', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
          },
        },
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_nt_tabor_wojenny',
            defense: 4,
            maxDefense: 4,
            playedRound: 1,
          },
          board: {
            close: [{ uid: 'ai-c1', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 }],
            ranged: [{ uid: 'ai-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 }],
            siege: [],
          },
        },
      },
    };
    const html = renderBattleScreen(
      state,
      null,
      '',
      null,
      [],
      'Powrót do Menu Głównego',
      'poland',
      '',
      null,
      new Set(),
      null,
      null,
      { kind: 'card', side: 'ai', row: 'close', cardUid: 'ai-c1' },
    );
    expect(html).toContain('board-target-legal');
    expect(html).toContain('target-crosshair-icon');
    expect(html).toContain('targeting-bar');
    expect(html).not.toContain('targeting-cancel-btn');
    expect(html).toContain('Tabor wojenny przechwyci obrażenia, Obrona 4 → 0, cel nietknięty');

    // Verify preview matches actual engine resolution
    const resolved = applyBattleAction(state, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-c1',
    });
    expect(resolved.state.sides.ai.fortification).toBeNull();
    expect(resolved.state.sides.ai.board.close[0]?.damage).toBe(0);
  });

  it('renders 2 latest entries in collapsed journal without leaking AI hidden cards and shows match-end stats', () => {
    const base = createBattleState({
      seed: 12,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const endState = {
      ...base,
      phase: 'MATCH_END' as const,
      round: 2,
      roundResult: { round: 2, scores: { player: 16, ai: 10 }, winner: 'player' as const },
      sides: { ...base.sides, ai: { ...base.sides.ai, gems: 0 } },
    };
    const entries = battleEventsToLog(
      [
        {
          type: 'cards-drawn',
          actor: 'ai',
          count: 1,
          cardUids: ['__hidden_card_unknown__'],
        },
        {
          type: 'hidden-order-recon',
          actor: 'player',
          target: 'ai',
          outcome: 'bluff-destroyed',
        },
      ],
      endState,
      'player',
    );
    const html = renderBattleScreen(
      endState,
      null,
      '',
      null,
      entries,
      'Menu',
      'poland',
      '',
      null,
      new Set(),
      null,
      null,
      null,
      undefined,
      true,
    );
    expect(html).toContain('AI dobiera 1 kartę.');
    expect(html).toContain('ujawniono Pusty rozkaz');
    expect(html).toContain('match-end-stats');
    expect(html).toContain('Zagraj ponownie');
    expect(html).not.toContain('__hidden_card_unknown__');
  });
});
