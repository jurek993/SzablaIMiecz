import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import {
  applyBattleAction,
  canFortificationIntercept,
  type BattleAction,
  type BattleOrder,
  type BattlePhase,
  type BattleRow,
  type BattleState,
  type CardInstance,
  type PlayerId,
} from './battle';
import { createBattleView } from './battle-view';
import { getMoraleInfo, scoreBattleCard, scoreBattleSide } from './scoring';

const BATTLE_ROWS: readonly BattleRow[] = ['close', 'ranged', 'siege'];
const BATTLE_ORDERS: readonly BattleOrder[] = ['natarcie', 'salwa', 'manewr'];

const ROW_CHOICE_ABILITIES = new Set([
  'horn',
  'hist_tyfus',
  'hist_cabinet_noir',
  'hist_kontrmarsz',
]);

const MULTI_TARGET_ABILITIES = new Set([
  'sp_white_flag',
  'hist_kontrmarsz',
  'volley_2',
  'sp_barb_ambush',
  'traitor_br',
]);

const REQUIRED_SINGLE_TARGET_ABILITIES = new Set([
  'decoy',
  'siege_dmg_2',
  'siege_dmg_3',
  'charge_dmg_2',
  'boost_ally_2',
  'boost_ranged_2',
  'boost_siege_2',
  'agile_boost_1',
  'traitor_pl',
  'traitor_os',
]);

const REQUIRED_EXACT_MULTI_TARGET_ABILITIES = new Set([
  'volley_2',
  'sp_barb_ambush',
  'traitor_br',
]);

const TARGET_ABILITIES = new Set([
  'decoy',
  'hist_conde',
  'hist_deliler',
  'hist_galeon',
  'hist_herreruelos',
  'hist_humbaraci',
  'hist_lisowczycy',
  'hist_potosi',
  'hist_tatarzy_kr',
  'hist_kontrmarsz',
  'sp_white_flag',
  'sp_aztec_gold',
  'siege_dmg_2',
  'siege_dmg_3',
  'charge_dmg_2',
  'volley_2',
  'sp_barb_ambush',
  'boost_ally_2',
  'boost_ranged_2',
  'boost_siege_2',
  'agile_boost_1',
  'traitor_pl',
  'traitor_os',
  'traitor_br',
]);

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

function getCardDefinition(instance: CardInstance): CardDefinition {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  }
  return definition;
}

function getOpponent(actor: PlayerId): PlayerId {
  return actor === 'player' ? 'ai' : 'player';
}

function getTurnPhase(actor: PlayerId): BattlePhase {
  return actor === 'player' ? 'PLAYER_TURN' : 'AI_TURN';
}

export interface TargetCandidateOptions {
  salwa?: boolean;
  row?: BattleRow;
}

export interface MedicGraveEntry {
  uid: string;
  card: CardInstance;
  definition: CardDefinition;
  eligible: boolean;
  disabledReason: string | null;
  targetRow: BattleRow | null;
  revivedStrength: number | null;
}

export interface BattleTargetCandidate {
  uid: string;
  owner: PlayerId;
  row: BattleRow;
  card: CardInstance;
  definition: CardDefinition;
}

export interface RowInsertionPosition {
  position: number;
  row: BattleRow;
  isCurrentPosition: boolean;
  leftNeighbor: CardInstance | null;
  rightNeighbor: CardInstance | null;
  leftNeighborDefinition: CardDefinition | null;
  rightNeighborDefinition: CardDefinition | null;
}

export type ArtilleryBlockReason =
  | 'invalid-source'
  | 'not-active-turn'
  | 'passed'
  | 'no-charges'
  | 'insufficient-powder'
  | 'already-fired'
  | 'no-target';

export interface ArtilleryTargetCandidate extends BattleTargetCandidate {
  shotDamage: number;
}

export interface ArtilleryFortificationTarget {
  uid: string;
  definitionId: string;
  name: string;
  defense: number;
  maxDefense: number;
  shotDamage: number;
}

export interface ArtilleryHiddenOrderTarget {
  uid: string;
  counter: number;
  durability: number;
  maxDurability: number;
  revealedToOpponent: boolean;
  revealedName?: string;
  shotDamage: number;
}

export interface ArtilleryFireStatus {
  canFire: boolean;
  reason: ArtilleryBlockReason | null;
  shotCost: number;
  baseShotDamage: number;
  ownSiegeMoraleDelta: number;
  targets: ArtilleryTargetCandidate[];
  fortificationTarget: ArtilleryFortificationTarget | null;
  hiddenOrderTarget: ArtilleryHiddenOrderTarget | null;
}

export interface HiddenOrderPlayDescription {
  counter: number;
  durability: number;
  lines: string[];
}

export interface FortificationPlayDescription {
  defense: number;
  interceptsSummary: string;
  factionEffect: string;
  powderOverflow: boolean;
  lines: string[];
}

export interface ArtilleryShotPreviewSummary {
  text: string;
  shortText: string;
  intercepted: boolean;
  fortificationFalls: boolean;
  defenseBefore?: number;
  defenseAfter?: number;
  durabilityBefore?: number;
  durabilityAfter?: number;
  hiddenOrderDestroyed?: boolean;
  beforeStrength?: number;
  afterStrength?: number;
  unitKilled?: boolean;
}

export interface BattlePlaySelection {
  row: BattleRow;
  playAsBluff?: boolean;
  targetCardUid?: string;
  targetCardUids?: readonly string[];
  volleyMode?: 'split' | 'single';
  targetPosition?: number;
  targetPositions?: readonly (number | undefined)[];
  salwaTargetUid?: string;
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  spendFireBoost?: boolean;
}

export interface LogisticsExplosionTargetPreview {
  uid: string;
  name: string;
  beforeStrength: number;
  afterStrength: number;
}

export interface LogisticsPlayDescription {
  powderGain: number;
  powderAfter: number;
  powderOverflow: boolean;
  hasPlainBonusRule: boolean;
  plainBonusActive: boolean;
  fireGain: number;
  fireAfter: number;
  siegeMoraleDelta: number;
  explosionDamage: number;
  explosionTargets: LogisticsExplosionTargetPreview[];
  lines: string[];
}

export const BRIBE_HIGH_MORALE_REASON =
  'Dobrze prowadzeni najemnicy nie biorą łapówek';

export type MercenaryBribeBlockReason =
  | 'not-active-turn'
  | 'passed'
  | 'invalid-target'
  | 'high-morale'
  | 'no-hand-card';

export interface MercenaryBribeStatus {
  canBribe: boolean;
  reason: MercenaryBribeBlockReason | null;
  blockMessage: string | null;
  moraleLevel: number;
  moraleName: string;
}

export interface BribePreviewSummary {
  targetName: string;
  discardName: string;
  row: BattleRow;
  moraleName: string;
  moraleLevel: number;
  scoreDeltaPlayer: number;
  scoreDeltaAi: number;
  wolosiPowderNote: string | null;
  lines: string[];
}

export function getMercenaryPlayBlockReason(
  card: CardInstance,
): string | null {
  if (card.fledThisRound) return 'Uciekł w tej rundzie';
  return null;
}

