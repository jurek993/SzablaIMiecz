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
import {
  HISTORICAL_SWAP_LIMIT_MESSAGE,
  validateHistoricalSwapLimits,
  type CampaignBattle,
} from './campaign';

const DECK_SIZE = 20;
const MAX_DECK_SIZE = 26;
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

const DEFAULT_FACTION_ARTILLERY: Record<string, string> = {
  poland: 'hist_pl_dziala_koronne',
  france: 'hist_fr_bateria_krolewska',
  spain: 'hist_es_dziala_mediolanu',
  ottoman: 'hist_os_wielka_bombarda',
};

const DEFAULT_FACTION_LOGISTICS: Record<string, string> = {
  poland: 'hist_pl_wozy_amunicyjne',
  france: 'hist_fr_konwoj_prochowy',
  spain: 'hist_es_magazyn_antwerpia',
  ottoman: 'hist_os_cebeci',
};

const DEFAULT_FACTION_HIDDEN_ORDER: Record<string, string> = {
  poland: 'hist_pl_zasadzka_las',
  france: 'hist_fr_pajeczyna_richelieu',
  spain: 'hist_es_emboscada',
  ottoman: 'hist_os_rajd_akinci',
};

const DEFAULT_FACTION_FORTIFICATION: Record<string, string> = {
  poland: 'hist_pl_jasna_gora',
  france: 'hist_fr_linie_vaubana',
  spain: 'hist_es_tercio_szyk',
  ottoman: 'hist_os_tabor_janczarski',
};

function defaultHistoricalSwaps(
  factionId: string,
  variant: 0 | 1 = 0,
): HistoricalCardSwaps {
  const artillery = DEFAULT_FACTION_ARTILLERY[factionId] ?? 'hist_pl_dziala_koronne';
  const hiddenOrder = DEFAULT_FACTION_HIDDEN_ORDER[factionId] ?? 'hist_pl_zasadzka_las';
  if (variant === 1) {
    return {
      faction: [
        artillery,
        DEFAULT_FACTION_FORTIFICATION[factionId] ?? 'hist_pl_jasna_gora',
        hiddenOrder,
      ],
      neutral: ['hist_nt_woz_beczki_prochu', 'hist_nt_zwiad_podsluch'],
    };
  }
  return {
    faction: [
      artillery,
      DEFAULT_FACTION_LOGISTICS[factionId] ?? 'hist_pl_wozy_amunicyjne',
      hiddenOrder,
    ],
    neutral: ['hist_nt_tabor_wojenny', 'hist_nt_zwiad_podsluch'],
  };
}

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
  playerExtraCards?: readonly string[];
  aiExtraCards?: readonly string[];
  /** Kara/bonus siły kart z plag i cudów regionalnych. */
  playerPowerDelta?: number;
  aiPowerDelta?: number;
  playerNoHeroes?: boolean;
  aiNoHeroes?: boolean;
  recon?: boolean;
  starter?: 'player' | 'ai';
  roundStartReason?: 'default' | 'recon' | 'defender' | 'prev-winner' | 'prev-draw';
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
  isSiegeOrAssault?: boolean,
): StandardBattleOptions {
  const playerIsAttacker = battle.attackerFactionId === playerFactionId;
  const assaultOrSiege = isSiegeOrAssault ?? battle.terrainId === 'fortress';
  const defenderSide: 'player' | 'ai' = playerIsAttacker ? 'ai' : 'player';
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
    playerExtraCards: playerIsAttacker
      ? (battle.attackerExtraCards ?? [])
      : (battle.defenderExtraCards ?? []),
    aiExtraCards: playerIsAttacker
      ? (battle.defenderExtraCards ?? [])
      : (battle.attackerExtraCards ?? []),
    playerPowerDelta: playerIsAttacker
      ? (battle.attackerPowerDelta ?? 0)
      : (battle.defenderPowerDelta ?? 0),
    aiPowerDelta: playerIsAttacker
      ? (battle.defenderPowerDelta ?? 0)
      : (battle.attackerPowerDelta ?? 0),
    ...(playerIsAttacker
      ? { aiNoHeroes: !battle.defenderHasArmy }
      : { playerNoHeroes: !battle.defenderHasArmy }),
    terrainId: battle.terrainId,
    ...(season ? { season } : {}),
    recon: !assaultOrSiege,
    ...(assaultOrSiege
      ? { starter: defenderSide, roundStartReason: 'defender' as const }
      : {}),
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
    deckSize > MAX_DECK_SIZE
  ) {
    throw new RangeError(
      `Battle deck size must be an integer from ${MIN_DECK_SIZE} to ${MAX_DECK_SIZE}`,
    );
  }
}

function openingHandSize(deckSize: number): number {
  if (deckSize >= 24) return 11;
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

function buildDeck(
  factionId: string,
  seed: number,
  targetSize: number,
  season: BattleSeason | undefined,
  noHeroes: boolean,
  historicalSwaps: HistoricalCardSwaps,
  extraCardIds: readonly string[] = [],
): { cards: CardDefinition[]; nextState: number } {
  const swapLimits = validateHistoricalSwapLimits(factionId, historicalSwaps);
  if (!swapLimits.valid) {
    throw new RangeError(swapLimits.message ?? HISTORICAL_SWAP_LIMIT_MESSAGE);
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
  // Karty dokupione za PW zawsze wchodzą do talii (ponad bazowy skład).
  for (const cardId of extraCardIds) {
    const definition = CARD_DEFINITIONS.find((card) => card.id === cardId);
    if (definition) pool.push(definition);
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
  extraCardIds: readonly string[] = [],
  powerDelta = 0,
): { setup: BattleSideSetup; nextState: number } {
  const shuffled = buildDeck(
    factionId,
    seed,
    Math.max(MIN_DECK_SIZE, deckSize - extraCardIds.length),
    season,
    noHeroes,
    historicalSwaps,
    extraCardIds,
  );
  const instances = shuffled.cards.slice(0, deckSize).map((card, index) => ({
    uid: `${prefix}-${index + 1}`,
    definitionId: card.id,
    damage: 0,
    bonus: card.hero ? 0 : powerDelta,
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

  const swapVariant: 0 | 1 = Math.abs(seed) % 2 === 0 ? 1 : 0;
  const player = makeSide(
    playerSetup.factionId,
    playerSetup.leaderId,
    rngState,
    'player',
    playerDeckSize,
    options.season,
    options.playerNoHeroes ?? false,
    options.playerHistoricalSwaps ?? defaultHistoricalSwaps(playerFaction.id, swapVariant),
    options.playerExtraCards ?? [],
    options.playerPowerDelta ?? 0,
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
    defaultHistoricalSwaps(aiFaction.id, swapVariant),
    options.aiExtraCards ?? [],
    options.aiPowerDelta ?? 0,
  );
  rngState = ai.nextState;

  const starter = options.starter ?? 'player';
  const recon = options.recon ?? true;
  return {
    ...createBattleState({
      seed,
      terrainId,
      season: options.season,
      starter,
      recon,
      roundStartReason: options.roundStartReason,
      player: player.setup,
      ai: ai.setup,
    }),
    phase: 'MULLIGAN',
    activePlayer: 'player',
    nextStarter: starter,
    rngState,
  };
}
