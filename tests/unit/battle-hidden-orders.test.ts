import { describe, expect, it } from 'vitest';
import { chooseAiAction } from '../../src/ai/engine-ai';
import {
  applyBattleAction,
  createBattleState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import {
  describeArtilleryShotPreview,
  describeBluffPlay,
  describeHiddenOrderPlay,
  describeReconPlay,
  getArtilleryFireStatus,
  getHiddenOrderPlayBlockReason,
} from '../../src/game/battle-queries';
import {
  createCampaignState,
  validateHistoricalSwapLimits,
} from '../../src/game/campaign';
import { battleEventsToLog } from '../../src/game/log';
import { scoreBattleRow, scoreBattleSide } from '../../src/game/scoring';
import {
  loadBattleState,
  parseCampaignSave,
  saveBattleState,
} from '../../src/save/campaign-save';
import { renderBattleScreen } from '../../src/ui/battle-screen';
import { CARD_DEFINITIONS } from '../../src/content/cards';

const inst = (
  uid: string,
  definitionId: string,
  extra?: Partial<CardInstance>,
): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
  ...extra,
});

function baseState(overrides?: Partial<BattleState>): BattleState {
  const base = createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
  return { ...base, ...overrides };
}

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe('hidden order lifecycle: counter, activation timing, round carry-over, pass and match end', () => {
  it('counts down 2 -> 1 -> 0 at start of owner turns, activates before card play and artillery, then moves to grave', () => {
    const base = baseState();
    let state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          hand: [
            inst('p-order', 'hist_pl_zasadzka_las'),
            inst('p-unit-1', 'pl_szlachcic'),
            inst('p-unit-2', 'pl_kozak'),
          ],
          board: {
            ...base.sides.player.board,
            siege: [inst('p-gun', 'hist_pl_dziala_koronne', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          hand: [
            inst('ai-u1', 'fr_muszkieter_krolewski'),
            inst('ai-u2', 'fr_halabardnik_kardynala'),
          ],
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-target', 'fr_dragon_gwardii')],
          },
        },
      },
    };

    // Turn 1: player plays hidden order (consumes turn, counter starts at 2, score = 0)
    const played = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-order',
      row: 'close',
    });
    state = played.state;
    expect(state.activePlayer).toBe('ai');
    expect(state.sides.player.hiddenOrder).toMatchObject({
      uid: 'p-order',
      definitionId: 'hist_pl_zasadzka_las',
      isBluff: false,
      counter: 2,
      durability: 3,
      maxDurability: 3,
      revealedToOpponent: false,
    });
    expect(scoreBattleSide(state, 'player')).toBe(
      scoreBattleRow(state, 'player', 'siege').total,
    );

    // AI plays -> start of Player's next turn -> counter ticks 2 -> 1
    const aiTurn1 = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-u1',
      row: 'ranged',
    });
    state = aiTurn1.state;
    expect(state.activePlayer).toBe('player');
    expect(state.sides.player.hiddenOrder?.counter).toBe(1);
    expect(state.pendingHiddenOrderActivation).toBeNull();
    expect(battleEventsToLog(aiTurn1.events, state).map((e) => e.text)).toContain(
      'Licznik rozkazu (Gracz): 1.',
    );

    // Player plays unit -> AI plays unit -> start of Player's turn -> counter 1 -> 0 -> pending activation!
    state = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-unit-1',
      row: 'close',
    }).state;
    const aiTurn2 = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-u2',
      row: 'close',
    });
    state = aiTurn2.state;
    expect(state.activePlayer).toBe('player');
    expect(state.pendingHiddenOrderActivation).toMatchObject({
      owner: 'player',
      cardUid: 'p-order',
      definitionId: 'hist_pl_zasadzka_las',
    });

    // Cannot play a card or fire artillery before resolving activation!
    expect(() =>
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-unit-2',
        row: 'close',
      }),
    ).toThrow(/hidden order/i);
    expect(getArtilleryFireStatus(state, 'player', 'p-gun').canFire).toBe(false);
    expect(() =>
      applyBattleAction(state, {
        type: 'FIRE_ARTILLERY',
        actor: 'player',
        sourceCardUid: 'p-gun',
        target: 'ai',
        row: 'close',
        cardUid: 'ai-target',
      }),
    ).toThrow(/hidden order/i);

    // Resolve hidden order targeting ai-target (5 damage) -> stays Player's turn, order moves to grave!
    const resolved = applyBattleAction(state, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-target',
    });
    state = resolved.state;
    expect(state.pendingHiddenOrderActivation).toBeNull();
    expect(state.sides.player.hiddenOrder).toBeNull();
    expect(state.sides.player.grave.some((c) => c.uid === 'p-order')).toBe(true);
    expect(state.activePlayer).toBe('player');
    expect(getArtilleryFireStatus(state, 'player', 'p-gun').canFire).toBe(true);
  });

  it('carries over across round end and activates in Round 2, and ticks after owner passes', () => {
    const base = baseState();
    let state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('p-order', 'hist_nt_falszywy_odwrot')],
          deck: [inst('p-d1', 'pl_szlachcic'), inst('p-d2', 'pl_kozak')],
          board: {
            ...base.sides.player.board,
            close: [inst('p-win', 'pl_husaria')],
          },
        },
        ai: {
          ...base.sides.ai,
          hand: [inst('ai-u1', 'fr_halabardnik_kardynala')],
          deck: [inst('ai-d1', 'fr_muszkieter_krolewski')],
        },
      },
    };

    // Player plays order at end of Round 1 (counter = 2) -> AI passes -> Player's turn (counter = 1) -> Player passes -> Round 1 ends
    state = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-order',
      row: 'close',
    }).state;
    state = applyBattleAction(state, { type: 'PASS', actor: 'ai' }).state;
    expect(state.sides.player.hiddenOrder?.counter).toBe(1);
    state = applyBattleAction(state, { type: 'PASS', actor: 'player' }).state;
    expect(state.phase).toBe('ROUND_PENDING');
    state = applyBattleAction(state, { type: 'END_ROUND' }).state;
    expect(state.phase).toBe('ROUND_END');
    expect(state.sides.player.hiddenOrder?.counter).toBe(1);

    // Start Round 2 (player won Round 1 -> starter = player) -> counter 1 -> 0 -> activates in Round 2!
    const r2 = applyBattleAction(state, { type: 'START_NEXT_ROUND' });
    expect(r2.state.round).toBe(2);
    expect(r2.state.pendingHiddenOrderActivation).toMatchObject({
      owner: 'player',
      definitionId: 'hist_nt_falszywy_odwrot',
    });

    // Also test ticking after owner passed while opponent keeps playing
    const passBase = baseState();
    let passState: BattleState = {
      ...passBase,
      sides: {
        ...passBase.sides,
        player: {
          ...passBase.sides.player,
          hiddenOrder: {
            uid: 'p-bluff',
            definitionId: 'pl_kozak',
            isBluff: true,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-bluff', 'pl_kozak'),
          },
        },
        ai: {
          ...passBase.sides.ai,
          hand: [
            inst('ai-1', 'fr_halabardnik_kardynala'),
            inst('ai-2', 'fr_muszkieter_krolewski'),
          ],
        },
      },
    };
    passState = applyBattleAction(passState, { type: 'PASS', actor: 'player' }).state;
    const afterAiPlay = applyBattleAction(passState, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-1',
      row: 'close',
    });
    // Player's skipped turn ticked bluff 1 -> 0 -> returned to Player's hand!
    expect(afterAiPlay.state.sides.player.hiddenOrder).toBeNull();
    expect(afterAiPlay.state.sides.player.hand.some((c) => c.uid === 'p-bluff')).toBe(true);
    expect(afterAiPlay.state.activePlayer).toBe('ai');
  });

  it('expires waiting hidden orders without effect when match ends and logs it', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      phase: 'ROUND_PENDING',
      activePlayer: null,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          gems: 1,
          passed: true,
          hiddenOrder: {
            uid: 'p-wait',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-wait', 'hist_pl_zasadzka_las'),
          },
        },
        ai: {
          ...base.sides.ai,
          gems: 1,
          passed: true,
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-win', 'fr_halabardnik_kardynala')],
          },
        },
      },
    };
    const ended = applyBattleAction(state, { type: 'END_ROUND' });
    expect(ended.state.phase).toBe('MATCH_END');
    expect(ended.state.sides.player.hiddenOrder).toBeNull();
    expect(ended.state.sides.player.grave.some((c) => c.uid === 'p-wait')).toBe(true);
    expect(
      battleEventsToLog(ended.events, ended.state)
        .map((e) => e.text)
        .some((line) => line.includes('przepada bez efektu')),
    ).toBe(true);
  });
});

