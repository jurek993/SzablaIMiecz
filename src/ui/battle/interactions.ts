import { canUseLeader, getMulliganLimit } from '../../game/battle';
import type { BattleAction, PlayerId } from '../../game/battle';
import {
  canPlayCardAsBluff,
  doesPlayTriggerSalwa,
  getArtilleryFireStatus,
  getCardTargetCandidates,
  getMercenaryBribeStatus,
  getPlayableRows,
  hasVolleyModeChoice,
  isMultiTargetCard,
  isPlaySelectionComplete,
} from '../../game/battle-queries';
import type { BattleView } from '../../game/battle-view';
import {
  targetRefKey,
  type BoardTargetRef,
} from '../battle-targeting';
import {
  animateReconCardFromHand,
  animateReconCardsExit,
  captureReconExitSnapshots,
} from '../recon-animations';
import {
  cardDefinition,
  isBattleRow,
  playCardAction,
  type BattleConfirmation,
  type BribeSelection,
  type PlaySelection,
} from './helpers';
import { animateArtilleryShot } from './vfx';

export interface BattleUiState {
  state: BattleView;
  selectedCardUid: string | null;
  selection: PlaySelection | null;
  confirmation: BattleConfirmation | null;
  bribeSelection: BribeSelection | null;
  inspectedHiddenOrder: PlayerId | null;
  pendingTarget: BoardTargetRef | null;
  errorMessage: string;
  noticeMessage: string;
  pendingMedicOriginRect: DOMRect | null;
  mulliganSelected: Set<string>;
  reconSelectedCardUid: string | null;
  reconRevealedSettled: boolean;
  mobileHandExpanded: boolean;
}

export interface BattleInteractionContext {
  root: HTMLElement;
  ui: BattleUiState;
  render: () => void;
  dispatch: (action: BattleAction) => void;
  setTransientError: (msg: string) => void;
  onExit?: (state: BattleView) => void;
  onRematch?: () => void;
}

export interface BattleInteractionHandlers {
  handleClick: (event: MouseEvent) => void;
  handleDragStart: (event: DragEvent) => void;
  handleDragEnd: (event: DragEvent) => void;
  handleDragOver: (event: DragEvent) => void;
  handleDragLeave: (event: DragEvent) => void;
  handleDrop: (event: DragEvent) => void;
  handleImageError: (event: Event) => void;
}