export function getMercenaryBribeStatus(
  state: BattleState,
  actor: PlayerId,
  targetRow: BattleRow,
  targetCardUid: string,
): MercenaryBribeStatus {
  const opponent = getOpponent(actor);
  const side = state.sides[actor];
  const oppSide = state.sides[opponent];
  const moraleInfo = getMoraleInfo(oppSide.morale[targetRow]);
  const targetCard = oppSide.board[targetRow].find(
    (card) => card.uid === targetCardUid,
  );
  const targetDef = targetCard
    ? cardDefinitions.get(targetCard.definitionId)
    : undefined;

  if (!targetCard || !targetDef?.mercenary) {
    return {
      canBribe: false,
      reason: 'invalid-target',
      blockMessage: 'Cel nie jest najemnikiem',
      moraleLevel: moraleInfo.level,
      moraleName: moraleInfo.name,
    };
  }
  if (oppSide.morale[targetRow] >= 1) {
    return {
      canBribe: false,
      reason: 'high-morale',
      blockMessage: BRIBE_HIGH_MORALE_REASON,
      moraleLevel: moraleInfo.level,
      moraleName: moraleInfo.name,
    };
  }
  if (side.passed) {
    return {
      canBribe: false,
      reason: 'passed',
      blockMessage: 'Po własnym pasie przekupienie jest niedostępne',
      moraleLevel: moraleInfo.level,
      moraleName: moraleInfo.name,
    };
  }
  if (state.activePlayer !== actor || state.phase !== getTurnPhase(actor)) {
    return {
      canBribe: false,
      reason: 'not-active-turn',
      blockMessage: 'Nie Twoja tura',
      moraleLevel: moraleInfo.level,
      moraleName: moraleInfo.name,
    };
  }
  if (side.hand.length === 0) {
    return {
      canBribe: false,
      reason: 'no-hand-card',
      blockMessage: 'Brak karty na ręce do odrzucenia',
      moraleLevel: moraleInfo.level,
      moraleName: moraleInfo.name,
    };
  }
  return {
    canBribe: true,
    reason: null,
    blockMessage: null,
    moraleLevel: moraleInfo.level,
    moraleName: moraleInfo.name,
  };
}

export function describeBribePreview(
  state: BattleState,
  actor: PlayerId,
  targetRow: BattleRow,
  targetCardUid: string,
  discardCardUid: string,
): BribePreviewSummary | null {
  const status = getMercenaryBribeStatus(state, actor, targetRow, targetCardUid);
  if (!status.canBribe) return null;
  const opponent = getOpponent(actor);
  const targetCard = state.sides[opponent].board[targetRow].find(
    (card) => card.uid === targetCardUid,
  );
  const discardCard = state.sides[actor].hand.find(
    (card) => card.uid === discardCardUid,
  );
  if (!targetCard || !discardCard) return null;

  const targetDef = getCardDefinition(targetCard);
  const discardDef = getCardDefinition(discardCard);
  const safeView = createBattleView(state, actor);
  const beforePlayer = scoreBattleSide(safeView, 'player');
  const beforeAi = scoreBattleSide(safeView, 'ai');
  const result = applyBattleAction(structuredClone(safeView), {
    type: 'BRIBE_MERCENARY',
    actor,
    target: opponent,
    row: targetRow,
    cardUid: targetCardUid,
    discardCardUid,
  });
  const afterPlayer = scoreBattleSide(result.state, 'player');
  const afterAi = scoreBattleSide(result.state, 'ai');
  const powderEvent = result.events.find(
    (event): event is Extract<typeof event, { type: 'powder-changed' }> =>
      event.type === 'powder-changed' && event.reason === 'mercenary',
  );
  const wolosiPowderNote = powderEvent
    ? powderEvent.overflow
      ? 'Wołosi: właściciel ma pełny Proch (3/3), nadwyżka przepadnie.'
      : `Wołosi: właściciel zyska +1 Proch (${powderEvent.powder}/3).`
    : null;
  const rowLabels: Record<BattleRow, string> = {
    close: 'Walka Wręcz',
    ranged: 'Dystans',
    siege: 'Oblężenie',
  };
  const lines = [
    `Koszt: odrzuć ${discardDef.name} na cmentarz i zużyj turę`,
    `Cel: ${targetDef.name} (${rowLabels[targetRow]} · morale: ${status.moraleName})`,
    `Skutek: ${targetDef.name} ucieka na rękę właściciela i nie wraca w tej rundzie`,
    ...(wolosiPowderNote ? [wolosiPowderNote] : []),
  ];

  return {
    targetName: targetDef.name,
    discardName: discardDef.name,
    row: targetRow,
    moraleName: status.moraleName,
    moraleLevel: status.moraleLevel,
    scoreDeltaPlayer: afterPlayer - beforePlayer,
    scoreDeltaAi: afterAi - beforeAi,
    wolosiPowderNote,
    lines,
  };
}

export function describeMercenaryLoyaltyWarnings(
  state: BattleState,
  action: BattleAction,
): string[] {
  try {
    const viewer: PlayerId = 'actor' in action ? action.actor : 'player';
    const safeView = createBattleView(state, viewer);
    const result = applyBattleAction(structuredClone(safeView), action);
    const warnings: string[] = [];
    for (const event of result.events) {
      if (event.type !== 'mercenary-loyalty-tested') continue;
      const def = cardDefinitions.get(event.definitionId);
      const name = def?.name ?? event.definitionId;
      if (event.outcome === 'fled') {
        warnings.push(`${name} w Panice ucieknie`);
      } else if (event.outcome === 'wavered') {
        warnings.push(`${name} zawaha się, -2 siły`);
      }
    }
    return warnings;
  } catch {
    return [];
  }
}

export function getFortificationPlayBlockReason(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): string | null {
  if (!definition.fortification) return null;
  const side = state.sides[actor];
  if (side.fortification) return 'Umocnienie już stoi';
  if (side.fortificationDestroyed) return 'Umocnienie zniszczone w tej bitwie';
  return null;
}

export function getHiddenOrderPlayBlockReason(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
  playAsBluff = false,
): string | null {
  if (!definition.hiddenOrder && !playAsBluff) return null;
  if (state.sides[actor].hiddenOrder) return 'Zakryty rozkaz już czeka';
  return null;
}

export function canPlayCardAsBluff(
  state: BattleState,
  actor: PlayerId,
  card: CardInstance,
): boolean {
  const side = state.sides[actor];
  if (
    state.pendingHiddenOrderActivation !== null ||
    state.pendingFortificationRetaliation !== null ||
    state.activePlayer !== actor ||
    state.phase !== getTurnPhase(actor) ||
    side.passed ||
    side.hiddenOrder !== null ||
    getMercenaryPlayBlockReason(card) !== null
  ) {
    return false;
  }
  return side.hand.some((instance) => instance.uid === card.uid);
}

export function doesReconNeedRowChoice(
  state: BattleState,
  actor: PlayerId,
): boolean {
  const opponent = getOpponent(actor);
  return state.sides[opponent].hiddenOrder === null;
}

