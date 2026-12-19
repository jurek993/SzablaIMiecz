import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import { applyBattleAction, createBattleState } from '../../src/game/battle';
import { nextRandom, shuffleWithSeed } from '../../src/game/rng';
import { scoreBattleRow } from '../../src/game/scoring';

const weatherEffects = [
  ['weather_frost', { frost: true, fog: false, rain: false }],
  ['weather_fog', { frost: false, fog: true, rain: false }],
  ['weather_rain', { frost: false, fog: false, rain: true }],
  ['weather_clear', { frost: false, fog: false, rain: false }],
] as const;

describe('registered weather card effects', () => {
  it.each(weatherEffects)('resolves %s through its registered handler', (ability, weather) => {
    const definition = CARD_DEFINITIONS.find(
      (card) => card.ability === ability,
    );
    if (!definition) throw new Error(`Expected card with ${ability} effect`);

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'weather-card',
            definitionId: definition.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial =
      ability === 'weather_clear'
        ? { ...state, weather: { frost: true, fog: true, rain: true } }
        : state;
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'weather-card',
      row: 'close',
    });

    expect(result.state.weather).toEqual(weather);
    expect(result.state.sides.player.hand).toEqual([]);
    expect(result.state.sides.player.grave).toEqual([
      {
        uid: 'weather-card',
        definitionId: definition.id,
        damage: 0,
        bonus: 0,
      },
    ]);
    expect(result.state.sides.player.board).toEqual({
      close: [],
      ranged: [],
      siege: [],
    });
    expect(result.state.activePlayer).toBe('ai');
    expect(result.events).toContainEqual({
      type: 'weather-changed',
      actor: 'player',
      weather,
    });
  });

  it('keeps multiple weather effects active until clear sky is played', () => {
    const abilities = weatherEffects.map(([ability]) => ability);
    const cards = abilities.map((ability, index) => {
      const definition = CARD_DEFINITIONS.find(
        (card) => card.ability === ability,
      );
      if (!definition) throw new Error(`Expected card with ${ability} effect`);
      return {
        uid: `weather-${index}`,
        definitionId: definition.id,
        damage: 0,
        bonus: 0,
      };
    });
    let state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: cards.filter((_, index) => index % 2 === 0),
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: cards.filter((_, index) => index % 2 === 1),
      },
    });

    for (let index = 0; index < abilities.length; index += 1) {
      const actor = index % 2 === 0 ? 'player' : 'ai';
      state = applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor,
        cardUid: `weather-${index}`,
        row: 'close',
      }).state;
    }

    expect(state.weather).toEqual({ frost: false, fog: false, rain: false });
    expect(state.sides.player.grave.map((card) => card.uid)).toEqual([
      'weather-0',
      'weather-2',
    ]);
    expect(state.sides.ai.grave.map((card) => card.uid)).toEqual([
      'weather-1',
      'weather-3',
    ]);
  });

  it.each([
    ['winter', 'weather_frost', 'close'],
    ['spring', 'weather_fog', 'ranged'],
    ['autumn', 'weather_rain', 'siege'],
  ] as const)(
    'enhances %s weather against non-hero units in the affected row',
    (season, ability, row) => {
      const weather = CARD_DEFINITIONS.find((card) => card.ability === ability);
      const unit = CARD_DEFINITIONS.find(
        (card) => card.row === row && !card.hero && !card.special && !card.traitor,
      );
      if (!weather || !unit) {
        throw new Error(`Expected ${ability} and a ${row} unit`);
      }

      const created = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            { uid: 'season-weather', definitionId: weather.id, damage: 0, bonus: 0 },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const initial = {
        ...created,
        season,
        sides: {
          ...created.sides,
          ai: {
            ...created.sides.ai,
            horn: { ...created.sides.ai.horn, [row]: true },
            board: {
              ...created.sides.ai.board,
              [row]: [{ uid: 'weather-target', definitionId: unit.id, damage: 0, bonus: 0 }],
            },
          },
        },
      };

      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'season-weather',
        row: 'close',
      });

      expect(result.state.sides.ai.board[row][0]?.damage).toBe(2);
      expect(result.state.sides.ai.horn[row]).toBe(false);
    },
  );

  it('lets summer Scorch destroy the next strongest unit after its first target', () => {
    const scorch = CARD_DEFINITIONS.find((card) => card.ability === 'scorch');
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!scorch || !unit) throw new Error('Expected Scorch and a Close unit');

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'summer-scorch', definitionId: scorch.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      season: 'summer' as const,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'strongest', definitionId: unit.id, damage: 0, bonus: 5 },
              { uid: 'second', definitionId: unit.id, damage: 0, bonus: 3 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'summer-scorch',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toEqual([]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toContain(
      'second',
    );
  });

  it('lets summer Scorch scorch an enemy after a tied first wave', () => {
    const scorch = CARD_DEFINITIONS.find((card) => card.ability === 'scorch');
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!scorch || !unit) throw new Error('Expected Scorch and a Close unit');

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'summer-scorch', definitionId: scorch.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      season: 'summer' as const,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'strongest-a', definitionId: unit.id, damage: 0, bonus: 5 },
              { uid: 'strongest-b', definitionId: unit.id, damage: 0, bonus: 5 },
            ],
          },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              { uid: 'enemy-unit', definitionId: unit.id, damage: 0, bonus: 3 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'summer-scorch',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toEqual([]);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(2);
  });

  it('activates the command horn for non-hero units in the chosen row', () => {
    const horn = CARD_DEFINITIONS.find((card) => card.ability === 'horn');
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!horn || !unit || !hero) {
      throw new Error('Expected horn, unit, and hero card definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'fortress',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'horn', definitionId: horn.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'horn',
      row: 'close',
    });

    expect(result.state.sides.player.horn).toEqual({
      close: true,
      ranged: false,
      siege: false,
    });
    expect(scoreBattleRow(result.state, 'player', 'close').cardsSum).toBe(
      unit.str + hero.str + 2,
    );
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'horn',
    ]);
  });

  it('returns a selected non-hero with cleared modifiers when playing a decoy', () => {
    const decoy = CARD_DEFINITIONS.find((card) => card.ability === 'decoy');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    );
    if (!decoy || !unit) {
      throw new Error('Expected decoy and movable unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'decoy', definitionId: decoy.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'target', definitionId: unit.id, damage: 2, bonus: 3 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'decoy',
      row: 'close',
      targetCardUid: 'target',
    });

    expect(result.state.sides.player.board.close).toEqual([]);
    expect(result.state.sides.player.hand).toContainEqual({
      uid: 'target',
      definitionId: unit.id,
      damage: 0,
      bonus: 0,
      terrainPenalty: 0,
    });
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'decoy',
    ]);
  });

  it('does not return a hero targeted by a decoy', () => {
    const decoy = CARD_DEFINITIONS.find((card) => card.ability === 'decoy');
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!decoy || !hero) throw new Error('Expected decoy and hero definitions');

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'decoy', definitionId: decoy.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'target-hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'decoy',
      row: 'close',
      targetCardUid: 'target-hero',
    });

    expect(result.state.sides.player.board.close.map((card) => card.uid)).toEqual([
      'target-hero',
    ]);
    expect(result.state.sides.player.hand).toEqual([]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'decoy',
    ]);
  });

  it('scorches every highest-strength non-hero and leaves heroes untouched', () => {
    const scorch = CARD_DEFINITIONS.find((card) => card.ability === 'scorch');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !['bond', 'morale', 'row_synergy'].includes(card.ability),
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!scorch || !unit || !hero) {
      throw new Error('Expected scorch, unit, and hero definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'scorch', definitionId: scorch.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'player-high', definitionId: unit.id, damage: 0, bonus: 1 },
              { uid: 'player-hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              { uid: 'ai-tie', definitionId: unit.id, damage: 1, bonus: 2 },
              { uid: 'ai-low', definitionId: unit.id, damage: 2, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'scorch',
      row: 'close',
    });

    expect(result.state.sides.player.board.close.map((card) => card.uid)).toEqual([
      'player-hero',
    ]);
    expect(result.state.sides.ai.board.close.map((card) => card.uid)).toEqual([
      'ai-low',
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'scorch',
      'player-high',
    ]);
    expect(result.state.sides.ai.grave.map((card) => card.uid)).toEqual([
      'ai-tie',
    ]);
    expect(result.events).toContainEqual({
      type: 'unit-died',
      target: 'player',
      row: 'close',
      cardUid: 'player-high',
    });
    expect(result.events).toContainEqual({
      type: 'unit-died',
      target: 'ai',
      row: 'close',
      cardUid: 'ai-tie',
    });
  });

  it('applies the Cauldron morale penalty when Scorch kills it', () => {
    const scorch = CARD_DEFINITIONS.find((card) => card.ability === 'scorch');
    const cauldron = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kociol',
    );
    if (!scorch || !cauldron) {
      throw new Error('Expected Scorch and Janissary Cauldron definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'scorch', definitionId: scorch.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          morale: { close: 0, ranged: 1, siege: 0 },
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'cauldron', definitionId: cauldron.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'scorch',
      row: 'close',
    });

    expect(result.state.sides.player.morale).toEqual({
      close: -1,
      ranged: 0,
      siege: 0,
    });
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'player',
      row: 'close',
      delta: -1,
      morale: -1,
    });
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'player',
      row: 'ranged',
      delta: -1,
      morale: 0,
    });
  });

  it('returns at most two selected movable units with White Flag', () => {
    const whiteFlag = CARD_DEFINITIONS.find(
      (card) => card.ability === 'sp_white_flag',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!whiteFlag || !unit || !hero) {
      throw new Error('Expected White Flag, unit, and hero definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'white-flag', definitionId: whiteFlag.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'first', definitionId: unit.id, damage: 2, bonus: 3, terrainPenalty: -1 },
              { uid: 'second', definitionId: unit.id, damage: 1, bonus: 2, terrainPenalty: -2 },
              { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'white-flag',
      row: 'close',
      targetCardUids: ['first', 'second', 'hero'],
    });

    expect(result.state.sides.player.board.close.map((card) => card.uid)).toEqual([
      'hero',
    ]);
    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'first',
      'second',
    ]);
    expect(result.state.sides.player.hand).toMatchObject([
      { damage: 0, bonus: 0, terrainPenalty: 0 },
      { damage: 0, bonus: 0, terrainPenalty: 0 },
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'white-flag',
    ]);
    expect(result.state.sides.player.morale.close).toBe(1);
  });

  it('uses the selected eligible ranged target for Aztec Gold', () => {
    const gold = CARD_DEFINITIONS.find(
      (card) => card.ability === 'sp_aztec_gold',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        card.str <= 6 &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    );
    const immovable = CARD_DEFINITIONS.find((card) => card.immovable);
    if (!gold || !unit || !immovable) {
      throw new Error('Expected Aztec Gold, ranged unit, and immovable card definitions');
    }
    const selectedBonus = Math.max(0, 5 - unit.str);

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'gold', definitionId: gold.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              { uid: 'strongest', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'selected', definitionId: unit.id, damage: 1, bonus: selectedBonus },
              { uid: 'immovable', definitionId: immovable.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'gold',
      row: 'ranged',
      targetCardUid: 'selected',
    });

    expect(result.state.sides.ai.board.ranged.map((card) => card.uid)).toEqual([
      'strongest',
      'immovable',
    ]);
    expect(result.state.sides.player.board.ranged).toEqual([
      {
        uid: 'selected',
        definitionId: unit.id,
        damage: 0,
        bonus: selectedBonus,
      },
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'gold',
    ]);
  });

  it('uses the same eligible capture rule for Silver of Potosi', () => {
    const potosi = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_potosi',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        card.str <= 6 &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    );
    if (!potosi || !unit) {
      throw new Error('Expected Potosi and eligible ranged unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'potosi', definitionId: potosi.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              { uid: 'target', definitionId: unit.id, damage: 1, bonus: 2 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'potosi',
      row: 'ranged',
    });

    expect(result.state.sides.ai.board.ranged).toEqual([]);
    expect(result.state.sides.player.board.ranged).toEqual([
      { uid: 'target', definitionId: unit.id, damage: 0, bonus: 2 },
    ]);
  });

  it('uses the shared damage action on the two strongest ambush targets', () => {
    const ambush = CARD_DEFINITIONS.find(
      (card) => card.ability === 'sp_barb_ambush',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!ambush || !unit || !hero) {
      throw new Error('Expected ambush, unit, and hero definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'ambush', definitionId: ambush.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              { uid: 'strongest', definitionId: unit.id, damage: 0, bonus: 3 },
              { uid: 'second', definitionId: unit.id, damage: 0, bonus: 2 },
              { uid: 'weakest', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'ambush',
      row: 'close',
    });

    expect(result.state.sides.ai.board.close).toMatchObject([
      { uid: 'strongest', damage: 2, bonus: 3 },
      { uid: 'second', damage: 2, bonus: 2 },
      { uid: 'weakest', damage: 0, bonus: 0 },
      { uid: 'hero', damage: 0, bonus: 0 },
    ]);
    expect(result.events).toContainEqual({
      type: 'damage-applied',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'strongest',
      amount: 2,
    });
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'ambush',
    ]);
  });

  it('damages enemy close units and lowers their morale with Kebab', () => {
    const kebab = CARD_DEFINITIONS.find(
      (card) => card.ability === 'sp_gemuse_kebab',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!kebab || !unit || !hero) {
      throw new Error('Expected Kebab, unit, and hero definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'kebab', definitionId: kebab.id, damage: 0, bonus: 0 },
        ],
      },
    });
    const initial = {
      ...created,
      activePlayer: 'ai' as const,
      phase: 'AI_TURN' as const,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              {
                uid: 'fragile',
                definitionId: unit.id,
                damage: unit.str - 1,
                bonus: 0,
              },
              { uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'kebab',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toMatchObject([
      { uid: 'unit', damage: 1 },
      { uid: 'hero', damage: 0 },
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'fragile',
    ]);
    expect(result.state.sides.player.morale.close).toBe(-1);
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'ai',
      target: 'player',
      row: 'close',
      delta: -1,
      morale: -1,
    });
  });

  it('boosts own close units, raises morale, and hits enemy ranged units with Veto', () => {
    const veto = CARD_DEFINITIONS.find(
      (card) => card.ability === 'sp_liberum_veto',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (!veto || !unit || !hero) {
      throw new Error('Expected Veto, unit, and hero definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'veto', definitionId: veto.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'ally', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'own-hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              { uid: 'enemy', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'enemy-hero', definitionId: hero.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'veto',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toMatchObject([
      { uid: 'ally', bonus: 1 },
      { uid: 'own-hero', bonus: 0 },
    ]);
    expect(result.state.sides.player.morale.close).toBe(1);
    expect(result.state.sides.ai.board.ranged).toMatchObject([
      { uid: 'enemy', damage: 1 },
      { uid: 'enemy-hero', damage: 0 },
    ]);
    expect(result.state.sides.ai.morale.ranged).toBe(0);
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'player',
      row: 'close',
      delta: 1,
      morale: 1,
    });
  });

  it('applies Typhus row strength and morale penalties symmetrically', () => {
    const typhus = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_tyfus',
    );
    const rangedUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && !card.hero && !card.special && !card.traitor,
    );
    const closeUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!typhus || !rangedUnit || !closeUnit) {
      throw new Error('Expected Typhus and unit definitions for both rows');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'typhus', definitionId: typhus.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'player-close', definitionId: closeUnit.id, damage: 0, bonus: 0 },
            ],
            ranged: [
              { uid: 'player-ranged', definitionId: rangedUnit.id, damage: 0, bonus: 0 },
            ],
          },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              { uid: 'ai-ranged', definitionId: rangedUnit.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'typhus',
      row: 'ranged',
    });

    expect(result.state.sides.player.rowDebuff).toEqual({
      close: 0,
      ranged: 1,
      siege: 0,
    });
    expect(result.state.sides.ai.rowDebuff).toEqual({
      close: 0,
      ranged: 1,
      siege: 0,
    });
    expect(result.state.sides.player.morale.ranged).toBe(-1);
    expect(result.state.sides.ai.morale.ranged).toBe(-1);
    expect(scoreBattleRow(result.state, 'player', 'ranged').cardsSum).toBe(
      Math.max(1, rangedUnit.str - 1),
    );
    expect(scoreBattleRow(result.state, 'player', 'close').cardsSum).toBe(
      closeUnit.str,
    );
  });

  it('boosts up to two movable units and morale in the selected row with Countermarch', () => {
    const countermarch = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kontrmarsz',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor && !card.immovable,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    const immovable = CARD_DEFINITIONS.find((card) => card.immovable);
    if (!countermarch || !unit || !hero || !immovable) {
      throw new Error('Expected Countermarch, unit, hero, and immovable definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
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
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              { uid: 'close-target', definitionId: unit.id, damage: 0, bonus: 0 },
            ],
            ranged: [
              { uid: 'first', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'second', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'third', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
              { uid: 'immovable', definitionId: immovable.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'countermarch',
      row: 'ranged',
      targetCardUids: ['close-target', 'second'],
      targetPositions: [0, 0],
    });

    expect(result.state.sides.player.board.close).toMatchObject([
      { uid: 'close-target', bonus: 1 },
    ]);
    expect(result.state.sides.player.board.ranged).toMatchObject([
      { uid: 'second', bonus: 1 },
      { uid: 'first', bonus: 0 },
      { uid: 'third', bonus: 0 },
      { uid: 'hero', bonus: 0 },
      { uid: 'immovable', bonus: 0 },
    ]);
    expect(result.state.sides.player.morale.ranged).toBe(1);
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'player',
      row: 'ranged',
      delta: 1,
      morale: 1,
    });
  });

  it('allows Countermarch without moving units when the player finishes selection', () => {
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
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'countermarch',
      row: 'close',
    });

    expect(result.state.sides.player.board.close[0]).toMatchObject({
      uid: 'unit',
      bonus: 0,
    });
    expect(result.state.sides.player.morale.close).toBe(1);
  });

  it('places a spy on the enemy row and draws up to two cards from the deck', () => {
    const spy = CARD_DEFINITIONS.find((card) => card.ability === 'spy');
    const synergy = CARD_DEFINITIONS.find((card) => card.ability === 'spy_synergy');
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor && card.ability !== 'spy',
    );
    if (!spy || !synergy || !unit) {
      throw new Error('Expected spy, synergy, and unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'spy', definitionId: spy.id, damage: 0, bonus: 0 }],
        deck: [
          { uid: 'draw-first', definitionId: unit.id, damage: 0, bonus: 0 },
          { uid: 'draw-second', definitionId: unit.id, damage: 0, bonus: 0 },
          { uid: 'draw-last', definitionId: unit.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              { uid: 'synergy', definitionId: synergy.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'spy',
      row: spy.row === 'close' ? 'close' : 'ranged',
    });

    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'draw-last',
      'draw-second',
    ]);
    expect(result.state.sides.player.deck.map((card) => card.uid)).toEqual([
      'draw-first',
    ]);
    expect(result.state.sides.ai.board[spy.row === 'close' ? 'close' : 'ranged']).toContainEqual({
      uid: 'spy',
      definitionId: spy.id,
      damage: 0,
      bonus: 0,
    });
    expect(result.state.sides.player.grave).toEqual([]);
    expect(
      scoreBattleRow(
        result.state,
        'ai',
        spy.row === 'close' ? 'close' : 'ranged',
      ).cardsSum,
    ).toBe(spy.str - 1);
    expect(scoreBattleRow(result.state, 'ai', 'close').cardsSum).toBe(
      synergy.str + 2,
    );
    expect(result.events).toContainEqual({
      type: 'cards-drawn',
      actor: 'player',
      count: 2,
      cardUids: ['draw-last', 'draw-second'],
    });
  });

  it('lets the Polish traitor capture the strongest eligible close unit first', () => {
    const traitor = CARD_DEFINITIONS.find((card) => card.ability === 'traitor_pl');
    const closeUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && card.str <= 6 && !card.hero && !card.traitor,
    );
    const rangedUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && card.str <= 6 && !card.hero && !card.traitor,
    );
    const draw = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!traitor || !closeUnit || !rangedUnit || !draw) {
      throw new Error('Expected Polish traitor and eligible unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'traitor', definitionId: traitor.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              {
                uid: 'close-target',
                definitionId: closeUnit.id,
                damage: 0,
                bonus: Math.max(0, 5 - closeUnit.str),
              },
            ],
            ranged: [
              {
                uid: 'ranged-target',
                definitionId: rangedUnit.id,
                damage: 0,
                bonus: Math.max(0, 5 - rangedUnit.str),
              },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'traitor',
      row: 'close',
    });

    expect(result.state.sides.ai.board.close).toEqual([]);
    expect(result.state.sides.ai.board.ranged).toHaveLength(1);
    expect(result.state.sides.player.board.close).toEqual([
      {
        uid: 'close-target',
        definitionId: closeUnit.id,
        damage: 0,
        bonus: Math.max(0, 5 - closeUnit.str),
      },
    ]);
    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'draw',
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'traitor',
    ]);
  });

  it.each([
    ['traitor_fr', 2, true],
    ['traitor_es', 1, false],
    ['traitor_br', 2, false],
  ] as const)(
    '%s damages its designated targets in the strongest enemy row',
    (ability, damage, breaksHorn) => {
      const traitor = CARD_DEFINITIONS.find((card) => card.ability === ability);
      const unit = CARD_DEFINITIONS.find(
        (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
      );
      const draw = CARD_DEFINITIONS.find(
        (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
      );
      if (!traitor || !unit || !draw) {
        throw new Error(`Expected ${ability} and unit definitions`);
      }

      const created = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: 'traitor', definitionId: traitor.id, damage: 0, bonus: 0 }],
          deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const initial = {
        ...created,
        sides: {
          ...created.sides,
          ai: {
            ...created.sides.ai,
            horn: {
              close: false,
              ranged: breaksHorn,
              siege: false,
            },
            board: {
              ...created.sides.ai.board,
              close: [
                { uid: 'strong', definitionId: unit.id, damage: 0, bonus: 3 },
                { uid: 'second', definitionId: unit.id, damage: 0, bonus: 2 },
                { uid: 'weak', definitionId: unit.id, damage: 0, bonus: 0 },
              ],
              ranged: [
                { uid: 'ranged', definitionId: unit.id, damage: 0, bonus: 0 },
              ],
            },
          },
        },
      };

      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'traitor',
        row: 'close',
      });
      const close = result.state.sides.ai.board.close;

      if (ability === 'traitor_br') {
        expect(close).toMatchObject([
          { uid: 'strong', damage },
          { uid: 'second', damage },
          { uid: 'weak', damage: 0 },
        ]);
      } else {
        expect(close).toMatchObject([
          { uid: 'strong', damage },
          { uid: 'second', damage },
          { uid: 'weak', damage },
        ]);
      }
      expect(result.state.sides.ai.horn.ranged).toBe(false);
      expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
        'draw',
      ]);
    },
  );

  it('directly destroys an eligible siege unit with the Ottoman traitor', () => {
    const traitor = CARD_DEFINITIONS.find((card) => card.ability === 'traitor_os');
    const siegeUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        card.str <= 9 &&
        !card.hero &&
        !card.traitor &&
        card.ability !== 'hist_vauban',
    );
    const draw = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!traitor || !siegeUnit || !draw) {
      throw new Error('Expected Ottoman traitor and eligible siege unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [{ uid: 'traitor-os', definitionId: traitor.id, damage: 0, bonus: 0 }],
        deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            siege: [
              { uid: 'siege-target', definitionId: siegeUnit.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'traitor-os',
      row: 'siege',
    });

    expect(result.state.sides.ai.board.siege).toEqual([]);
    expect(result.state.sides.ai.grave.map((card) => card.uid)).toEqual([
      'siege-target',
    ]);
    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'draw',
    ]);
    expect(result.events).toContainEqual({
      type: 'unit-died',
      target: 'ai',
      row: 'siege',
      cardUid: 'siege-target',
    });
  });

  it('revives the strongest eligible unit from the grave when playing a medic', () => {
    const medic = CARD_DEFINITIONS.find((card) => card.ability === 'medic');
    const eligible = CARD_DEFINITIONS.filter(
      (card) =>
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.ability !== 'spy',
    ).sort((left, right) => right.str - left.str);
    const strongest = eligible[0];
    const weaker = eligible.find((card) => card.str < strongest?.str);
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    const spy = CARD_DEFINITIONS.find((card) => card.ability === 'spy');
    if (!medic || !strongest || !weaker || !hero || !spy) {
      throw new Error('Expected medic, eligible units, hero, and spy definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'medic', definitionId: medic.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          grave: [
            { uid: 'weaker', definitionId: weaker.id, damage: 0, bonus: 0 },
            { uid: 'spy', definitionId: spy.id, damage: 0, bonus: 0 },
            { uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 },
            { uid: 'strongest', definitionId: strongest.id, damage: 0, bonus: 0 },
          ],
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'medic',
      row: 'ranged',
    });
    const revivedRow =
      strongest.row === 'ranged'
        ? 'ranged'
        : strongest.row === 'siege'
          ? 'siege'
          : 'close';

    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'weaker',
      'spy',
      'hero',
    ]);
    expect(result.state.sides.player.board[revivedRow]).toContainEqual({
      uid: 'strongest',
      definitionId: strongest.id,
      damage: 0,
      bonus: 0,
    });
    expect(result.events).toContainEqual({
      type: 'unit-revived',
      actor: 'player',
      row: revivedRow,
      cardUid: 'strongest',
    });
  });

  it('raises morale in the specified rows when playing Kordecki or Alba', () => {
    const cases = [
      {
        ability: 'hist_kordecki',
        rows: ['close', 'ranged', 'siege'] as const,
        playRow: 'ranged' as const,
      },
      {
        ability: 'hist_alba',
        rows: ['ranged'] as const,
        playRow: 'ranged' as const,
      },
      {
        ability: 'hist_gwardia_szw',
        rows: ['close'] as const,
        playRow: 'close' as const,
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      const card = CARD_DEFINITIONS.find(
        (definition) => definition.ability === testCase.ability,
      );
      if (!card) throw new Error(`Expected ${testCase.ability} definition`);

      const initial = createBattleState({
        seed: 912 + index,
        terrainId: 'forest',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: testCase.ability, definitionId: card.id, damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: testCase.ability,
        row: testCase.playRow,
      });

      for (const row of ['close', 'ranged', 'siege'] as const) {
        expect(result.state.sides.player.morale[row]).toBe(
          testCase.rows.some((targetRow) => targetRow === row) ? 1 : 0,
        );
      }
    }
  });

  it('uses Lisowczycy damage to select a ranged target and rewards a kill', () => {
    const lisowczycy = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_lisowczycy',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!lisowczycy || !target) {
      throw new Error('Expected Lisowczycy and ranged unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'lisowczycy', definitionId: lisowczycy.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          morale: { ...created.sides.player.morale, close: 0 },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              {
                uid: 'target',
                definitionId: target.id,
                damage: Math.max(0, target.str - 1),
                bonus: 0,
              },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'lisowczycy',
      row: 'close',
      targetCardUid: 'target',
    });

    expect(result.state.sides.ai.grave.map((card) => card.uid)).toContain(
      'target',
    );
    expect(result.state.sides.player.board.close).toContainEqual({
      uid: 'lisowczycy',
      definitionId: lisowczycy.id,
      damage: 0,
      bonus: 2,
    });
    expect(result.state.sides.player.morale.close).toBe(1);
    expect(result.events).toContainEqual({
      type: 'card-boosted',
      actor: 'player',
      row: 'close',
      cardUid: 'lisowczycy',
      delta: 2,
    });
  });

  it('lowers enemy close morale with Deliler and strikes when morale reaches panic', () => {
    const deliler = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_deliler',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!deliler || !target) {
      throw new Error('Expected Deliler and close-row unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'deliler', definitionId: deliler.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'deliler',
      row: 'close',
      targetCardUid: 'target',
    });

    expect(result.state.sides.ai.morale.close).toBe(-1);
    expect(result.state.sides.ai.board.close).toContainEqual({
      uid: 'target',
      definitionId: target.id,
      damage: 2,
      bonus: 0,
    });
    expect(result.events).toContainEqual({
      type: 'damage-applied',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'target',
      amount: 2,
    });
  });

  it('does not let Deliler strike when enemy close morale stays above panic', () => {
    const deliler = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_deliler',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!deliler || !target) {
      throw new Error('Expected Deliler and close-row unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'deliler', definitionId: deliler.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          morale: { ...created.sides.ai.morale, close: 1 },
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'deliler',
      row: 'close',
      targetCardUid: 'target',
    });

    expect(result.state.sides.ai.morale.close).toBe(0);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(0);
    expect(result.events.some((event) => event.type === 'damage-applied')).toBe(
      false,
    );
  });

  it('draws and discards a selected card when Tatarzy kill a ranged unit', () => {
    const tatars = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_tatarzy_kr',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    const discardDefinition = CARD_DEFINITIONS.find(
      (card) => card.id !== tatars?.id,
    );
    const drawDefinition = CARD_DEFINITIONS.find(
      (card) => card.id !== tatars?.id && card.id !== discardDefinition?.id,
    );
    if (!tatars || !target || !discardDefinition || !drawDefinition) {
      throw new Error('Expected Tatarzy, target, discard, and draw definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'tatars', definitionId: tatars.id, damage: 0, bonus: 0 },
          {
            uid: 'to-discard',
            definitionId: discardDefinition.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          deck: [
            {
              uid: 'drawn',
              definitionId: drawDefinition.id,
              damage: 0,
              bonus: 0,
            },
          ],
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              {
                uid: 'target',
                definitionId: target.id,
                damage: Math.max(0, target.str - 1),
                bonus: 0,
              },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'tatars',
      row: 'close',
      targetCardUid: 'target',
      discardCardUid: 'to-discard',
    });

    expect(result.state.sides.ai.grave.map((card) => card.uid)).toContain(
      'target',
    );
    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'drawn',
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toContain(
      'to-discard',
    );
    expect(result.events).toContainEqual({
      type: 'cards-drawn',
      actor: 'player',
      count: 1,
      cardUids: ['drawn'],
    });
    expect(result.events).toContainEqual({
      type: 'card-discarded',
      actor: 'player',
      cardUid: 'to-discard',
    });
  });

  it('damages the selected Humbaracı target and its right neighbor', () => {
    const humbaraci = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_humbaraci',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.str >= 4 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!humbaraci || !unit) {
      throw new Error('Expected Humbaracı and eligible unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'humbaraci', definitionId: humbaraci.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [
              { uid: 'left', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'target', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'right', definitionId: unit.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'humbaraci',
      row: 'siege',
      targetCardUid: 'target',
    });

    expect(result.state.sides.ai.board.close).toMatchObject([
      { uid: 'left', damage: 0 },
      { uid: 'target', damage: 2 },
      { uid: 'right', damage: 1 },
    ]);
  });

  it('reveals a seeded opponent hand card and gains strength after a pass with Akıncı', () => {
    const akinci = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_akinci',
    );
    const handDefinitions = CARD_DEFINITIONS.filter(
      (card) => card.id !== akinci?.id,
    ).slice(0, 2);
    if (!akinci || handDefinitions.length < 2) {
      throw new Error('Expected Akıncı and opponent hand definitions');
    }

    const seed = 121;
    const created = createBattleState({
      seed,
      terrainId: 'plain',
      player: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [{ uid: 'akinci', definitionId: akinci.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const enemyHand = handDefinitions.map((definition, index) => ({
      uid: `enemy-hand-${index}`,
      definitionId: definition.id,
      damage: 0,
      bonus: 0,
    }));
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          passed: true,
          hand: enemyHand,
        },
      },
    };
    const random = nextRandom(initial.rngState);
    const revealed = enemyHand[Math.floor(random.value * enemyHand.length)];
    if (!revealed) throw new Error('Expected a seeded card reveal');

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'akinci',
      row: 'close',
    });

    expect(result.state.rngState).toBe(random.nextState);
    expect(result.state.sides.player.board.close).toContainEqual({
      uid: 'akinci',
      definitionId: akinci.id,
      damage: 0,
      bonus: 3,
    });
    expect(result.state.sides.ai.hand).toEqual(enemyHand);
    expect(result.events).toContainEqual({
      type: 'hand-card-revealed',
      actor: 'player',
      target: 'ai',
      cardUid: revealed.uid,
    });
    expect(result.events).toContainEqual({
      type: 'card-boosted',
      actor: 'player',
      row: 'close',
      cardUid: 'akinci',
      delta: 3,
    });
  });

  it('gives Sipahowie +2 when Siege was played earlier in the round', () => {
    const sipahowie = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_sipahowie',
    );
    const siegeUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!sipahowie || !siegeUnit) {
      throw new Error('Expected Sipahowie and Siege unit definitions');
    }

    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [
          { uid: 'sipahowie', definitionId: sipahowie.id, damage: 0, bonus: 0 },
          { uid: 'siege-unit', definitionId: siegeUnit.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...initial,
      sides: {
        ...initial.sides,
        ai: { ...initial.sides.ai, passed: true },
      },
    };
    const siegePlayed = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'siege-unit',
      row: 'siege',
    });
    expect(siegePlayed.state.sides.player.playedSiegeThisRound).toBe(true);

    const result = applyBattleAction(siegePlayed.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'sipahowie',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toContainEqual({
      uid: 'sipahowie',
      definitionId: sipahowie.id,
      damage: 0,
      bonus: 2,
    });
  });

  it('draws, discards, and gains strength with Pasek after a unit dies', () => {
    const pasek = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_pasek',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.ability !== 'hist_kociol' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    const otherDefinitions = CARD_DEFINITIONS.filter(
      (card) => card.id !== pasek?.id,
    );
    const discardDefinition = otherDefinitions[0];
    const drawDefinition = otherDefinitions[1];
    if (!pasek || !unit || !discardDefinition || !drawDefinition) {
      throw new Error('Expected Pasek and supporting card definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'pasek', definitionId: pasek.id, damage: 0, bonus: 0 },
          {
            uid: 'to-discard',
            definitionId: discardDefinition.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          deck: [
            {
              uid: 'drawn',
              definitionId: drawDefinition.id,
              damage: 0,
              bonus: 0,
            },
          ],
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'doomed', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
        ai: { ...created.sides.ai, passed: true },
      },
    };
    const withoutDeath = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'pasek',
      row: 'ranged',
      discardCardUid: 'to-discard',
    });
    expect(
      withoutDeath.state.sides.player.board.ranged[0]?.bonus,
    ).toBe(0);

    const death = applyBattleAction(initial, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'player',
      row: 'close',
      cardUid: 'doomed',
      amount: unit.str,
    });
    expect(death.state.sides.player.unitDiedThisRound).toBe(true);

    const result = applyBattleAction(death.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'pasek',
      row: 'ranged',
      discardCardUid: 'to-discard',
    });

    expect(result.state.sides.player.board.ranged).toContainEqual({
      uid: 'pasek',
      definitionId: pasek.id,
      damage: 0,
      bonus: 2,
    });
    expect(result.state.sides.player.hand.map((card) => card.uid)).toEqual([
      'drawn',
    ]);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toContain(
      'to-discard',
    );
  });

  it('returns the selected eligible unit from the grave with Chirurg', () => {
    const chirurg = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_chirurg',
    );
    const eligible = CARD_DEFINITIONS.filter(
      (card) =>
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.str <= 6 &&
        card.id !== chirurg?.id,
    ).slice(0, 2);
    if (!chirurg || eligible.length < 2) {
      throw new Error('Expected Chirurg and eligible grave unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'chirurg', definitionId: chirurg.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          grave: [
            { uid: 'first', definitionId: eligible[0].id, damage: 0, bonus: 0 },
            {
              uid: 'recover',
              definitionId: eligible[1].id,
              damage: 2,
              bonus: 1,
              terrainPenalty: 1,
            },
          ],
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'chirurg',
      row: 'ranged',
      targetCardUid: 'recover',
    });

    expect(result.state.sides.player.grave.map((card) => card.uid)).toEqual([
      'first',
    ]);
    expect(result.state.sides.player.hand).toContainEqual({
      uid: 'recover',
      definitionId: eligible[1].id,
      damage: 0,
      bonus: 0,
      terrainPenalty: 0,
    });
    expect(result.events).toContainEqual({
      type: 'card-returned',
      actor: 'player',
      cardUid: 'recover',
    });
  });

  it('gives Dragoni strength in Close and an extra Fire token in Ranged', () => {
    const dragoni = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_dragoni',
    );
    if (!dragoni) throw new Error('Expected Dragoni definition');

    for (const row of ['close', 'ranged'] as const) {
      const initial = createBattleState({
        seed: row === 'close' ? 912 : 913,
        terrainId: 'plain',
        player: {
          factionId: 'france',
          leaderId: 'fr_l1',
          hand: [{ uid: 'dragoni', definitionId: dragoni.id, damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'poland', leaderId: 'pl_l1' },
      });
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'dragoni',
        row,
      });

      expect(result.state.sides.player.board[row][0]?.bonus).toBe(
        row === 'close' ? 1 : 0,
      );
      expect(result.state.sides.player.fireTokens).toBe(
        row === 'ranged' ? 2 : 0,
      );
    }
  });

  it.each([
    ['boost_ranged_2', 'ranged'],
    ['boost_siege_2', 'siege'],
  ] as const)(
    'boosts an eligible ally with %s',
    (ability, expectedRow) => {
      const effectCard = CARD_DEFINITIONS.find(
        (card) => card.ability === ability,
      );
      const allies = (['close', 'ranged', 'siege'] as const).map((row) => {
        const definition = CARD_DEFINITIONS.find(
          (card) =>
            card.row === row &&
            !card.hero &&
            !card.special &&
            !card.traitor,
        );
        if (!definition) throw new Error(`Expected ${row} unit definition`);
        return {
          row,
          card: {
            uid: `ally-${row}`,
            definitionId: definition.id,
            damage: 0,
            bonus: 0,
          },
        };
      });
      if (!effectCard) throw new Error(`Expected ${ability} definition`);

      const created = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            {
              uid: 'effect-card',
              definitionId: effectCard.id,
              damage: 0,
              bonus: 0,
            },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const initial = {
        ...created,
        sides: {
          ...created.sides,
          player: {
            ...created.sides.player,
            board: {
              ...created.sides.player.board,
              close: allies.filter((entry) => entry.row === 'close').map((entry) => entry.card),
              ranged: allies.filter((entry) => entry.row === 'ranged').map((entry) => entry.card),
              siege: allies.filter((entry) => entry.row === 'siege').map((entry) => entry.card),
            },
          },
        },
      };
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'effect-card',
        row: 'close',
      });

      expect(
        result.state.sides.player.board[expectedRow].find(
          (card) => card.uid === `ally-${expectedRow}`,
        )?.bonus,
      ).toBe(2);
      expect(
        result.state.sides.player.board.close.find((card) =>
          card.uid.startsWith('ally-'),
        )?.bonus,
      ).toBe(0);
    },
  );

  it('uses the seeded RNG to select a target for a general ally boost', () => {
    const effectCard = CARD_DEFINITIONS.find(
      (card) => card.ability === 'boost_ally_2',
    );
    const closeUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const siegeUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'siege' && !card.hero && !card.special && !card.traitor,
    );
    if (!effectCard || !closeUnit || !siegeUnit) {
      throw new Error('Expected effect and ally unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'effect-card', definitionId: effectCard.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'close-ally', definitionId: closeUnit.id, damage: 0, bonus: 0 }],
            siege: [{ uid: 'siege-ally', definitionId: siegeUnit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const random = nextRandom(initial.rngState);
    const expectedUid = ['close-ally', 'siege-ally'][
      Math.floor(random.value * 2)
    ];
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'effect-card',
      row: 'ranged',
    });

    expect(result.state.rngState).toBe(random.nextState);
    expect(
      result.state.sides.player.board.close.find(
        (card) => card.uid === expectedUid,
      )?.bonus ??
        result.state.sides.player.board.siege.find(
          (card) => card.uid === expectedUid,
        )?.bonus,
    ).toBe(2);
    expect(result.events).toContainEqual({
      type: 'card-boosted',
      actor: 'player',
      row: expectedUid === 'close-ally' ? 'close' : 'siege',
      cardUid: expectedUid,
      delta: 2,
    });
  });

  it.each([
    ['boost_ally_2', 'ranged'],
    ['boost_ranged_2', 'close'],
    ['boost_siege_2', 'close'],
  ] as const)(
    'boosts itself with %s when there is no eligible ally',
    (ability, row) => {
      const effectCard = CARD_DEFINITIONS.find(
        (card) => card.ability === ability,
      );
      if (!effectCard) throw new Error(`Expected ${ability} definition`);

      const initial = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            {
              uid: 'effect-card',
              definitionId: effectCard.id,
              damage: 0,
              bonus: 0,
            },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'effect-card',
        row,
      });

      expect(result.state.sides.player.board[row]).toContainEqual({
        uid: 'effect-card',
        definitionId: effectCard.id,
        damage: 0,
        bonus: 2,
      });
    },
  );

  it('boosts the first non-hero ally in the selected Agile row', () => {
    const agile = CARD_DEFINITIONS.find(
      (card) => card.ability === 'agile_boost_1',
    );
    const closeUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const rangedUnit = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && !card.hero && !card.special && !card.traitor,
    );
    if (!agile || !closeUnit || !rangedUnit) {
      throw new Error('Expected Agile and ally unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'agile', definitionId: agile.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'close-ally', definitionId: closeUnit.id, damage: 0, bonus: 0 }],
            ranged: [{ uid: 'ranged-ally', definitionId: rangedUnit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'agile',
      row: 'ranged',
    });

    expect(result.state.sides.player.board.ranged[0]?.bonus).toBe(1);
    expect(result.state.sides.player.board.close[0]?.bonus).toBe(0);
  });

  it('uses seeded Close-first damage and boosts the first Close ally with Szlachcic', () => {
    const szlachcic = CARD_DEFINITIONS.find(
      (card) => card.ability === 'charge_dmg_2',
    );
    const closeUnits = CARD_DEFINITIONS.filter(
      (card) =>
        card.row === 'close' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    ).slice(0, 2);
    const rangedUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!szlachcic || closeUnits.length < 2 || !rangedUnit) {
      throw new Error('Expected Szlachcic and enemy unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'szlachcic', definitionId: szlachcic.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [
              {
                uid: 'first-ally',
                definitionId: closeUnits[0].id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: closeUnits.map((definition, index) => ({
              uid: `close-target-${index}`,
              definitionId: definition.id,
              damage: 0,
              bonus: 0,
            })),
            ranged: [
              {
                uid: 'ranged-target',
                definitionId: rangedUnit.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
      },
    };
    const random = nextRandom(initial.rngState);
    const expectedTargetUid = `close-target-${Math.floor(random.value * 2)}`;
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'szlachcic',
      row: 'close',
    });

    expect(result.state.rngState).toBe(random.nextState);
    expect(
      result.state.sides.ai.board.close.find(
        (card) => card.uid === expectedTargetUid,
      )?.damage,
    ).toBe(2);
    expect(result.state.sides.ai.board.ranged[0]?.damage).toBe(0);
    expect(result.state.sides.player.board.close[0]?.bonus).toBe(1);
  });

  it('lets Szlachcic target another row when the enemy Close row is empty', () => {
    const szlachcic = CARD_DEFINITIONS.find(
      (card) => card.ability === 'charge_dmg_2',
    );
    const rangedUnit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'ranged' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!szlachcic || !rangedUnit) {
      throw new Error('Expected Szlachcic and ranged unit definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'szlachcic', definitionId: szlachcic.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            ranged: [
              {
                uid: 'ranged-target',
                definitionId: rangedUnit.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'szlachcic',
      row: 'close',
    });

    expect(result.state.sides.ai.board.ranged[0]?.damage).toBe(2);
  });

  it.each([
    ['siege_dmg_2', 2],
    ['siege_dmg_3', 3],
  ] as const)(
    'damages the strongest enemy with %s',
    (ability, expectedDamage) => {
      const effectCard = CARD_DEFINITIONS.find(
        (card) => card.ability === ability,
      );
      const closeUnit = CARD_DEFINITIONS.find(
        (card) => card.id === 'pl_szlachcic',
      );
      const rangedUnit = CARD_DEFINITIONS.find(
        (card) => card.id === 'es_konkwistador',
      );
      const siegeUnit = CARD_DEFINITIONS.find(
        (card) => card.id === 'br_armata',
      );
      if (!effectCard || !closeUnit || !rangedUnit || !siegeUnit) {
        throw new Error('Expected artillery and target unit definitions');
      }

      const created = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            {
              uid: 'effect-card',
              definitionId: effectCard.id,
              damage: 0,
              bonus: 0,
            },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const initial = {
        ...created,
        sides: {
          ...created.sides,
          ai: {
            ...created.sides.ai,
            board: {
              ...created.sides.ai.board,
              close: [
                { uid: 'close', definitionId: closeUnit.id, damage: 0, bonus: 0 },
              ],
              ranged: [
                { uid: 'ranged', definitionId: rangedUnit.id, damage: 0, bonus: 0 },
              ],
              siege: [
                { uid: 'strongest', definitionId: siegeUnit.id, damage: 0, bonus: 5 },
              ],
            },
          },
        },
      };
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'effect-card',
        row: 'siege',
      });

      expect(result.state.sides.ai.board.siege[0]?.damage).toBe(expectedDamage);
      expect(result.state.sides.ai.board.close[0]?.damage).toBe(0);
      expect(result.state.sides.ai.board.ranged[0]?.damage).toBe(0);
    },
  );

  it('uses seeded Volley targets and applies Fortress reduction once', () => {
    const volley = CARD_DEFINITIONS.find(
      (card) => card.ability === 'volley_2' && card.row === 'siege',
    );
    const targets = (['close', 'ranged', 'siege'] as const).map((row) => {
      const definition = CARD_DEFINITIONS.find(
        (card) =>
          card.row === row &&
          card.str >= 3 &&
          !card.hero &&
          !card.special &&
          !card.traitor,
      );
      if (!definition) throw new Error(`Expected ${row} target definition`);
      return {
        row,
        card: {
          uid: `target-${row}`,
          definitionId: definition.id,
          damage: 0,
          bonus: 0,
        },
      };
    });
    if (!volley) throw new Error('Expected Siege Volley definition');

    const created = createBattleState({
      seed: 912,
      terrainId: 'fortress',
      player: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [{ uid: 'volley', definitionId: volley.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: targets.filter((target) => target.row === 'close').map((target) => target.card),
            ranged: targets.filter((target) => target.row === 'ranged').map((target) => target.card),
            siege: targets.filter((target) => target.row === 'siege').map((target) => target.card),
          },
        },
      },
    };
    const shuffled = shuffleWithSeed(
      targets.map((target) => target.card),
      initial.rngState,
    );
    const expectedHits = shuffled.items.slice(0, 2);
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'volley',
      row: 'siege',
    });

    expect(result.state.rngState).toBe(shuffled.nextState);
    expect(result.state.sides.player.firstSiegeDmgReduced).toBe(true);
    for (const [index, target] of expectedHits.entries()) {
      const boardCard = result.state.sides.ai.board[
        targets.find((entry) => entry.card.uid === target.uid)!.row
      ].find((card) => card.uid === target.uid);
      expect(boardCard?.damage).toBe(index === 0 ? 1 : 2);
    }
    const hitUids = expectedHits.map((target) => target.uid);
    for (const target of targets.map((entry) => entry.card)) {
      if (!hitUids.includes(target.uid)) {
        expect(
          result.state.sides.ai.board[
            targets.find((entry) => entry.card.uid === target.uid)!.row
          ].find((card) => card.uid === target.uid)?.damage,
        ).toBe(0);
      }
    }
  });

  it.each([
    ['rozkaz_wszyscy_2', 'close', 'all'],
    ['rozkaz_close_2', 'close', 'close'],
    ['rozkaz_ranged_2', 'ranged', 'ranged'],
    ['rozkaz_siege_2', 'siege', 'siege'],
  ] as const)(
    'applies the %s hero order to its allied units',
    (ability, playRow, focus) => {
      const hero = CARD_DEFINITIONS.find((card) => card.ability === ability);
      const units = (['close', 'ranged', 'siege'] as const).map((row) => {
        const definition = CARD_DEFINITIONS.find(
          (card) =>
            card.row === row &&
            !card.hero &&
            !card.special &&
            !card.traitor,
        );
        if (!definition) throw new Error(`Expected ${row} unit definition`);
        return {
          row,
          card: {
            uid: `ally-${row}`,
            definitionId: definition.id,
            damage: 0,
            bonus: 0,
          },
        };
      });
      if (!hero) throw new Error(`Expected ${ability} hero definition`);

      const created = createBattleState({
        seed: 912,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const initial = {
        ...created,
        sides: {
          ...created.sides,
          player: {
            ...created.sides.player,
            board: {
              ...created.sides.player.board,
              close: units.filter((unit) => unit.row === 'close').map((unit) => unit.card),
              ranged: units.filter((unit) => unit.row === 'ranged').map((unit) => unit.card),
              siege: units.filter((unit) => unit.row === 'siege').map((unit) => unit.card),
            },
          },
        },
      };
      const result = applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'hero',
        row: playRow,
      });

      for (const { row } of units) {
        expect(
          result.state.sides.player.board[row].find(
            (card) => card.uid === `ally-${row}`,
          )?.bonus,
        ).toBe(focus === 'all' || focus === row ? 2 : 1);
      }
      expect(
        result.events.filter((event) => event.type === 'card-boosted'),
      ).toHaveLength(3);
    },
  );

  it('spends Powder through the engine for a selected Swedish cannon target', () => {
    const cannon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_dziala_szw',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!cannon || !target) {
      throw new Error('Expected Swedish cannon and eligible target definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'cannon', definitionId: cannon.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: { ...created.sides.player, powder: 2 },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'cannon',
      row: 'siege',
      targetCardUid: 'target',
    });

    expect(result.state.sides.player.powder).toBe(1);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(2);
    expect(result.events).toContainEqual({
      type: 'powder-changed',
      actor: 'player',
      delta: -1,
      powder: 1,
    });
  });

  it('does not spend Powder when the Swedish cannon is played without a target', () => {
    const cannon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_dziala_szw',
    );
    if (!cannon) throw new Error('Expected Swedish cannon definition');

    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'cannon', definitionId: cannon.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'cannon',
      row: 'siege',
    });

    expect(result.state.sides.player.powder).toBe(initial.sides.player.powder);
    expect(result.state.sides.player.fireTokens).toBe(1);
    expect(result.events.some((event) => event.type === 'damage-applied')).toBe(
      false,
    );
  });

  it('uses the selected Galeon Port bonus', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.str >= 3 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!galeon || !target) {
      throw new Error('Expected Galeon and enemy target definitions');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'galeon', definitionId: galeon.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: { ...created.sides.player, powder: 1 },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'galeon',
      row: 'siege',
      targetCardUid: 'target',
      portChoice: 'powder',
    });

    expect(result.state.sides.player.powder).toBe(2);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(2);
    expect(result.events).toContainEqual({
      type: 'powder-changed',
      actor: 'player',
      delta: 1,
      powder: 2,
    });
  });

  it('exchanges a selected hand card for a deck card with Galeon at Port', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    const discard = CARD_DEFINITIONS.find((card) => card.id !== galeon?.id);
    const draw = CARD_DEFINITIONS.find(
      (card) => card.id !== galeon?.id && card.id !== discard?.id,
    );
    if (!galeon || !discard || !draw) {
      throw new Error('Expected Galeon, discard, and draw definitions');
    }

    const initial = createBattleState({
      seed: 912,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'galeon', definitionId: galeon.id, damage: 0, bonus: 0 },
          { uid: 'discard', definitionId: discard.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'galeon',
      row: 'siege',
      portChoice: 'exchange',
      discardCardUid: 'discard',
    });

    expect(result.state.sides.player.hand).toHaveLength(1);
    expect(['discard', 'draw']).toContain(
      result.state.sides.player.hand[0]?.uid,
    );
    expect(result.state.sides.player.deck).toHaveLength(1);
    expect(['discard', 'draw']).toContain(
      result.state.sides.player.deck[0]?.uid,
    );
    expect(result.state.sides.player.grave).toEqual([]);
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: 'card-swapped-with-deck',
        actor: 'player',
        returnedCardUid: 'discard',
      }),
    );
  });

  it('requires selecting a hand card for an available Galeon exchange', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    const handCard = CARD_DEFINITIONS.find((card) => card.id !== galeon?.id);
    const draw = CARD_DEFINITIONS.find(
      (card) => card.id !== galeon?.id && card.id !== handCard?.id,
    );
    if (!galeon || !handCard || !draw) {
      throw new Error('Expected Galeon, hand, and deck definitions');
    }

    const initial = createBattleState({
      seed: 912,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'galeon', definitionId: galeon.id, damage: 0, bonus: 0 },
          { uid: 'hand-card', definitionId: handCard.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(() =>
      applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'galeon',
        row: 'siege',
        portChoice: 'exchange',
      }),
    ).toThrow('Galeon exchange requires a hand card choice');
  });

  it('skips the Galeon exchange when no hand or deck card is available', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    const draw = CARD_DEFINITIONS.find((card) => card.id !== galeon?.id);
    if (!galeon || !draw) {
      throw new Error('Expected Galeon and a deck card definition');
    }

    const initial = createBattleState({
      seed: 912,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'galeon', definitionId: galeon.id, damage: 0, bonus: 0 }],
        deck: [{ uid: 'draw', definitionId: draw.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'galeon',
      row: 'siege',
      portChoice: 'exchange',
    });

    expect(result.state.sides.player.deck.map((card) => card.uid)).toEqual([
      'draw',
    ]);
    expect(result.events).not.toContainEqual(
      expect.objectContaining({ type: 'card-swapped-with-deck' }),
    );
  });

  it('requires a Port bonus choice when Galeon is played at Port', () => {
    const galeon = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_galeon',
    );
    if (!galeon) throw new Error('Expected Galeon definition');
    const initial = createBattleState({
      seed: 912,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'galeon', definitionId: galeon.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(() =>
      applyBattleAction(initial, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'galeon',
        row: 'siege',
      }),
    ).toThrow(RangeError);
  });

  it('moves a selected Herreruelos ally to the requested position and boosts it', () => {
    const herreruelos = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_herreruelos',
    );
    const rangedUnits = CARD_DEFINITIONS.filter(
      (card) =>
        card.row === 'ranged' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.immovable,
    ).slice(0, 3);
    if (!herreruelos || rangedUnits.length < 3) {
      throw new Error('Expected Herreruelos and movable Ranged units');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'herreruelos',
            definitionId: herreruelos.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            ranged: rangedUnits.map((definition, index) => ({
              uid: `ranged-${index}`,
              definitionId: definition.id,
              damage: 0,
              bonus: 0,
            })),
          },
        },
      },
    };
    const action = {
      type: 'PLAY_CARD' as const,
      actor: 'player' as const,
      cardUid: 'herreruelos',
      row: 'close' as const,
      targetCardUid: 'ranged-1',
    };

    expect(() => applyBattleAction(initial, action)).toThrow(RangeError);

    const result = applyBattleAction(initial, {
      ...action,
      targetPosition: 2,
    });

    expect(result.state.sides.player.board.ranged).toMatchObject([
      { uid: 'ranged-0', bonus: 0 },
      { uid: 'ranged-2', bonus: 0 },
      { uid: 'ranged-1', bonus: 1 },
    ]);
    expect(result.events).toContainEqual({
      type: 'card-moved',
      actor: 'player',
      cardUid: 'ranged-1',
      fromRow: 'ranged',
      toRow: 'ranged',
    });
    expect(result.events).toContainEqual({
      type: 'card-boosted',
      actor: 'player',
      row: 'ranged',
      cardUid: 'ranged-1',
      delta: 1,
    });
  });

  it('lets Condé spend Fire to damage a selected enemy close unit', () => {
    const conde = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_conde',
    );
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!conde || !target) {
      throw new Error('Expected Condé and an enemy Close unit definition');
    }

    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'conde', definitionId: conde.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'poland', leaderId: 'pl_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: { ...created.sides.player, fireTokens: 1 },
        ai: {
          ...created.sides.ai,
          board: {
            ...created.sides.ai.board,
            close: [{ uid: 'enemy', definitionId: target.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'conde',
      row: 'close',
      targetCardUid: 'enemy',
    });

    expect(result.state.sides.player.fireTokens).toBe(0);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(2);
    expect(result.events).toContainEqual({
      type: 'fire-changed',
      actor: 'player',
      delta: -1,
      fireTokens: 0,
      reason: 'hist-conde',
    });
    expect(result.events).toContainEqual({
      type: 'damage-applied',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'enemy',
      amount: 2,
    });
  });

  it('lets Markietanka choose powder and raises Ranged morale', () => {
    const markietanka = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_markietanka',
    );
    if (!markietanka) throw new Error('Expected Markietanka definition');
    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'markietanka',
            definitionId: markietanka.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'markietanka',
      row: 'ranged',
      marketChoice: 'powder',
    });

    expect(result.state.sides.player.powder).toBe(2);
    expect(result.state.sides.player.morale.ranged).toBe(1);
    expect(result.events).toContainEqual({
      type: 'powder-changed',
      actor: 'player',
      delta: 1,
      powder: 2,
    });
  });

  it('caps Markietanka powder at three while still increasing Ranged morale', () => {
    const markietanka = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_markietanka',
    );
    if (!markietanka) throw new Error('Expected Markietanka definition');
    const created = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'markietanka',
            definitionId: markietanka.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const initial = {
      ...created,
      sides: {
        ...created.sides,
        player: { ...created.sides.player, powder: 3 },
      },
    };

    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'markietanka',
      row: 'ranged',
      marketChoice: 'powder',
    });

    expect(result.state.sides.player.powder).toBe(3);
    expect(result.state.sides.player.morale.ranged).toBe(1);
    expect(result.events.some((event) => event.type === 'powder-changed')).toBe(
      false,
    );
  });

  it('reveals seeded intelligence when Markietanka chooses scouting', () => {
    const markietanka = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_markietanka',
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.special && !card.traitor,
    );
    if (!markietanka || !enemy) {
      throw new Error('Expected Markietanka and enemy card definitions');
    }
    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'markietanka',
            definitionId: markietanka.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          { uid: 'enemy-1', definitionId: enemy.id, damage: 0, bonus: 0 },
          { uid: 'enemy-2', definitionId: enemy.id, damage: 0, bonus: 0 },
        ],
      },
    });
    const reserve = {
      card: { uid: 'reserve', definitionId: enemy.id, damage: 0, bonus: 0 },
      row: 'close' as const,
    };
    const stateWithReserve = {
      ...initial,
      sides: {
        ...initial.sides,
        ai: { ...initial.sides.ai, reserve },
      },
    };
    const expected = shuffleWithSeed(
      stateWithReserve.sides.ai.hand,
      stateWithReserve.rngState,
    );

    const result = applyBattleAction(stateWithReserve, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'markietanka',
      row: 'ranged',
      marketChoice: 'scout',
    });

    expect(result.state.rngState).toBe(expected.nextState);
    expect(result.events).toContainEqual({
      type: 'scout-revealed',
      actor: 'player',
      target: 'ai',
      handCardUids: expected.items.slice(0, 1).map((card) => card.uid),
      reserve: { cardUid: 'reserve', row: 'close' },
    });
  });

  it('scouts and swaps a selected hand card with Cabinet noir', () => {
    const cabinet = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_cabinet_noir',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.special && !card.traitor,
    );
    if (!cabinet || !unit) {
      throw new Error('Expected Cabinet noir and unit card definitions');
    }
    const returnedCard = {
      uid: 'return',
      definitionId: unit.id,
      damage: 0,
      bonus: 0,
    };
    const deck = [
      { uid: 'deck-1', definitionId: unit.id, damage: 0, bonus: 0 },
      { uid: 'deck-2', definitionId: unit.id, damage: 0, bonus: 0 },
    ];
    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          {
            uid: 'cabinet',
            definitionId: cabinet.id,
            damage: 0,
            bonus: 0,
          },
          returnedCard,
        ],
        deck,
      },
      ai: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'enemy-1', definitionId: unit.id, damage: 0, bonus: 0 },
          { uid: 'enemy-2', definitionId: unit.id, damage: 0, bonus: 0 },
          { uid: 'enemy-3', definitionId: unit.id, damage: 0, bonus: 0 },
        ],
      },
    });
    const reserve = {
      card: { uid: 'enemy-reserve', definitionId: unit.id, damage: 0, bonus: 0 },
      row: 'ranged' as const,
    };
    const stateWithReserve = {
      ...initial,
      sides: {
        ...initial.sides,
        ai: { ...initial.sides.ai, reserve },
      },
    };
    const expectedScout = shuffleWithSeed(
      stateWithReserve.sides.ai.hand,
      stateWithReserve.rngState,
    );
    const expectedDeck = shuffleWithSeed(
      [...stateWithReserve.sides.player.deck, returnedCard],
      expectedScout.nextState,
    );
    const expectedDraw = expectedDeck.items.at(-1);
    if (!expectedDraw) throw new Error('Expected a Cabinet deck replacement');

    const result = applyBattleAction(stateWithReserve, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'cabinet',
      row: 'siege',
      swapHandCardUid: 'return',
    });

    expect(result.state.sides.player.fireTokens).toBe(1);
    expect(result.state.sides.player.morale.siege).toBe(1);
    expect(result.state.sides.player.grave.map((card) => card.uid)).toContain(
      'cabinet',
    );
    expect(result.state.sides.player.deck).toEqual(
      expectedDeck.items.slice(0, -1),
    );
    expect(result.state.sides.player.hand.map((card) => card.uid)).toContain(
      expectedDraw.uid,
    );
    expect(result.state.rngState).toBe(expectedDeck.nextState);
    expect(result.events).toContainEqual({
      type: 'scout-revealed',
      actor: 'player',
      target: 'ai',
      handCardUids: expectedScout.items
        .slice(0, 2)
        .map((card) => card.uid),
      reserve: { cardUid: 'enemy-reserve', row: 'ranged' },
    });
    expect(result.events).toContainEqual({
      type: 'card-swapped-with-deck',
      actor: 'player',
      returnedCardUid: 'return',
      drawnCardUid: expectedDraw.uid,
    });
  });
});
