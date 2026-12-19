import { z } from 'zod';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CampaignFactionIdSchema,
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
  type CampaignProvince,
} from '../content/campaign';
import { nextRandom, shuffleWithSeed } from './rng';

export type CampaignFactionId = z.infer<typeof CampaignFactionIdSchema>;
export type CampaignPlayableFactionId = Exclude<
  CampaignFactionId,
  'barbarian'
>;
export type CampaignSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type CampaignDifficulty = 'easy' | 'normal' | 'hard' | 'legend';
export type CampaignStartMode = 'historical' | 'random';

export interface CampaignArmy {
  id: string;
  provinceId: string;
  leaderIndex: number;
  fresh: boolean;
  deckSize: number;
  movedThisTurn: boolean;
  moveStreak: number;
}

export interface CreateCampaignOptions {
  playerFactionId?: CampaignPlayableFactionId;
  difficulty?: CampaignDifficulty;
  startMode?: CampaignStartMode;
  startingSeason?: CampaignSeason;
  leaderIndex?: number;
}

export interface CampaignBattle {
  attackerFactionId: CampaignFactionId;
  defenderFactionId: CampaignFactionId;
  attackerArmyId: string;
  fromProvinceId: string;
  targetProvinceId: string;
  terrainId: CampaignProvince['terrain'];
  attackerLeaderId: string;
  defenderLeaderId: string;
  attackerDeckSize: number;
  defenderDeckSize: number;
}

export type CampaignMoveResult =
  | { type: 'moved'; state: CampaignState }
  | { type: 'battle'; state: CampaignState; battle: CampaignBattle };

const CampaignArmySchema = z
  .object({
    id: z.string().min(1),
    provinceId: z.string().min(1),
    leaderIndex: z.number().int().nonnegative(),
    fresh: z.boolean(),
    deckSize: z.number().int().min(12).max(20),
    movedThisTurn: z.boolean(),
    moveStreak: z.number().int().nonnegative(),
  })
  .strict();
const CampaignPlayableFactionIdSchema = z.enum([
  'poland',
  'france',
  'spain',
  'ottoman',
]);
const CampaignSeasonSchema = z.enum([
  'spring',
  'summer',
  'autumn',
  'winter',
]);
const CampaignDifficultySchema = z.enum(['easy', 'normal', 'hard', 'legend']);
const CampaignStartModeSchema = z.enum(['historical', 'random']);
const CampaignArmiesSchema = z
  .object({
    poland: z.array(CampaignArmySchema),
    france: z.array(CampaignArmySchema),
    spain: z.array(CampaignArmySchema),
    ottoman: z.array(CampaignArmySchema),
    barbarian: z.array(CampaignArmySchema),
  })
  .strict();

