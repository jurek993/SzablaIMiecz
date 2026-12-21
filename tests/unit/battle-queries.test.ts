import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS, type CardDefinition } from '../../src/content/cards';
import { createBattleState, type CardInstance } from '../../src/game/battle';
import {
  describeLogisticsPlay,
  doesPlayTriggerSalwa,
  getArtilleryFireStatus,
  getCardTargetCandidates,
  getCountermarchPositions,
  getGraveTargetCandidates,
  getHandDiscardCandidates,
  getHerreruelosPositions,
  getPlayableRows,
  isPlaySelectionComplete,
} from '../../src/game/battle-queries';

function cardById(id: string): CardDefinition {
  const definition = CARD_DEFINITIONS.find((card) => card.id === id);
  if (!definition) throw new Error(`Missing card definition: ${id}`);
  return definition;
}

function cardByAbility(ability: string): CardDefinition {
  const definition = CARD_DEFINITIONS.find((card) => card.ability === ability);
  if (!definition) throw new Error(`Missing card with ability: ${ability}`);
  return definition;
}

function makeInstance(
  uid: string,
  definitionId: string,
  overrides: Partial<CardInstance> = {},
): CardInstance {
  return {
    uid,
    definitionId,
    damage: 0,
    bonus: 0,
    ...overrides,
  };
}

describe('battle-queries: getPlayableRows', () => {
  it('returns fixed, agile, and tactic row sets accurately', () => {
    expect(getPlayableRows(cardById('pl_husaria'))).toEqual(['close']);
    expect(getPlayableRows(cardById('pl_ksiadz'))).toEqual(['ranged']);
    expect(getPlayableRows(cardById('pl_armaty_rzeczypospolitej'))).toEqual([
      'siege',
    ]);
    expect(getPlayableRows(cardById('pl_krolowa_bona'))).toEqual(['ranged']);
    expect(getPlayableRows(cardById('pl_kozak'))).toEqual(['close', 'ranged']);

    for (const id of [
      'sp_horn',
      'hist_nt_tyfus',
      'hist_fr_cabinet_noir',
      'hist_nt_kontrmarsz',
    ]) {
      expect(getPlayableRows(cardById(id))).toEqual([
        'close',
        'ranged',
        'siege',
      ]);
    }

    expect(getPlayableRows(cardById('sp_frost'))).toEqual(['close']);
    expect(getPlayableRows(cardById('sp_decoy'))).toEqual(['close']);
    expect(getPlayableRows(cardById('pl_janusz_radziwill'))).toEqual(['close']);
  });
});

