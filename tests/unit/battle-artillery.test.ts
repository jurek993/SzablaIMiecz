import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import { applyBattleAction, createBattleState } from '../../src/game/battle';

const artillery = CARD_DEFINITIONS.find((card) => card.id === 'hist_nt_dziala_szw');
const target = CARD_DEFINITIONS.find((card) => card.row === 'close' && !card.hero && !card.special && !card.traitor);
if (!artillery || !target) throw new Error('Missing artillery test definitions');

describe('targeted artillery', () => {
  it('charges only the selected cannon, spends powder, uses shared damage and does not consume the turn', () => {
    const base = createBattleState({ seed: 1, terrainId: 'plain', player: { factionId: 'poland', leaderId: 'pl_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const state = { ...base, sides: { ...base.sides, player: { ...base.sides.player, powder: 2, board: { ...base.sides.player.board, siege: [{ uid: 'cannon', definitionId: artillery.id, damage: 0, bonus: 0, charges: 2 }, { uid: 'cannon2', definitionId: artillery.id, damage: 0, bonus: 0, charges: 2 }] } }, ai: { ...base.sides.ai, board: { ...base.sides.ai.board, close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }] } } } };
    const result = applyBattleAction(state, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: 'cannon', target: 'ai', row: 'close', cardUid: 'target' });
    expect(result.state.activePlayer).toBe('player');
    expect(result.state.sides.player.powder).toBe(1);
    expect(result.state.sides.player.artilleryShotUsedRound).toBe(true);
    expect(result.state.sides.player.board.siege.map((card) => card.charges)).toEqual([1, 2]);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(3);
  });
});

describe('artillery variants', () => {
  it('uses the five specified faction and neutral shot profiles', () => {
    const profiles = [
      ['hist_pl_dziala_koronne', 4, 2, 1, 3],
      ['hist_fr_bateria_krolewska', 3, 3, 1, 3],
      ['hist_es_dziala_mediolanu', 5, 2, 2, 5],
      ['hist_os_wielka_bombarda', 4, 2, 1, 5],
      ['hist_nt_artyl_polowa', 4, 2, 1, 3],
    ] as const;
    for (const [id, str, charges, cost, damage] of profiles) {
      expect(CARD_DEFINITIONS.find((card) => card.id === id)).toMatchObject({ artillery: true, str, charges, shotCost: cost, shotDamage: damage, row: 'siege' });
    }
  });

  it('limits the side to one shot each round and reduces hero damage by one', () => {
    const hero = CARD_DEFINITIONS.find((card) => card.hero && card.row === 'close');
    if (!hero) throw new Error('Expected a close-row hero');
    const base = createBattleState({ seed: 2, terrainId: 'plain', player: { factionId: 'poland', leaderId: 'pl_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const state = { ...base, sides: { ...base.sides, player: { ...base.sides.player, powder: 2, board: { ...base.sides.player.board, siege: [{ uid: 'gun', definitionId: artillery.id, damage: 0, bonus: 0, charges: 2 }] } }, ai: { ...base.sides.ai, board: { ...base.sides.ai.board, close: [{ uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 }] } } } };
    const fired = applyBattleAction(state, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: 'gun', target: 'ai', row: 'close', cardUid: 'hero' });
    expect(fired.state.sides.ai.board.close[0]?.damage).toBe(2);
    expect(() => applyBattleAction(fired.state, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: 'gun', target: 'ai', row: 'close', cardUid: 'hero' })).toThrow(/already fired/i);
  });

  it('applies the Ottoman morale penalty after a bombard shot', () => {
    const bombarda = CARD_DEFINITIONS.find((card) => card.id === 'hist_os_wielka_bombarda');
    if (!bombarda) throw new Error('Expected Ottoman artillery');
    const base = createBattleState({ seed: 3, terrainId: 'plain', player: { factionId: 'ottoman', leaderId: 'os_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const state = { ...base, sides: { ...base.sides, player: { ...base.sides.player, powder: 1, board: { ...base.sides.player.board, siege: [{ uid: 'gun', definitionId: bombarda.id, damage: 0, bonus: 0, charges: 2 }] } }, ai: { ...base.sides.ai, board: { ...base.sides.ai.board, close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }] } } } };
    const fired = applyBattleAction(state, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: 'gun', target: 'ai', row: 'close', cardUid: 'target' });
    expect(fired.state.sides.player.morale.siege).toBe(-1);
  });
});