export const CampaignStateSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff),
    rngState: z.number().int().min(0).max(0xffff_ffff),
    playerFactionId: CampaignPlayableFactionIdSchema,
    difficulty: CampaignDifficultySchema,
    startMode: CampaignStartModeSchema,
    startingSeason: CampaignSeasonSchema,
    season: CampaignSeasonSchema,
    year: z.number().int().min(1650),
    turn: z.number().int().min(1),
    ownership: z.record(z.string(), CampaignFactionIdSchema),
    conquests: z.partialRecord(
      CampaignFactionIdSchema,
      z.number().int().nonnegative(),
    ),
    armies: CampaignArmiesSchema,
    selectedArmyId: z.string().min(1).nullable(),
    isOver: z.boolean(),
  })
  .strict()
  .superRefine((state, context) => {
    const provinceIds = new Set(CAMPAIGN_PROVINCES.map(({ id }) => id));
    const ownershipIds = Object.keys(state.ownership);
    if (
      ownershipIds.length !== provinceIds.size ||
      ownershipIds.some((id) => !provinceIds.has(id))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ownership'],
        message: 'Campaign ownership must include every known province once',
      });
    }

    const armyIds = new Set<string>();
    for (const [factionId, armies] of Object.entries(state.armies)) {
      const faction = FACTION_DEFINITIONS.find(
        (candidate) => candidate.id === factionId,
      );
      for (const [index, army] of armies.entries()) {
        if (!provinceIds.has(army.provinceId)) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'provinceId'],
            message: `Unknown campaign province: ${army.provinceId}`,
          });
        }
        if (armyIds.has(army.id)) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'id'],
            message: `Duplicate campaign army id: ${army.id}`,
          });
        }
        armyIds.add(army.id);
        if (!faction?.leaders[army.leaderIndex]) {
          context.addIssue({
            code: 'custom',
            path: ['armies', factionId, index, 'leaderIndex'],
            message: `Unknown commander index for ${factionId}`,
          });
        }
      }
    }

    if (
      state.selectedArmyId !== null &&
      !armyIds.has(state.selectedArmyId)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['selectedArmyId'],
        message: 'Selected campaign army does not exist',
      });
    }
    if (state.year !== 1649 + state.turn) {
      context.addIssue({
        code: 'custom',
        path: ['year'],
        message: 'Campaign year does not match the turn',
      });
    }
    const seasonOffset = (state.turn - 1) % seasons.length;
    const startSeasonIndex = seasons.indexOf(state.startingSeason);
    const expectedSeason =
      seasons[(startSeasonIndex + seasonOffset) % seasons.length];
    if (state.season !== expectedSeason) {
      context.addIssue({
        code: 'custom',
        path: ['season'],
        message: 'Campaign season does not match the turn',
      });
    }
  });

export type CampaignState = z.infer<typeof CampaignStateSchema>;

const playableFactionIds: CampaignPlayableFactionId[] = [
  'poland',
  'france',
  'spain',
  'ottoman',
];
const seasons: CampaignSeason[] = ['spring', 'summer', 'autumn', 'winter'];
const difficulties: CampaignDifficulty[] = [
  'easy',
  'normal',
  'hard',
  'legend',
];
const barbarianArmyStarts = ['wied', 'lond', 'kijo'];
const adjacency = new Map<string, Set<string>>();
for (const [left, right] of CAMPAIGN_EDGES) {
  const leftNeighbors = adjacency.get(left) ?? new Set<string>();
  const rightNeighbors = adjacency.get(right) ?? new Set<string>();
  leftNeighbors.add(right);
  rightNeighbors.add(left);
  adjacency.set(left, leftNeighbors);
  adjacency.set(right, rightNeighbors);
}

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Campaign seed must be an unsigned 32-bit integer');
  }
}

function validateOptions(options: CreateCampaignOptions): void {
  if (!playableFactionIds.includes(options.playerFactionId ?? 'poland')) {
    throw new RangeError(
      `Unknown playable campaign faction: ${options.playerFactionId}`,
    );
  }
  if (!difficulties.includes(options.difficulty ?? 'normal')) {
    throw new RangeError(`Unknown campaign difficulty: ${options.difficulty}`);
  }
  if (!seasons.includes(options.startingSeason ?? 'spring')) {
    throw new RangeError(`Unknown campaign season: ${options.startingSeason}`);
  }
  if (
    options.startMode !== undefined &&
    options.startMode !== 'historical' &&
    options.startMode !== 'random'
  ) {
    throw new RangeError(`Unknown campaign start mode: ${options.startMode}`);
  }

  const faction = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === (options.playerFactionId ?? 'poland'),
  );
  if (
    !faction ||
    !Number.isInteger(options.leaderIndex ?? 0) ||
    (options.leaderIndex ?? 0) < 0 ||
    (options.leaderIndex ?? 0) >= faction.leaders.length
  ) {
    throw new RangeError(
      `Unknown campaign commander index: ${options.leaderIndex ?? 0}`,
    );
  }
}

