import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import { FACTION_DEFINITIONS, type FactionDefinition } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import {
  createBattleState,
  type BattleSeason,
  type BattleSideSetup,
  type BattleState,
} from './battle';
import { nextRandom, shuffleWithSeed } from './rng';
import type { CampaignBattle } from './campaign';

const DECK_SIZE = 20;
const MIN_DECK_SIZE = 10;
const TERRAIN_ORDER = ['plain', 'fortress', 'port', 'river', 'forest'] as const;
const SPECIAL_CARD_IDS = [
  'sp_frost',
  'sp_fog',
  'sp_rain',
  'sp_clear',
  'sp_horn',
  'sp_scorch',
  'sp_decoy',
];

export interface StandardBattleOptions {
  playerFactionId?: string;
  aiFactionId?: string;
  playerLeaderId?: string;
  aiLeaderId?: string;
  terrainId?: string;
  season?: BattleSeason;
  playerDeckSize?: number;
  aiDeckSize?: number;
  playerHistoricalSwaps?: HistoricalCardSwaps;
  playerNoHeroes?: boolean;
  aiNoHeroes?: boolean;
}

export interface HistoricalCardSwaps {
  faction: readonly string[];
  neutral: readonly string[];
}

export function createCampaignBattleOptions(
  battle: CampaignBattle,
  playerFactionId: string,
  historicalSwaps: HistoricalCardSwaps,
  season?: BattleSeason,
): StandardBattleOptions {
  const playerIsAttacker = battle.attackerFactionId === playerFactionId;
  return {
    playerFactionId: playerIsAttacker
      ? battle.attackerFactionId
      : battle.defenderFactionId,
    aiFactionId: playerIsAttacker
      ? battle.defenderFactionId
      : battle.attackerFactionId,
    playerLeaderId: playerIsAttacker
      ? battle.attackerLeaderId
      : battle.defenderLeaderId,
    aiLeaderId: playerIsAttacker
      ? battle.defenderLeaderId
      : battle.attackerLeaderId,
    playerDeckSize: playerIsAttacker
      ? battle.attackerDeckSize
      : battle.defenderDeckSize,
    aiDeckSize: playerIsAttacker
      ? battle.defenderDeckSize
      : battle.attackerDeckSize,
    playerHistoricalSwaps: historicalSwaps,
    ...(playerIsAttacker
      ? { aiNoHeroes: !battle.defenderHasArmy }
      : { playerNoHeroes: !battle.defenderHasArmy }),
    terrainId: battle.terrainId,
    ...(season ? { season } : {}),
  };
}

function factionFor(
  factionId: string,
  allowUnplayable = false,
): FactionDefinition {
  const faction = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === factionId,
  );
  if (!faction || (!allowUnplayable && faction.playable === false)) {
    throw new RangeError(`Unknown playable faction: ${factionId}`);
  }
  return faction;
}

function validateDeckSize(deckSize: number): void {
  if (
    !Number.isInteger(deckSize) ||
    deckSize < MIN_DECK_SIZE ||
    deckSize > DECK_SIZE
  ) {
    throw new RangeError(
      `Battle deck size must be an integer from ${MIN_DECK_SIZE} to ${DECK_SIZE}`,
    );
  }
}

function openingHandSize(deckSize: number): number {
  if (deckSize >= 20) return 10;
  if (deckSize >= 18) return 9;
  if (deckSize >= 16) return 8;
  if (deckSize >= 14) return 7;
  return 6;
}

function selectSeeded<T>(
  candidates: readonly T[],
  seed: number,
): { selection: T; nextState: number } {
  if (candidates.length === 0) {
    throw new RangeError('Cannot select from an empty battle setup list');
  }
  const random = nextRandom(seed);
  const selection = candidates[Math.floor(random.value * candidates.length)];
  if (selection === undefined) {
    throw new RangeError('Battle setup selection failed');
  }
  return { selection, nextState: random.nextState };
}

