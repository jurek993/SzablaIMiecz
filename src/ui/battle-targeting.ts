import { CARD_DEFINITIONS } from '../content/cards';
import {
  getHiddenOrderActivationSpec,
  type BattleAction,
  type BattleRow,
  type PlayerId,
} from '../game/battle';
import type { BattleView } from '../game/battle-view';
import {
  doesPlayTriggerSalwa,
  doesReconNeedRowChoice,
  getArtilleryFireStatus,
  getCardTargetCandidates,
  type BattlePlaySelection,
} from '../game/battle-queries';
import { previewBattleAction } from '../game/preview';
import { getMoraleInfo, scoreBattleCard, scoreBattleRow } from '../game/scoring';

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

export const TARGET_CROSSHAIR_SVG = `<svg class="target-crosshair-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

export type BoardTargetRef =
  | { kind: 'card'; side: PlayerId; row: BattleRow; cardUid: string }
  | { kind: 'row'; side: PlayerId; row: BattleRow }
  | { kind: 'fortification'; side: PlayerId }
  | { kind: 'hidden-order'; side: PlayerId };

export function targetRefKey(ref: BoardTargetRef | null): string | null {
  if (!ref) return null;
  switch (ref.kind) {
    case 'card':
      return `card:${ref.cardUid}`;
    case 'row':
      return `row:${ref.side}:${ref.row}`;
    case 'fortification':
      return `fort:${ref.side}`;
    case 'hidden-order':
      return `order:${ref.side}`;
  }
}

export interface TargetPreviewResult {
  shortText: string;
  lines: string[];
  intercepted: boolean;
  interceptionWarning: string | null;
}

export function describeEngineTargetPreview(
  state: BattleView,
  action: BattleAction,
  target: BoardTargetRef,
  options?: { heroMaxDamage?: number; powderCost?: number },
): TargetPreviewResult {
  const preview = previewBattleAction(state, action, 'player');
  const lines: string[] = [];
  let shortText = '';
  let intercepted = false;
  let interceptionWarning: string | null = null;

  const fortIntercept = preview.events.find(
    (e): e is Extract<typeof preview.events[number], { type: 'fortification-damaged' }> =>
      e.type === 'fortification-damaged' && e.intercepted === true,
  );
  if (fortIntercept) {
    intercepted = true;
    const fortDef = cardDefinitions.get(fortIntercept.definitionId);
    const fortName = fortDef?.name ?? fortIntercept.definitionId;
    const beforeDef = fortIntercept.defenseBefore;
    interceptionWarning = `${fortName} przechwyci obrażenia, Obrona ${beforeDef} → ${fortIntercept.defenseAfter}, cel nietknięty`;
    lines.push(interceptionWarning);
    shortText = `🛡️ Obrona ${beforeDef} → ${fortIntercept.defenseAfter}`;
  }

  if (target.kind === 'card') {
    const beforeCard = state.sides[target.side].board[target.row].find(
      (c) => c.uid === target.cardUid,
    );
    const afterCard = preview.state.sides[target.side].board[target.row].find(
      (c) => c.uid === target.cardUid,
    );
    if (beforeCard) {
      const def = cardDefinitions.get(beforeCard.definitionId);
      const beforeStr = scoreBattleCard(state, target.side, target.row, beforeCard);
      const died = preview.events.some(
        (e) => e.type === 'unit-died' && e.cardUid === target.cardUid,
      );
      if (intercepted) {
        if (!shortText) shortText = `${beforeStr} → ${beforeStr}`;
      } else if (died || !afterCard) {
        shortText = `${beforeStr} → 0 (Zginie)`;
        lines.push(`Siła: ${beforeStr} → 0 (Zginie)`);
      } else {
        const afterStr = scoreBattleCard(preview.state, target.side, target.row, afterCard);
        shortText = beforeStr === afterStr ? `${beforeStr}` : `${beforeStr} → ${afterStr}`;
        if (beforeStr !== afterStr) {
          lines.push(`Siła: ${beforeStr} → ${afterStr}`);
        }
      }
      if (def?.hero && options?.heroMaxDamage !== undefined) {
        lines.push(`Bohater: maks. ${options.heroMaxDamage} obrażenia`);
      }
    }
  } else if (target.kind === 'row') {
    const beforeScore = scoreBattleRow(state, target.side, target.row).total;
    const afterScore = scoreBattleRow(preview.state, target.side, target.row).total;
    const beforeMorale = getMoraleInfo(state.sides[target.side].morale[target.row]);
    const afterMorale = getMoraleInfo(preview.state.sides[target.side].morale[target.row]);
    shortText = `Wynik ${beforeScore} → ${afterScore}`;
    lines.push(`Wynik rzędu: ${beforeScore} → ${afterScore}`);
    if (beforeMorale.level !== afterMorale.level) {
      lines.push(`Morale: ${beforeMorale.name} → ${afterMorale.name}`);
    }
  } else if (target.kind === 'fortification') {
    const beforeFort = state.sides[target.side].fortification;
    const afterFort = preview.state.sides[target.side].fortification;
    if (beforeFort) {
      const afterDef = afterFort ? afterFort.defense : 0;
      shortText = `Obrona ${beforeFort.defense} → ${afterDef}${afterDef === 0 ? ' (Pada)' : ''}`;
      lines.push(shortText);
    }
  } else if (target.kind === 'hidden-order') {
    const beforeOrder = state.sides[target.side].hiddenOrder;
    const afterOrder = preview.state.sides[target.side].hiddenOrder;
    if (beforeOrder) {
      const afterDur = afterOrder ? afterOrder.durability : 0;
      shortText = `Wytrzymałość ${beforeOrder.durability} → ${afterDur}${afterDur === 0 ? ' (Zniszczony)' : ''}`;
      lines.push(shortText);
    }
  }

  // Morale changes on any row caused by the action
  for (const event of preview.events) {
    if (event.type !== 'morale-changed') continue;
    const beforeM = getMoraleInfo(state.sides[event.target].morale[event.row]);
    const afterM = getMoraleInfo(event.morale);
    const note = `Morale: ${beforeM.name} → ${afterM.name}`;
    if (!lines.includes(note)) lines.push(note);
  }

  if (options?.powderCost && options.powderCost > 0) {
    lines.push(`Koszt Prochu: -${options.powderCost}`);
  }

  return {
    shortText: shortText || 'Cel',
    lines,
    intercepted,
    interceptionWarning,
  };
}

export interface BoardTargetingContext {
  active: boolean;
  mode:
    | 'none'
    | 'hidden-order-unit'
    | 'hidden-order-row'
    | 'retaliation'
    | 'artillery'
    | 'card-unit'
    | 'salwa-unit'
    | 'recon-order';
  prompt: string;
  canCancel: boolean;
  legalCardUids: Set<string>;
  legalRows: Set<string>;
  legalFortificationSide: PlayerId | null;
  legalHiddenOrderSide: PlayerId | null;
  selectedKey: string | null;
  selectedPreview: TargetPreviewResult | null;
  canConfirm: boolean;
  heroMaxDamage?: number;
  powderCost?: number;
}

export function resolveBoardTargetingContext(
  state: BattleView,
  selectedCardUid: string | null,
  selection: (BattlePlaySelection & { artillerySourceUid?: string }) | null,
  pendingTarget: BoardTargetRef | null,
): BoardTargetingContext {
  const empty: BoardTargetingContext = {
    active: false,
    mode: 'none',
    prompt: '',
    canCancel: true,
    legalCardUids: new Set(),
    legalRows: new Set(),
    legalFortificationSide: null,
    legalHiddenOrderSide: null,
    selectedKey: null,
    selectedPreview: null,
    canConfirm: false,
  };

  // 1. Pending Hidden Order activation (requires choice, NO Cancel)
  if (state.pendingHiddenOrderActivation?.owner === 'player') {
    const pending = state.pendingHiddenOrderActivation;
    const def = cardDefinitions.get(pending.definitionId);
    const spec = getHiddenOrderActivationSpec(state, 'player', pending.definitionId);
    const name = def?.name ?? pending.definitionId;

    if (spec.kind === 'choose-unit') {
      const legalCardUids = new Set(spec.candidates.map((c) => c.cardUid));
      const validSelected =
        pendingTarget?.kind === 'card' && legalCardUids.has(pendingTarget.cardUid)
          ? pendingTarget
          : null;
      const selectedPreview = validSelected
        ? describeEngineTargetPreview(
            state,
            {
              type: 'RESOLVE_HIDDEN_ORDER',
              actor: 'player',
              targetRow: validSelected.row,
              targetCardUid: validSelected.cardUid,
            },
            validSelected,
            { heroMaxDamage: spec.heroMaxDamage },
          )
        : null;
      return {
        ...empty,
        active: true,
        mode: 'hidden-order-unit',
        prompt: `${name}: wybierz cel na planszy`,
        canCancel: false,
        legalCardUids,
        selectedKey: targetRefKey(validSelected),
        selectedPreview,
        canConfirm: validSelected !== null,
        heroMaxDamage: spec.heroMaxDamage,
      };
    }

    if (spec.kind === 'choose-row') {
      const legalRows = new Set(spec.rows.map((r) => `${spec.targetSide}:${r}`));
      const validSelected =
        pendingTarget?.kind === 'row' &&
        legalRows.has(`${pendingTarget.side}:${pendingTarget.row}`)
          ? pendingTarget
          : null;
      const selectedPreview = validSelected
        ? describeEngineTargetPreview(
            state,
            {
              type: 'RESOLVE_HIDDEN_ORDER',
              actor: 'player',
              targetRow: validSelected.row,
            },
            validSelected,
          )
        : null;
      return {
        ...empty,
        active: true,
        mode: 'hidden-order-row',
        prompt: `${name}: wybierz rząd na planszy`,
        canCancel: false,
        legalRows,
        selectedKey: targetRefKey(validSelected),
        selectedPreview,
        canConfirm: validSelected !== null,
      };
    }
  }

  // 2. Pending Fortification Retaliation (no Cancel)
  if (state.pendingFortificationRetaliation?.chooser === 'player') {
    const pending = state.pendingFortificationRetaliation;
    const legalCardUids = new Set(pending.candidateUids);
    const validSelected =
      pendingTarget?.kind === 'card' && legalCardUids.has(pendingTarget.cardUid)
        ? pendingTarget
        : null;
    const selectedPreview = validSelected
      ? describeEngineTargetPreview(
          state,
          {
            type: 'RESOLVE_FORTIFICATION_RETALIATION',
            actor: 'player',
            targetCardUid: validSelected.cardUid,
          },
          validSelected,
        )
      : null;
    return {
      ...empty,
      active: true,
      mode: 'retaliation',
      prompt: 'Tabor janczarski — wybierz cel odwetu (2 obr.)',
      canCancel: false,
      legalCardUids,
      selectedKey: targetRefKey(validSelected),
      selectedPreview,
      canConfirm: validSelected !== null,
    };
  }

  // 3. Artillery Aiming
  if (selection?.artillerySourceUid) {
    const status = getArtilleryFireStatus(state, 'player', selection.artillerySourceUid);
    if (status.reason !== 'invalid-source') {
      const legalCardUids = new Set(status.targets.map((t) => t.uid));
      const legalFortificationSide = status.fortificationTarget ? 'ai' : null;
      const legalHiddenOrderSide = status.hiddenOrderTarget ? 'ai' : null;
      let validSelected: BoardTargetRef | null = null;
      let selectedPreview: TargetPreviewResult | null = null;
      if (pendingTarget) {
        if (pendingTarget.kind === 'card' && legalCardUids.has(pendingTarget.cardUid)) {
          validSelected = pendingTarget;
          selectedPreview = describeEngineTargetPreview(
            state,
            {
              type: 'FIRE_ARTILLERY',
              actor: 'player',
              sourceCardUid: selection.artillerySourceUid,
              target: 'ai',
              row: pendingTarget.row,
              cardUid: pendingTarget.cardUid,
            },
            pendingTarget,
            { powderCost: status.shotCost },
          );
        } else if (pendingTarget.kind === 'fortification' && legalFortificationSide === 'ai') {
          validSelected = pendingTarget;
          selectedPreview = describeEngineTargetPreview(
            state,
            {
              type: 'FIRE_ARTILLERY',
              actor: 'player',
              sourceCardUid: selection.artillerySourceUid,
              target: 'ai',
              targetFortification: true,
            },
            pendingTarget,
            { powderCost: status.shotCost },
          );
        } else if (pendingTarget.kind === 'hidden-order' && legalHiddenOrderSide === 'ai') {
          validSelected = pendingTarget;
          selectedPreview = describeEngineTargetPreview(
            state,
            {
              type: 'FIRE_ARTILLERY',
              actor: 'player',
              sourceCardUid: selection.artillerySourceUid,
              target: 'ai',
              targetHiddenOrder: true,
            },
            pendingTarget,
            { powderCost: status.shotCost },
          );
        }
      }
      return {
        ...empty,
        active: true,
        mode: 'artillery',
        prompt:
          state.sides.ai.fortification !== null
            ? `Wybierz cel — Artyleria (${status.shotCost} Proch, mur przechwytuje)`
            : `Wybierz cel — Artyleria (${status.shotCost} Proch)`,
        canCancel: true,
        legalCardUids,
        legalFortificationSide,
        legalHiddenOrderSide,
        selectedKey: targetRefKey(validSelected),
        selectedPreview,
        canConfirm: validSelected !== null,
        powderCost: status.shotCost,
      };
    }
  }

  // 4. Selected hand card requiring a board target (unit effect, Salwa, or Recon)
  if (selectedCardUid && selection && !selection.playAsBluff) {
    const card = state.sides.player.hand.find((c) => c.uid === selectedCardUid);
    if (card) {
      const def = cardDefinitions.get(card.definitionId);
      if (def) {
        if (def.hiddenOrderCounter && !doesReconNeedRowChoice(state, 'player')) {
          return {
            ...empty,
            active: true,
            mode: 'recon-order',
            prompt: `${def.name}: celuj w zakryty rozkaz przeciwnika`,
            canCancel: true,
            legalHiddenOrderSide: 'ai',
            selectedKey: 'order:ai',
            canConfirm: true,
          };
        }
        const unitTargets = getCardTargetCandidates(state, 'player', def);
        if (unitTargets.length > 0) {
          const legalCardUids = new Set(unitTargets.map((t) => t.uid));
          const chosenUid =
            selection.targetCardUid ?? selection.targetCardUids?.at(-1) ?? null;
          const chosenCandidate = chosenUid
            ? unitTargets.find((t) => t.uid === chosenUid)
            : undefined;
          const selectedRef: BoardTargetRef | null = chosenCandidate
            ? {
                kind: 'card',
                side: chosenCandidate.owner,
                row: chosenCandidate.row,
                cardUid: chosenCandidate.uid,
              }
            : null;
          return {
            ...empty,
            active: true,
            mode: 'card-unit',
            prompt: `${def.name}: kliknij cel na planszy`,
            canCancel: true,
            legalCardUids,
            selectedKey: targetRefKey(selectedRef),
            canConfirm: selectedRef !== null,
          };
        }
        if (doesPlayTriggerSalwa(state, 'player', def, selection.row)) {
          const salwaTargets = getCardTargetCandidates(state, 'player', def, {
            salwa: true,
          });
          if (salwaTargets.length > 1) {
            const legalCardUids = new Set(salwaTargets.map((t) => t.uid));
            const chosenCandidate = selection.salwaTargetUid
              ? salwaTargets.find((t) => t.uid === selection.salwaTargetUid)
              : undefined;
            const selectedRef: BoardTargetRef | null = chosenCandidate
              ? {
                  kind: 'card',
                  side: chosenCandidate.owner,
                  row: chosenCandidate.row,
                  cardUid: chosenCandidate.uid,
                }
              : null;
            return {
              ...empty,
              active: true,
              mode: 'salwa-unit',
              prompt: `Salwa (${def.name}): wybierz cel na planszy`,
              canCancel: true,
              legalCardUids,
              selectedKey: targetRefKey(selectedRef),
              canConfirm: selectedRef !== null,
            };
          }
        }
      }
    }
  }

  return empty;
}
