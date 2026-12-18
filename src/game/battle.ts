import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';

export type PlayerId = 'player' | 'ai';
export type BattleRow = 'close' | 'ranged' | 'siege';
export type BattlePhase =
  | 'PLAYER_TURN'
  | 'AI_TURN'
  | 'ROUND_PENDING'
  | 'ROUND_END'
  | 'MATCH_END';

export interface CardInstance {
  uid: string;
  definitionId: string;
  damage: number;
  bonus: number;
  terrainPenalty?: number;
}

export interface BattleSideState {
  factionId: string;
  leaderId: string;
  leaderUsed: boolean;
  gems: number;
  passed: boolean;
  morale: Record<BattleRow, number>;
  deck: CardInstance[];
  hand: CardInstance[];
  grave: CardInstance[];
  board: Record<BattleRow, CardInstance[]>;
}

export interface BattleState {
  seed: number;
  rngState: number;
  round: number;
  phase: BattlePhase;
  activePlayer: PlayerId | null;
  nextStarter: PlayerId;
  terrainId: string;
  weather: {
    frost: boolean;
    fog: boolean;
    rain: boolean;
  };
  sides: Record<PlayerId, BattleSideState>;
}

export interface BattleSideSetup {
  factionId: string;
  leaderId: string;
  deck?: readonly CardInstance[];
  hand?: readonly CardInstance[];
}

export interface CreateBattleStateInput {
  seed: number;
  terrainId: string;
  starter?: PlayerId;
  player: BattleSideSetup;
  ai: BattleSideSetup;
}

export type BattleAction = {
  type: 'PASS';
  actor: PlayerId;
} | {
  type: 'ADJUST_MORALE';
  actor: PlayerId;
  target: PlayerId;
  row: BattleRow;
  delta: number;
} | {
  type: 'PLAY_CARD';
  actor: PlayerId;
  cardUid: string;
  row: BattleRow;
} | {
  type: 'END_ROUND';
} | {
  type: 'START_NEXT_ROUND';
  winner: PlayerId | 'draw';
};

export type BattleEvent =
  | { type: 'side-passed'; actor: PlayerId; round: number }
  | {
      type: 'card-played';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      row: BattleRow;
    }
  | {
      type: 'morale-changed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      delta: number;
      morale: number;
    }
  | { type: 'round-pending'; round: number }
  | { type: 'round-ended'; round: number }
  | {
      type: 'round-started';
      round: number;
      starter: PlayerId;
      drawnCardUids: Record<PlayerId, string | null>;
    };

export interface BattleActionResult {
  state: BattleState;
  events: BattleEvent[];
}

export type BattleActionErrorCode =
  | 'INVALID_SETUP'
  | 'INVALID_PHASE'
  | 'NOT_ACTIVE_PLAYER'
  | 'ALREADY_PASSED'
  | 'CARD_NOT_IN_HAND'
  | 'CARD_EFFECT_REQUIRED'
  | 'INVALID_ROW'
  | 'INVALID_MORALE_DELTA';

export class BattleActionError extends Error {
  constructor(
    public readonly code: BattleActionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BattleActionError';
  }
}

const cardDefinitionIds = new Set(CARD_DEFINITIONS.map((card) => card.id));
const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const factionDefinitions = new Map(
  FACTION_DEFINITIONS.map((faction) => [faction.id, faction]),
);
const terrainIds = new Set(TERRAIN_DEFINITIONS.map((terrain) => terrain.id));

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Battle seed must be an unsigned 32-bit integer');
  }
}

function copyInstances(instances: readonly CardInstance[]): CardInstance[] {
  return instances.map((instance) => ({ ...instance }));
}