function aiHistoricalSwaps(
  factionId: string,
  opponentFactionId: string,
  terrainId: string,
): HistoricalCardSwaps {
  const score = (card: CardDefinition): number => {
    let value = card.str;
    if (card.logistics) value += 8;
    switch (card.ability) {
      case 'hist_kordecki':
        value += 2 + (terrainId === 'fortress' ? 2.6 : 0);
        break;
      case 'hist_vauban':
        value += 1.8 + (terrainId === 'fortress' ? 2.6 : 0.3);
        break;
      case 'hist_galeon':
        value += 2 + (terrainId === 'port' ? 2.8 : 0.2);
        break;
      case 'hist_kozacy_zap':
        value +=
          2.1 +
          (terrainId === 'river' || terrainId === 'forest' ? 2.6 : 0);
        break;
      case 'hist_dzik':
        value += 3.2 + (terrainId === 'forest' ? 1 : 0.3);
        break;
      case 'hist_cabinet_noir':
        value += 7.5;
        break;
      case 'hist_potosi':
        value +=
          opponentFactionId === 'spain' || opponentFactionId === 'france'
            ? 8.2
            : 5.5;
        break;
      case 'hist_kontrmarsz':
      case 'hist_tyfus':
        value += card.ability === 'hist_kontrmarsz' ? 6.8 : 6.9;
        break;
      case 'hist_markietanka':
        value += 3 + (terrainId === 'port' ? 1 : 0.2);
        break;
      case 'hist_chirurg':
        value += 2.8;
        break;
      default:
        value += 2;
    }
    return value;
  };
  const rank = (poolGroup: string): string[] =>
    CARD_DEFINITIONS.filter(
      (card) => card.source === 'historical' && card.poolGroup === poolGroup,
    )
      .sort((left, right) => score(right) - score(left) || left.id.localeCompare(right.id))
      .slice(0, poolGroup === 'neutral' ? 2 : 3)
      .map((card) => card.id);

  return {
    faction: rank(factionId),
    neutral: rank('neutral'),
  };
}