function createOwnership(
  startMode: CampaignStartMode,
  seed: number,
): { ownership: Record<string, CampaignFactionId>; rngState: number } {
  if (startMode === 'historical') {
    return {
      ownership: Object.fromEntries(
        CAMPAIGN_PROVINCES.map((province) => [
          province.id,
          province.initialOwner,
        ]),
      ) as Record<string, CampaignFactionId>,
      rngState: seed,
    };
  }

  const shuffled = shuffleWithSeed(
    CAMPAIGN_PROVINCES.map(({ id }) => id),
    seed,
  );
  const ownership = Object.fromEntries(
    shuffled.items.map((provinceId) => [provinceId, 'barbarian']),
  ) as Record<string, CampaignFactionId>;
  shuffled.items.slice(0, 20).forEach((provinceId, index) => {
    const factionId = playableFactionIds[index % playableFactionIds.length];
    if (!factionId) throw new RangeError('Campaign faction assignment failed');
    ownership[provinceId] = factionId;
  });
  return { ownership, rngState: shuffled.nextState };
}

function findProvince(
  provinces: readonly CampaignProvince[],
  provinceId: string,
): CampaignProvince {
  const province = provinces.find((candidate) => candidate.id === provinceId);
  if (!province) {
    throw new RangeError(`Unknown campaign province: ${provinceId}`);
  }
  return province;
}

function createArmy(
  factionId: CampaignFactionId,
  provinceId: string,
  leaderIndex: number,
  index: number,
): CampaignArmy {
  return {
    id: `${factionId}-${index + 1}`,
    provinceId,
    leaderIndex,
    fresh: false,
    deckSize: 20,
    movedThisTurn: false,
    moveStreak: 0,
  };
}

export function createCampaignState(
  seed: number,
  options: CreateCampaignOptions = {},
): CampaignState {
  assertSeed(seed);
  validateOptions(options);

  const playerFactionId = options.playerFactionId ?? 'poland';
  const difficulty = options.difficulty ?? 'normal';
  const startMode = options.startMode ?? 'historical';
  const startingSeason = options.startingSeason ?? 'spring';
  const playerLeaderIndex = options.leaderIndex ?? 0;
  const { ownership, rngState } = createOwnership(startMode, seed);
  const armies: Record<CampaignFactionId, CampaignArmy[]> = {
    poland: [],
    france: [],
    spain: [],
    ottoman: [],
    barbarian: [],
  };

  for (const factionId of playableFactionIds) {
    const province = CAMPAIGN_PROVINCES.find(
      (candidate) => ownership[candidate.id] === factionId,
    );
    if (!province) throw new RangeError(`No starting province for ${factionId}`);
    const leaderIndex =
      factionId === playerFactionId ? playerLeaderIndex : 0;
    armies[factionId].push(createArmy(factionId, province.id, leaderIndex, 0));
  }

  const barbarianProvinces = [
    ...barbarianArmyStarts.filter(
      (provinceId) => ownership[provinceId] === 'barbarian',
    ),
    ...CAMPAIGN_PROVINCES.filter(
      (province) =>
        ownership[province.id] === 'barbarian' &&
        !barbarianArmyStarts.includes(province.id),
    ).map(({ id }) => id),
  ].slice(0, 3);
  barbarianProvinces.forEach((provinceId, index) => {
    armies.barbarian.push(
      createArmy('barbarian', provinceId, index % 5, index),
    );
  });

  return {
    seed,
    rngState,
    playerFactionId,
    difficulty,
    startMode,
    startingSeason,
    season: startingSeason,
    year: 1650,
    turn: 1,
    ownership,
    conquests: {},
    armies,
    selectedArmyId: null,
    isOver: false,
  };
}

export function campaignProvince(state: CampaignState, provinceId: string) {
  return findProvince(CAMPAIGN_PROVINCES, provinceId);
}

export function selectCampaignArmy(
  state: CampaignState,
  armyId: string,
): CampaignState {
  if (state.isOver) throw new RangeError('Campaign is already over');
  if (!state.armies[state.playerFactionId].some((army) => army.id === armyId)) {
    throw new RangeError(`Unknown player campaign army: ${armyId}`);
  }
  return { ...state, selectedArmyId: armyId };
}