describe('bluff (Pusty rozkaz) and hidden identity secrecy', () => {
  it('plays any hand card face-down as bluff, returns it on activation, and keeps identity hidden from opponent UI and AI', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [
            inst('p-card', 'pl_husaria'),
            inst('p-u2', 'pl_kozak'),
          ],
        },
        ai: {
          ...base.sides.ai,
          hand: [
            inst('ai-u1', 'fr_halabardnik_kardynala'),
            inst('ai-u2', 'fr_muszkieter_krolewski'),
          ],
          hiddenOrder: {
            uid: 'ai-secret',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-secret', 'hist_fr_pajeczyna_richelieu'),
          },
        },
      },
    };

    // UI must NEVER leak AI's unrevealed hidden order name or bluff state
    const html = renderBattleScreen(state, null, '', null, [], undefined, undefined, '', null, new Set(), null, 'ai');
    expect(html).not.toContain('Pajęczyna Richelieugo');
    expect(html).toContain('Zakryty rozkaz, licznik 2, Wytrzymałość 3/3');

    // Play player card as Bluff
    const bluffed = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-card',
      row: 'close',
      playAsBluff: true,
    });
    expect(bluffed.state.sides.player.hiddenOrder).toMatchObject({
      uid: 'p-card',
      definitionId: 'pl_husaria',
      isBluff: true,
      counter: 2,
      durability: 3,
    });
    const playedLog = battleEventsToLog(bluffed.events, bluffed.state).map((e) => e.text).join(' ');
    expect(playedLog).not.toContain('Husaria');
    expect(playedLog).not.toContain('blef');

    // Owner UI sees own card name on inspect
    const ownerHtml = renderBattleScreen(bluffed.state, null, '', null, [], undefined, undefined, '', null, new Set(), null, 'player');
    expect(ownerHtml).toContain('Husaria');
    expect(ownerHtml).toContain('Pusty rozkaz');

    // Bluff description helper mentions 2-turn lock cost and graveyard risk
    const husariaDef = CARD_DEFINITIONS.find((c) => c.id === 'pl_husaria')!;
    const bluffDesc = describeBluffPlay(husariaDef).lines.join(' ');
    expect(bluffDesc).toContain('2 tury');
    expect(bluffDesc).toContain('cmentarz');

    // Advance 2 turns (without AI's own order interrupting) to activate Bluff -> returns to hand with log "Pusty rozkaz wraca na rękę."
    let s: BattleState = {
      ...bluffed.state,
      sides: {
        ...bluffed.state.sides,
        ai: { ...bluffed.state.sides.ai, hiddenOrder: null },
      },
    };
    s = applyBattleAction(s, { type: 'PLAY_CARD', actor: 'ai', cardUid: 'ai-u1', row: 'close' }).state;
    s = applyBattleAction(s, { type: 'PLAY_CARD', actor: 'player', cardUid: 'p-u2', row: 'close' }).state;
    const returned = applyBattleAction(s, { type: 'PLAY_CARD', actor: 'ai', cardUid: 'ai-u2', row: 'ranged' });
    expect(returned.state.sides.player.hiddenOrder).toBeNull();
    expect(returned.state.sides.player.hand.some((c) => c.uid === 'p-card')).toBe(true);
    const retLog = battleEventsToLog(returned.events, returned.state).map((e) => e.text);
    expect(retLog).toContain('Pusty rozkaz wraca na rękę.');
    expect(retLog.join(' ')).not.toContain('Husaria');
  });

  it('AI makes identical decisions against player real order vs bluff (no hidden state access)', () => {
    const makeScenario = (isBluff: boolean, definitionId: string): BattleState => {
      const base = baseState();
      return {
        ...base,
        phase: 'AI_TURN',
        activePlayer: 'ai',
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            hiddenOrder: {
              uid: 'p-ord',
              definitionId,
              isBluff,
              counter: 1,
              durability: 3,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: inst('p-ord', definitionId),
            },
          },
          ai: {
            ...base.sides.ai,
            powder: 2,
            hand: [inst('ai-u', 'fr_halabardnik_kardynala')],
            board: {
              ...base.sides.ai.board,
              siege: [inst('ai-gun', 'hist_fr_bateria_krolewska', { charges: 3 })],
            },
          },
        },
      };
    };

    const actionAgainstReal = chooseAiAction(makeScenario(false, 'hist_pl_zasadzka_las'), 'ai');
    const actionAgainstBluff = chooseAiAction(makeScenario(true, 'pl_kozak'), 'ai');
    expect(actionAgainstReal).toEqual(actionAgainstBluff);
    expect(actionAgainstReal).toMatchObject({
      type: 'FIRE_ARTILLERY',
      actor: 'ai',
      target: 'player',
      targetHiddenOrder: true,
    });
  });
});