export function getPlayableRows(
  definition: CardDefinition,
  state?: BattleState,
  actor?: PlayerId,
): BattleRow[] {
  if (definition.ability === 'hidden_order_counter') {
    if (state && actor && !doesReconNeedRowChoice(state, actor)) {
      return ['close'];
    }
    return ['close', 'ranged', 'siege'];
  }
  if (definition.row === 'agile') return ['close', 'ranged'];
  if (ROW_CHOICE_ABILITIES.has(definition.ability)) {
    return ['close', 'ranged', 'siege'];
  }
  if (
    definition.row === 'close' ||
    definition.row === 'ranged' ||
    definition.row === 'siege'
  ) {
    return [definition.row];
  }
  return ['close'];
}

export function hasVolleyModeChoice(definition: CardDefinition): boolean {
  return definition.id === 'pl_tatarzy';
}

export function isMultiTargetCard(
  definition: CardDefinition,
  volleyMode?: 'split' | 'single',
): boolean {
  if (definition.id === 'pl_tatarzy' && volleyMode === 'single') {
    return false;
  }
  return MULTI_TARGET_ABILITIES.has(definition.ability);
}

export function doesPlayTriggerSalwa(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
  row: BattleRow,
): boolean {
  const side = state.sides[actor];
  return (
    !definition.special &&
    !definition.traitor &&
    definition.ability !== 'spy' &&
    side.activeOrder === 'salwa' &&
    !side.orderTriggered &&
    (row === 'ranged' || row === 'siege')
  );
}

export function canSpendFireBoost(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
  row: BattleRow,
  isReserve = false,
): boolean {
  return (
    row === 'close' &&
    !isReserve &&
    definition.row !== 'special' &&
    !definition.hero &&
    !definition.special &&
    !definition.traitor &&
    definition.ability !== 'spy' &&
    definition.ability !== 'hist_conde' &&
    state.sides[actor].fireTokens > 0
  );
}

export function canPlayToReserve(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): boolean {
  return Boolean(definition.canReserve && !state.sides[actor].reserve);
}

export function getAvailableOrders(
  state: BattleState,
  actor: PlayerId,
): BattleOrder[] {
  const side = state.sides[actor];
  if (
    state.pendingHiddenOrderActivation !== null ||
    state.pendingFortificationRetaliation !== null ||
    state.activePlayer !== actor ||
    state.phase !== getTurnPhase(actor) ||
    side.passed ||
    side.activeOrder !== null ||
    Object.values(side.board).some((row) => row.length > 0)
  ) {
    return [];
  }
  return BATTLE_ORDERS.filter((order) => !side.ordersUsed[order]);
}

export function getHandExchangeCandidates(
  state: BattleState,
  actor: PlayerId,
  playedCardUid: string,
): CardInstance[] {
  const side = state.sides[actor];
  if (side.deck.length === 0) return [];
  return side.hand.filter((instance) => instance.uid !== playedCardUid);
}

export function getHandDiscardCandidates(
  state: BattleState,
  actor: PlayerId,
  playedCardUid: string,
): CardInstance[] {
  return state.sides[actor].hand.filter(
    (instance) => instance.uid !== playedCardUid,
  );
}

export function getGraveTargetCandidates(
  state: BattleState,
  actor: PlayerId,
  definition?: CardDefinition,
): BattleTargetCandidate[] {
  if (definition?.ability !== 'hist_chirurg' && definition?.ability !== 'medic') {
    return [];
  }
  const isMedic = definition.ability === 'medic';
  return state.sides[actor].grave.flatMap((card) => {
    const targetDefinition = getCardDefinition(card);
    if (
      targetDefinition.hero ||
      targetDefinition.special ||
      targetDefinition.traitor ||
      (isMedic && targetDefinition.ability === 'spy') ||
      (!isMedic && targetDefinition.str > 6)
    ) {
      return [];
    }
    const row: BattleRow =
      targetDefinition.row === 'ranged' || targetDefinition.row === 'siege'
        ? targetDefinition.row
        : 'close';
    return [
      {
        uid: card.uid,
        owner: actor,
        row,
        card,
        definition: targetDefinition,
      },
    ];
  });
}

export function getMedicGraveEntries(
  state: BattleState,
  actor: PlayerId,
  medicCardUid: string,
): MedicGraveEntry[] {
  const safeView = createBattleView(state, actor);
  return state.sides[actor].grave.map((card) => {
    const definition = getCardDefinition(card);
    let disabledReason: string | null = null;
    if (definition.hero) {
      disabledReason = 'Bohatera nie można wskrzesić';
    } else if (definition.special) {
      disabledReason = 'Karty specjalnej nie można wskrzesić';
    } else if (definition.traitor) {
      disabledReason = 'Zdrajcy nie można wskrzesić';
    } else if (definition.ability === 'spy') {
      disabledReason = 'Szpiega nie można wskrzesić';
    }

    const targetRow: BattleRow | null =
      definition.row === 'ranged'
        ? 'ranged'
        : definition.row === 'siege'
          ? 'siege'
          : definition.row === 'close' || definition.row === 'agile'
            ? 'close'
            : null;

    let revivedStrength: number | null = null;
    if (!disabledReason && targetRow) {
      try {
        const result = applyBattleAction(structuredClone(safeView), {
          type: 'PLAY_CARD',
          actor,
          cardUid: medicCardUid,
          row: 'ranged',
          targetCardUid: card.uid,
        });
        const revived = result.state.sides[actor].board[targetRow].find(
          (instance) => instance.uid === card.uid,
        );
        revivedStrength = revived
          ? scoreBattleCard(result.state, actor, targetRow, revived)
          : definition.str;
      } catch {
        revivedStrength = definition.str;
      }
    }

    return {
      uid: card.uid,
      card,
      definition,
      eligible: disabledReason === null && targetRow !== null,
      disabledReason,
      targetRow,
      revivedStrength,
    };
  });
}