export function getAvailableCampaignMoves(
  state: CampaignState,
): string[] {
  if (!state.selectedArmyId) return [];
  const army = state.armies[state.playerFactionId].find(
    (candidate) => candidate.id === state.selectedArmyId,
  );
  if (!army || army.movedThisTurn || state.isOver) return [];
  const neighbors = adjacency.get(army.provinceId);
  if (!neighbors) return [];
  return CAMPAIGN_PROVINCES.filter(({ id }) => neighbors.has(id)).map(
    ({ id }) => id,
  );
}

function moveArmy(army: CampaignArmy): CampaignArmy {
  const moveStreak = army.moveStreak + 1;
  return {
    ...army,
    movedThisTurn: true,
    moveStreak,
    deckSize:
      moveStreak > 3 ? Math.max(12, army.deckSize - 1) : army.deckSize,
  };
}

function updateArmy(
  state: CampaignState,
  factionId: CampaignFactionId,
  army: CampaignArmy,
): CampaignState {
  return {
    ...state,
    armies: {
      ...state.armies,
      [factionId]: state.armies[factionId].map((candidate) =>
        candidate.id === army.id ? army : candidate,
      ),
    },
  };
}

export function moveCampaignArmy(
  state: CampaignState,
  armyId: string,
  targetProvinceId: string,
): CampaignMoveResult {
  if (state.isOver) throw new RangeError('Campaign is already over');
  const factionId = state.playerFactionId;
  const army = state.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) throw new RangeError(`Unknown player campaign army: ${armyId}`);
  if (army.movedThisTurn) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }
  const targetProvince = findProvince(CAMPAIGN_PROVINCES, targetProvinceId);
  if (!adjacency.get(army.provinceId)?.has(targetProvinceId)) {
    throw new RangeError(
      `Campaign provinces are not connected: ${army.provinceId}/${targetProvinceId}`,
    );
  }

  const movedArmy = moveArmy(army);
  const nextState = updateArmy(
    state,
    factionId,
    state.ownership[targetProvinceId] === factionId
      ? { ...movedArmy, provinceId: targetProvinceId }
      : movedArmy,
  );

  if (state.ownership[targetProvinceId] === factionId) {
    return { type: 'moved', state: nextState };
  }

  const defenderFactionId = state.ownership[targetProvinceId];
  if (!defenderFactionId) {
    throw new RangeError(`Province has no campaign owner: ${targetProvinceId}`);
  }
  const attacker = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === factionId,
  );
  const defender = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === defenderFactionId,
  );
  const defenderArmy = state.armies[defenderFactionId].find(
    (candidate) => candidate.provinceId === targetProvinceId,
  );
  const attackerLeaderId = attacker?.leaders[army.leaderIndex]?.id;
  const defenderLeaderId =
    defender?.leaders[defenderArmy?.leaderIndex ?? 0]?.id;
  if (!attackerLeaderId || !defenderLeaderId) {
    throw new RangeError('Could not resolve campaign battle commanders');
  }

  return {
    type: 'battle',
    state: nextState,
    battle: {
      attackerFactionId: factionId,
      defenderFactionId,
      attackerArmyId: army.id,
      fromProvinceId: army.provinceId,
      targetProvinceId,
      terrainId: targetProvince.terrain,
      attackerLeaderId,
      defenderLeaderId,
      attackerDeckSize: army.deckSize,
      defenderDeckSize: defenderArmy?.deckSize ?? 18,
    },
  };
}