describe('durability 3, artillery destruction, fortification interception and immunity', () => {
  it('destroys hidden order on 3-damage shot (and reveals bluff to grave), or cumulates 2+1 across turns', () => {
    const base = baseState();
    const stateWithBluff: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: {
            ...base.sides.player.board,
            siege: [inst('p-gun', 'hist_nt_artyl_polowa', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-bluff',
            definitionId: 'fr_muszkieter_krolewski',
            isBluff: true,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-bluff', 'fr_muszkieter_krolewski'),
          },
        },
      },
    };

    // Shot preview shows durability 3 -> 0 destruction without leaking identity
    const preview = describeArtilleryShotPreview(stateWithBluff, 'player', 'p-gun', {
      targetHiddenOrder: true,
    });
    expect(preview.durabilityBefore).toBe(3);
    expect(preview.durabilityAfter).toBe(0);
    expect(preview.hiddenOrderDestroyed).toBe(true);
    expect(preview.text).not.toContain('Muszkieter');

    // 3-damage shot destroys immediately & reveals card to grave
    const shot3 = applyBattleAction(stateWithBluff, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'p-gun',
      target: 'ai',
      targetHiddenOrder: true,
    });
    expect(shot3.state.sides.ai.hiddenOrder).toBeNull();
    expect(shot3.state.sides.ai.grave.some((c) => c.uid === 'ai-bluff')).toBe(true);
    expect(
      battleEventsToLog(shot3.events, shot3.state).map((e) => e.text).join(' '),
    ).toContain('Muszkieter');

    // Cumulative 2 + 1 durability across turns (using durability 2 remaining -> 2+1 = 3 total)
    const partialState: BattleState = {
      ...stateWithBluff,
      sides: {
        ...stateWithBluff.sides,
        player: {
          ...stateWithBluff.sides.player,
          board: {
            ...stateWithBluff.sides.player.board,
            siege: [inst('p-gun', 'hist_nt_artyl_polowa', { charges: 2 })],
          },
        },
        ai: {
          ...stateWithBluff.sides.ai,
          hiddenOrder: {
            ...stateWithBluff.sides.ai.hiddenOrder!,
            durability: 4,
            maxDurability: 4,
          },
        },
      },
    };
    const hit1 = applyBattleAction(partialState, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'p-gun',
      target: 'ai',
      targetHiddenOrder: true,
    });
    expect(hit1.state.sides.ai.hiddenOrder?.durability).toBe(1);
    const nextRoundReady: BattleState = {
      ...hit1.state,
      sides: {
        ...hit1.state.sides,
        player: { ...hit1.state.sides.player, artilleryShotUsedRound: false },
      },
    };
    const hit2 = applyBattleAction(nextRoundReady, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'p-gun',
      target: 'ai',
      targetHiddenOrder: true,
    });
    expect(hit2.state.sides.ai.hiddenOrder).toBeNull();
    expect(hit2.state.sides.ai.grave.some((c) => c.uid === 'ai-bluff')).toBe(true);
  });

  it('fortification intercepts artillery shot aimed at hidden order, and hidden order is immune to weather, Scorch, and capture', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          hand: [
            inst('p-frost', 'sp_frost'),
            inst('p-scorch', 'sp_scorch'),
          ],
          board: {
            ...base.sides.player.board,
            siege: [inst('p-gun', 'hist_nt_artyl_polowa', { charges: 2 })],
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
          hiddenOrder: {
            uid: 'ai-ord',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-ord', 'hist_fr_pajeczyna_richelieu'),
          },
        },
      },
    };

    const preview = describeArtilleryShotPreview(state, 'player', 'p-gun', {
      targetHiddenOrder: true,
    });
    expect(preview.intercepted).toBe(true);
    expect(preview.text).toContain('Tabor wojenny');
    expect(preview.text).toContain('nietknięty');

    const shot = applyBattleAction(state, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'p-gun',
      target: 'ai',
      targetHiddenOrder: true,
    });
    expect(shot.state.sides.ai.fortification?.defense).toBe(1);
    expect(shot.state.sides.ai.hiddenOrder?.durability).toBe(3);

    // Weather and Scorch leave hidden order untouched
    const frosted = applyBattleAction(shot.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-frost',
      row: 'close',
    }).state;
    expect(frosted.sides.ai.hiddenOrder?.durability).toBe(3);

    const scorchState: BattleState = {
      ...frosted,
      phase: 'PLAYER_TURN',
      activePlayer: 'player',
    };
    const scorched = applyBattleAction(scorchState, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-scorch',
      row: 'close',
    }).state;
    expect(scorched.sides.ai.hiddenOrder?.durability).toBe(3);
  });
});