export function getCardTargetCandidates(
  state: BattleState,
  actor: PlayerId,
  definition?: CardDefinition,
  options: TargetCandidateOptions = {},
): BattleTargetCandidate[] {
  const salwa = options.salwa === true;
  const ability = definition?.ability ?? '';
  if (!salwa && (!definition || !TARGET_ABILITIES.has(ability))) {
    return [];
  }

  const ownSide = state.sides[actor];
  const opponent = getOpponent(actor);
  const opposingSide = state.sides[opponent];

  if (!salwa && ability === 'hist_conde' && ownSide.fireTokens <= 0) {
    return [];
  }
  if (!salwa && ability === 'hist_deliler' && opposingSide.morale.close > 0) {
    return [];
  }

  if (!salwa && ability === 'charge_dmg_2') {
    const closeEnemy = opposingSide.board.close.flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.hero) return [];
      return [{ uid: card.uid, owner: opponent, row: 'close' as const, card, definition: targetDefinition }];
    });
    if (closeEnemy.length > 0) return closeEnemy;
    return BATTLE_ROWS.flatMap((row) =>
      opposingSide.board[row].flatMap((card) => {
        const targetDefinition = getCardDefinition(card);
        if (targetDefinition.hero) return [];
        return [{ uid: card.uid, owner: opponent, row, card, definition: targetDefinition }];
      }),
    );
  }

  if (!salwa && ability === 'traitor_pl') {
    const collect = (rows: readonly BattleRow[]) =>
      rows.flatMap((row) =>
        opposingSide.board[row].flatMap((card) => {
          const targetDefinition = getCardDefinition(card);
          if (
            targetDefinition.hero ||
            targetDefinition.immovable ||
            scoreBattleCard(state, opponent, row, card) > 6
          ) {
            return [];
          }
          return [{ uid: card.uid, owner: opponent, row, card, definition: targetDefinition }];
        }),
      );
    const closeCandidates = collect(['close']);
    return closeCandidates.length > 0 ? closeCandidates : collect(BATTLE_ROWS);
  }

  if (!salwa && ability === 'traitor_os') {
    const siegeTargets = opposingSide.board.siege.flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (
        targetDefinition.hero ||
        scoreBattleCard(state, opponent, 'siege', card) > 9
      ) {
        return [];
      }
      return [{ uid: card.uid, owner: opponent, row: 'siege' as const, card, definition: targetDefinition }];
    });
    if (siegeTargets.length > 0) return siegeTargets;
    return BATTLE_ROWS.flatMap((row) =>
      opposingSide.board[row].flatMap((card) => {
        const targetDefinition = getCardDefinition(card);
        if (targetDefinition.hero) return [];
        return [{ uid: card.uid, owner: opponent, row, card, definition: targetDefinition }];
      }),
    );
  }

  if (!salwa && ability === 'traitor_br') {
    let bestRow: BattleRow | null = null;
    let bestStrength = -1;
    for (const row of BATTLE_ROWS) {
      const cards = opposingSide.board[row].filter(
        (instance) => !getCardDefinition(instance).hero,
      );
      if (cards.length === 0) continue;
      const strength = cards.reduce(
        (total, card) => total + scoreBattleCard(state, opponent, row, card),
        0,
      );
      if (strength > bestStrength) {
        bestStrength = strength;
        bestRow = row;
      }
    }
    if (!bestRow) return [];
    return opposingSide.board[bestRow].flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.hero) return [];
      return [{ uid: card.uid, owner: opponent, row: bestRow!, card, definition: targetDefinition }];
    });
  }

  const targetRows: readonly BattleRow[] = salwa
    ? BATTLE_ROWS
    : ability === 'hist_herreruelos' || ability === 'boost_ranged_2'
      ? ['ranged']
      : ability === 'boost_siege_2'
        ? ['siege']
        : ability === 'agile_boost_1'
          ? [options.row ?? 'close']
          : ability === 'decoy' ||
              ability === 'sp_white_flag' ||
              ability === 'hist_kontrmarsz' ||
              ability === 'boost_ally_2'
            ? BATTLE_ROWS
            : ability === 'hist_conde' || ability === 'hist_deliler'
              ? ['close']
              : ability === 'hist_lisowczycy' ||
                  ability === 'hist_tatarzy_kr' ||
                  ability === 'hist_potosi' ||
                  ability === 'sp_aztec_gold'
                ? ['ranged']
                : BATTLE_ROWS;

  const owner: PlayerId =
    !salwa &&
    (ability === 'hist_herreruelos' ||
      ability === 'decoy' ||
      ability === 'sp_white_flag' ||
      ability === 'hist_kontrmarsz' ||
      ability === 'boost_ally_2' ||
      ability === 'boost_ranged_2' ||
      ability === 'boost_siege_2' ||
      ability === 'agile_boost_1')
      ? actor
      : opponent;

  const ownerSide = state.sides[owner];

  return targetRows.flatMap((row) =>
    ownerSide.board[row].flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.hero) return [];
      if (
        (salwa ||
          ability === 'siege_dmg_2' ||
          ability === 'siege_dmg_3' ||
          ability === 'volley_2') &&
        (targetDefinition.special || targetDefinition.traitor)
      ) {
        return [];
      }
      if (
        !salwa &&
        (ability === 'hist_herreruelos' ||
          ability === 'decoy' ||
          ability === 'sp_white_flag' ||
          ability === 'hist_kontrmarsz') &&
        targetDefinition.immovable
      ) {
        return [];
      }
      if (
        !salwa &&
        (ability === 'hist_potosi' || ability === 'sp_aztec_gold') &&
        (row !== 'ranged' ||
          targetDefinition.immovable ||
          scoreBattleCard(state, opponent, row, card) > 6)
      ) {
        return [];
      }

      return [
        {
          uid: card.uid,
          owner,
          row,
          card,
          definition: targetDefinition,
        },
      ];
    }),
  );
}

function buildInsertionPositions(
  row: BattleRow,
  remainingCards: readonly CardInstance[],
  originalIndex: number,
): RowInsertionPosition[] {
  return Array.from({ length: remainingCards.length + 1 }, (_, position) => {
    const leftNeighbor =
      position > 0 ? (remainingCards[position - 1] ?? null) : null;
    const rightNeighbor =
      position < remainingCards.length
        ? (remainingCards[position] ?? null)
        : null;
    return {
      position,
      row,
      isCurrentPosition: position === originalIndex,
      leftNeighbor,
      rightNeighbor,
      leftNeighborDefinition: leftNeighbor
        ? getCardDefinition(leftNeighbor)
        : null,
      rightNeighborDefinition: rightNeighbor
        ? getCardDefinition(rightNeighbor)
        : null,
    };
  });
}

export function getCountermarchPositions(
  state: BattleState,
  actor: PlayerId,
  targetCardUids: readonly string[],
  targetPositions: readonly (number | undefined)[] = [],
): RowInsertionPosition[] {
  if (
    targetCardUids.length === 0 ||
    targetCardUids.length > 2 ||
    new Set(targetCardUids).size !== targetCardUids.length
  ) {
    return [];
  }

  const boards: Record<BattleRow, CardInstance[]> = {
    close: [...state.sides[actor].board.close],
    ranged: [...state.sides[actor].board.ranged],
    siege: [...state.sides[actor].board.siege],
  };

  for (const [index, targetUid] of targetCardUids.entries()) {
    const targetRow = BATTLE_ROWS.find((row) =>
      boards[row].some((instance) => instance.uid === targetUid),
    );
    if (!targetRow) return [];
    const rowCards = boards[targetRow];
    const targetIndex = rowCards.findIndex(
      (instance) => instance.uid === targetUid,
    );
    const [target] = rowCards.splice(targetIndex, 1);
    if (!target) return [];
    const targetDefinition = getCardDefinition(target);
    if (targetDefinition.hero || targetDefinition.immovable) return [];

    const chosenPosition = targetPositions[index];
    if (chosenPosition === undefined) {
      return buildInsertionPositions(targetRow, rowCards, targetIndex);
    }
    if (
      !Number.isInteger(chosenPosition) ||
      chosenPosition < 0 ||
      chosenPosition > rowCards.length
    ) {
      return [];
    }
    rowCards.splice(chosenPosition, 0, target);
  }

  return [];
}