function buildDeck(
  factionId: string,
  seed: number,
  targetSize: number,
  season: BattleSeason | undefined,
  noHeroes: boolean,
  historicalSwaps: HistoricalCardSwaps,
): { cards: CardDefinition[]; nextState: number } {
  const selectedArtillery = [...historicalSwaps.faction, ...historicalSwaps.neutral]
    .map((id) => CARD_DEFINITIONS.find((card) => card.id === id))
    .filter((card) => card?.artillery);
  const selectedLogistics = [...historicalSwaps.faction, ...historicalSwaps.neutral]
    .map((id) => CARD_DEFINITIONS.find((card) => card.id === id))
    .filter((card) => card?.logistics);
  if (
    selectedArtillery.length > 2 ||
    selectedArtillery.filter((card) => card?.poolGroup === factionId).length > 1 ||
    selectedLogistics.length > 2 ||
    selectedLogistics.filter((card) => card?.poolGroup === factionId).length > 1 ||
    selectedArtillery.length + selectedLogistics.length > 5
  ) {
    throw new RangeError('Battle deck exceeds artillery or logistics limits');
  }
  const baseCards = CARD_DEFINITIONS.filter(
    (card) => card.source === 'faction' && card.faction === factionId,
  );
  if (baseCards.length === 0) {
    throw new RangeError(`No starting cards found for faction: ${factionId}`);
  }

  const cards = baseCards.flatMap((card) =>
    noHeroes && card.hero
      ? []
      : card.ability === 'bond'
        ? [card, card]
        : [card],
  );
  const seasonCardId = season
    ? {
        spring: 'sp_fog',
        summer: 'sp_scorch',
        autumn: 'sp_rain',
        winter: 'sp_frost',
      }[season]
    : null;
  const specialIds = [...SPECIAL_CARD_IDS];
  if (factionId === 'france') {
    const dropCandidate = ['sp_rain', 'sp_frost', 'sp_fog'].find(
      (id) => id !== seasonCardId,
    );
    if (dropCandidate) specialIds.splice(specialIds.indexOf(dropCandidate), 1);
    specialIds.push('sp_decoy');
  } else if (factionId === 'barbarian') {
    const dropCandidate = ['sp_decoy', 'sp_rain', 'sp_frost'].find(
      (id) => id !== seasonCardId,
    );
    if (dropCandidate) specialIds.splice(specialIds.indexOf(dropCandidate), 1);
  }

  const specialCards = specialIds.map((id) => {
    const card = CARD_DEFINITIONS.find(
      (candidate) => candidate.id === id && candidate.source === 'special',
    );
    if (!card) throw new RangeError(`Missing starting special card: ${id}`);
    return card;
  });

  let state = shuffleWithSeed([...cards, ...specialCards], seed);
  const pool = state.items;
  const protectedCard = (card: CardDefinition) =>
    card.hero ||
    card.factionSpecial ||
    card.traitor ||
    (seasonCardId !== null && card.id === seasonCardId);
  const trimPredicates: Array<(card: CardDefinition) => boolean> = [
    (card) =>
      card.special === true &&
      !card.factionSpecial &&
      !protectedCard(card) &&
      ['sp_frost', 'sp_fog', 'sp_rain'].includes(card.id),
    (card) =>
      card.special !== true &&
      card.traitor !== true &&
      !protectedCard(card) &&
      card.ability !== 'bond' &&
      card.str <= 6,
    (card) =>
      card.special === true && !card.factionSpecial && !protectedCard(card),
    (card) =>
      card.special !== true && card.traitor !== true && !protectedCard(card),
    (card) =>
      !card.hero && !(seasonCardId !== null && card.id === seasonCardId),
  ];

  for (const shouldTrim of trimPredicates) {
    for (
      let index = pool.length - 1;
      index >= 0 && pool.length > targetSize;
      index--
    ) {
      const card = pool[index];
      if (!card || !shouldTrim(card)) continue;
      const unitCount = pool.filter(
        (candidate) =>
          candidate.special !== true && candidate.traitor !== true,
      ).length;
      if (
        card.special !== true &&
        card.traitor !== true &&
        unitCount <= 7
      ) {
        continue;
      }
      pool.splice(index, 1);
    }
  }

  while (pool.length > targetSize) pool.pop();
  if (factionId !== 'barbarian') {
    const replaceHistorical = (
      cardIds: readonly string[],
      poolGroup: string,
      limit: number,
    ): void => {
      if (cardIds.length > limit || new Set(cardIds).size !== cardIds.length) {
        throw new RangeError(`Invalid historical swaps for pool ${poolGroup}`);
      }
      const definitions = cardIds.map((id) => {
        const definition = CARD_DEFINITIONS.find(
          (card) =>
            card.id === id &&
            card.source === 'historical' &&
            card.poolGroup === poolGroup,
        );
        if (!definition) {
          throw new RangeError(`Unknown historical card for pool ${poolGroup}: ${id}`);
        }
        return definition;
      });
      if (poolGroup === factionId) {
        const candidates = pool
          .filter(
            (card) =>
              !card.hero &&
              !card.special &&
              !card.traitor &&
              card.ability !== 'bond' &&
              card.ability !== 'spy' &&
              card.ability !== 'medic',
          )
          .sort((left, right) => left.str - right.str);
        for (const definition of definitions) {
          if (definition.unique && pool.some((card) => card.id === definition.id)) {
            continue;
          }
          const droppedCard = candidates.shift();
          const index = droppedCard ? pool.indexOf(droppedCard) : -1;
          if (index >= 0) pool.splice(index, 1, definition);
        }
        return;
      }

      const candidates = pool.filter(
        (card) =>
          card.special === true &&
          !card.factionSpecial &&
          card.id !== seasonCardId &&
          ['sp_rain', 'sp_fog', 'sp_frost', 'sp_clear', 'sp_decoy'].includes(
            card.id,
          ),
      );
      for (const definition of definitions) {
        if (definition.unique && pool.some((card) => card.id === definition.id)) {
          continue;
        }
        const droppedCard = candidates.shift();
        const index = droppedCard ? pool.indexOf(droppedCard) : -1;
        if (index >= 0) pool.splice(index, 1, definition);
      }
    };
    replaceHistorical(historicalSwaps.faction, factionId, 3);
    replaceHistorical(historicalSwaps.neutral, 'neutral', 2);
  }
  state = shuffleWithSeed(pool, state.nextState);
  return { cards: state.items, nextState: state.nextState };
}