export function resolveCampaignBattle(
  state: CampaignState,
  battle: CampaignBattle,
  winner: 'attacker' | 'defender' | 'draw',
): CampaignState {
  if (winner !== 'attacker') return state;

  const attackerArmy = state.armies[battle.attackerFactionId].find(
    (army) => army.id === battle.attackerArmyId,
  );
  if (!attackerArmy || attackerArmy.provinceId !== battle.fromProvinceId) {
    throw new RangeError('Campaign battle attacker no longer exists at origin');
  }
  if (state.ownership[battle.targetProvinceId] !== battle.defenderFactionId) {
    throw new RangeError('Campaign battle target ownership has changed');
  }

  const ownership = {
    ...state.ownership,
    [battle.targetProvinceId]: battle.attackerFactionId,
  };
  const conquests = {
    ...state.conquests,
    [battle.attackerFactionId]:
      (state.conquests[battle.attackerFactionId] ?? 0) + 1,
  };
  let rngState = state.rngState;
  const armies = {
    ...state.armies,
    [battle.attackerFactionId]: state.armies[battle.attackerFactionId].map(
      (army) =>
        army.id === battle.attackerArmyId
          ? { ...army, provinceId: battle.targetProvinceId }
          : army,
    ),
    [battle.defenderFactionId]: [...state.armies[battle.defenderFactionId]],
  };
  const defenderOwned = CAMPAIGN_PROVINCES.filter(
    (province) => ownership[province.id] === battle.defenderFactionId,
  );
  armies[battle.defenderFactionId] = armies[battle.defenderFactionId].flatMap(
    (army) => {
      if (army.provinceId !== battle.targetProvinceId) return [army];
      if (defenderOwned.length === 0) return [];
      const random = nextRandom(rngState);
      rngState = random.nextState;
      const destination =
        defenderOwned[Math.floor(random.value * defenderOwned.length)];
      if (!destination) {
        throw new RangeError('Could not relocate defeated campaign army');
      }
      return [{ ...army, provinceId: destination.id }];
    },
  );

  const attackerFaction = FACTION_DEFINITIONS.find(
    (faction) => faction.id === battle.attackerFactionId,
  );
  const maxArmies = battle.attackerFactionId === 'barbarian' ? 5 : 2;
  const conquestCount = conquests[battle.attackerFactionId] ?? 0;
  const requiresNewArmy =
    conquestCount >= 2 &&
    armies[battle.attackerFactionId].length < maxArmies &&
    (battle.attackerFactionId !== 'barbarian' || conquestCount % 2 === 0);
  if (requiresNewArmy && attackerFaction) {
    const usedLeaderIndices = armies[battle.attackerFactionId].map(
      (army) => army.leaderIndex,
    );
    const leaderIndex = attackerFaction.leaders.findIndex(
      (_, index) => !usedLeaderIndices.includes(index),
    );
    if (leaderIndex >= 0) {
      const armyIndex = armies[battle.attackerFactionId].length;
      armies[battle.attackerFactionId] = [
        ...armies[battle.attackerFactionId],
        {
          ...createArmy(
            battle.attackerFactionId,
            battle.targetProvinceId,
            leaderIndex,
            armyIndex,
          ),
          fresh: true,
          movedThisTurn: true,
        },
      ];
    }
  }

  const ownsAllProvinces = CAMPAIGN_PROVINCES.every(
    (province) => ownership[province.id] === battle.attackerFactionId,
  );
  const playerHasProvinces = CAMPAIGN_PROVINCES.some(
    (province) => ownership[province.id] === state.playerFactionId,
  );
  return {
    ...state,
    rngState,
    ownership,
    conquests,
    armies,
    isOver:
      state.isOver ||
      ownsAllProvinces ||
      (!playerHasProvinces && state.playerFactionId !== battle.attackerFactionId),
  };
}

export function advanceCampaignTurn(state: CampaignState): CampaignState {
  if (state.isOver) throw new RangeError('Campaign is already over');
  if (state.armies[state.playerFactionId].some((army) => !army.movedThisTurn)) {
    throw new RangeError('All player armies must move before ending the year');
  }
  const turn = state.turn + 1;
  const seasonIndex =
    (seasons.indexOf(state.startingSeason) + turn - 1) % seasons.length;
  const season = seasons[seasonIndex];
  if (!season) throw new RangeError('Could not determine campaign season');
  return {
    ...state,
    turn,
    year: 1649 + turn,
    season,
    selectedArmyId: null,
    armies: Object.fromEntries(
      Object.entries(state.armies).map(([factionId, armies]) => [
        factionId,
        armies.map((army) => ({ ...army, movedThisTurn: false })),
      ]),
    ) as Record<CampaignFactionId, CampaignArmy[]>,
  };
}