describe('battle-queries: getCardTargetCandidates', () => {
  it('filters ally movable units for decoy, sp_white_flag, hist_kontrmarsz, and hist_herreruelos', () => {
    const base = createBattleState({
      seed: 10,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            close: [
              makeInstance('ally-close', 'pl_husaria'),
              makeInstance('ally-hero', 'pl_jan_iii_sobieski'),
            ],
            ranged: [
              makeInstance('ally-ranged', 'pl_ksiadz'),
              makeInstance('ally-tabor', 'hist_pl_tabor'),
            ],
            siege: [makeInstance('ally-siege', 'pl_armaty_rzeczypospolitej')],
          },
        },
      },
    };

    for (const ability of ['decoy', 'sp_white_flag', 'hist_kontrmarsz']) {
      const candidates = getCardTargetCandidates(
        state,
        'player',
        cardByAbility(ability),
      );
      expect(candidates.map((item) => item.uid)).toEqual([
        'ally-close',
        'ally-ranged',
        'ally-siege',
      ]);
    }

    const herreruelosTargets = getCardTargetCandidates(
      state,
      'player',
      cardByAbility('hist_herreruelos'),
    );
    expect(herreruelosTargets.map((item) => item.uid)).toEqual(['ally-ranged']);
  });

  it('enforces Fire and morale preconditions for hist_conde and hist_deliler', () => {
    const base = createBattleState({
      seed: 11,
      terrainId: 'plain',
      player: { factionId: 'france', leaderId: 'fr_l1' },
      ai: { factionId: 'ottoman', leaderId: 'os_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { ...base.sides.ai.morale, close: 1 },
          board: {
            ...base.sides.ai.board,
            close: [
              makeInstance('enemy-close', 'os_janczar'),
              makeInstance('enemy-hero', 'fr_ludwik_xiii'),
            ],
            ranged: [makeInstance('enemy-ranged', 'os_medyk_hekim')],
          },
        },
      },
    };

    const conde = cardByAbility('hist_conde');
    expect(getCardTargetCandidates(state, 'player', conde)).toEqual([]);

    const withFire = {
      ...state,
      sides: {
        ...state.sides,
        player: { ...state.sides.player, fireTokens: 1 },
      },
    };
    expect(
      getCardTargetCandidates(withFire, 'player', conde).map((item) => item.uid),
    ).toEqual(['enemy-close']);

    const deliler = cardByAbility('hist_deliler');
    expect(getCardTargetCandidates(state, 'player', deliler)).toEqual([]);

    const lowMorale = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          morale: { ...state.sides.ai.morale, close: 0 },
        },
      },
    };
    expect(
      getCardTargetCandidates(lowMorale, 'player', deliler).map(
        (item) => item.uid,
      ),
    ).toEqual(['enemy-close']);
  });

  it('handles enemy targets for galeon, humbaraci, lisowczycy, tatarzy, potosi, aztec gold, and salwa', () => {
    const base = createBattleState({
      seed: 12,
      terrainId: 'plain',
      player: { factionId: 'spain', leaderId: 'es_l1' },
      ai: { factionId: 'poland', leaderId: 'pl_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          activeOrder: 'salwa' as const,
        },
        ai: {
          ...base.sides.ai,
          board: {
            close: [
              makeInstance('enemy-close', 'pl_husaria'),
              makeInstance('enemy-hero', 'pl_jan_iii_sobieski'),
            ],
            ranged: [
              makeInstance('enemy-ranged-5', 'pl_ksiadz'),
              makeInstance('enemy-ranged-7', 'pl_ksiadz', { bonus: 2 }),
              makeInstance('enemy-tabor', 'hist_pl_tabor'),
            ],
            siege: [makeInstance('enemy-siege', 'pl_armaty_rzeczypospolitej')],
          },
        },
      },
    };

    for (const ability of ['hist_galeon', 'hist_humbaraci']) {
      expect(
        getCardTargetCandidates(
          state,
          'player',
          cardByAbility(ability),
        ).map((item) => item.uid),
      ).toEqual([
        'enemy-close',
        'enemy-ranged-5',
        'enemy-ranged-7',
        'enemy-tabor',
        'enemy-siege',
      ]);
    }

    for (const ability of ['hist_lisowczycy', 'hist_tatarzy_kr']) {
      expect(
        getCardTargetCandidates(
          state,
          'player',
          cardByAbility(ability),
        ).map((item) => item.uid),
      ).toEqual(['enemy-ranged-5', 'enemy-ranged-7', 'enemy-tabor']);
    }

    for (const ability of ['hist_potosi', 'sp_aztec_gold']) {
      expect(
        getCardTargetCandidates(
          state,
          'player',
          cardByAbility(ability),
        ).map((item) => item.uid),
      ).toEqual(['enemy-ranged-5']);
    }

    expect(
      doesPlayTriggerSalwa(
        state,
        'player',
        cardById('es_arkebuzer_tercio'),
        'ranged',
      ),
    ).toBe(true);
    expect(
      doesPlayTriggerSalwa(state, 'player', cardById('sp_horn'), 'ranged'),
    ).toBe(false);
    expect(
      getCardTargetCandidates(state, 'player', undefined, { salwa: true }).map(
        (item) => item.uid,
      ),
    ).toEqual([
      'enemy-close',
      'enemy-ranged-5',
      'enemy-ranged-7',
      'enemy-tabor',
      'enemy-siege',
    ]);
  });
});

