import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import type { BattleActionResult, BattleRow, BattleState, CardInstance, PlayerId } from './battle';
import { nextRandom, shuffleWithSeed } from './rng';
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
  return ({ state, actor, card, row }) => {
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

    const random = nextRandom(state.rngState);
    const nextState = { ...state, rngState: random.nextState };
    const selectedIndex = Math.floor(random.value * candidates.length);
    const selected = candidates[selectedIndex];
    if (!selected) {
      throw new RangeError(`Unable to select a target for ${ability}`);
    }
    return boostUnit(
      nextState,
      actor,
      selected.row,
      selected.instance.uid,
      2,
    );
  };
}

export const agileBoostEffect: CardEffectHandler = ({ state, actor, card, row }) => {
  const target = state.sides[actor].board[row].find(
    (instance) => instance.uid !== card.uid && !getCardDefinition(instance).hero,
  );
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
    const random = nextRandom(state.rngState);
    nextState = { ...state, rngState: random.nextState };
    const target = targets[Math.floor(random.value * targets.length)];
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
  definition,
  dealDamage,
}) => {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const target = (['close', 'ranged', 'siege'] as const)
    .flatMap((row) =>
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
    )
    .sort(
      (left, right) =>
        scoreBattleCard(state, opponent, right.row, right.instance) -
        scoreBattleCard(state, opponent, left.row, left.instance),
    )[0];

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
  definition,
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
  const shuffled = shuffleWithSeed(candidates, state.rngState);
  const hits = shuffled.items.slice(0, 2);
  let nextState =
    hits.length > 0
      ? { ...state, rngState: shuffled.nextState }
      : state;
  const events: BattleActionResult['events'] = [];
  for (const hit of hits) {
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

