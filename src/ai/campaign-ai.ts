import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
} from '../content/campaign';
import {
  advanceCampaignTurn,
  campaignMoveCost,
  hasCampaignTruce,
  moveCampaignArmyForFaction,
  repositionCampaignArmyForFaction,
  resolveCampaignBattle,
  type CampaignBattle,
  type CampaignFactionId,
  type CampaignState,
} from '../game/campaign';
import { nextRandom } from '../game/rng';

export type CampaignAiMovementOutcome =
  | 'rest'
  | 'reposition'
  | 'patrol'
  | 'march'
  | 'attack'
  | 'conquest'
  | 'repelled'
  | 'draw';

export interface CampaignAiMovement {
  year: number;
  factionId: CampaignFactionId;
  armyId: string;
  fromProvinceId: string;
  toProvinceId: string;
  outcome: CampaignAiMovementOutcome;
  defenderFactionId?: CampaignFactionId;
}

export interface CampaignAiArmyTurn {
  state: CampaignState;
  battle: CampaignBattle | null;
  movement: CampaignAiMovement | null;
}

export interface CampaignAiTurnSession {
  state: CampaignState;
  queue: Array<{ factionId: CampaignFactionId; armyId: string }>;
}

export type CampaignAiTurnAdvance =
  | { type: 'battle'; session: CampaignAiTurnSession; battle: CampaignBattle }
  | { type: 'complete'; state: CampaignState };

export type CampaignAiTurnStep =
  | {
      type: 'movement';
      session: CampaignAiTurnSession;
      movement: CampaignAiMovement;
      battle: CampaignBattle | null;
    }
  | { type: 'complete'; state: CampaignState };

const factionOrder: CampaignFactionId[] = [
  'poland',
  'france',
  'spain',
  'ottoman',
  'barbarian',
];

const adjacency = new Map<string, string[]>();
for (const [left, right] of CAMPAIGN_EDGES) {
  adjacency.set(left, [...(adjacency.get(left) ?? []), right]);
  adjacency.set(right, [...(adjacency.get(right) ?? []), left]);
}
const aggression = {
  easy: 0,
  normal: 0.5,
  hard: 1.5,
  legend: 2.5,
} as const;

function randomValue(state: CampaignState): {
  state: CampaignState;
  value: number;
} {
  const random = nextRandom(state.rngState);
  return {
    state: { ...state, rngState: random.nextState },
    value: random.value,
  };
}

function ownedProvinceCount(
  state: CampaignState,
  factionId: CampaignFactionId,
): number {
  return CAMPAIGN_PROVINCES.filter(
    ({ id }) => state.ownership[id] === factionId,
  ).length;
}

function movedArmy(
  state: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
  targetProvinceId: string,
): CampaignState {
  const result = moveCampaignArmyForFaction(
    state,
    factionId,
    armyId,
    targetProvinceId,
  );
  return result.state;
}

function movement(
  state: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
  fromProvinceId: string,
  toProvinceId: string,
  outcome: CampaignAiMovementOutcome,
  defenderFactionId?: CampaignFactionId,
): CampaignAiMovement {
  return {
    year: state.year,
    factionId,
    armyId,
    fromProvinceId,
    toProvinceId,
    outcome,
    ...(defenderFactionId ? { defenderFactionId } : {}),
  };
}

