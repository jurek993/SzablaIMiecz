import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import type { BattleActionResult, BattleRow, BattleState, CardInstance, PlayerId } from './battle';
import { scoreBattleCard } from './scoring';
import type { CardEffectHandler } from './effects-context';

const cardDefinitions = new Map(CARD_DEFINITIONS.map((definition) => [definition.id, definition]));
function getCardDefinition(instance: CardInstance): CardDefinition {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  return definition;
}

export function moraleEffect(rows: readonly BattleRow[]): CardEffectHandler {
  return ({ state, actor, adjustMorale }) => {
    let nextState = state;
    const events: BattleActionResult['events'] = [];
    for (const row of rows) {
      const result = adjustMorale(nextState, actor, row, 1);
      nextState = result.state;
      events.push(...result.events);
    }
    return { state: nextState, events };
  };
}

export const logisticsEffect: CardEffectHandler = ({ state, actor, definition, adjustMorale }) => {
  const side = state.sides[actor];
  const gain = (definition.powderOnPlay ?? 0) + (definition.id === 'hist_pl_wozy_amunicyjne' && state.terrainId === 'plain' ? 1 : 0);
  const powder = Math.min(3, side.powder + gain);
  let nextState: BattleState = { ...state, sides: { ...state.sides, [actor]: { ...side, powder } } };
  const events: BattleActionResult['events'] = gain > 0
    ? [{ type: 'powder-changed', actor, delta: powder - side.powder, powder, overflow: side.powder + gain > 3, reason: 'logistics' }]
    : [];
  if ((definition.fireOnPlay ?? 0) > 0) {
    const updated = nextState.sides[actor];
    const fireTokens = Math.min(3, updated.fireTokens + (definition.fireOnPlay ?? 0));
    const delta = fireTokens - updated.fireTokens;
    if (delta > 0) {
      nextState = { ...nextState, sides: { ...nextState.sides, [actor]: { ...updated, fireTokens } } };
      events.push({ type: 'fire-changed', actor, delta, fireTokens, reason: 'logistics' });
    }
  }
  if (definition.id === 'hist_es_magazyn_antwerpia') {
    const result = adjustMorale(nextState, actor, 'siege', -1);
    nextState = result.state;
    events.push(...result.events);
  }
  return { state: nextState, events };
};

function boostUnit(
  state: BattleState,
  actor: PlayerId,
  row: BattleRow,
  cardUid: string,
  amount: number,
): BattleActionResult {
  const side = state.sides[actor];
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: side.board[row].map((instance) =>
              instance.uid === cardUid
                ? { ...instance, bonus: instance.bonus + amount }
                : instance,
            ),
          },
        },
      },
    },
    events: [
      {
        type: 'card-boosted',
        actor,
        row,
        cardUid,
        delta: amount,
      },
    ],
  };
}

type UnitBoostAbility =
  | 'boost_ally_2'
  | 'boost_ranged_2'
  | 'boost_siege_2';

export function unitBoostEffect(ability: UnitBoostAbility): CardEffectHandler {
  return ({ state, actor, card, row, targetCardUid }) => {
    const preferredRow =
      ability === 'boost_ranged_2'
        ? 'ranged'
        : ability === 'boost_siege_2'
          ? 'siege'
          : undefined;
    const candidateRows: readonly BattleRow[] = preferredRow
      ? [preferredRow]
      : ['close', 'ranged', 'siege'];
    const candidates = candidateRows.flatMap((candidateRow) =>
      state.sides[actor].board[candidateRow]
        .filter(
          (instance) =>
            instance.uid !== card.uid && !getCardDefinition(instance).hero,
        )
        .map((instance) => ({ row: candidateRow, instance })),
    );
    if (candidates.length === 0) {
      return boostUnit(state, actor, row, card.uid, 2);
    }

    if (targetCardUid) {
      const chosen = candidates.find(
        (candidate) => candidate.instance.uid === targetCardUid,
      );
      if (!chosen) {
        throw new RangeError(`Card ${targetCardUid} is not a valid target for ${ability}`);
      }
      return boostUnit(state, actor, chosen.row, chosen.instance.uid, 2);
    }

    const selected = [...candidates].sort(
      (left, right) =>
        scoreBattleCard(state, actor, right.row, right.instance) -
        scoreBattleCard(state, actor, left.row, left.instance),
    )[0];
    if (!selected) {
      throw new RangeError(`Unable to select a target for ${ability}`);
    }
    return boostUnit(state, actor, selected.row, selected.instance.uid, 2);
  };
}