function createSideState(
  setup: BattleSideSetup,
  seenUids: Set<string>,
): BattleSideState {
  const faction = factionDefinitions.get(setup.factionId);
  if (!faction || !faction.leaders.some((leader) => leader.id === setup.leaderId)) {
    throw new BattleActionError(
      'INVALID_SETUP',
      `Invalid faction or commander: ${setup.factionId}/${setup.leaderId}`,
    );
  }

  const deck = setup.deck ?? [];
  const hand = setup.hand ?? [];
  for (const instance of [...deck, ...hand]) {
    if (
      !instance.uid ||
      !cardDefinitionIds.has(instance.definitionId) ||
      !Number.isFinite(instance.damage) ||
      !Number.isFinite(instance.bonus) ||
      (instance.terrainPenalty !== undefined &&
        !Number.isFinite(instance.terrainPenalty)) ||
      seenUids.has(instance.uid)
    ) {
      throw new BattleActionError(
        'INVALID_SETUP',
        `Invalid or duplicate card instance: ${instance.uid}`,
      );
    }

    seenUids.add(instance.uid);
  }

  return {
    factionId: setup.factionId,
    leaderId: setup.leaderId,
    leaderUsed: false,
    gems: 2,
    passed: false,
    morale: { close: 0, ranged: 0, siege: 0 },
    deck: copyInstances(deck),
    hand: copyInstances(hand),
    grave: [],
    board: { close: [], ranged: [], siege: [] },
  };
}

export function createBattleState(input: CreateBattleStateInput): BattleState {
  assertSeed(input.seed);
  const starter = input.starter ?? 'player';
  if (!terrainIds.has(input.terrainId)) {
    throw new BattleActionError(
      'INVALID_SETUP',
      `Unknown battle terrain: ${input.terrainId}`,
    );
  }

  const seenUids = new Set<string>();
  const player = createSideState(input.player, seenUids);
  const ai = createSideState(input.ai, seenUids);

  return {
    seed: input.seed,
    rngState: input.seed,
    round: 1,
    phase: starter === 'player' ? 'PLAYER_TURN' : 'AI_TURN',
    activePlayer: starter,
    nextStarter: starter,
    terrainId: input.terrainId,
    weather: { frost: false, fog: false, rain: false },
    sides: { player, ai },
  };
}

function turnPhase(actor: PlayerId): BattlePhase {
  return actor === 'player' ? 'PLAYER_TURN' : 'AI_TURN';
}

function prepareSideForNextRound(
  side: BattleSideState,
): { side: BattleSideState; drawnCardUid: string | null } {
  const discarded = Object.values(side.board)
    .flat()
    .map((instance) => ({ ...instance, damage: 0, bonus: 0 }));
  const deck = [...side.deck];
  const nextCard = deck.pop();

  return {
    side: {
      ...side,
      leaderUsed: false,
      passed: false,
      morale: { close: 0, ranged: 0, siege: 0 },
      deck,
      hand: nextCard ? [...side.hand, { ...nextCard }] : [...side.hand],
      grave: [...side.grave, ...discarded],
      board: { close: [], ranged: [], siege: [] },
    },
    drawnCardUid: nextCard?.uid ?? null,
  };
}

