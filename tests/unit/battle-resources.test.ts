import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function stateWithHand(
  definitionId: string,
  terrainId = 'plain',
  fireTokens = 0,
) {
  const state = createBattleState({
    seed: 912,
    terrainId,
    player: {
      factionId: 'poland',
      leaderId: 'pl_l1',
      hand: [{ uid: 'unit', definitionId, damage: 0, bonus: 0 }],
    },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });

  return {
    ...state,
    sides: {
      ...state.sides,
      player: { ...state.sides.player, fireTokens },
    },
  };
}

describe('battle resources', () => {
  it('starts each side with one Powder, or two in a port, and no Fire', () => {
    const plain = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const port = createBattleState({
      seed: 1,
      terrainId: 'port',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(plain.sides.player).toMatchObject({ powder: 1, fireTokens: 0 });
    expect(port.sides.ai).toMatchObject({ powder: 2, fireTokens: 0 });
  });

  it('spends one Fire for a +2 close-row bonus', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.ability !== 'hist_conde',
    );
    if (!unit) throw new Error('Expected an eligible close-row unit');

    const result = applyBattleAction(stateWithHand(unit.id, 'plain', 1), {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'unit',
      row: 'close',
      spendFireBoost: true,
    });

    expect(result.state.sides.player.board.close[0].bonus).toBe(2);
    expect(result.state.sides.player.fireTokens).toBe(0);
    expect(result.events).toContainEqual({
      type: 'fire-changed',
      actor: 'player',
      delta: -1,
      fireTokens: 0,
      reason: 'close-boost',
    });
  });

  it('rejects a Fire boost when the side has no Fire', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.ability !== 'hist_conde',
    );
    if (!unit) throw new Error('Expected an eligible close-row unit');

    expect(() =>
      applyBattleAction(stateWithHand(unit.id), {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'unit',
        row: 'close',
        spendFireBoost: true,
      }),
    ).toThrow(BattleActionError);
  });

  it('gains Fire from ranged play up to three tokens', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' && !card.hero && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected an eligible ranged unit');

    const result = applyBattleAction(stateWithHand(unit.id, 'plain', 2), {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'unit',
      row: 'ranged',
    });

    expect(result.state.sides.player.fireTokens).toBe(3);
    expect(result.events).toContainEqual({
      type: 'fire-changed',
      actor: 'player',
      delta: 1,
      fireTokens: 3,
      reason: 'unit-played',
    });
  });

  it('does not gain Fire from siege play in a forest', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' && !card.hero && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected an eligible siege unit');

    const result = applyBattleAction(stateWithHand(unit.id, 'forest'), {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'unit',
      row: 'siege',
    });

    expect(result.state.sides.player.fireTokens).toBe(0);
    expect(result.events).not.toContainEqual(
      expect.objectContaining({ type: 'fire-changed' }),
    );
  });

  it('gains Powder from a qualifying card up to the three-token cap', () => {
    const supplier = CARD_DEFINITIONS.find((card) => card.givesPowder);
    if (!supplier) throw new Error('Expected a Powder-supplying card');

    const initial = stateWithHand(supplier.id, 'port');
    const gained = applyBattleAction(initial, {
      type: 'GAIN_POWDER',
      actor: 'player',
      sourceCardUid: 'unit',
    });
    const capped = applyBattleAction(
      {
        ...gained.state,
        sides: {
          ...gained.state.sides,
          player: { ...gained.state.sides.player, powder: 3 },
        },
      },
      {
        type: 'GAIN_POWDER',
        actor: 'player',
        sourceCardUid: 'unit',
      },
    );

    expect(initial.sides.player.powder).toBe(2);
    expect(gained.state.sides.player.powder).toBe(3);
    expect(gained.events).toContainEqual({
      type: 'powder-changed',
      actor: 'player',
      delta: 1,
      powder: 3,
    });
    expect(capped.state.sides.player.powder).toBe(3);
    expect(capped.events).toEqual([]);
  });

  it('spends Powder to damage only the selected non-hero enemy', () => {
    const cannon = CARD_DEFINITIONS.find((card) => card.usesPowder);
    const target = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!cannon || !target) {
      throw new Error('Expected a Powder-using card and a combat unit');
    }

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...state,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          powder: 1,
          board: {
            ...state.sides.player.board,
            siege: [
              {
                uid: 'cannon',
                definitionId: cannon.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              {
                uid: 'selected',
                definitionId: target.id,
                damage: 0,
                bonus: 0,
              },
              {
                uid: 'other',
                definitionId: target.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'USE_POWDER',
      actor: 'player',
      sourceCardUid: 'cannon',
      target: 'ai',
      row: 'close',
      cardUid: 'selected',
    });

    expect(result.state.sides.player.powder).toBe(0);
    expect(result.state.sides.ai.board.close[0].damage).toBe(2);
    expect(result.state.sides.ai.board.close[1].damage).toBe(0);
    expect(result.events).toContainEqual({
      type: 'powder-changed',
      actor: 'player',
      delta: -1,
      powder: 0,
    });
  });

  it('rejects Powder use without spending a Powder token', () => {
    const cannon = CARD_DEFINITIONS.find((card) => card.usesPowder);
    const target = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!cannon || !target) {
      throw new Error('Expected a Powder-using card and a combat unit');
    }

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withoutPowder = {
      ...state,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          powder: 0,
          board: {
            ...state.sides.player.board,
            siege: [
              {
                uid: 'cannon',
                definitionId: cannon.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              {
                uid: 'target',
                definitionId: target.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
      },
    };

    expect(() =>
      applyBattleAction(withoutPowder, {
        type: 'USE_POWDER',
        actor: 'player',
        sourceCardUid: 'cannon',
        target: 'ai',
        row: 'close',
        cardUid: 'target',
      }),
    ).toThrow(BattleActionError);
  });
});
