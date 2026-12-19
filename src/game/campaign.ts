import { z } from 'zod';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CampaignFactionIdSchema,
  CAMPAIGN_PROVINCES,
  type CampaignProvince,
} from '../content/campaign';
import { shuffleWithSeed } from './rng';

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