export const agileBoostEffect: CardEffectHandler = ({
  state,
  actor,
  card,
  definition,
  row,
  targetCardUid,
}) => {
  const candidates = state.sides[actor].board[row].filter(
    (instance) => instance.uid !== card.uid && !getCardDefinition(instance).hero,
  );
  if (candidates.length === 0) {
    return {
      state,
      events: [
        {
          type: 'effect-no-target',
          actor,
          cardUid: card.uid,
          definitionId: definition.id,
          reason: 'no-target',
        },
      ],
    };
  }
  if (targetCardUid) {
    const chosen = candidates.find((instance) => instance.uid === targetCardUid);
    if (!chosen) {
      throw new RangeError(`Card ${targetCardUid} is not a valid Agile target`);
    }
    return boostUnit(state, actor, row, chosen.uid, 1);
  }
  const target = candidates[0];
  return target
    ? boostUnit(state, actor, row, target.uid, 1)
    : { state, events: [] };
};

export function heroOrderEffect(focusRow?: BattleRow): CardEffectHandler {
  return ({ state, actor, card }) => {
    const side = state.sides[actor];
    const events: BattleActionResult['events'] = [];
    const board = { ...side.board };
    for (const row of ['close', 'ranged', 'siege'] as const) {
      board[row] = side.board[row].map((instance) => {
        if (instance.uid === card.uid || getCardDefinition(instance).hero) {
          return instance;
        }
        const delta = focusRow === undefined || row === focusRow ? 2 : 1;
        events.push({
          type: 'card-boosted',
          actor,
          row,
          cardUid: instance.uid,
          delta,
        });
        return { ...instance, bonus: instance.bonus + delta };
      });
    }
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [actor]: { ...side, board },
        },
      },
      events,
    };
  };
}

export const chargeEffect: CardEffectHandler = ({
  state,
  actor,
  card,
  definition,
  targetCardUid,
  dealDamage,
}) => {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const closeTargets = state.sides[opponent].board.close.filter(
    (instance) => !getCardDefinition(instance).hero,
  );
  const targets =
    closeTargets.length > 0
      ? closeTargets.map((instance) => ({ row: 'close' as const, instance }))
      : (['close', 'ranged', 'siege'] as const).flatMap((targetRow) =>
          state.sides[opponent].board[targetRow]
            .filter((instance) => !getCardDefinition(instance).hero)
            .map((instance) => ({ row: targetRow, instance })),
        );

  let nextState = state;
  const events: BattleActionResult['events'] = [];
  if (targets.length > 0) {
    let target: { row: BattleRow; instance: CardInstance } | undefined;
    if (targetCardUid) {
      target = targets.find((candidate) => candidate.instance.uid === targetCardUid);
      if (!target) {
        throw new RangeError(`Card ${targetCardUid} is not a valid Charge target`);
      }
    } else {
      target = [...targets].sort(
        (left, right) =>
          scoreBattleCard(state, opponent, right.row, right.instance) -
          scoreBattleCard(state, opponent, left.row, left.instance),
      )[0];
    }
    if (!target) throw new RangeError('Unable to select a Charge target');
    const result = dealDamage(
      nextState,
      opponent,
      target.row,
      target.instance.uid,
      2,
      false,
      { source: 'melee' },
    );
    nextState = result.state;
    events.push(...result.events);
  } else {
    events.push({
      type: 'effect-no-target',
      actor,
      cardUid: card.uid,
      definitionId: definition.id,
      reason: 'no-target',
    });
  }

  const ally = nextState.sides[actor].board.close.find(
    (instance) => instance.uid !== card.uid && !getCardDefinition(instance).hero,
  );
  if (ally) {
    const result = boostUnit(nextState, actor, 'close', ally.uid, 1);
    nextState = result.state;
    events.push(...result.events);
  }
  return { state: nextState, events };
};