describe('battle-queries: countermarch and herreruelos positions', () => {
  it('simulates sequential countermarch moves in the same row and validates herreruelos positions', () => {
    const base = createBattleState({
      seed: 13,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          board: {
            ...base.sides.player.board,
            ranged: [
              makeInstance('u1', 'pl_ksiadz'),
              makeInstance('tabor', 'hist_pl_tabor'),
              makeInstance('u2', 'fr_medyk_gwardii'),
            ],
          },
        },
      },
    };

    const firstStep = getCountermarchPositions(state, 'player', ['u1', 'u2']);
    expect(firstStep.map((pos) => pos.position)).toEqual([0, 1, 2]);
    expect(firstStep[0]?.isCurrentPosition).toBe(true);
    expect(firstStep[1]?.leftNeighbor?.uid).toBe('tabor');
    expect(firstStep[1]?.rightNeighbor?.uid).toBe('u2');

    const secondStep = getCountermarchPositions(
      state,
      'player',
      ['u1', 'u2'],
      [2],
    );
    // After moving u1 to index 2, row is [tabor, u2, u1]; removing u2 leaves [tabor, u1]
    expect(secondStep.map((pos) => pos.position)).toEqual([0, 1, 2]);
    expect(secondStep[1]?.leftNeighbor?.uid).toBe('tabor');
    expect(secondStep[1]?.rightNeighbor?.uid).toBe('u1');

    expect(
      getCountermarchPositions(state, 'player', ['u1', 'u2'], [2, 0]),
    ).toEqual([]);
    expect(getCountermarchPositions(state, 'player', ['tabor'])).toEqual([]);

    const herreruelosPositions = getHerreruelosPositions(state, 'player', 'u2');
    expect(herreruelosPositions.map((pos) => pos.position)).toEqual([0, 1, 2]);
    expect(herreruelosPositions[2]?.isCurrentPosition).toBe(true);
    expect(getHerreruelosPositions(state, 'player', 'tabor')).toEqual([]);
  });
});

describe('battle-queries: getArtilleryFireStatus', () => {
  it('computes shot availability, block reasons, close support bonus, and bombard morale penalty', () => {
    const base = createBattleState({
      seed: 14,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 1,
          board: {
            close: [makeInstance('support', 'pl_husaria')],
            ranged: [],
            siege: [
              makeInstance('koronne', 'hist_pl_dziala_koronne', { charges: 2 }),
              makeInstance('bombarda', 'hist_os_wielka_bombarda', {
                charges: 2,
              }),
              makeInstance('mediolan', 'hist_es_dziala_mediolanu', {
                charges: 2,
              }),
              makeInstance('empty-gun', 'hist_nt_artyl_polowa', { charges: 0 }),
            ],
          },
        },
        ai: {
          ...base.sides.ai,
          board: {
            close: [
              makeInstance('enemy-unit', 'fr_dartagnan'),
              makeInstance('enemy-hero', 'fr_ludwik_xiii'),
            ],
            ranged: [],
            siege: [],
          },
        },
      },
    };

    const koronneStatus = getArtilleryFireStatus(state, 'player', 'koronne');
    expect(koronneStatus.canFire).toBe(true);
    expect(koronneStatus.reason).toBeNull();
    expect(koronneStatus.baseShotDamage).toBe(4);
    expect(
      koronneStatus.targets.map((item) => [item.uid, item.shotDamage]),
    ).toEqual([
      ['enemy-unit', 4],
      ['enemy-hero', 3],
    ]);

    const bombardaStatus = getArtilleryFireStatus(state, 'player', 'bombarda');
    expect(bombardaStatus.canFire).toBe(true);
    expect(bombardaStatus.ownSiegeMoraleDelta).toBe(-1);

    expect(getArtilleryFireStatus(state, 'player', 'mediolan').reason).toBe(
      'insufficient-powder',
    );
    expect(getArtilleryFireStatus(state, 'player', 'empty-gun').reason).toBe(
      'no-charges',
    );
    expect(getArtilleryFireStatus(state, 'player', 'missing').reason).toBe(
      'invalid-source',
    );
    expect(getArtilleryFireStatus(state, 'ai', 'koronne').reason).toBe(
      'invalid-source',
    );

    const wrongTurn = {
      ...state,
      activePlayer: 'ai' as const,
      phase: 'AI_TURN' as const,
    };
    expect(getArtilleryFireStatus(wrongTurn, 'player', 'koronne').reason).toBe(
      'not-active-turn',
    );

    const passed = {
      ...state,
      sides: {
        ...state.sides,
        player: { ...state.sides.player, passed: true },
      },
    };
    expect(getArtilleryFireStatus(passed, 'player', 'koronne').reason).toBe(
      'passed',
    );

    const alreadyFired = {
      ...state,
      sides: {
        ...state.sides,
        player: { ...state.sides.player, artilleryShotUsedRound: true },
      },
    };
    expect(
      getArtilleryFireStatus(alreadyFired, 'player', 'koronne').reason,
    ).toBe('already-fired');

    const noTargets = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: { close: [], ranged: [], siege: [] },
        },
      },
    };
    expect(getArtilleryFireStatus(noTargets, 'player', 'koronne').reason).toBe(
      'no-target',
    );
  });
});

