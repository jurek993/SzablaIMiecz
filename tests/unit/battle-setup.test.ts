import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import { createStandardBattleState } from '../../src/game/battle-setup';

const playableFactions = ['poland', 'france', 'spain', 'ottoman'] as const;

describe('standard battle setup', () => {
  it('creates seeded, legacy-sized opening decks for every playable faction', () => {
    for (const [index, playerFactionId] of playableFactions.entries()) {
      const aiFactionId =
        playableFactions[(index + 1) % playableFactions.length];
      const state = createStandardBattleState(42, {
        playerFactionId,
        aiFactionId,
        terrainId: 'plain',
      });

      for (const side of Object.values(state.sides)) {
        expect(side.hand).toHaveLength(10);
        expect(side.hand.length + side.deck.length).toBe(20);
        expect(new Set([...side.hand, ...side.deck].map((card) => card.uid)).size)
          .toBe(20);
      }
    }
  });

  it('uses seeded legacy defaults reproducibly', () => {
    const first = createStandardBattleState(701);
    const replay = createStandardBattleState(701);

    expect(replay).toEqual(first);
    expect(first.sides.player.factionId).toBe('poland');
    expect(first.sides.ai.factionId).not.toBe('poland');
    expect(first.round).toBe(1);
    expect(first.phase).toBe('PLAYER_TURN');
  });

  it('creates campaign battle decks at each army size', () => {
    const state = createStandardBattleState(702, {
      playerFactionId: 'poland',
      aiFactionId: 'barbarian',
      terrainId: 'fortress',
      playerDeckSize: 14,
      aiDeckSize: 10,
    });

    expect(state.sides.player.hand).toHaveLength(7);
    expect(state.sides.player.hand.length + state.sides.player.deck.length).toBe(14);
    expect(state.sides.ai.hand).toHaveLength(6);
    expect(state.sides.ai.hand.length + state.sides.ai.deck.length).toBe(10);
  });

  it('replaces up to three faction and two neutral cards without resizing a deck', () => {
    const state = createStandardBattleState(703, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
      playerHistoricalSwaps: {
        faction: ['hist_pl_lisowczycy'],
        neutral: ['hist_nt_dzik'],
      },
    });
    const playerDeck = [...state.sides.player.hand, ...state.sides.player.deck];

    expect(playerDeck).toHaveLength(20);
    expect(playerDeck.map((card) => card.definitionId)).toContain(
      'hist_pl_lisowczycy',
    );
    expect(playerDeck.map((card) => card.definitionId)).toContain('hist_nt_dzik');
    expect(
      [...state.sides.ai.hand, ...state.sides.ai.deck].some((card) =>
        card.definitionId.startsWith('hist_'),
      ),
    ).toBe(true);
  });

  it('omits heroes from garrison defenders without changing deck size', () => {
    const state = createStandardBattleState(704, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
      playerDeckSize: 14,
      playerNoHeroes: true,
    });
    const playerCards = [...state.sides.player.hand, ...state.sides.player.deck];

    expect(playerCards).toHaveLength(14);
    expect(
      playerCards.some(
        (card) =>
          CARD_DEFINITIONS.find((item) => item.id === card.definitionId)?.hero,
      ),
    ).toBe(false);
  });

  it.each([
    ['spring', 'sp_fog'],
    ['summer', 'sp_scorch'],
    ['autumn', 'sp_rain'],
    ['winter', 'sp_frost'],
  ] as const)(
    'keeps the %s card in small campaign decks',
    (season, seasonCardId) => {
      for (let seed = 912; seed < 921; seed += 1) {
        const state = createStandardBattleState(seed, {
          playerFactionId: 'france',
          aiFactionId: 'barbarian',
          terrainId: 'plain',
          playerDeckSize: 10,
          aiDeckSize: 10,
          season,
        });

        for (const side of Object.values(state.sides)) {
          expect(
            [...side.hand, ...side.deck].some(
              (card) => card.definitionId === seasonCardId,
            ),
          ).toBe(true);
        }
      }
    },
  );
});