export function applyBattleAction(
  state: BattleState,
  action: BattleAction,
): BattleActionResult {
  if (action.type === 'END_ROUND') {
    if (state.phase !== 'ROUND_PENDING') {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot end the round during phase ${state.phase}`,
      );
    }

    return {
      state: { ...state, phase: 'ROUND_END', activePlayer: null },
      events: [{ type: 'round-ended', round: state.round }],
    };
  }

  if (action.type === 'START_NEXT_ROUND') {
    if (state.phase !== 'ROUND_END') {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot start a round during phase ${state.phase}`,
      );
    }

    const starter: PlayerId = action.winner === 'ai' ? 'ai' : 'player';
    const playerReset = prepareSideForNextRound(state.sides.player);
    const aiReset = prepareSideForNextRound(state.sides.ai);
    const sides: Record<PlayerId, BattleSideState> = {
      player: playerReset.side,
      ai: aiReset.side,
    };

    const round = state.round + 1;
    return {
      state: {
        ...state,
        round,
        phase: turnPhase(starter),
        activePlayer: starter,
        nextStarter: starter,
        weather: { frost: false, fog: false, rain: false },
        sides,
      },
      events: [
        {
          type: 'round-started',
          round,
          starter,
          drawnCardUids: {
            player: playerReset.drawnCardUid,
            ai: aiReset.drawnCardUid,
          },
        },
      ],
    };
  }

  if (state.phase !== 'PLAYER_TURN' && state.phase !== 'AI_TURN') {
    throw new BattleActionError(
      'INVALID_PHASE',
      `Cannot act during phase ${state.phase}`,
    );
  }
  if (state.activePlayer !== action.actor || state.phase !== turnPhase(action.actor)) {
    throw new BattleActionError(
      'NOT_ACTIVE_PLAYER',
      `${action.actor} cannot act while ${state.activePlayer} is active`,
    );
  }

  const actorState = state.sides[action.actor];
  if (actorState.passed) {
    throw new BattleActionError(
      'ALREADY_PASSED',
      `${action.actor} has already passed this round`,
    );
  }

  if (action.type === 'ADJUST_MORALE') {
    if (!Number.isInteger(action.delta)) {
      throw new BattleActionError(
        'INVALID_MORALE_DELTA',
        `Morale change must be an integer: ${action.delta}`,
      );
    }

    const targetState = state.sides[action.target];
    const before = targetState.morale[action.row];
    const morale = Math.max(-2, Math.min(2, before + action.delta));
    const delta = morale - before;
    if (delta === 0) return { state, events: [] };

    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [action.target]: {
            ...targetState,
            morale: { ...targetState.morale, [action.row]: morale },
          },
        },
      },
      events: [
        {
          type: 'morale-changed',
          actor: action.actor,
          target: action.target,
          row: action.row,
          delta,
          morale,
        },
      ],
    };
  }

  const opponent: PlayerId = action.actor === 'player' ? 'ai' : 'player';
  if (action.type === 'PLAY_CARD') {
    const handIndex = actorState.hand.findIndex(
      (instance) => instance.uid === action.cardUid,
    );
    if (handIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        `Card instance ${action.cardUid} is not in ${action.actor}'s hand`,
      );
    }

    const instance = actorState.hand[handIndex];
    const definition = cardDefinitions.get(instance.definitionId);
    if (
      !definition ||
      definition.special ||
      definition.traitor ||
      definition.ability === 'spy'
    ) {
      throw new BattleActionError(
        'CARD_EFFECT_REQUIRED',
        `Card ${instance.definitionId} requires its registered effect`,
      );
    }

    const validRow =
      definition.row === 'agile'
        ? action.row === 'close' || action.row === 'ranged'
        : definition.row === action.row;
    if (!validRow) {
      throw new BattleActionError(
        'INVALID_ROW',
        `Card ${instance.definitionId} cannot be played in ${action.row}`,
      );
    }

    const hand = [...actorState.hand];
    hand.splice(handIndex, 1);
    const actorStateAfterPlay: BattleSideState = {
      ...actorState,
      hand,
      board: {
        ...actorState.board,
        [action.row]: [
          ...actorState.board[action.row],
          { ...instance },
        ],
      },
    };
    const remainsActive = state.sides[opponent].passed;
    return {
      state: {
        ...state,
        phase: turnPhase(remainsActive ? action.actor : opponent),
        activePlayer: remainsActive ? action.actor : opponent,
        sides: {
          ...state.sides,
          [action.actor]: actorStateAfterPlay,
        },
      },
      events: [
        {
          type: 'card-played',
          actor: action.actor,
          cardUid: instance.uid,
          definitionId: instance.definitionId,
          row: action.row,
        },
      ],
    };
  }

  const sides = {
    ...state.sides,
    [action.actor]: { ...actorState, passed: true },
  };
  const events: BattleEvent[] = [
    { type: 'side-passed', actor: action.actor, round: state.round },
  ];

  if (state.sides[opponent].passed) {
    events.push({ type: 'round-pending', round: state.round });
    return {
      state: {
        ...state,
        phase: 'ROUND_PENDING',
        activePlayer: null,
        sides,
      },
      events,
    };
  }

  return {
    state: {
      ...state,
      phase: turnPhase(opponent),
      activePlayer: opponent,
      sides,
    },
    events,
  };
}
