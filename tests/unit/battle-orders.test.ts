import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  availableManeuverActions,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function createState() {
  const hero = CARD_DEFINITIONS.find((card) => card.hero && card.row === 'close');
  const units = CARD_DEFINITIONS.filter(
    (card) =>
      card.row === 'close' &&
      !card.hero &&
      !card.special &&
      !card.traitor,
  ).slice(0, 2);
  if (!hero || units.length < 2) {
    throw new Error('Expected one close hero and two close units');
  }

  return createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: {
      factionId: 'poland',
      leaderId: 'pl_l1',
      hand: [hero, ...units].map((card, index) => ({
        uid: `player-${index}`,
        definitionId: card.id,
        damage: 0,
        bonus: 0,
      })),
    },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
}

describe('battle orders', () => {
  it('lets Natarcie boost only the first non-hero close unit', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const hero = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-0',
      row: 'close',
    });
    const aiPass = applyBattleAction(hero.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const firstUnit = applyBattleAction(aiPass.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-1',
      row: 'close',
    });
    const secondUnit = applyBattleAction(firstUnit.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-2',
      row: 'close',
    });

    expect(hero.state.sides.player.board.close[0].bonus).toBe(0);
    expect(hero.state.sides.player.orderTriggered).toBe(false);
    expect(firstUnit.state.sides.player.board.close[1].bonus).toBe(3);
    expect(secondUnit.state.sides.player.board.close[2].bonus).toBe(0);
    expect(secondUnit.state.sides.player.activeOrder).toBe('natarcie');
    expect(secondUnit.state.sides.player.orderTriggered).toBe(true);
    expect(firstUnit.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'natarcie',
    });
  });

  it('allows each order only once per battle', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const playerPass = applyBattleAction(selected.state, {
      type: 'PASS',
      actor: 'player',
    });
    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const ended = applyBattleAction(aiPass.state, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, {
      type: 'START_NEXT_ROUND',
    });

    expect(nextRound.state.sides.player.activeOrder).toBeNull();
    expect(nextRound.state.sides.player.ordersUsed.natarcie).toBe(true);
    expect(() =>
      applyBattleAction(nextRound.state, {
        type: 'CHOOSE_ORDER',
        actor: 'player',
        order: 'natarcie',
      }),
    ).toThrow(BattleActionError);
  });

  it('lets Salwa damage the chosen enemy on the first ranged or siege play', () => {
    const close = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const siege = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        ['morale', 'bond', 'row_synergy'].includes(card.ability) &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!close || !siege || !enemy) {
      throw new Error('Expected close, siege, and enemy unit definitions');
    }

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'close', definitionId: close.id, damage: 0, bonus: 0 },
          { uid: 'siege', definitionId: siege.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withEnemies = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              { uid: 'default', definitionId: enemy.id, damage: 0, bonus: 0 },
              { uid: 'chosen', definitionId: enemy.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const selected = applyBattleAction(withEnemies, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'salwa',
    });
    const closePlayed = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'close',
      row: 'close',
    });
    const aiPass = applyBattleAction(closePlayed.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const siegePlayed = applyBattleAction(aiPass.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'siege',
      row: 'siege',
      salwaTargetUid: 'chosen',
    });

    expect(closePlayed.state.sides.player.orderTriggered).toBe(false);
    expect(siegePlayed.state.sides.player.orderTriggered).toBe(true);
    expect(siegePlayed.state.sides.ai.board.close[0].damage).toBe(0);
    expect(siegePlayed.state.sides.ai.board.close[1].damage).toBe(2);
    expect(siegePlayed.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'salwa',
    });
  });

  it('does not apply the fortress siege-damage penalty to Salwa', () => {
    const siege = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        ['morale', 'bond', 'row_synergy'].includes(card.ability) &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!siege || !enemy) throw new Error('Expected siege and enemy units');

    const state = createBattleState({
      seed: 912,
      terrainId: 'fortress',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'siege', definitionId: siege.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withEnemy = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [{ uid: 'enemy', definitionId: enemy.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const selected = applyBattleAction(withEnemy, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'salwa',
    });
    const played = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'siege',
      row: 'siege',
    });

    expect(played.state.sides.ai.board.close[0].damage).toBe(2);
    expect(played.state.sides.player.firstSiegeDmgReduced).toBe(false);
  });

  it('preserves Salwa triggering on a ranged hero when a single enemy is available', () => {
    const hero = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && card.hero,
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!hero || !enemy) throw new Error('Expected ranged hero and enemy unit');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withEnemy = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              { uid: 'enemy', definitionId: enemy.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const selected = applyBattleAction(withEnemy, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'salwa',
    });
    const result = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'hero',
      row: 'ranged',
    });

    expect(result.state.sides.player.orderTriggered).toBe(true);
    expect(result.state.sides.ai.board.close[0].damage).toBe(2);
  });

  it('lets Manewr move a mobile unit without consuming the play turn', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    );
    if (!unit) throw new Error('Expected a mobile close-row unit');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const selected = applyBattleAction(state, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'manewr',
    });
    const withUnit = {
      ...selected.state,
      sides: {
        ...selected.state.sides,
        player: {
          ...selected.state.sides.player,
          board: {
            ...selected.state.sides.player.board,
            close: [
              { uid: 'mover', definitionId: unit.id, damage: 1, bonus: 2 },
            ],
          },
        },
      },
    };
    const moved = applyBattleAction(withUnit, {
      type: 'USE_MANEUVER',
      actor: 'player',
      operation: { type: 'move', cardUid: 'mover', toRow: 'ranged' },
    });

    expect(moved.state.activePlayer).toBe('player');
    expect(moved.state.phase).toBe('PLAYER_TURN');
    expect(moved.state.sides.player.board.close).toEqual([]);
    expect(moved.state.sides.player.board.ranged).toEqual([
      { uid: 'mover', definitionId: unit.id, damage: 1, bonus: 2 },
    ]);
    expect(moved.state.sides.player.orderTriggered).toBe(true);
    expect(moved.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'manewr',
    });
    expect(() =>
      applyBattleAction(moved.state, {
        type: 'USE_MANEUVER',
        actor: 'player',
        operation: { type: 'move', cardUid: 'mover', toRow: 'close' },
      }),
    ).toThrow(BattleActionError);
  });

  it('swaps one hand card with a selected card in its own deck', () => {
    const handCard = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const deckCard = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && !card.hero && !card.special && !card.traitor,
    );
    if (!handCard || !deckCard) throw new Error('Expected hand and deck units');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'hand', definitionId: handCard.id, damage: 0, bonus: 0 }],
        deck: [{ uid: 'deck', definitionId: deckCard.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const selected = applyBattleAction(state, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'manewr',
    });
    const swapped = applyBattleAction(selected.state, {
      type: 'USE_MANEUVER',
      actor: 'player',
      operation: { type: 'exchange', handCardUid: 'hand', deckCardUid: 'deck' },
    });

    expect(swapped.state.activePlayer).toBe('player');
    expect(swapped.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'deck',
    ]);
    expect(swapped.state.sides.player.deck.map((card) => card.uid)).toEqual([
      'hand',
    ]);
    expect(swapped.state.sides.player.orderTriggered).toBe(true);
  });

  it('rejects moving an immovable unit', () => {
    const tabor = CARD_DEFINITIONS.find((card) => card.immovable);
    if (!tabor) throw new Error('Expected an immovable unit');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const selected = applyBattleAction(state, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'manewr',
    });
    const withTabor = {
      ...selected.state,
      sides: {
        ...selected.state.sides,
        player: {
          ...selected.state.sides.player,
          board: {
            ...selected.state.sides.player.board,
            ranged: [
              { uid: 'tabor', definitionId: tabor.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    expect(() =>
      applyBattleAction(withTabor, {
        type: 'USE_MANEUVER',
        actor: 'player',
        operation: { type: 'move', cardUid: 'tabor', toRow: 'close' },
      }),
    ).toThrow(BattleActionError);
  });

  it('rejects moving a close unit across a non-adjacent row', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a close-row unit');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const selected = applyBattleAction(state, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'manewr',
    });
    const withUnit = {
      ...selected.state,
      sides: {
        ...selected.state.sides,
        player: {
          ...selected.state.sides.player,
          board: {
            ...selected.state.sides.player.board,
            close: [{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    expect(() =>
      applyBattleAction(withUnit, {
        type: 'USE_MANEUVER',
        actor: 'player',
        operation: { type: 'move', cardUid: 'unit', toRow: 'siege' },
      }),
    ).toThrow(BattleActionError);
  });

  it('lists only legal maneuver actions and excludes spies', () => {
    const spy = CARD_DEFINITIONS.find((card) => card.ability === 'spy');
    const closeUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!spy || !closeUnit) throw new Error('Expected spy and close unit');

    const state = createState();
    const selected = applyBattleAction(state, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'manewr',
    });
    const withUnits = {
      ...selected.state,
      sides: {
        ...selected.state.sides,
        player: {
          ...selected.state.sides.player,
          board: {
            ...selected.state.sides.player.board,
            close: [
              { uid: 'spy', definitionId: spy.id, damage: 0, bonus: 0 },
              { uid: 'unit', definitionId: closeUnit.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    expect(availableManeuverActions(withUnits, 'player')).toEqual([
      {
        type: 'USE_MANEUVER',
        actor: 'player',
        operation: { type: 'move', cardUid: 'unit', toRow: 'ranged' },
      },
    ]);
  });
});