function runCampaignAiArmyStep(
  initialState: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
): CampaignAiArmyTurn {
  if (initialState.isOver) throw new RangeError('Campaign is already over');
  if (factionId === initialState.playerFactionId) {
    throw new RangeError('Campaign AI cannot control the player faction');
  }
  const army = initialState.armies[factionId].find(
    (candidate) => candidate.id === armyId,
  );
  if (!army) throw new RangeError(`Unknown ${factionId} campaign army: ${armyId}`);
  if (army.movementPointsLeft <= 0) {
    throw new RangeError(`Campaign army has already moved this year: ${armyId}`);
  }

  let state = initialState;
  if (army.deckSize <= 11) {
    const rest = randomValue(state);
    state = rest.state;
    if (rest.value < 0.42) {
      return {
        state,
        battle: null,
        movement: movement(
          initialState,
          factionId,
          armyId,
          army.provinceId,
          army.provinceId,
          'rest',
        ),
      };
    }
  }

  const adjacent = adjacency.get(army.provinceId) ?? [];
  let candidates = adjacent.filter(
    (provinceId) =>
      campaignMoveCost(provinceId) <= army.movementPointsLeft &&
      state.ownership[provinceId] !== factionId &&
      // Rozejm z graczem: AI nie atakuje jego prowincji.
      !(
        state.ownership[provinceId] === state.playerFactionId &&
        hasCampaignTruce(state, factionId)
      ),
  );
  if (candidates.length === 0) {
    const frontLine = CAMPAIGN_PROVINCES.filter(
      ({ id }) =>
        state.ownership[id] === factionId &&
        (adjacency.get(id) ?? []).some(
          (neighborId) => state.ownership[neighborId] !== factionId,
        ),
    ).map(({ id }) => id);
    if (frontLine.length > 0) {
      const selection = randomValue(state);
      state = selection.state;
      const target = frontLine[Math.floor(selection.value * frontLine.length)];
      if (target) {
        return {
          state: repositionCampaignArmyForFaction(
            state,
            factionId,
            armyId,
            target,
          ),
          battle: null,
          movement: movement(
            initialState,
            factionId,
            armyId,
            army.provinceId,
            target,
            'reposition',
          ),
        };
      }
    }
    return { state, battle: null, movement: null };
  }

  if (factionId === 'barbarian') {
    const patrol = randomValue(state);
    state = patrol.state;
    if (patrol.value < 0.35) {
      const friendly = adjacent.filter(
        (provinceId) =>
          state.ownership[provinceId] === factionId &&
          campaignMoveCost(provinceId) <= army.movementPointsLeft,
      );
      if (friendly.length > 0) {
        const selection = randomValue(state);
        state = selection.state;
        const target = friendly[Math.floor(selection.value * friendly.length)];
        if (target) {
          return {
            state: movedArmy(state, factionId, armyId, target),
            battle: null,
            movement: movement(
              initialState,
              factionId,
              armyId,
              army.provinceId,
              target,
              'patrol',
            ),
          };
        }
      }
    }
  }

  const scores = new Map<string, number>();
  for (const provinceId of candidates) {
    const owner = state.ownership[provinceId];
    if (!owner) throw new RangeError(`Province has no campaign owner: ${provinceId}`);
    const roll = randomValue(state);
    state = roll.state;
    let score =
      roll.value * 2 +
      (owner === 'barbarian'
        ? 2.2
        : 3 - ownedProvinceCount(state, owner) / 6);
    if (owner === state.playerFactionId) {
      score += aggression[state.difficulty] *
        (factionId === 'barbarian' ? 0.7 : 1);
    }
    scores.set(provinceId, score);
  }
  candidates = candidates.sort(
    (left, right) => (scores.get(right) ?? 0) - (scores.get(left) ?? 0),
  );
  const targetProvinceId = candidates[0];
  if (!targetProvinceId) return { state, battle: null, movement: null };

  const result = moveCampaignArmyForFaction(
    state,
    factionId,
    armyId,
    targetProvinceId,
  );
  state = result.state;
  if (result.type !== 'battle') {
    return {
      state,
      battle: null,
      movement: movement(
        initialState,
        factionId,
        armyId,
        army.provinceId,
        targetProvinceId,
        'march',
      ),
    };
  }
  const attackMovement = movement(
    initialState,
    factionId,
    armyId,
    army.provinceId,
    targetProvinceId,
    'attack',
    result.battle.defenderFactionId,
  );
  if (result.battle.defenderFactionId === state.playerFactionId) {
    return { state, battle: result.battle, movement: attackMovement };
  }

  const attackerStrength =
    (ownedProvinceCount(state, factionId) + 3) *
    (factionId === 'barbarian' ? 0.8 : 1) *
    ((result.battle.attackerDeckSize + (result.battle.attackerPowerDelta ?? 0) * 3) / 20);
  const defenderArmy = state.armies[result.battle.defenderFactionId].find(
    (candidate) =>
      candidate.provinceId === result.battle.targetProvinceId,
  );
  const defenderStrength =
    (ownedProvinceCount(state, result.battle.defenderFactionId) + 2) *
    (result.battle.defenderFactionId === 'barbarian' ? 0.8 : 1) *
    1.1 *
    (((defenderArmy?.deckSize ?? 18) + (result.battle.defenderPowerDelta ?? 0) * 3) / 20);
  const battleRoll = randomValue(state);
  state = battleRoll.state;
  if (
    battleRoll.value <
    attackerStrength / (attackerStrength + defenderStrength)
  ) {
    state = resolveCampaignBattle(state, result.battle, 'attacker');
  }
  return {
    state,
    battle: null,
    movement: {
      ...attackMovement,
      outcome:
        state.ownership[targetProvinceId] === factionId
          ? 'conquest'
          : 'repelled',
    },
  };
}

