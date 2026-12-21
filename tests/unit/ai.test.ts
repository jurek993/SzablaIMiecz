import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
} from '../../src/game/battle';
import { chooseAiAction, simulateAIBattle } from '../../src/ai/engine-ai';
import { scoreBattleSide } from '../../src/game/scoring';

describe('engine-based AI', () => {
  it('passes after the player in round one while keeping at least five cards', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const cards = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        uid: `${prefix}-${index}`,
        definitionId: unit.id,
        damage: 0,
        bonus: 0,
      }));
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: cards('player', 5),
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: cards('ai', 5),
      },
    });
    const playerPassed = applyBattleAction(state, {
      type: 'PASS',
      actor: 'player',
    }).state;
    const aiPass = chooseAiAction(playerPassed, 'ai');
    const roundPending = applyBattleAction(playerPassed, aiPass).state;
    const roundEnded = applyBattleAction(roundPending, {
      type: 'END_ROUND',
    }).state;

    expect(aiPass).toEqual({ type: 'PASS', actor: 'ai' });
    expect(roundEnded.round).toBe(1);
    expect(roundEnded.sides.ai.hand.length).toBeGreaterThanOrEqual(5);
  });

  it('passes with a safe first-round lead while conserving six cards', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const hand = Array.from({ length: 6 }, (_, index) => ({
      uid: `ai-${index}`,
      definitionId: unit.id,
      damage: 0,
      bonus: 0,
    }));
    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      starter: 'ai',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand },
    });
    const state = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'ai-lead', definitionId: unit.id, damage: 0, bonus: 28 }],
          },
        },
      },
    };

    expect(
      scoreBattleSide(state, 'ai', { includeDzik: true }) -
        scoreBattleSide(state, 'player', { includeDzik: true }),
    ).toBeGreaterThanOrEqual(28);
    expect(chooseAiAction(state, 'ai')).toEqual({ type: 'PASS', actor: 'ai' });
  });

  it('passes an unrecoverable first-round loss before spending seven cards', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const hand = Array.from({ length: 7 }, (_, index) => ({
      uid: `ai-${index}`,
      definitionId: unit.id,
      damage: 0,
      bonus: 0,
    }));
    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      starter: 'ai',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand },
    });
    const state = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'player-lead', definitionId: unit.id, damage: 0, bonus: 25 }],
          },
        },
      },
    };

    expect(
      scoreBattleSide(state, 'player', { includeDzik: true }) -
        scoreBattleSide(state, 'ai', { includeDzik: true }),
    ).toBeGreaterThanOrEqual(25);
    expect(chooseAiAction(state, 'ai')).toEqual({ type: 'PASS', actor: 'ai' });
  });

  it('chooses a legal order and plays cards through the battle engine', () => {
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

    const order = chooseAiAction(state, 'player');
    expect(order.type).toBe('CHOOSE_ORDER');
    const selected = applyBattleAction(state, order);
    const play = chooseAiAction(selected.state, 'player');

    expect(play).toMatchObject({
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-unit',
      row: 'close',
    });
    expect(applyBattleAction(selected.state, play).state.sides.player.board.close)
      .toHaveLength(1);
  });

  it('chooses a valid hand card for Galeon exchange at Port', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    const lowUnit = CARD_DEFINITIONS.filter(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    ).sort((left, right) => left.str - right.str)[0];
    const deckCard = CARD_DEFINITIONS.find(
      (card) => card.id !== galeon?.id && card.id !== lowUnit?.id,
    );
    if (!galeon || !lowUnit || !deckCard) {
      throw new Error('Expected Galeon, a low-strength unit, and a deck card');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'port',
      starter: 'ai',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'ai-galeon', definitionId: galeon.id, damage: 0, bonus: 0 },
          { uid: 'ai-low-unit', definitionId: lowUnit.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'ai-deck-card', definitionId: deckCard.id, damage: 0, bonus: 0 }],
      },
    });
    const state = {
      ...created,
      sides: {
        ...created.sides,
        ai: { ...created.sides.ai, powder: 3 },
      },
    };
    const order = chooseAiAction(state, 'ai');
    const afterOrder = applyBattleAction(state, order).state;
    const play = chooseAiAction(afterOrder, 'ai');

    expect(play).toMatchObject({
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-galeon',
      portChoice: 'exchange',
      discardCardUid: 'ai-low-unit',
    });
    expect(() => applyBattleAction(afterOrder, play)).not.toThrow();
  });

  it('passes selected Countermarch units and deterministic positions to the engine', () => {
    const countermarch = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kontrmarsz',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor && !card.immovable,
    );
    if (!countermarch || !unit) {
      throw new Error('Expected Countermarch and a movable unit');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'countermarch',
            definitionId: countermarch.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'close-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
            ranged: [{ uid: 'ranged-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const action = chooseAiAction(state, 'player');

    expect(action).toMatchObject({
      type: 'PLAY_CARD',
      cardUid: 'countermarch',
      targetCardUids: ['close-unit', 'ranged-unit'],
      targetPositions: [0, 0],
    });
    expect(applyBattleAction(state, action).state.sides.player.board.close[0]?.bonus)
      .toBe(1);
  });

  it('simulates a seeded AI battle deterministically without mutating its input', () => {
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
    const original = structuredClone(state);

    const first = simulateAIBattle(state);
    const replay = simulateAIBattle(state);

    expect(state).toEqual(original);
    expect(first).toMatchObject({
      seed: 912,
      winner: 'ai',
      scores: { player: expect.any(Number), ai: expect.any(Number) },
    });
    expect(replay).toMatchObject({
      winner: first.winner,
      scores: first.scores,
      actions: first.actions,
    });
  });

  it('fires artillery without an active Manewr order and acts symmetrically for player and ai', () => {
    const artillery = CARD_DEFINITIONS.find(
      (card) => card.id === 'hist_nt_artyl_polowa',
    );
    const targetUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!artillery || !targetUnit) {
      throw new Error('Expected field artillery and a targetable Close unit');
    }
    const targetDamage = Math.max(0, targetUnit.str - (artillery.shotDamage ?? 3));

    for (const [actor, opponent, activeOrder] of [
      ['ai', 'player', 'natarcie'],
      ['player', 'ai', null],
    ] as const) {
      const created = createBattleState({
        seed: 913,
        terrainId: 'plain',
        starter: actor,
        player: { factionId: 'poland', leaderId: 'pl_l1' },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const state = {
        ...created,
        sides: {
          ...created.sides,
          [actor]: {
            ...created.sides[actor],
            activeOrder,
            powder: 2,
            board: {
              ...created.sides[actor].board,
              siege: [
                {
                  uid: `${actor}-gun`,
                  definitionId: artillery.id,
                  damage: 0,
                  bonus: 0,
                  charges: 2,
                },
              ],
            },
          },
          [opponent]: {
            ...created.sides[opponent],
            board: {
              ...created.sides[opponent].board,
              close: [
                {
                  uid: `${opponent}-target`,
                  definitionId: targetUnit.id,
                  damage: targetDamage,
                  bonus: 0,
                },
              ],
            },
          },
        },
      };

      const action = chooseAiAction(state, actor);
      expect(action).toEqual({
        type: 'FIRE_ARTILLERY',
        actor,
        sourceCardUid: `${actor}-gun`,
        target: opponent,
        row: 'close',
        cardUid: `${opponent}-target`,
      });

      const resolved = applyBattleAction(state, action);
      expect(resolved.state.sides[actor].artilleryShotUsedRound).toBe(true);
      expect(resolved.state.sides[actor].powder).toBe(1);
      expect(resolved.state.sides[opponent].board.close).toHaveLength(0);
    }
  });
});