export const artilleryEffect: CardEffectHandler = ({
  state,
  actor,
  card,
  definition,
  targetCardUid,
  dealDamage,
}) => {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const candidates = (['close', 'ranged', 'siege'] as const).flatMap((row) =>
    state.sides[opponent].board[row]
      .filter((instance) => {
        const targetDefinition = getCardDefinition(instance);
        return (
          !targetDefinition.hero &&
          !targetDefinition.special &&
          !targetDefinition.traitor
        );
      })
      .map((instance) => ({ row, instance })),
  );

  if (candidates.length === 0) {
    return {
      state,
      events: [
        {
          type: 'effect-no-target',
          actor,
          cardUid: card.uid,
          definitionId: definition.id,
          reason: 'no-target',
        },
      ],
    };
  }

  let target: { row: BattleRow; instance: CardInstance } | undefined;
  if (targetCardUid) {
    target = candidates.find((candidate) => candidate.instance.uid === targetCardUid);
    if (!target) {
      throw new RangeError(`Card ${targetCardUid} is not a valid target for ${definition.id}`);
    }
  } else {
    target = [...candidates].sort(
      (left, right) =>
        scoreBattleCard(state, opponent, right.row, right.instance) -
        scoreBattleCard(state, opponent, left.row, left.instance),
    )[0];
  }

  if (!target) return { state, events: [] };
  return dealDamage(
    state,
    opponent,
    target.row,
    target.instance.uid,
    definition.ability === 'siege_dmg_3' ? 3 : 2,
    definition.row === 'siege',
    { source: 'artillery' },
  );
};

export const volleyEffect: CardEffectHandler = ({
  state,
  actor,
  card,
  definition,
  targetCardUid,
  targetCardUids,
  volleyMode,
  dealDamage,
}) => {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const candidates = (['close', 'ranged', 'siege'] as const).flatMap((row) =>
    state.sides[opponent].board[row]
      .filter((instance) => {
        const targetDefinition = getCardDefinition(instance);
        return (
          !targetDefinition.hero &&
          !targetDefinition.special &&
          !targetDefinition.traitor
        );
      })
      .map((instance) => ({ row, instance })),
  );

  if (candidates.length === 0) {
    return {
      state,
      events: [
        {
          type: 'effect-no-target',
          actor,
          cardUid: card.uid,
          definitionId: definition.id,
          reason: 'no-target',
        },
      ],
    };
  }

  const isSingleFourMode =
    definition.id === 'pl_tatarzy' && volleyMode === 'single';

  if (isSingleFourMode) {
    const requestedUid = targetCardUid ?? targetCardUids?.[0];
    let target: { row: BattleRow; instance: CardInstance } | undefined;
    if (requestedUid) {
      target = candidates.find(
        (candidate) => candidate.instance.uid === requestedUid,
      );
      if (!target) {
        throw new RangeError(`Card ${requestedUid} is not a valid Volley target`);
      }
    } else {
      target = [...candidates].sort(
        (left, right) =>
          scoreBattleCard(state, opponent, right.row, right.instance) -
          scoreBattleCard(state, opponent, left.row, left.instance),
      )[0];
    }
    if (!target) return { state, events: [] };
    return dealDamage(
      state,
      opponent,
      target.row,
      target.instance.uid,
      4,
      definition.row === 'siege',
      { source: 'ranged' },
    );
  }

  let hits: Array<{ row: BattleRow; instance: CardInstance }>;
  if (targetCardUids && targetCardUids.length > 0) {
    if (
      targetCardUids.length > 2 ||
      new Set(targetCardUids).size !== targetCardUids.length
    ) {
      throw new RangeError('Volley targets must be 1 or 2 distinct enemy units');
    }
    hits = targetCardUids.map((uid) => {
      const found = candidates.find((candidate) => candidate.instance.uid === uid);
      if (!found) {
        throw new RangeError(`Card ${uid} is not a valid Volley target`);
      }
      return found;
    });
  } else {
    hits = [...candidates]
      .sort(
        (left, right) =>
          scoreBattleCard(state, opponent, right.row, right.instance) -
          scoreBattleCard(state, opponent, left.row, left.instance),
      )
      .slice(0, 2);
  }

  let nextState = state;
  const events: BattleActionResult['events'] = [];
  for (const hit of hits) {
    if (
      !nextState.sides[opponent].board[hit.row].some(
        (instance) => instance.uid === hit.instance.uid,
      )
    ) {
      continue;
    }
    const result = dealDamage(
      nextState,
      opponent,
      hit.row,
      hit.instance.uid,
      2,
      definition.row === 'siege',
      { source: 'ranged' },
    );
    nextState = result.state;
    events.push(...result.events);
  }
  return { state: nextState, events };
};