export function getHerreruelosPositions(
  state: BattleState,
  actor: PlayerId,
  targetCardUid: string | undefined,
): RowInsertionPosition[] {
  if (!targetCardUid || targetCardUid === 'RESERVE') return [];
  const rowCards = [...state.sides[actor].board.ranged];
  const targetIndex = rowCards.findIndex(
    (instance) => instance.uid === targetCardUid,
  );
  if (targetIndex < 0) return [];
  const [target] = rowCards.splice(targetIndex, 1);
  if (!target) return [];
  const targetDefinition = getCardDefinition(target);
  if (targetDefinition.hero || targetDefinition.immovable) return [];

  return buildInsertionPositions('ranged', rowCards, targetIndex);
}

export function getArtilleryFireStatus(
  state: BattleState,
  actor: PlayerId,
  sourceCardUid: string,
): ArtilleryFireStatus {
  const side = state.sides[actor];
  const opponent = getOpponent(actor);
  const source = side.board.siege.find((card) => card.uid === sourceCardUid);
  const sourceDefinition = source
    ? cardDefinitions.get(source.definitionId)
    : undefined;

  if (
    !source ||
    !sourceDefinition?.artillery ||
    sourceDefinition.shotCost === undefined ||
    sourceDefinition.shotDamage === undefined
  ) {
    return {
      canFire: false,
      reason: 'invalid-source',
      shotCost: sourceDefinition?.shotCost ?? 1,
      baseShotDamage: 0,
      ownSiegeMoraleDelta: 0,
      targets: [],
      fortificationTarget: null,
      hiddenOrderTarget: null,
    };
  }

  const closeSupport =
    sourceDefinition.id === 'hist_pl_dziala_koronne' &&
    side.board.close.length > 0;
  const baseShotDamage = sourceDefinition.shotDamage + (closeSupport ? 1 : 0);
  const ownSiegeMoraleDelta =
    sourceDefinition.id === 'hist_os_wielka_bombarda' ? -1 : 0;

  const enemyFort = state.sides[opponent].fortification;
  const enemyFortDef = enemyFort
    ? cardDefinitions.get(enemyFort.definitionId)
    : undefined;
  const fortificationTarget: ArtilleryFortificationTarget | null =
    enemyFort && enemyFortDef
      ? {
          uid: enemyFort.uid,
          definitionId: enemyFort.definitionId,
          name: enemyFortDef.name,
          defense: enemyFort.defense,
          maxDefense: enemyFort.maxDefense,
          shotDamage: baseShotDamage,
        }
      : null;

  const enemyOrder = state.sides[opponent].hiddenOrder;
  const revealedDef =
    enemyOrder && enemyOrder.revealedToOpponent
      ? cardDefinitions.get(enemyOrder.definitionId)
      : undefined;
  const hiddenOrderTarget: ArtilleryHiddenOrderTarget | null = enemyOrder
    ? {
        uid: enemyOrder.uid,
        counter: enemyOrder.counter,
        durability: enemyOrder.durability,
        maxDurability: enemyOrder.maxDurability,
        revealedToOpponent: enemyOrder.revealedToOpponent,
        ...(revealedDef ? { revealedName: revealedDef.name } : {}),
        shotDamage: baseShotDamage,
      }
    : null;

  const targets: ArtilleryTargetCandidate[] = BATTLE_ROWS.flatMap((row) =>
    state.sides[opponent].board[row].flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.special || targetDefinition.traitor) return [];
      const intercepted =
        enemyFort !== null &&
        canFortificationIntercept(enemyFort.definitionId, 'artillery', row);
      return [
        {
          uid: card.uid,
          owner: opponent,
          row,
          card,
          definition: targetDefinition,
          shotDamage:
            targetDefinition.hero && !intercepted
              ? Math.max(0, baseShotDamage - 1)
              : baseShotDamage,
        },
      ];
    }),
  );

  let reason: ArtilleryBlockReason | null = null;
  if (
    state.pendingHiddenOrderActivation !== null ||
    state.pendingFortificationRetaliation !== null ||
    state.activePlayer !== actor ||
    state.phase !== getTurnPhase(actor)
  ) {
    reason = 'not-active-turn';
  } else if (side.passed) {
    reason = 'passed';
  } else if ((source.charges ?? 0) <= 0) {
    reason = 'no-charges';
  } else if (side.powder < sourceDefinition.shotCost) {
    reason = 'insufficient-powder';
  } else if (side.artilleryShotUsedRound) {
    reason = 'already-fired';
  } else if (
    targets.length === 0 &&
    !fortificationTarget &&
    !hiddenOrderTarget
  ) {
    reason = 'no-target';
  }

  return {
    canFire: reason === null,
    reason,
    shotCost: sourceDefinition.shotCost,
    baseShotDamage,
    ownSiegeMoraleDelta,
    targets,
    fortificationTarget,
    hiddenOrderTarget,
  };
}