function makeSide(
  factionId: string,
  leaderId: string,
  seed: number,
  prefix: string,
  deckSize: number,
  season: BattleSeason | undefined,
  noHeroes: boolean,
  historicalSwaps: HistoricalCardSwaps,
): { setup: BattleSideSetup; nextState: number } {
  const shuffled = buildDeck(
    factionId,
    seed,
    deckSize,
    season,
    noHeroes,
    historicalSwaps,
  );
  const instances = shuffled.cards.slice(0, deckSize).map((card, index) => ({
    uid: `${prefix}-${index + 1}`,
    definitionId: card.id,
    damage: 0,
    bonus: 0,
    ...(card.artillery ? { charges: card.charges } : {}),
  }));
  const hand = [];
  for (let index = 0; index < openingHandSize(deckSize); index++) {
    const card = instances.pop();
    if (!card) {
      throw new RangeError('Starting deck is too small for the opening hand');
    }
    hand.push(card);
  }
  return {
    setup: { factionId, leaderId, deck: instances, hand },
    nextState: shuffled.nextState,
  };
}

export function createStandardBattleState(
  seed: number,
  options: StandardBattleOptions = {},
): BattleState {
  const playerFaction = factionFor(options.playerFactionId ?? 'poland');
  const playerDeckSize = options.playerDeckSize ?? DECK_SIZE;
  const aiDeckSize = options.aiDeckSize ?? DECK_SIZE;
  validateDeckSize(playerDeckSize);
  validateDeckSize(aiDeckSize);
  let rngState = seed;
  const playerSetup = {
    factionId: playerFaction.id,
    leaderId: options.playerLeaderId ?? playerFaction.leaders[0]?.id,
  };
  if (!playerSetup.leaderId) {
    throw new RangeError(`No commander found for faction: ${playerFaction.id}`);
  }

  let aiFactionId = options.aiFactionId;
  if (aiFactionId === undefined) {
    const candidates = FACTION_DEFINITIONS.filter(
      (faction) => faction.playable !== false,
    )
      .map((faction) => faction.id)
      .filter((factionId) => factionId !== playerFaction.id);
    const chosen = selectSeeded(candidates, rngState);
    aiFactionId = chosen.selection;
    rngState = chosen.nextState;
  }
  const aiFaction = factionFor(aiFactionId, options.aiFactionId !== undefined);
  if (aiFaction.id === playerFaction.id) {
    throw new RangeError('Player and AI factions must be different');
  }

  let terrainId = options.terrainId;
  if (terrainId === undefined) {
    const terrainChoices = TERRAIN_ORDER.filter((id) =>
      TERRAIN_DEFINITIONS.some((terrain) => terrain.id === id),
    );
    const chosen = selectSeeded(terrainChoices, rngState);
    terrainId = chosen.selection;
    rngState = chosen.nextState;
  }
  if (!TERRAIN_DEFINITIONS.some((terrain) => terrain.id === terrainId)) {
    throw new RangeError(`Unknown battle terrain: ${terrainId}`);
  }

  let aiLeaderId = options.aiLeaderId;
  if (aiLeaderId === undefined) {
    const chosen = selectSeeded(
      aiFaction.leaders.map((leader) => leader.id),
      rngState,
    );
    aiLeaderId = chosen.selection;
    rngState = chosen.nextState;
  }

  const player = makeSide(
    playerSetup.factionId,
    playerSetup.leaderId,
    rngState,
    'player',
    playerDeckSize,
    options.season,
    options.playerNoHeroes ?? false,
    options.playerHistoricalSwaps ?? { faction: [({ poland: 'hist_pl_dziala_koronne', france: 'hist_fr_bateria_krolewska', spain: 'hist_es_dziala_mediolanu', ottoman: 'hist_os_wielka_bombarda' } as Record<string, string>)[playerFaction.id] ?? 'hist_pl_dziala_koronne'], neutral: ['hist_nt_artyl_polowa'] },
  );
  rngState = player.nextState;
  const ai = makeSide(
    aiFaction.id,
    aiLeaderId,
    rngState,
    'ai',
    aiDeckSize,
    options.season,
    options.aiNoHeroes ?? false,
    { faction: [({ poland: 'hist_pl_dziala_koronne', france: 'hist_fr_bateria_krolewska', spain: 'hist_es_dziala_mediolanu', ottoman: 'hist_os_wielka_bombarda' } as Record<string, string>)[aiFaction.id] ?? 'hist_pl_dziala_koronne'], neutral: ['hist_nt_artyl_polowa'] },
  );
  rngState = ai.nextState;

  return {
    ...createBattleState({
      seed,
      terrainId,
      season: options.season,
      player: player.setup,
      ai: ai.setup,
    }),
    phase: 'MULLIGAN',
    activePlayer: 'player',
    nextStarter: 'player',
    rngState,
  };
}