describe('all 5 hidden order card effects and edge cases', () => {
  function readyToActivate(
    definitionId: string,
    setup: (s: BattleState) => BattleState,
  ): BattleState {
    const base = setup(baseState());
    return {
      ...base,
      phase: 'PLAYER_TURN',
      activePlayer: 'player',
      pendingHiddenOrderActivation: {
        owner: 'player',
        cardUid: 'p-ord',
        definitionId,
        resumeActivePlayer: 'player',
      },
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hiddenOrder: {
            uid: 'p-ord',
            definitionId,
            isBluff: false,
            counter: 0,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-ord', definitionId),
          },
        },
      },
    };
  }

  it('Zasadzka w lesie: 5 dmg (hero max 4), Forest 7 dmg (hero max 5), and fizzles with no target', () => {
    // Plain vs normal unit (5) and hero (4)
    const plainUnit = readyToActivate('hist_pl_zasadzka_las', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        ai: {
          ...s.sides.ai,
          board: {
            ...s.sides.ai.board,
            close: [
              inst('ai-u', 'fr_dragon_gwardii'),
              inst('ai-h', 'fr_ludwik_xiii'),
            ],
          },
        },
      },
    }));
    const hitUnit = applyBattleAction(plainUnit, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-u',
    });
    expect(hitUnit.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-u', amount: 5 }),
    );
    const hitHero = applyBattleAction(plainUnit, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-h',
    });
    expect(hitHero.state.sides.ai.board.close.find((c) => c.uid === 'ai-h')?.damage).toBe(4);

    // Forest vs normal unit (7) and hero (5)
    const forestState = readyToActivate('hist_pl_zasadzka_las', (s) => ({
      ...s,
      terrainId: 'forest',
      sides: {
        ...s.sides,
        ai: {
          ...s.sides.ai,
          board: {
            ...s.sides.ai.board,
            close: [
              inst('ai-u', 'fr_dragon_gwardii'),
              inst('ai-h', 'fr_ludwik_xiii'),
            ],
          },
        },
      },
    }));
    const fUnit = applyBattleAction(forestState, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-u',
    });
    expect(fUnit.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-u', amount: 7 }),
    );
    const fHero = applyBattleAction(forestState, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-h',
    });
    expect(fHero.state.sides.ai.board.close.find((c) => c.uid === 'ai-h')?.damage).toBe(5);

    // No target fizzles on activation tick
    const emptyBase = baseState();
    const fizzleSetup: BattleState = {
      ...emptyBase,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...emptyBase.sides,
        player: {
          ...emptyBase.sides.player,
          hiddenOrder: {
            uid: 'p-ord',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-ord', 'hist_pl_zasadzka_las'),
          },
        },
      },
    };
    const fizzled = applyBattleAction(fizzleSetup, { type: 'PASS', actor: 'ai' });
    expect(fizzled.state.sides.player.hiddenOrder).toBeNull();
    expect(fizzled.state.sides.player.grave.some((c) => c.uid === 'p-ord')).toBe(true);
    expect(
      battleEventsToLog(fizzled.events, fizzled.state).map((e) => e.text).join(' '),
    ).toContain('Rozkaz bez celu przepada');
  });

  it('Pajęczyna Richelieugo: drops enemy chosen row morale by 2 and owner draws 1 card', () => {
    const state = readyToActivate('hist_fr_pajeczyna_richelieu', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        player: {
          ...s.sides.player,
          deck: [inst('p-draw', 'pl_husaria')],
        },
        ai: {
          ...s.sides.ai,
          morale: { close: 1, ranged: 0, siege: 0 },
        },
      },
    }));
    const res = applyBattleAction(state, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
    });
    expect(res.state.sides.ai.morale.close).toBe(-1);
    expect(res.state.sides.player.hand.some((c) => c.uid === 'p-draw')).toBe(true);
    expect(res.state.sides.player.grave.some((c) => c.uid === 'p-ord')).toBe(true);
  });

  it('Emboscada: deals 4 dmg + morale -1 to Ranged/Siege, or falls back to Close when none', () => {
    const primary = readyToActivate('hist_es_emboscada', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        ai: {
          ...s.sides.ai,
          board: {
            close: [inst('ai-c', 'fr_dragon_gwardii')],
            ranged: [inst('ai-r', 'fr_muszkieter_krolewski')],
            siege: [],
          },
        },
      },
    }));
    // Cannot target close when ranged is available
    expect(() =>
      applyBattleAction(primary, {
        type: 'RESOLVE_HIDDEN_ORDER',
        actor: 'player',
        targetRow: 'close',
        targetCardUid: 'ai-c',
      }),
    ).toThrow(/not a legal target/i);

    const hitRanged = applyBattleAction(primary, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'ranged',
      targetCardUid: 'ai-r',
    });
    expect(hitRanged.state.sides.ai.morale.ranged).toBe(-1);
    expect(hitRanged.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-r' }),
    );

    // Fallback: only close unit exists -> legal target, 4 dmg + morale -1
    const fallback = readyToActivate('hist_es_emboscada', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        ai: {
          ...s.sides.ai,
          board: {
            close: [inst('ai-c', 'fr_dragon_gwardii')],
            ranged: [],
            siege: [],
          },
        },
      },
    }));
    const hitFallback = applyBattleAction(fallback, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-c',
    });
    expect(hitFallback.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-c', amount: 4 }),
    );
    expect(hitFallback.state.sides.ai.morale.close).toBe(-1);
  });

  it('Rajd akıncı: steals up to 2 powder (cap 3) + 3 dmg siege/ranged, powder-only when no target, or 5 dmg when enemy has 0 powder', () => {
    // Branch 1: enemy powder 2, owner powder 2 -> steals 2, owner capped at 3 (overflow), +3 dmg to siege
    const withPowder = readyToActivate('hist_os_rajd_akinci', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        player: { ...s.sides.player, powder: 2 },
        ai: {
          ...s.sides.ai,
          powder: 2,
          board: {
            close: [inst('ai-c', 'fr_dragon_gwardii')],
            ranged: [],
            siege: [inst('ai-s', 'fr_krolewska_kolubryna')],
          },
        },
      },
    }));
    const res1 = applyBattleAction(withPowder, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'siege',
      targetCardUid: 'ai-s',
    });
    expect(res1.state.sides.ai.powder).toBe(0);
    expect(res1.state.sides.player.powder).toBe(3);
    expect(res1.events).toContainEqual(
      expect.objectContaining({ type: 'powder-changed', actor: 'player', overflow: true }),
    );
    expect(res1.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-s', amount: 3 }),
    );

    // Branch 2: enemy powder 2, NO siege/ranged units -> auto-steals powder on tick!
    const powderOnlyBase = baseState();
    const powderOnlyState: BattleState = {
      ...powderOnlyBase,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...powderOnlyBase.sides,
        player: {
          ...powderOnlyBase.sides.player,
          powder: 0,
          hiddenOrder: {
            uid: 'p-ord',
            definitionId: 'hist_os_rajd_akinci',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-ord', 'hist_os_rajd_akinci'),
          },
        },
        ai: {
          ...powderOnlyBase.sides.ai,
          powder: 2,
          board: { close: [inst('ai-c', 'fr_dragon_gwardii')], ranged: [], siege: [] },
        },
      },
    };
    const res2 = applyBattleAction(powderOnlyState, { type: 'PASS', actor: 'ai' });
    expect(res2.state.sides.ai.powder).toBe(0);
    expect(res2.state.sides.player.powder).toBe(2);
    expect(res2.state.sides.player.hiddenOrder).toBeNull();

    // Branch 3: enemy has 0 powder -> 5 dmg to any enemy unit (e.g. Close)
    const noPowder = readyToActivate('hist_os_rajd_akinci', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        ai: {
          ...s.sides.ai,
          powder: 0,
          board: { close: [inst('ai-c', 'fr_dragon_gwardii')], ranged: [], siege: [] },
        },
      },
    }));
    const res3 = applyBattleAction(noPowder, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
      targetCardUid: 'ai-c',
    });
    expect(res3.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', cardUid: 'ai-c', amount: 5 }),
    );
  });

  it('Fałszywy odwrót: gives chosen own row +4 until end of round and morale +1', () => {
    const state = readyToActivate('hist_nt_falszywy_odwrot', (s) => ({
      ...s,
      sides: {
        ...s.sides,
        player: {
          ...s.sides.player,
          board: { close: [inst('p-c', 'pl_szlachcic')], ranged: [], siege: [] },
        },
      },
    }));
    const before = scoreBattleRow(state, 'player', 'close').total;
    const res = applyBattleAction(state, {
      type: 'RESOLVE_HIDDEN_ORDER',
      actor: 'player',
      targetRow: 'close',
    });
    expect(res.state.sides.player.rowBonus.close).toBe(4);
    expect(res.state.sides.player.morale.close).toBe(1);
    // +4 row bonus + 1 morale (Pewne) = +5 total
    expect(scoreBattleRow(res.state, 'player', 'close').total).toBe(before + 5);

    // Resets at start of next round
    const p1 = applyBattleAction(res.state, { type: 'PASS', actor: 'player' }).state;
    const p2 = applyBattleAction(p1, { type: 'PASS', actor: 'ai' }).state;
    const r1 = applyBattleAction(p2, { type: 'END_ROUND' }).state;
    const r2 = applyBattleAction(r1, { type: 'START_NEXT_ROUND' }).state;
    expect(r2.sides.player.rowBonus.close).toBe(0);
  });
});