export function createBattleInteractionHandlers(
  ctx: BattleInteractionContext,
): BattleInteractionHandlers {
  const { root, ui, render, dispatch, setTransientError, onExit, onRematch } = ctx;

  const executePendingBoardTarget = (target: BoardTargetRef) => {
    if (ui.state.pendingHiddenOrderActivation?.owner === 'player') {
      if (target.kind === 'card') {
        ui.pendingTarget = null;
        dispatch({
          type: 'RESOLVE_HIDDEN_ORDER',
          actor: 'player',
          targetRow: target.row,
          targetCardUid: target.cardUid,
        });
        return;
      }
      if (target.kind === 'row') {
        ui.pendingTarget = null;
        dispatch({
          type: 'RESOLVE_HIDDEN_ORDER',
          actor: 'player',
          targetRow: target.row,
        });
        return;
      }
    }
    if (ui.state.pendingFortificationRetaliation?.chooser === 'player' && target.kind === 'card') {
      ui.pendingTarget = null;
      dispatch({
        type: 'RESOLVE_FORTIFICATION_RETALIATION',
        actor: 'player',
        targetCardUid: target.cardUid,
      });
      return;
    }
    if (ui.selection?.artillerySourceUid) {
      const sourceCardUid = ui.selection.artillerySourceUid;
      if (target.kind === 'card') {
        const intercepted = ui.state.sides.ai.fortification !== null;
        animateArtilleryShot(root, sourceCardUid, target.cardUid, { intercepted });
        ui.selection = null;
        ui.pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          row: target.row,
          cardUid: target.cardUid,
        });
        return;
      }
      if (target.kind === 'fortification') {
        animateArtilleryShot(root, sourceCardUid, null, { directFortification: true });
        ui.selection = null;
        ui.pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          targetFortification: true,
        });
        return;
      }
      if (target.kind === 'hidden-order') {
        const intercepted = ui.state.sides.ai.fortification !== null;
        animateArtilleryShot(root, sourceCardUid, null, {
          directHiddenOrder: true,
          intercepted,
        });
        ui.selection = null;
        ui.pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          targetHiddenOrder: true,
        });
        return;
      }
    }
    if (ui.selectedCardUid && ui.selection) {
      dispatch(playCardAction(ui.selectedCardUid, ui.selection));
    }
  };
  const handleClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('[data-action]');
    if (!control || !root.contains(control)) {
      let changed = false;
      if (
        ui.selectedCardUid &&
        !event.target.closest('.card-inspect-overlay') &&
        !event.target.closest('.medic-grave-panel') &&
        !event.target.closest('.targeting-bar') &&
        !event.target.closest('.hand-card') &&
        !event.target.closest('.fortification-slot') &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        ui.selectedCardUid = null;
        ui.selection = null;
        changed = true;
      }
      if (
        ui.inspectedHiddenOrder &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        ui.inspectedHiddenOrder = null;
        changed = true;
      }
      if (!ui.mobileHandExpanded && event.target.closest('.hand-viewport')) {
        ui.mobileHandExpanded = true;
        changed = true;
      } else if (
        ui.mobileHandExpanded &&
        !event.target.closest('.hand-viewport') &&
        !event.target.closest('.card-inspect-overlay') &&
        !event.target.closest('.medic-grave-panel') &&
        !event.target.closest('.targeting-bar') &&
        !event.target.closest('.fortification-slot') &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        ui.mobileHandExpanded = false;
        changed = true;
      }
      if (changed) render();
      return;
    }

    switch (control.dataset.action) {
      case 'toggle-mobile-hand':
        ui.mobileHandExpanded = !ui.mobileHandExpanded;
        if (!ui.mobileHandExpanded && ui.selectedCardUid && !ui.selection?.artillerySourceUid) {
          ui.selectedCardUid = null;
          ui.selection = null;
        }
        render();
        return;
      case 'toggle-mulligan-card': {
        const uid = control.dataset.cardUid;
        if (!uid || ui.state.phase !== 'MULLIGAN') return;
        if (ui.mulliganSelected.has(uid)) ui.mulliganSelected.delete(uid);
        else if (ui.mulliganSelected.size < getMulliganLimit(ui.state)) ui.mulliganSelected.add(uid);
        render();
        return;
      }
      case 'finish-mulligan':
        dispatch({
          type: 'FINISH_MULLIGAN',
          actor: 'player',
          swapHandCardUids: [...ui.mulliganSelected],
        });
        ui.mulliganSelected.clear();
        return;
      case 'cancel-recon-card':
        if (ui.state.phase === 'RECON' && ui.state.reconResult === null) {
          ui.reconSelectedCardUid = null;
          render();
        }
        return;
      case 'confirm-recon':
        if (
          ui.state.phase === 'RECON' &&
          ui.state.reconResult === null &&
          ui.reconSelectedCardUid
        ) {
          const bidUid = ui.reconSelectedCardUid;
          ui.reconSelectedCardUid = null;
          dispatch({
            type: 'SUBMIT_RECON',
            actor: 'player',
            cardUid: bidUid,
          });
        }
        return;
      case 'finish-recon':
        if (ui.state.phase === 'RECON' && ui.state.reconResult !== null) {
          const exitSnapshots = captureReconExitSnapshots(root);
          const returnedToHand = ui.state.reconResult.returnedToHand;
          dispatch({ type: 'FINISH_RECON' });
          animateReconCardsExit(root, exitSnapshots, returnedToHand);
        }
        return;
      case 'use-leader':
        if (canUseLeader(ui.state, 'player')) {
          ui.confirmation = { type: 'leader' };
          render();
        }
        return;
      case 'choose-order':
        if (
          control.dataset.value === 'natarcie' ||
          control.dataset.value === 'salwa' ||
          control.dataset.value === 'manewr'
        ) {
          ui.confirmation = {
            type: 'order',
            order: control.dataset.value,
          };
          render();
        }
        return;
      case 'request-exit-menu':
        ui.confirmation = { type: 'exit-menu' };
        render();
        return;
      case 'rematch':
        if (ui.state.phase === 'MATCH_END') onRematch?.();
        return;
      case 'confirm-selection': {
        const confirmed = ui.confirmation;
        if (!confirmed) return;
        ui.confirmation = null;
        if (confirmed.type === 'exit-menu') {
          onExit?.(ui.state);
          return;
        }
        dispatch(
          confirmed.type === 'leader'
            ? { type: 'USE_LEADER', actor: 'player' }
            : {
                type: 'CHOOSE_ORDER',
                actor: 'player',
                order: confirmed.order,
              },
        );
        return;
      }
      case 'cancel-selection':
        ui.confirmation = null;
        ui.selectedCardUid = null;
        ui.selection = null;
        ui.pendingTarget = null;
        ui.mobileHandExpanded = false;
        render();
        return;
      case 'confirm-board-target':
        if (ui.pendingTarget) {
          executePendingBoardTarget(ui.pendingTarget);
          return;
        }
        if (ui.selectedCardUid && ui.selection) {
          dispatch(playCardAction(ui.selectedCardUid, ui.selection));
        }
        return;
      case 'cancel-board-target':
        if (
          ui.state.pendingHiddenOrderActivation?.owner === 'player' ||
          ui.state.pendingFortificationRetaliation?.chooser === 'player'
        ) {
          return;
        }
        ui.selection = null;
        ui.selectedCardUid = null;
        ui.pendingTarget = null;
        render();
        return;
      case 'maneuver-move':
        if (
          control.dataset.cardUid &&
          isBattleRow(control.dataset.toRow)
        ) {
          dispatch({
            type: 'USE_MANEUVER',
            actor: 'player',
            operation: {
              type: 'move',
              cardUid: control.dataset.cardUid,
              toRow: control.dataset.toRow,
            },
          });
        }
        return;
      case 'maneuver-exchange':
        if (control.dataset.cardUid && control.dataset.deckCardUid) {
          dispatch({
            type: 'USE_MANEUVER',
            actor: 'player',
            operation: {
              type: 'exchange',
              handCardUid: control.dataset.cardUid,
              deckCardUid: control.dataset.deckCardUid,
            },
          });
        }
        return;
      case 'fire-artillery':
        if (
          control.dataset.cardUid &&
          getArtilleryFireStatus(ui.state, 'player', control.dataset.cardUid)
            .canFire
        ) {
          ui.selection = {
            row: 'siege',
            artillerySourceUid: control.dataset.cardUid,
          };
          render();
        }
        return;
      case 'cancel-artillery':
        ui.selection = null; ui.pendingTarget = null; render(); return;
      case 'choose-artillery-target':
        if (ui.selection?.artillerySourceUid && control.dataset.cardUid && isBattleRow(control.dataset.row)) {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: 'ai',
            row: control.dataset.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-artillery-fortification':
        if (ui.selection?.artillerySourceUid && ui.state.sides.ai.fortification) {
          const ref: BoardTargetRef = { kind: 'fortification', side: 'ai' };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-artillery-hidden-order':
        if (ui.selection?.artillerySourceUid && ui.state.sides.ai.hiddenOrder) {
          const ref: BoardTargetRef = { kind: 'hidden-order', side: 'ai' };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'inspect-hidden-order': {
        const side = control.dataset.side;
        if (side === 'player' || side === 'ai') {
          ui.inspectedHiddenOrder = ui.inspectedHiddenOrder === side ? null : side;
          render();
        }
        return;
      }
      case 'choose-hidden-order-row':
        if (
          ui.state.pendingHiddenOrderActivation?.owner === 'player' &&
          isBattleRow(control.dataset.row)
        ) {
          const side: PlayerId = control.dataset.side === 'player' ? 'player' : 'ai';
          const ref: BoardTargetRef = { kind: 'row', side, row: control.dataset.row };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-hidden-order-unit':
        if (
          ui.state.pendingHiddenOrderActivation?.owner === 'player' &&
          isBattleRow(control.dataset.row) &&
          control.dataset.cardUid
        ) {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: 'ai',
            row: control.dataset.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'select-bluff': {
        const uid = control.dataset.bluffCardUid ?? control.dataset.cardUid;
        if (!uid) return;
        const card = ui.state.sides.player.hand.find((c) => c.uid === uid);
        if (!card || !canPlayCardAsBluff(ui.state, 'player', card)) return;
        ui.selectedCardUid = uid;
        ui.selection = { row: 'close', playAsBluff: true };
        ui.bribeSelection = null;
        ui.confirmation = null;
        ui.inspectedHiddenOrder = null;
        ui.errorMessage = '';
        render();
        return;
      }
      case 'toggle-bluff-mode': {
        if (!ui.selectedCardUid || !ui.selection) return;
        const card = ui.state.sides.player.hand.find((c) => c.uid === ui.selectedCardUid);
        if (!card) return;
        const nextBluff = !ui.selection.playAsBluff;
        if (nextBluff && !canPlayCardAsBluff(ui.state, 'player', card)) return;
        ui.selection = {
          row: nextBluff ? 'close' : getPlayableRows(cardDefinition(card), ui.state, 'player')[0]!,
          ...(nextBluff ? { playAsBluff: true } : {}),
        };
        render();
        return;
      }
      case 'choose-retaliation-target':
        if (control.dataset.cardUid && ui.state.pendingFortificationRetaliation?.chooser === 'player') {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: ui.state.pendingFortificationRetaliation.targetSide,
            row: ui.state.pendingFortificationRetaliation.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(ui.pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            ui.pendingTarget = ref;
            render();
          }
        }
        return;
      case 'start-bribe':
        if (
          control.dataset.cardUid &&
          isBattleRow(control.dataset.row) &&
          getMercenaryBribeStatus(
            ui.state,
            'player',
            control.dataset.row,
            control.dataset.cardUid,
          ).canBribe
        ) {
          ui.bribeSelection = {
            targetCardUid: control.dataset.cardUid,
            targetRow: control.dataset.row,
          };
          ui.selectedCardUid = null;
          ui.selection = null;
          ui.confirmation = null;
          ui.errorMessage = '';
          render();
        }
        return;
      case 'choose-bribe-discard':
        if (ui.bribeSelection && control.dataset.value) {
          ui.bribeSelection = {
            ...ui.bribeSelection,
            discardCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'confirm-bribe':
        if (ui.bribeSelection?.discardCardUid) {
          const pendingBribe = ui.bribeSelection;
          ui.bribeSelection = null;
          dispatch({
            type: 'BRIBE_MERCENARY',
            actor: 'player',
            target: 'ai',
            row: pendingBribe.targetRow,
            cardUid: pendingBribe.targetCardUid,
            discardCardUid: pendingBribe.discardCardUid!,
          });
        }
        return;
      case 'cancel-bribe':
        ui.bribeSelection = null;
        render();
        return;
      case 'select-card':
        if (ui.state.phase === 'RECON' && ui.state.reconResult === null) {
          const uid = control.dataset.cardUid ?? null;
          if (!uid) return;
          ui.mobileHandExpanded = true;
          if (ui.reconSelectedCardUid === uid) {
            ui.reconSelectedCardUid = null;
            render();
            return;
          }
          const cardRect = control.getBoundingClientRect();
          ui.reconSelectedCardUid = uid;
          render();
          animateReconCardFromHand(root, cardRect);
          return;
        }
        if (
          ui.state.phase !== 'PLAYER_TURN' ||
          ui.state.activePlayer !== 'player' ||
          ui.state.sides.player.passed ||
          ui.state.pendingHiddenOrderActivation !== null ||
          ui.state.pendingFortificationRetaliation !== null
        ) {
          if (!ui.mobileHandExpanded) {
            ui.mobileHandExpanded = true;
            render();
          }
          return;
        }
        ui.mobileHandExpanded = true;
        if (ui.bribeSelection && control.dataset.cardUid) {
          ui.bribeSelection = {
            ...ui.bribeSelection,
            discardCardUid: control.dataset.cardUid,
          };
          render();
          return;
        }
        if (control.dataset.cardUid === ui.selectedCardUid) {
          ui.selectedCardUid = null;
          ui.selection = null;
          ui.errorMessage = '';
          render();
          return;
        }
        ui.selectedCardUid = control.dataset.cardUid ?? null;
        if (ui.selectedCardUid) {
          const instance = ui.state.sides.player.hand.find(
            (card) => card.uid === ui.selectedCardUid,
          );
          if (!instance) return;
          const definition = cardDefinition(instance);
          ui.selection = {
            row: getPlayableRows(definition, ui.state, 'player')[0]!,
            ...(hasVolleyModeChoice(definition) ? { volleyMode: 'split' } : {}),
          };
        } else {
          ui.selection = null;
        }
        ui.inspectedHiddenOrder = null;
        ui.errorMessage = '';
        render();
        return;
      case 'choose-row':
        if (ui.selection && isBattleRow(control.dataset.value)) {
          ui.selection = {
            ...ui.selection,
            row: control.dataset.value,
            targetCardUid: undefined,
            targetCardUids: undefined,
            spendFireBoost:
              control.dataset.value === 'close'
                ? ui.selection.spendFireBoost
                : false,
          };
          render();
        }
        return;
      case 'choose-volley-mode':
        if (
          ui.selection &&
          (control.dataset.value === 'split' ||
            control.dataset.value === 'single')
        ) {
          ui.selection = {
            ...ui.selection,
            volleyMode: control.dataset.value,
            targetCardUid: undefined,
            targetCardUids: undefined,
          };
          render();
        }
        return;
      case 'choose-medic-revive':
        if (ui.selectedCardUid && ui.selection && control.dataset.cardUid) {
          ui.pendingMedicOriginRect = control.getBoundingClientRect();
          const nextSelection: PlaySelection = {
            ...ui.selection,
            targetCardUid: control.dataset.cardUid,
          };
          const medicCard = ui.state.sides.player.hand.find(
            (card) => card.uid === ui.selectedCardUid,
          );
          const medicDef = medicCard ? cardDefinition(medicCard) : undefined;
          const salwaTargets =
            medicDef &&
            doesPlayTriggerSalwa(ui.state, 'player', medicDef, nextSelection.row)
              ? getCardTargetCandidates(ui.state, 'player', medicDef, {
                  salwa: true,
                })
              : [];
          if (salwaTargets.length > 1 && !nextSelection.salwaTargetUid) {
            ui.selection = nextSelection;
            setTransientError('');
            render();
            return;
          }
          dispatch(playCardAction(ui.selectedCardUid, nextSelection));
        }
        return;
      case 'choose-target':
        if (ui.selection && control.dataset.value) {
          const selectedInstance = ui.state.sides.player.hand.find(
            (instance) => instance.uid === ui.selectedCardUid,
          );
          const selectedDef = selectedInstance
            ? cardDefinition(selectedInstance)
            : undefined;
          if (
            selectedInstance &&
            selectedDef &&
            isMultiTargetCard(selectedDef, ui.selection.volleyMode)
          ) {
            const selectedTargets = ui.selection.targetCardUids ?? [];
            const alreadySelected = selectedTargets.includes(
              control.dataset.value,
            );
            const isDamageMulti =
              selectedDef.ability === 'volley_2' ||
              selectedDef.ability === 'sp_barb_ambush' ||
              selectedDef.ability === 'traitor_br';
            if (isDamageMulti) {
              const allTargets = getCardTargetCandidates(
                ui.state,
                'player',
                selectedDef,
                { row: ui.selection.row },
              );
              const maxTargets = Math.min(2, allTargets.length);
              if (alreadySelected) {
                if (
                  selectedTargets.length >= maxTargets &&
                  selectedTargets.at(-1) === control.dataset.value &&
                  ui.selectedCardUid &&
                  isPlaySelectionComplete(
                    ui.state,
                    'player',
                    ui.selectedCardUid,
                    ui.selection,
                  )
                ) {
                  dispatch(playCardAction(ui.selectedCardUid, ui.selection));
                  return;
                }
                return;
              }
              if (selectedTargets.length < maxTargets) {
                ui.selection = {
                  ...ui.selection,
                  targetCardUids: [...selectedTargets, control.dataset.value],
                };
              }
            } else {
              const updatedTargets = alreadySelected
                ? selectedTargets.filter((uid) => uid !== control.dataset.value)
                : selectedTargets.length < 2
                  ? [...selectedTargets, control.dataset.value]
                  : selectedTargets;
              ui.selection = {
                ...ui.selection,
                targetCardUids: updatedTargets,
                ...(updatedTargets !== selectedTargets
                  ? { targetPositions: [] }
                  : {}),
              };
            }
          } else {
            const clickedSame = ui.selection.targetCardUid === control.dataset.value;
            const nextSelection: PlaySelection = {
              ...ui.selection,
              targetCardUid: control.dataset.value,
              targetPosition: undefined,
            };
            if (
              clickedSame &&
              ui.selectedCardUid &&
              isPlaySelectionComplete(
                ui.state,
                'player',
                ui.selectedCardUid,
                nextSelection,
              )
            ) {
              dispatch(playCardAction(ui.selectedCardUid, nextSelection));
              return;
            }
            ui.selection = nextSelection;
          }
          render();
        }
        return;
      case 'choose-position':
        if (ui.selection && control.dataset.value !== undefined) {
          ui.selection = {
            ...ui.selection,
            targetPosition: Number(control.dataset.value),
          };
          render();
        }
        return;
      case 'choose-countermarch-position':
        if (
          ui.selection &&
          control.dataset.index !== undefined &&
          control.dataset.value !== undefined
        ) {
          const positions = [...(ui.selection.targetPositions ?? [])];
          positions[Number(control.dataset.index)] = Number(control.dataset.value);
          ui.selection = { ...ui.selection, targetPositions: positions };
          render();
        }
        return;
      case 'choose-market':
        if (
          ui.selection &&
          (control.dataset.value === 'powder' ||
            control.dataset.value === 'scout')
        ) {
          ui.selection = {
            ...ui.selection,
            marketChoice: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-port':
        if (
          ui.selection &&
          (control.dataset.value === 'powder' ||
            control.dataset.value === 'exchange' ||
            control.dataset.value === 'skip')
        ) {
          ui.selection = {
            ...ui.selection,
            portChoice: control.dataset.value,
            discardCardUid: undefined,
          };
          render();
        }
        return;
      case 'choose-discard':
        if (ui.selection && control.dataset.value) {
          ui.selection = {
            ...ui.selection,
            discardCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-swap':
        if (ui.selection && control.dataset.value) {
          ui.selection = {
            ...ui.selection,
            swapHandCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-salwa-target':
        if (ui.selection && control.dataset.value) {
          const clickedSame = ui.selection.salwaTargetUid === control.dataset.value;
          const nextSelection: PlaySelection = {
            ...ui.selection,
            salwaTargetUid: control.dataset.value,
          };
          if (
            clickedSame &&
            ui.selectedCardUid &&
            isPlaySelectionComplete(
              ui.state,
              'player',
              ui.selectedCardUid,
              nextSelection,
            )
          ) {
            dispatch(playCardAction(ui.selectedCardUid, nextSelection));
            return;
          }
          ui.selection = nextSelection;
          render();
        }
        return;
      case 'toggle-fire':
        if (ui.selection) {
          ui.selection = {
            ...ui.selection,
            spendFireBoost: !ui.selection.spendFireBoost,
          };
          render();
        }
        return;
      case 'choose-reserve':
        if (
          ui.selection &&
          (control.dataset.value === 'close' ||
            control.dataset.value === 'ranged')
        ) {
          ui.selection = {
            ...ui.selection,
            row: control.dataset.value,
            targetCardUid: 'RESERVE',
            spendFireBoost: false,
          };
          render();
        }
        return;
      case 'play-selected': {
        if (!ui.selectedCardUid || !ui.selection) return;
        dispatch(playCardAction(ui.selectedCardUid, ui.selection));
        return;
      }
      case 'play-row': {
        const row = control.dataset.row;
        const selectedCard = ui.state.sides.player.hand.find(
          (instance) => instance.uid === ui.selectedCardUid,
        );
        if (
          control.dataset.side === 'player' &&
          ui.selection &&
          selectedCard &&
          isBattleRow(row) &&
          getPlayableRows(cardDefinition(selectedCard)).includes(row)
        ) {
          ui.selection = {
            ...ui.selection,
            row,
            spendFireBoost: row === 'close' ? ui.selection.spendFireBoost : false,
          };
          render();
        }
        return;
      }
      case 'pass':
        dispatch({ type: 'PASS', actor: 'player' });
        return;
      case 'return-menu':
        if (ui.state.phase === 'MATCH_END') onExit?.(ui.state);
        return;
    }
  };

  const handleDragStart = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(
      '.hand-card[draggable="true"][data-card-uid]',
    );
    if (!card || !root.contains(card)) return;
    const cardUid = card.dataset.cardUid;
    if (!cardUid || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', cardUid);
    card.classList.add('is-dragging');
  };
  const handleDragEnd = (event: DragEvent) => {
    if (event.target instanceof Element) {
      event.target
        .closest('.hand-card')
        ?.classList.remove('is-dragging');
    }
    root
      .querySelectorAll('.player-lane.drop-target')
      .forEach((lane) => lane.classList.remove('drop-target'));
  };
  const handleDragOver = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane[data-row]');
    if (!lane || !root.contains(lane)) return;
    event.preventDefault();
    lane.classList.add('drop-target');
  };
  const handleDragLeave = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane');
    if (!lane || !(event.relatedTarget instanceof Node)) return;
    if (!lane.contains(event.relatedTarget)) lane.classList.remove('drop-target');
  };
  const handleDrop = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane[data-row]');
    if (!lane || !root.contains(lane)) return;
    event.preventDefault();
    lane.classList.remove('drop-target');
    const cardUid = event.dataTransfer?.getData('text/plain');
    const row = lane.dataset.row;
    if (!cardUid || !isBattleRow(row)) return;

    const card = ui.state.sides.player.hand.find(
      (instance) => instance.uid === cardUid,
    );
    if (
      !card ||
      ui.state.phase !== 'PLAYER_TURN' ||
      ui.state.activePlayer !== 'player' ||
      ui.state.sides.player.passed
    ) {
      return;
    }
    const definition = cardDefinition(card);
    if (!getPlayableRows(definition).includes(row)) {
      ui.errorMessage = 'Ta karta nie może być zagrana w wybranym rzędzie.';
      render();
      return;
    }

    const dropSelection: PlaySelection = { row };
    ui.selectedCardUid = cardUid;
    ui.selection = dropSelection;
    ui.errorMessage = '';
    const hasPendingTargets =
      getCardTargetCandidates(ui.state, 'player', definition).length > 0;
    if (
      !hasPendingTargets &&
      isPlaySelectionComplete(ui.state, 'player', cardUid, dropSelection)
    ) {
      dispatch(playCardAction(cardUid, dropSelection));
      return;
    }
    render();
  };

  const handleImageError = (event: Event): void => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.hasAttribute('data-card-art')) return;
    image.hidden = true;
    const placeholder = image.parentElement?.querySelector<HTMLElement>('.card-art-placeholder');
    if (placeholder) placeholder.hidden = false;
  };


  return {
    handleClick,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleImageError,
  };
}