export function isPlaySelectionComplete(
  state: BattleState,
  actor: PlayerId,
  cardUid: string,
  selection: BattlePlaySelection,
): boolean {
  if (
    state.pendingHiddenOrderActivation !== null ||
    state.pendingFortificationRetaliation !== null
  ) {
    return false;
  }
  const side = state.sides[actor];
  const card = side.hand.find((instance) => instance.uid === cardUid);
  if (!card) return false;
  const definition = cardDefinitions.get(card.definitionId);
  if (!definition) return false;
  if (getMercenaryPlayBlockReason(card) !== null) {
    return false;
  }
  if (selection.playAsBluff || definition.hiddenOrder) {
    return (
      getHiddenOrderPlayBlockReason(
        state,
        actor,
        definition,
        selection.playAsBluff === true,
      ) === null
    );
  }
  if (getFortificationPlayBlockReason(state, actor, definition) !== null) {
    return false;
  }

  const isReserve = selection.targetCardUid === 'RESERVE';
  if (isReserve) {
    if (
      !canPlayToReserve(state, actor, definition) ||
      (selection.row !== 'close' && selection.row !== 'ranged')
    ) {
      return false;
    }
  } else if (!getPlayableRows(definition).includes(selection.row)) {
    return false;
  }

  if (
    selection.spendFireBoost &&
    !canSpendFireBoost(state, actor, definition, selection.row, isReserve)
  ) {
    return false;
  }

  const ability = definition.ability;

  if (
    ability === 'hist_markietanka' &&
    selection.marketChoice !== 'powder' &&
    selection.marketChoice !== 'scout'
  ) {
    return false;
  }

  const exchangeCandidates = getHandExchangeCandidates(state, actor, cardUid);
  const discardCandidates = getHandDiscardCandidates(state, actor, cardUid);
  const graveCandidates = getGraveTargetCandidates(state, actor, definition);

  if (
    ability === 'hist_pasek' &&
    discardCandidates.length > 0 &&
    (!selection.discardCardUid ||
      !discardCandidates.some(
        (candidate) => candidate.uid === selection.discardCardUid,
      ))
  ) {
    return false;
  }

  if (
    ability === 'hist_tatarzy_kr' &&
    selection.discardCardUid !== undefined &&
    !discardCandidates.some(
      (candidate) => candidate.uid === selection.discardCardUid,
    )
  ) {
    return false;
  }

  if (
    (ability === 'hist_chirurg' || ability === 'medic') &&
    graveCandidates.length > 0 &&
    (!selection.targetCardUid ||
      !graveCandidates.some(
        (candidate) => candidate.uid === selection.targetCardUid,
      ))
  ) {
    return false;
  }

  if (ability === 'hist_galeon') {
    if (state.terrainId === 'port') {
      if (
        selection.portChoice !== 'powder' &&
        selection.portChoice !== 'exchange' &&
        selection.portChoice !== 'skip'
      ) {
        return false;
      }
      if (
        selection.portChoice === 'exchange' &&
        exchangeCandidates.length > 0 &&
        (!selection.discardCardUid ||
          !exchangeCandidates.some(
            (candidate) => candidate.uid === selection.discardCardUid,
          ))
      ) {
        return false;
      }
    } else if (selection.portChoice !== undefined) {
      return false;
    }
  }

  if (
    ability === 'hist_cabinet_noir' &&
    exchangeCandidates.length > 0 &&
    (!selection.swapHandCardUid ||
      !exchangeCandidates.some(
        (candidate) => candidate.uid === selection.swapHandCardUid,
      ))
  ) {
    return false;
  }

  const effectTargets = getCardTargetCandidates(state, actor, definition, {
    row: selection.row,
  });
  const multiTarget = isMultiTargetCard(definition, selection.volleyMode);

  if (
    (REQUIRED_SINGLE_TARGET_ABILITIES.has(ability) ||
      (definition.id === 'pl_tatarzy' && selection.volleyMode === 'single')) &&
    effectTargets.length > 0 &&
    !selection.targetCardUid
  ) {
    return false;
  }

  if (
    !multiTarget &&
    TARGET_ABILITIES.has(ability) &&
    selection.targetCardUid !== undefined &&
    selection.targetCardUid !== 'RESERVE' &&
    !effectTargets.some((candidate) => candidate.uid === selection.targetCardUid)
  ) {
    return false;
  }

  if (multiTarget && REQUIRED_EXACT_MULTI_TARGET_ABILITIES.has(ability)) {
    const selectedUids = selection.targetCardUids ?? [];
    const requiredCount = Math.min(2, effectTargets.length);
    if (
      selectedUids.length !== requiredCount ||
      new Set(selectedUids).size !== selectedUids.length ||
      !selectedUids.every((uid) =>
        effectTargets.some((candidate) => candidate.uid === uid),
      )
    ) {
      return false;
    }
  }

  if (ability === 'hist_herreruelos') {
    if (
      selection.targetCardUid !== undefined &&
      selection.targetCardUid !== 'RESERVE'
    ) {
      const positions = getHerreruelosPositions(
        state,
        actor,
        selection.targetCardUid,
      );
      if (
        positions.length === 0 ||
        selection.targetPosition === undefined ||
        !positions.some(
          (candidate) => candidate.position === selection.targetPosition,
        )
      ) {
        return false;
      }
    }
  }

  if (ability === 'sp_white_flag') {
    const selectedUids = selection.targetCardUids ?? [];
    if (effectTargets.length > 0 && selectedUids.length === 0) {
      return false;
    }
    if (
      selectedUids.length > 2 ||
      new Set(selectedUids).size !== selectedUids.length ||
      !selectedUids.every((uid) =>
        effectTargets.some((candidate) => candidate.uid === uid),
      )
    ) {
      return false;
    }
  }

  if (ability === 'hist_kontrmarsz') {
    const selectedUids = selection.targetCardUids ?? [];
    if (
      selectedUids.length > 2 ||
      new Set(selectedUids).size !== selectedUids.length
    ) {
      return false;
    }
    for (let index = 0; index < selectedUids.length; index += 1) {
      const chosenPosition = selection.targetPositions?.[index];
      if (chosenPosition === undefined) return false;
      const validPositions = getCountermarchPositions(
        state,
        actor,
        selectedUids.slice(0, index + 1),
        (selection.targetPositions ?? []).slice(0, index),
      );
      if (
        !validPositions.some(
          (candidate) => candidate.position === chosenPosition,
        )
      ) {
        return false;
      }
    }
  }

  if (doesPlayTriggerSalwa(state, actor, definition, selection.row)) {
    const salwaTargets = getCardTargetCandidates(state, actor, definition, {
      salwa: true,
    });
    if (salwaTargets.length > 1 && selection.salwaTargetUid === undefined) {
      return false;
    }
    if (
      selection.salwaTargetUid !== undefined &&
      !salwaTargets.some(
        (candidate) => candidate.uid === selection.salwaTargetUid,
      )
    ) {
      return false;
    }
  }

  return true;
}

export function describeLogisticsPlay(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): LogisticsPlayDescription | null {
  if (!definition.logistics) return null;

  const side = state.sides[actor];
  const hasPlainBonusRule = definition.id === 'hist_pl_wozy_amunicyjne';
  const plainBonusActive = hasPlainBonusRule && state.terrainId === 'plain';
  const powderGain =
    (definition.powderOnPlay ?? 0) + (plainBonusActive ? 1 : 0);
  const powderAfter = Math.min(3, side.powder + powderGain);
  const powderOverflow = side.powder + powderGain > 3;
  const fireGain = definition.fireOnPlay ?? 0;
  const fireAfter = Math.min(3, side.fireTokens + fireGain);
  const siegeMoraleDelta =
    definition.id === 'hist_es_magazyn_antwerpia' ? -1 : 0;
  const explosionDamage = definition.explosionDamage ?? 0;

  const safeView = createBattleView(state, actor);
  const normalizedBase: BattleState = {
    ...structuredClone(safeView),
    phase: getTurnPhase(actor),
    activePlayer: actor,
    sides: {
      ...structuredClone(safeView.sides),
      [actor]: {
        ...structuredClone(safeView.sides[actor]),
        passed: false,
      },
    },
  };

  const explosionTargets: LogisticsExplosionTargetPreview[] =
    side.board.siege.map((target) => {
      const targetDefinition = getCardDefinition(target);
      const beforeStrength = scoreBattleCard(state, actor, 'siege', target);
      const damageResult = applyBattleAction(structuredClone(normalizedBase), {
        type: 'DEAL_DAMAGE',
        actor,
        target: actor,
        row: 'siege',
        cardUid: target.uid,
        amount: explosionDamage,
        fromExplosion: true,
      });
      const surviving = damageResult.state.sides[actor].board.siege.find(
        (candidate) => candidate.uid === target.uid,
      );
      const afterStrength = surviving
        ? scoreBattleCard(damageResult.state, actor, 'siege', surviving)
        : 0;
      return {
        uid: target.uid,
        name: targetDefinition.name,
        beforeStrength,
        afterStrength,
      };
    });

  const lines: string[] = [
    `+${powderGain} Proch, będziesz mieć ${powderAfter}/3`,
    ...(powderOverflow ? ['Uwaga: nadwyżka Prochu przepadnie'] : []),
  ];
  if (hasPlainBonusRule) {
    lines.push(
      plainBonusActive ? 'Równina: +2 Prochu' : 'Na Równinie +2 Prochu',
    );
  }
  if (siegeMoraleDelta < 0) {
    lines.push(`Morale Oblężenia ${siegeMoraleDelta}`);
  }
  if (fireGain > 0) {
    lines.push(`+${fireGain} Ogień, będziesz mieć ${fireAfter}/3`);
  }
  const affected = explosionTargets.map(
    (target) =>
      `${target.name} ${target.beforeStrength} → ${target.afterStrength}`,
  );
  lines.push(
    `Wybuch po zniszczeniu obrażeniami: ${explosionDamage} obrażeń Twoim jednostkom w tym rzędzie${
      affected.length > 0 ? ` (${affected.join(', ')})` : ''
    }`,
  );

  return {
    powderGain,
    powderAfter,
    powderOverflow,
    hasPlainBonusRule,
    plainBonusActive,
    fireGain,
    fireAfter,
    siegeMoraleDelta,
    explosionDamage,
    explosionTargets,
    lines,
  };
}