describe('battle-queries: isPlaySelectionComplete and describeLogisticsPlay', () => {
  it('validates play selection completeness across card abilities and Salwa', () => {
    const base = createBattleState({
      seed: 15,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          makeInstance('unit', 'pl_husaria'),
          makeInstance('ranged-unit', 'pl_ksiadz'),
          makeInstance('market', 'hist_nt_markietanka'),
          makeInstance('galeon', 'hist_es_galeon'),
          makeInstance('cabinet', 'hist_fr_cabinet_noir'),
          makeInstance('decoy', 'sp_decoy'),
          makeInstance('flag', 'fr_biala_flaga'),
          makeInstance('herr', 'hist_es_herreruelos'),
          makeInstance('kontr', 'hist_nt_kontrmarsz'),
          makeInstance('kozacy', 'hist_nt_kozacy_zap'),
        ],
        deck: [makeInstance('deck-1', 'pl_szlachcic')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          activeOrder: 'salwa' as const,
          board: {
            close: [makeInstance('ally-1', 'pl_szlachcic')],
            ranged: [makeInstance('ally-ranged', 'fr_strzelec_gwardii')],
            siege: [],
          },
        },
        ai: {
          ...base.sides.ai,
          board: {
            close: [
              makeInstance('enemy-1', 'fr_dartagnan'),
              makeInstance('enemy-2', 'fr_halabardnik_kardynala'),
            ],
            ranged: [],
            siege: [],
          },
        },
      },
    };

    expect(
      isPlaySelectionComplete(state, 'player', 'unit', { row: 'close' }),
    ).toBe(true);
    expect(
      isPlaySelectionComplete(state, 'player', 'unit', { row: 'ranged' }),
    ).toBe(false);

    // Salwa with 2 enemy targets requires salwaTargetUid for ranged unit
    expect(
      isPlaySelectionComplete(state, 'player', 'ranged-unit', {
        row: 'ranged',
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'ranged-unit', {
        row: 'ranged',
        salwaTargetUid: 'enemy-1',
      }),
    ).toBe(true);

    // Markietanka
    expect(
      isPlaySelectionComplete(state, 'player', 'market', { row: 'ranged' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'market', {
        row: 'ranged',
        marketChoice: 'scout',
        salwaTargetUid: 'enemy-1',
      }),
    ).toBe(true);

    // Galeon at Port
    expect(
      isPlaySelectionComplete(state, 'player', 'galeon', {
        row: 'siege',
        salwaTargetUid: 'enemy-1',
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'galeon', {
        row: 'siege',
        portChoice: 'exchange',
        salwaTargetUid: 'enemy-1',
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'galeon', {
        row: 'siege',
        portChoice: 'exchange',
        discardCardUid: 'unit',
        salwaTargetUid: 'enemy-1',
      }),
    ).toBe(true);

    // Cabinet noir (special card does not trigger Salwa)
    expect(
      isPlaySelectionComplete(state, 'player', 'cabinet', { row: 'ranged' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'cabinet', {
        row: 'ranged',
        swapHandCardUid: 'unit',
      }),
    ).toBe(true);

    // Decoy & White Flag
    expect(
      isPlaySelectionComplete(state, 'player', 'decoy', { row: 'close' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'decoy', {
        row: 'close',
        targetCardUid: 'ally-1',
      }),
    ).toBe(true);
    expect(
      isPlaySelectionComplete(state, 'player', 'flag', { row: 'close' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'flag', {
        row: 'close',
        targetCardUids: ['ally-1', 'ally-ranged'],
      }),
    ).toBe(true);

    // Herreruelos
    expect(
      isPlaySelectionComplete(state, 'player', 'herr', { row: 'close' }),
    ).toBe(true);
    expect(
      isPlaySelectionComplete(state, 'player', 'herr', {
        row: 'close',
        targetCardUid: 'ally-ranged',
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'herr', {
        row: 'close',
        targetCardUid: 'ally-ranged',
        targetPosition: 0,
      }),
    ).toBe(true);

    // Countermarch
    expect(
      isPlaySelectionComplete(state, 'player', 'kontr', {
        row: 'close',
        targetCardUids: ['ally-1'],
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'kontr', {
        row: 'close',
        targetCardUids: ['ally-1'],
        targetPositions: [0],
      }),
    ).toBe(true);

    // Hidden Reserve
    expect(
      isPlaySelectionComplete(state, 'player', 'kozacy', {
        row: 'close',
        targetCardUid: 'RESERVE',
      }),
    ).toBe(true);
    expect(
      isPlaySelectionComplete(state, 'player', 'kozacy', {
        row: 'siege',
        targetCardUid: 'RESERVE',
      }),
    ).toBe(false);
  });

  it('describes logistics powder, plain bonus, morale penalty, fire gain, and explosion preview', () => {
    const base = createBattleState({
      seed: 16,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          fireTokens: 1,
          board: {
            close: [],
            ranged: [],
            siege: [makeInstance('ally-gun', 'hist_pl_dziala_koronne')],
          },
        },
      },
    };

    expect(describeLogisticsPlay(state, 'player', cardById('pl_husaria'))).toBeNull();

    const polishWagon = describeLogisticsPlay(
      state,
      'player',
      cardById('hist_pl_wozy_amunicyjne'),
    );
    expect(polishWagon).toMatchObject({
      powderGain: 2,
      powderAfter: 3,
      powderOverflow: true,
      plainBonusActive: true,
      explosionDamage: 2,
    });
    expect(polishWagon?.lines).toContain('Równina: +2 Prochu');
    expect(polishWagon?.lines).toContain('Uwaga: nadwyżka Prochu przepadnie');
    expect(polishWagon?.explosionTargets).toEqual([
      {
        uid: 'ally-gun',
        name: 'Działa koronne',
        beforeStrength: 4,
        afterStrength: 2,
      },
    ]);

    const antwerp = describeLogisticsPlay(
      { ...state, terrainId: 'forest' },
      'player',
      cardById('hist_es_magazyn_antwerpia'),
    );
    expect(antwerp?.siegeMoraleDelta).toBe(-1);
    expect(antwerp?.lines).toContain('Morale Oblężenia -1');

    const cebeci = describeLogisticsPlay(
      state,
      'player',
      cardById('hist_os_cebeci'),
    );
    expect(cebeci?.fireGain).toBe(1);
    expect(cebeci?.fireAfter).toBe(2);
    expect(cebeci?.lines).toContain('+1 Ogień, będziesz mieć 2/3');
  });

  it('requires explicit discard and graveyard choices for Pasek, Tatarzy krymscy, and Chirurg polowy', () => {
    const created = createBattleState({
      seed: 91,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          makeInstance('pasek', 'hist_pl_pasek'),
          makeInstance('tatarzy', 'hist_nt_tatarzy_kr'),
          makeInstance('chirurg', 'hist_nt_chirurg'),
          makeInstance('keep', 'pl_szlachcic'),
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
          grave: [
            makeInstance('grave-ok', 'pl_husaria'),
            makeInstance('grave-hero', 'pl_jan_iii_sobieski'),
            makeInstance('grave-too-strong', 'pl_hetman'),
            makeInstance('grave-special', 'sp_horn'),
          ],
        },
      },
    };

    expect(
      getHandDiscardCandidates(state, 'player', 'pasek').map((c) => c.uid),
    ).toEqual(['tatarzy', 'chirurg', 'keep']);
    expect(
      isPlaySelectionComplete(state, 'player', 'pasek', { row: 'ranged' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'pasek', {
        row: 'ranged',
        discardCardUid: 'keep',
      }),
    ).toBe(true);

    expect(
      isPlaySelectionComplete(state, 'player', 'tatarzy', {
        row: 'close',
        discardCardUid: 'missing',
      }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'tatarzy', {
        row: 'close',
        discardCardUid: 'keep',
      }),
    ).toBe(true);

    expect(
      getGraveTargetCandidates(
        state,
        'player',
        cardById('hist_nt_chirurg'),
      ).map((c) => c.uid),
    ).toEqual(['grave-ok']);
    expect(
      isPlaySelectionComplete(state, 'player', 'chirurg', { row: 'ranged' }),
    ).toBe(false);
    expect(
      isPlaySelectionComplete(state, 'player', 'chirurg', {
        row: 'ranged',
        targetCardUid: 'grave-ok',
      }),
    ).toBe(true);
  });
});