/** Armia AI wykorzystuje punkty ruchu: po marszu po nizinach idzie dalej. */
export function runCampaignAiArmyTurn(
  initialState: CampaignState,
  factionId: CampaignFactionId,
  armyId: string,
): CampaignAiArmyTurn {
  let result = runCampaignAiArmyStep(initialState, factionId, armyId);
  while (
    !result.battle &&
    result.movement &&
    (result.movement.outcome === 'march' ||
      result.movement.outcome === 'patrol') &&
    !result.state.isOver
  ) {
    const army = result.state.armies[factionId].find(
      (candidate) => candidate.id === armyId,
    );
    if (!army || army.movementPointsLeft <= 0) break;
    const next = runCampaignAiArmyStep(result.state, factionId, armyId);
    if (!next.movement && !next.battle) break;
    result = {
      state: next.state,
      battle: next.battle,
      movement: next.movement ?? result.movement,
    };
  }
  return result;
}

export function createCampaignAiTurn(
  state: CampaignState,
): CampaignAiTurnSession {
  if (state.isOver) throw new RangeError('Campaign is already over');
  const queue = factionOrder
    .filter((factionId) => factionId !== state.playerFactionId)
    .flatMap((factionId) =>
      CAMPAIGN_PROVINCES.some(
        ({ id }) => state.ownership[id] === factionId,
      )
        ? state.armies[factionId].map((army) => ({
            factionId,
            armyId: army.id,
          }))
        : [],
    );
  return { state, queue };
}

export function advanceCampaignAiTurnStep(
  session: CampaignAiTurnSession,
): CampaignAiTurnStep {
  let state = session.state;
  const queue = [...session.queue];
  if (state.isOver) return { type: 'complete', state };

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    if (
      !state.armies[current.factionId].some(
        (army) =>
          army.id === current.armyId && army.movementPointsLeft > 0,
      )
    ) {
      continue;
    }
    const turn = runCampaignAiArmyTurn(
      state,
      current.factionId,
      current.armyId,
    );
    state = turn.state;
    if (turn.movement) {
      return {
        type: 'movement',
        session: { state, queue },
        movement: turn.movement,
        battle: turn.battle,
      };
    }
    if (turn.battle) {
      throw new RangeError('Campaign AI battle has no movement record');
    }
    if (state.isOver) return { type: 'complete', state };
  }

  return {
    type: 'complete',
    state: state.isOver ? state : advanceCampaignTurn(state),
  };
}

export function advanceCampaignAiTurn(
  session: CampaignAiTurnSession,
): CampaignAiTurnAdvance {
  let currentSession = session;
  while (true) {
    const result = advanceCampaignAiTurnStep(currentSession);
    if (result.type === 'complete') {
      return { type: 'complete', state: result.state };
    }
    if (result.battle) {
      return {
        type: 'battle',
        session: result.session,
        battle: result.battle,
      };
    }
    currentSession = result.session;
  }
}