export function describeFortificationPlay(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): FortificationPlayDescription | null {
  if (!definition.fortification) return null;
  const side = state.sides[actor];
  const defense = definition.defense ?? 4;
  const interceptsMelee = definition.id === 'hist_es_tercio_szyk';
  const interceptsSummary = interceptsMelee
    ? 'Przechwytuje ostrzał, artylerię, wybuchy, efekty dystansowe i efekty wręcz w Walkę Wręcz; nie przechwytuje pogody, Pożogi, przejęcia, morale ani utraty Prochu.'
    : 'Przechwytuje ostrzał, artylerię, wybuchy i efekty dystansowe; nie przechwytuje pogody, Pożogi, przejęcia, morale, utraty Prochu ani efektów wręcz.';
  let factionEffect = '';
  let powderOverflow = false;
  switch (definition.id) {
    case 'hist_pl_jasna_gora':
      factionEffect = 'Po zniszczeniu: morale Walki Wręcz właściciela +1.';
      break;
    case 'hist_fr_linie_vaubana':
      factionEffect = 'Od następnej rundy na starcie każdej rundy odzyskuje 1 Obrony (maks. 4).';
      break;
    case 'hist_es_tercio_szyk':
      factionEffect = 'Jako jedyne Umocnienie przechwytuje także obrażenia z efektów wręcz w Walkę Wręcz.';
      break;
    case 'hist_os_tabor_janczarski':
      factionEffect = 'Po zniszczeniu zadaje 2 obrażenia najsilniejszej wrogiej jednostce Walki Wręcz.';
      break;
    case 'hist_nt_tabor_wojenny': {
      const powderAfter = Math.min(3, side.powder + 1);
      powderOverflow = side.powder >= 3;
      factionEffect = powderOverflow
        ? 'Przy zagraniu +1 Proch (maks. 3). Uwaga: Proch pełny (3/3), nadwyżka przepada.'
        : `Przy zagraniu +1 Proch (będziesz mieć ${powderAfter}/3).`;
      break;
    }
  }
  const lines = [
    `Obrona: ${defense}/${defense} (trwa całą bitwę)`,
    interceptsSummary,
    ...(factionEffect ? [factionEffect] : []),
  ];
  return {
    defense,
    interceptsSummary,
    factionEffect,
    powderOverflow,
    lines,
  };
}

export function describeHiddenOrderPlay(
  state: BattleState,
  definition: CardDefinition,
): HiddenOrderPlayDescription | null {
  if (!definition.hiddenOrder) return null;
  let effectLine = definition.desc ?? definition.name;
  if (definition.id === 'hist_pl_zasadzka_las') {
    effectLine =
      state.terrainId === 'forest'
        ? 'Efekt (Las aktywny): 7 obrażeń wybranej wrogiej jednostce (bohaterowi maks. 5). Brak celu: przepada.'
        : 'Efekt: 5 obrażeń wybranej wrogiej jednostce (bohaterowi maks. 4; w Lesie 7 / maks. 5). Brak celu: przepada.';
  } else if (definition.id === 'hist_fr_pajeczyna_richelieu') {
    effectLine =
      'Efekt: morale wybranego wrogiego rzędu -2, dobierasz 1 kartę.';
  } else if (definition.id === 'hist_es_emboscada') {
    effectLine =
      'Efekt: 4 obrażenia wybranej wrogiej jednostce Dystansu/Oblężenia i morale jej rzędu -1 (brak takich: dowolna wroga jednostka).';
  } else if (definition.id === 'hist_os_rajd_akinci') {
    effectLine =
      'Efekt: kradnie do 2 Prochu (maks. 3) i zadaje 3 obr. wrogiej jednostce Oblężenia/Dystansu (bez celu: sama kradzież; wróg bez Prochu: 5 obr. dowolnej jednostce).';
  } else if (definition.id === 'hist_nt_falszywy_odwrot') {
    effectLine =
      'Efekt: wybrany własny rząd zyskuje +4 do wyniku do końca rundy i morale +1.';
  }

  return {
    counter: 2,
    durability: 3,
    lines: [
      effectLine,
      'Licznik: 2 (maleje o 1 na początku każdej kolejnej tury, przechodzi przez koniec rundy; cele wybierane przy aktywacji).',
      'Wytrzymałość: 3/3 — niszczy tylko celowany strzał artylerii w slot rozkazu lub Zwiad i podsłuch (Umocnienie przechwytuje strzał).',
    ],
  };
}

export function describeBluffPlay(
  definition: CardDefinition,
): HiddenOrderPlayDescription {
  return {
    counter: 2,
    durability: 3,
    lines: [
      `Pusty rozkaz (blef): zagrasz „${definition.name}” zakrytą na slot rozkazu (licznik 2, Wytrzymałość 3/3).`,
      'Koszt: karta zostaje zablokowana na 2 tury; przy aktywacji wraca na rękę bez efektu.',
      'Ryzyko: zniszczona strzałem artylerii lub ujawniona przez Zwiad i podsłuch trafia na cmentarz i zostaje odkryta.',
    ],
  };
}