describe('Zwiad i podsłuch (counter), limits, save migration and AI', () => {
  it('handles all three branches of Zwiad i podsłuch and never leaks in preview', () => {
    const base = baseState();

    // 1. Enemy has Bluff -> bluff to grave, Zwiad owner draws 1 card
    const vsBluff: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('p-recon', 'hist_nt_zwiad_podsluch')],
          deck: [inst('p-draw', 'pl_husaria')],
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-bluff',
            definitionId: 'fr_halabardnik_kardynala',
            isBluff: true,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-bluff', 'fr_halabardnik_kardynala'),
          },
        },
      },
    };
    const previewVsBluff = describeReconPlay(vsBluff, 'player', 'close').lines.join(' ');
    expect(previewVsBluff).not.toContain('Halabardnik');

    const resBluff = applyBattleAction(vsBluff, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-recon',
      row: 'close',
    });
    expect(resBluff.state.sides.ai.hiddenOrder).toBeNull();
    expect(resBluff.state.sides.ai.grave.some((c) => c.uid === 'ai-bluff')).toBe(true);
    expect(resBluff.state.sides.player.hand.some((c) => c.uid === 'p-draw')).toBe(true);

    // 2. Enemy has Real Order -> counter +1, +1 powder (cap 3), stays face-down, revealedToOpponent = true
    const vsReal: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          hand: [inst('p-recon', 'hist_nt_zwiad_podsluch')],
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-real',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-real', 'hist_fr_pajeczyna_richelieu'),
          },
        },
      },
    };
    const resReal = applyBattleAction(vsReal, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-recon',
      row: 'close',
    });
    // 1 + 1 = 2 from Zwiad, then AI's turn starts and ticks 2 -> 1 (delaying activation by 1 full turn!)
    expect(resReal.events).toContainEqual(
      expect.objectContaining({
        type: 'hidden-order-recon',
        outcome: 'order-revealed',
        newCounter: 2,
      }),
    );
    expect(resReal.state.sides.ai.hiddenOrder).toMatchObject({
      uid: 'ai-real',
      counter: 1,
      revealedToOpponent: true,
    });
    expect(resReal.state.pendingHiddenOrderActivation).toBeNull();
    expect(resReal.state.sides.player.powder).toBe(3);
    // Player UI now shows eye icon + revealed name!
    const htmlRevealed = renderBattleScreen(resReal.state);
    expect(htmlRevealed).toContain('👁️');
    expect(htmlRevealed).toContain('Pajęczyna Richelieugo');

    // 3. Enemy has NO hidden order -> +1 powder (cap 3) and own row morale +1
    const vsNone: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 1,
          hand: [inst('p-recon', 'hist_nt_zwiad_podsluch')],
        },
      },
    };
    const resNone = applyBattleAction(vsNone, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-recon',
      row: 'ranged',
    });
    expect(resNone.state.sides.player.powder).toBe(2);
    expect(resNone.state.sides.player.morale.ranged).toBe(1);
  });

  it('enforces max 1 active hidden order per side and deck limits', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [
            inst('p-ord-2', 'hist_nt_falszywy_odwrot'),
            inst('p-unit', 'pl_kozak'),
          ],
          hiddenOrder: {
            uid: 'p-ord-1',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-ord-1', 'hist_pl_zasadzka_las'),
          },
        },
      },
    };
    const orderDef = CARD_DEFINITIONS.find((c) => c.id === 'hist_nt_falszywy_odwrot')!;
    expect(getHiddenOrderPlayBlockReason(state, 'player', orderDef)).toBe(
      'Zakryty rozkaz już czeka',
    );
    expect(describeHiddenOrderPlay(state, orderDef)?.lines.join(' ')).toContain(
      'Wytrzymałość: 3/3',
    );
    expect(() =>
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-ord-2',
        row: 'close',
      }),
    ).toThrow('Zakryty rozkaz już czeka');
    expect(() =>
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-unit',
        row: 'close',
        playAsBluff: true,
      }),
    ).toThrow('Zakryty rozkaz już czeka');

    // Deck limits: max 1 hidden order, max 1 Zwiad, max 5 combined
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_zasadzka_las'],
        neutral: ['hist_nt_falszywy_odwrot'],
      }),
    ).toMatchObject({ valid: false, violation: 'hidden_order_total' });
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: [],
        neutral: ['hist_nt_zwiad_podsluch', 'hist_nt_zwiad_podsluch'],
      }),
    ).toMatchObject({ valid: false, violation: 'hidden_order_counter_total' });
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: [
          'hist_pl_dziala_koronne',
          'hist_pl_wozy_amunicyjne',
          'hist_pl_zasadzka_las',
        ],
        neutral: ['hist_nt_tabor_wojenny', 'hist_nt_zwiad_podsluch'],
      }),
    ).toMatchObject({ valid: true });
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: [
          'hist_pl_dziala_koronne',
          'hist_pl_wozy_amunicyjne',
          'hist_pl_zasadzka_las',
          'hist_pl_szkoci_koronne',
        ],
        neutral: ['hist_nt_tabor_wojenny', 'hist_nt_zwiad_podsluch'],
      }),
    ).toMatchObject({ valid: false, violation: 'combined_total' });
  });

  it('persists hidden order identity, counter, durability and reveal flag across save/load and migrates legacy saves without leaking', () => {
    const base = baseState();
    const stateWithOrders: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hiddenOrder: {
            uid: 'p-ord',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 1,
            durability: 2,
            maxDurability: 3,
            revealedToOpponent: true,
            sourceCard: inst('p-ord', 'hist_pl_zasadzka_las'),
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-ord',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-ord', 'hist_fr_pajeczyna_richelieu'),
          },
        },
      },
    };

    const storage = new MemoryStorage();
    saveBattleState(storage, stateWithOrders);
    const loaded = loadBattleState(storage);
    expect(loaded?.sides.player.hiddenOrder).toEqual(
      stateWithOrders.sides.player.hiddenOrder,
    );
    expect(loaded?.sides.ai.hiddenOrder).toEqual(
      stateWithOrders.sides.ai.hiddenOrder,
    );

    // Reloaded UI still hides AI's unrevealed order identity!
    const reloadedHtml = renderBattleScreen(loaded!);
    expect(reloadedHtml).not.toContain('Pajęczyna Richelieugo');

    // Old V5 campaign save with legacy battleState missing hiddenOrder & rowBonus migrates cleanly to V6
    const legacyBattle = {
      ...base,
      sides: {
        player: { ...base.sides.player, hiddenOrder: undefined, rowBonus: undefined },
        ai: { ...base.sides.ai, hiddenOrder: undefined, rowBonus: undefined },
      },
    };
    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 5,
        savedAt: 1_700_000_000_555,
        campaign: createCampaignState(202),
        battleState: legacyBattle,
      }),
    );
    expect(migrated.version).toBe(7);
    const migratedBattle = migrated.battleState as BattleState;
    expect(migratedBattle.sides.player.hiddenOrder).toBeNull();
    expect(migratedBattle.sides.ai.hiddenOrder).toBeNull();
    expect(migratedBattle.sides.player.rowBonus).toEqual({
      close: 0,
      ranged: 0,
      siege: 0,
    });
  });

  it('AI plays hidden orders, bluffs deterministically, counters at counter 1, and resolves activation targets', () => {
    const base = baseState();

    // 1. AI plays Zwiad against player's counter-1 hidden order
    const reconState: BattleState = {
      ...base,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hiddenOrder: {
            uid: 'p-ord',
            definitionId: 'hist_pl_zasadzka_las',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('p-ord', 'hist_pl_zasadzka_las'),
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hand: [
            inst('ai-recon', 'hist_nt_zwiad_podsluch'),
            inst('ai-u', 'fr_halabardnik_kardynala'),
          ],
        },
      },
    };
    expect(chooseAiAction(reconState, 'ai')).toMatchObject({
      type: 'PLAY_CARD',
      cardUid: 'ai-recon',
    });

    // 2. AI plays own hidden order in Round 1/2, but NOT in Round 3 with < 2 turns left
    const r3Late: BattleState = {
      ...base,
      round: 3,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          passed: true,
          board: {
            ...base.sides.player.board,
            close: [inst('p-lead', 'pl_szlachcic')],
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hand: [
            inst('ai-ord', 'hist_fr_pajeczyna_richelieu'),
            inst('ai-u', 'fr_halabardnik_kardynala'),
          ],
        },
      },
    };
    expect(chooseAiAction(r3Late, 'ai')).toMatchObject({
      type: 'PLAY_CARD',
      cardUid: 'ai-u',
    });

    // 2b. AI deterministically bluffs with a low-value card when opponent has a cannon
    const bluffPromptState: BattleState = {
      ...base,
      round: 1,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: {
            ...base.sides.player.board,
            siege: [inst('p-gun', 'hist_pl_dziala_koronne', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hand: [
            inst('ai-low', 'fr_dobosz_gwardii'),
            inst('ai-w1', 'sp_frost'),
            inst('ai-w2', 'sp_fog'),
            inst('ai-w3', 'sp_rain'),
          ],
        },
      },
    };
    const bluffPick1 = chooseAiAction(bluffPromptState, 'ai');
    const bluffPick2 = chooseAiAction(bluffPromptState, 'ai');
    expect(bluffPick1).toEqual(bluffPick2);
    expect(bluffPick1).toMatchObject({ type: 'PLAY_CARD', playAsBluff: true });

    // 3. AI never plays a second hidden order while one is active
    const alreadyActive: BattleState = {
      ...base,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-existing',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 2,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-existing', 'hist_fr_pajeczyna_richelieu'),
          },
          hand: [
            inst('ai-ord-2', 'hist_nt_falszywy_odwrot'),
            inst('ai-u', 'fr_halabardnik_kardynala'),
          ],
        },
      },
    };
    expect(chooseAiAction(alreadyActive, 'ai')).toMatchObject({
      type: 'PLAY_CARD',
      cardUid: 'ai-u',
    });

    // 4. AI resolves pending hidden order activation choosing highest-value target
    const pendingAi: BattleState = {
      ...base,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      pendingHiddenOrderActivation: {
        owner: 'ai',
        cardUid: 'ai-ord',
        definitionId: 'hist_es_emboscada',
        resumeActivePlayer: 'ai',
      },
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            close: [],
            ranged: [
              inst('p-low', 'pl_tatarzy'),
              inst('p-high', 'pl_ksiadz'),
            ],
            siege: [inst('p-siege', 'pl_armaty_rzeczypospolitej')],
          },
        },
        ai: {
          ...base.sides.ai,
          activeOrder: 'natarcie',
          hiddenOrder: {
            uid: 'ai-ord',
            definitionId: 'hist_es_emboscada',
            isBluff: false,
            counter: 0,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: inst('ai-ord', 'hist_es_emboscada'),
          },
        },
      },
    };
    const resolvedAction = chooseAiAction(pendingAi, 'ai');
    expect(resolvedAction.type).toBe('RESOLVE_HIDDEN_ORDER');
    const applied = applyBattleAction(pendingAi, resolvedAction);
    expect(applied.state.pendingHiddenOrderActivation).toBeNull();
    expect(applied.state.sides.ai.hiddenOrder).toBeNull();
  });
});