export function describeReconPlay(
  state: BattleState,
  actor: PlayerId,
  row: BattleRow,
): { lines: string[] } {
  const opponent = getOpponent(actor);
  const enemyOrder = state.sides[opponent].hiddenOrder;
  const side = state.sides[actor];
  const powderAfter = Math.min(3, side.powder + 1);
  const powderOverflow = side.powder >= 3;
  const rowLabels: Record<BattleRow, string> = {
    close: 'Walka Wręcz',
    ranged: 'Dystans',
    siege: 'Oblężenie',
  };

  if (enemyOrder) {
    if (enemyOrder.revealedToOpponent) {
      const def = cardDefinitions.get(enemyOrder.definitionId);
      return {
        lines: [
          `Przeciwnik ma odkryty rozkaz: ${def?.name ?? 'Ukryty rozkaz'} (licznik ${enemyOrder.counter} → ${enemyOrder.counter + 1}).`,
          powderOverflow
            ? 'Proch pełny (3/3) — nadwyżka przepada.'
            : `+1 Proch (będziesz mieć ${powderAfter}/3).`,
        ],
      };
    }
    return {
      lines: [
        `Przeciwnik ma zakryty rozkaz (licznik ${enemyOrder.counter}, Wytrzymałość ${enemyOrder.durability}/${enemyOrder.maxDurability}).`,
        'Jeśli to Pusty rozkaz (blef): trafia na cmentarz wroga, a Ty dobierasz 1 kartę.',
        `Jeśli to prawdziwy rozkaz: licznik +1, zyskujesz +1 Proch (${powderOverflow ? 'maks. 3, nadwyżka przepada' : `będziesz mieć ${powderAfter}/3`}) i widzisz jego tożsamość do końca bitwy.`,
      ],
    };
  }

  return {
    lines: [
      'Przeciwnik nie ma zakrytej karty.',
      powderOverflow
        ? 'Proch pełny (3/3) — nadwyżka przepada.'
        : `+1 Proch (będziesz mieć ${powderAfter}/3).`,
      `Morale własnego rzędu (${rowLabels[row]}): +1.`,
    ],
  };
}

export function describeArtilleryShotPreview(
  state: BattleState,
  actor: PlayerId,
  sourceCardUid: string,
  target:
    | { targetFortification: true }
    | { targetHiddenOrder: true }
    | {
        targetFortification?: false;
        targetHiddenOrder?: false;
        row: BattleRow;
        cardUid: string;
      },
): ArtilleryShotPreviewSummary {
  const opponent = getOpponent(actor);
  const safeState = createBattleView(state, actor);
  const result = applyBattleAction(structuredClone(safeState), {
    type: 'FIRE_ARTILLERY',
    actor,
    sourceCardUid,
    target: opponent,
    ...('targetFortification' in target && target.targetFortification
      ? { targetFortification: true }
      : 'targetHiddenOrder' in target && target.targetHiddenOrder
        ? { targetHiddenOrder: true }
        : { row: target.row, cardUid: target.cardUid }),
  });
  const fortDamageEvent = result.events.find(
    (event): event is Extract<typeof event, { type: 'fortification-damaged' }> =>
      event.type === 'fortification-damaged' && event.target === opponent,
  );
  const fortDestroyed = result.events.some(
    (event) => event.type === 'fortification-destroyed' && event.target === opponent,
  );

  if ('targetFortification' in target && target.targetFortification && fortDamageEvent) {
    const shortText = `Obrona ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}${fortDestroyed ? ' · zniszczenie' : ''}`;
    return {
      text: fortDestroyed
        ? `Obrona ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}. Umocnienie padnie.`
        : `Obrona ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}`,
      shortText,
      intercepted: false,
      fortificationFalls: fortDestroyed,
      defenseBefore: fortDamageEvent.defenseBefore,
      defenseAfter: fortDamageEvent.defenseAfter,
    };
  }

  if ('targetHiddenOrder' in target && target.targetHiddenOrder) {
    if (fortDamageEvent && fortDamageEvent.intercepted) {
      const fortName =
        cardDefinitions.get(fortDamageEvent.definitionId)?.name ??
        fortDamageEvent.definitionId;
      const baseText = `Strzał trafi w ${fortName}: Obrona ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}, zakryty rozkaz nietknięty`;
      const text = fortDestroyed
        ? `${baseText}. Umocnienie padnie, nadmiar nie przechodzi`
        : baseText;
      return {
        text,
        shortText: `🛡️ ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}${fortDestroyed ? ' · mur padnie' : ''}`,
        intercepted: true,
        fortificationFalls: fortDestroyed,
        defenseBefore: fortDamageEvent.defenseBefore,
        defenseAfter: fortDamageEvent.defenseAfter,
      };
    }
    const orderDamageEvent = result.events.find(
      (event): event is Extract<typeof event, { type: 'hidden-order-damaged' }> =>
        event.type === 'hidden-order-damaged' && event.target === opponent,
    );
    const orderDestroyed = result.events.some(
      (event) => event.type === 'hidden-order-destroyed' && event.target === opponent,
    );
    if (orderDamageEvent) {
      const shortText = `Wytrzymałość ${orderDamageEvent.durabilityBefore} → ${orderDamageEvent.durabilityAfter}${orderDestroyed ? ' · zniszczenie' : ''}`;
      return {
        text: orderDestroyed
          ? `Wytrzymałość ${orderDamageEvent.durabilityBefore} → 0. Zakryty rozkaz zostanie zniszczony i odkryty.`
          : `Wytrzymałość ${orderDamageEvent.durabilityBefore} → ${orderDamageEvent.durabilityAfter}`,
        shortText,
        intercepted: false,
        fortificationFalls: false,
        durabilityBefore: orderDamageEvent.durabilityBefore,
        durabilityAfter: orderDamageEvent.durabilityAfter,
        hiddenOrderDestroyed: orderDestroyed,
      };
    }
    return {
      text: '',
      shortText: '',
      intercepted: false,
      fortificationFalls: false,
    };
  }

  if (!('targetFortification' in target && target.targetFortification) && !('targetHiddenOrder' in target && target.targetHiddenOrder)) {
    const unitBefore = state.sides[opponent].board[target.row].find(
      (c) => c.uid === target.cardUid,
    );
    const unitDef = unitBefore ? getCardDefinition(unitBefore) : undefined;
    if (fortDamageEvent && fortDamageEvent.intercepted && unitDef) {
      const fortName =
        cardDefinitions.get(fortDamageEvent.definitionId)?.name ??
        fortDamageEvent.definitionId;
      const baseText = `Strzał trafi w ${fortName}: Obrona ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}, ${unitDef.name} nietknięta`;
      const text = fortDestroyed
        ? `${baseText}. Umocnienie padnie, nadmiar nie przechodzi`
        : baseText;
      return {
        text,
        shortText: `🛡️ ${fortDamageEvent.defenseBefore} → ${fortDamageEvent.defenseAfter}${fortDestroyed ? ' · mur padnie' : ''}`,
        intercepted: true,
        fortificationFalls: fortDestroyed,
        defenseBefore: fortDamageEvent.defenseBefore,
        defenseAfter: fortDamageEvent.defenseAfter,
      };
    }

    const unitAfter = result.state.sides[opponent].board[target.row].find(
      (c) => c.uid === target.cardUid,
    );
    const beforeStrength = unitBefore
      ? scoreBattleCard(state, opponent, target.row, unitBefore)
      : 0;
    const afterStrength = unitAfter
      ? scoreBattleCard(result.state, opponent, target.row, unitAfter)
      : 0;
    const unitKilled = !unitAfter;
    const shortText = `${beforeStrength} → ${afterStrength}${unitKilled ? ' · zniszczenie' : ''}`;
    return {
      text: shortText,
      shortText,
      intercepted: false,
      fortificationFalls: false,
      beforeStrength,
      afterStrength,
      unitKilled,
    };
  }

  return {
    text: '',
    shortText: '',
    intercepted: false,
    fortificationFalls: false,
  };
}
