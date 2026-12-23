import {
  availableManeuverActions,
  getMulliganLimit,
} from '../../game/battle';
import type { PlayerId } from '../../game/battle';
import {
  canPlayCardAsBluff,
  canPlayToReserve,
  canSpendFireBoost,
  describeBluffPlay,
  describeBribePreview,
  describeFortificationPlay,
  describeHiddenOrderPlay,
  describeLogisticsPlay,
  describeMercenaryLoyaltyWarnings,
  describeReconPlay,
  doesPlayTriggerSalwa,
  doesReconNeedRowChoice,
  getAvailableOrders,
  getCardTargetCandidates,
  getCountermarchPositions,
  getFortificationPlayBlockReason,
  getGraveTargetCandidates,
  getHandDiscardCandidates,
  getHandExchangeCandidates,
  getHerreruelosPositions,
  getHiddenOrderPlayBlockReason,
  getMercenaryPlayBlockReason,
  getPlayableRows,
  isMultiTargetCard,
  isPlaySelectionComplete,
} from '../../game/battle-queries';
import type { BattleView } from '../../game/battle-view';
import { previewBattleAction } from '../../game/preview';
import { getMoraleInfo } from '../../game/scoring';
import { getGraphicUrl, getOptionalGraphicUrl } from '../artwork';
import type { BoardTargetingContext } from '../battle-targeting';
import {
  getReconCardTypeLabel,
  getReconFactionSubtitle,
} from '../recon-animations';
import { cardMarkup } from './board-markup';
import {
  cardDefinition,
  cardDefinitions,
  escapeHtml,
  factionDefinitions,
  formatInsertionPositionLabel,
  orderDescriptions,
  playCardAction,
  rowName,
  rows,
  selectionButton,
  type BattleConfirmation,
  type BribeSelection,
  type PlaySelection,
} from './helpers';

export function orderSelectionMarkup(state: BattleView): string {
  const available = getAvailableOrders(state, 'player');
  if (available.length === 0) return '';

  return `<div class="selection-panel order-panel" aria-label="Wybór rozkazu"><strong>Wybierz rozkaz na tę rundę (każdy dostępny raz na bitwę)</strong><div class="selection-group">${available
    .map((id) => {
      const { icon, label, description } = orderDescriptions[id];
      return `<button type="button" class="action-pill selection-option order-option" data-action="choose-order" data-value="${id}"><span class="order-option-title">${icon} ${label}</span><span class="order-description">${escapeHtml(description)}</span></button>`;
    })
    .join('')}</div></div>`;
}

export function confirmationMarkup(
  state: BattleView,
  confirmation: BattleConfirmation | null,
): string {
  if (!confirmation) return '';
  const message =
    confirmation.type === 'leader'
      ? 'Użyć zdolności Dowódcy?'
      : confirmation.type === 'exit-menu'
        ? 'Wyjść do menu? Zapis bitwy zostanie zachowany do wznowienia.'
        : `Potwierdź rozkaz: ${orderDescriptions[confirmation.order].label}?`;
  const loyaltyWarnings =
    confirmation.type === 'leader'
      ? describeMercenaryLoyaltyWarnings(state, {
          type: 'USE_LEADER',
          actor: 'player',
        })
      : [];
  const warningMarkup =
    loyaltyWarnings.length > 0
      ? `<ul class="loyalty-warning-list">${loyaltyWarnings.map((w) => `<li class="preview-loyalty-warning">⚠️ ${escapeHtml(w)}</li>`).join('')}</ul>`
      : '';
  return `<div class="selection-panel confirmation-panel" role="group" aria-label="Potwierdzenie wyboru"><strong>${escapeHtml(message)}</strong>${warningMarkup}<div class="selection-group"><button type="button" class="action-pill selection-option" data-action="confirm-selection">Potwierdź</button><button type="button" class="action-pill selection-option" data-action="cancel-selection">Anuluj</button></div></div>`;
}

export function bribePanelMarkup(
  state: BattleView,
  bribeSelection: BribeSelection | null,
): string {
  if (!bribeSelection) return '';
  const targetCard = state.sides.ai.board[bribeSelection.targetRow].find(
    (card) => card.uid === bribeSelection.targetCardUid,
  );
  if (!targetCard) return '';
  const targetDef = cardDefinition(targetCard);
  const moraleInfo = getMoraleInfo(state.sides.ai.morale[bribeSelection.targetRow]);
  const handButtons = state.sides.player.hand
    .map((card) => {
      const def = cardDefinition(card);
      const selected = bribeSelection.discardCardUid === card.uid;
      return selectionButton(
        'choose-bribe-discard',
        `${def.name}${def.special ? '' : ` (${def.str})`}`,
        card.uid,
        selected,
      );
    })
    .join('');

  const preview = bribeSelection.discardCardUid
    ? describeBribePreview(
        state,
        'player',
        bribeSelection.targetRow,
        bribeSelection.targetCardUid,
        bribeSelection.discardCardUid,
      )
    : null;
  const formatDelta = (delta: number) => (delta > 0 ? `+${delta}` : `${delta}`);
  const previewMarkup = preview
    ? `<div class="action-preview bribe-preview" aria-label="Podgląd przekupienia"><strong>Podgląd przekupienia</strong><span>Gracz ${formatDelta(preview.scoreDeltaPlayer)} • AI ${formatDelta(preview.scoreDeltaAi)}</span><ul>${preview.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`
    : '';

  return `<div class="selection-panel bribe-panel" role="group" aria-label="Przekupienie najemnika"><strong>💰 Przekup: ${escapeHtml(targetDef.name)} (${escapeHtml(rowName(bribeSelection.targetRow))} · morale: ${escapeHtml(moraleInfo.name)})</strong><span class="selection-card-desc">Wybierz 1 kartę z ręki do odrzucenia na cmentarz (zużywa turę):</span><div class="selection-group" aria-label="Wybierz kartę do odrzucenia">${handButtons}</div>${previewMarkup}<div class="selection-group selection-actions">${selectionButton('confirm-bribe', 'Potwierdź przekupienie', undefined, false, !bribeSelection.discardCardUid)}${selectionButton('cancel-bribe', 'Anuluj', undefined, false)}</div></div>`;
}

export function maneuverPanelMarkup(state: BattleView): string {
  const side = state.sides.player;
  if (
    state.activePlayer !== 'player' ||
    state.phase !== 'PLAYER_TURN' ||
    side.passed ||
    side.activeOrder !== 'manewr' ||
    side.orderTriggered
  ) {
    return '';
  }

  const actions = availableManeuverActions(state, 'player');
  if (actions.length === 0) {
    return '<div class="selection-panel" aria-label="Manewr"><strong>⇄ Brak jednostek do przeniesienia i kart w talii do wymiany.</strong></div>';
  }

  const buttons = actions.map((action) => {
    const operation = action.operation;
    if (operation.type === 'move') {
      const sourceRow = (['close', 'ranged', 'siege'] as const).find((row) =>
        side.board[row].some(
          (instance) => instance.uid === operation.cardUid,
        ),
      );
      if (!sourceRow) {
        throw new RangeError(
          `Maneuver unit ${operation.cardUid} is not on the board`,
        );
      }
      const instance = side.board[sourceRow].find(
        (card) => card.uid === operation.cardUid,
      );
      if (!instance) {
        throw new RangeError(
          `Maneuver unit ${operation.cardUid} is not on the board`,
        );
      }
      const sourceName = rows.find((row) => row.id === sourceRow)?.name;
      const destinationName = rows.find(
        (row) => row.id === operation.toRow,
      )?.name;
      if (!sourceName || !destinationName) {
        throw new RangeError('Could not render a maneuver destination');
      }
      return `<button type="button" class="action-pill selection-option" data-action="maneuver-move" data-card-uid="${escapeHtml(instance.uid)}" data-to-row="${operation.toRow}">⇄ ${escapeHtml(cardDefinition(instance).name)}: ${escapeHtml(sourceName)} → ${escapeHtml(destinationName)}</button>`;
    }

    const instance = side.hand.find(
      (card) => card.uid === operation.handCardUid,
    );
    if (!instance) {
      throw new RangeError(
        `Maneuver hand card ${operation.handCardUid} is unavailable`,
      );
    }
    return `<button type="button" class="action-pill selection-option" data-action="maneuver-exchange" data-card-uid="${escapeHtml(instance.uid)}" data-deck-card-uid="${escapeHtml(operation.deckCardUid)}">🃏 Wymień ${escapeHtml(cardDefinition(instance).name)} z talią</button>`;
  });

  return `<div class="selection-panel maneuver-panel" aria-label="Manewr"><strong>⇄ Manewr — nie zużywa zagrania karty</strong><div class="selection-group">${buttons.join('')}</div></div>`;
}

export function mulliganMarkup(state: BattleView, selected: ReadonlySet<string>): string {
  if (state.phase !== 'MULLIGAN') return '';
  const limit = getMulliganLimit(state);
  const cards = state.sides.player.hand.map((card) => {
    return cardMarkup(state, 'player', null, card, null, undefined, selected.has(card.uid));
  }).join('');
  return `<div class="mulligan-modal-backdrop"><section class="mulligan-modal" role="dialog" aria-modal="true" aria-label="Wymiana kart"><header class="mulligan-modal-head"><h2>Wymiana kart — Runda ${state.round}</h2><span class="mulligan-count">Zaznaczono: ${selected.size} / ${limit}</span></header><p class="mulligan-hint">Zaznacz do ${limit} kart do wymiany. Zamienniki pochodzą z Twojej talii. Przytrzymaj kartę, aby zobaczyć szczegóły.</p><div class="mulligan-grid">${cards}</div><footer class="mulligan-modal-foot"><button type="button" class="action-pill round-btn" data-action="finish-mulligan">${selected.size ? `🔄 Wymień zaznaczone (${selected.size}/${limit}) i walcz!` : `⚔️ Bez wymiany — walcz! (Runda ${state.round})`}</button></footer></section></div>`;
}

export function reconRevealedCardFaceMarkup(
  definitionId: string,
  strength: number,
  cardTypeLabel: string,
): string {
  const def = cardDefinitions.get(definitionId);
  const name = def?.name ?? definitionId;
  const faction = def ? factionDefinitions.get(def.faction) : undefined;
  const artwork = getOptionalGraphicUrl(definitionId);
  return `
    <div class="recon-card-face-art">
      ${artwork ? `<img src="${escapeHtml(artwork)}" alt="${escapeHtml(name)}" draggable="false">` : `<div class="recon-card-face-fallback">${escapeHtml(faction?.emblem ?? '🃏')}</div>`}
      <div class="recon-card-face-vignette"></div>
      <span class="recon-card-face-str">${strength}</span>
      <span class="recon-card-face-type">${escapeHtml(cardTypeLabel)}</span>
      <div class="recon-card-face-name">${escapeHtml(name)}</div>
    </div>`;
}

export function reconMarkup(
  state: BattleView,
  reconSelectedCardUid: string | null,
  reconRevealedSettled = false,
): string {
  if (state.phase !== 'RECON') return '';
  const playerFaction = factionDefinitions.get(state.sides.player.factionId);
  const aiFaction = factionDefinitions.get(state.sides.ai.factionId);
  const playerSubtitle = getReconFactionSubtitle(state.sides.player.factionId);
  const aiSubtitle = getReconFactionSubtitle(state.sides.ai.factionId);
  const playerPortrait = playerFaction ? getGraphicUrl(playerFaction.heroArt) : '';
  const aiPortrait = aiFaction ? getGraphicUrl(aiFaction.heroArt) : '';
  const result = state.reconResult;
  const settledClass = reconRevealedSettled ? ' is-flipped is-settled' : '';
  const visibleClass = reconRevealedSettled ? ' is-visible' : '';

  const renderSlot = (side: PlayerId): string => {
    const faction = side === 'player' ? playerFaction : aiFaction;
    const subtitle = side === 'player' ? playerSubtitle : aiSubtitle;
    const portrait = side === 'player' ? playerPortrait : aiPortrait;
    const sideLabel = side === 'player' ? 'Twoja karta' : 'Karta przeciwnika';

    let cardHtml: string;
    if (!result) {
      if (side === 'player') {
        if (reconSelectedCardUid) {
          cardHtml = `<div class="recon-card-shell recon-card-back recon-player-picked" aria-label="Wybrana zakryta karta"><div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '🦅')}</div><span class="recon-back-label">Zakryta karta</span></div>`;
        } else {
          cardHtml = `<div class="recon-card-shell recon-card-empty" aria-label="Puste miejsce na kartę"><span>Kliknij kartę<br>w ręce poniżej</span></div>`;
        }
      } else {
        cardHtml = `<div class="recon-card-shell recon-card-back recon-ai-enter" aria-label="Zakryta karta przeciwnika"><div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '⚔️')}</div><span class="recon-back-label">Zakryta karta</span></div>`;
      }
    } else {
      const bid = result.bids[side];
      const isWinner = result.winner === side;
      const outcomeClass = isWinner ? ' recon-card-winner' : ' recon-card-loser';
      const typeLabel = getReconCardTypeLabel(bid.cardType);
      cardHtml = `
        <div class="recon-card-shell recon-flip-card${settledClass}${outcomeClass}" data-recon-card="${side}">
          <div class="recon-flip-inner">
            <div class="recon-flip-back">
              <div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '⚔️')}</div>
              <span class="recon-back-label">Rekonesans</span>
            </div>
            <div class="recon-flip-front">
              ${reconRevealedCardFaceMarkup(bid.definitionId, bid.strength, typeLabel)}
            </div>
          </div>
        </div>`;
    }

    return `
      <div class="recon-slot" data-recon-side="${side}">
        <div class="recon-side-header">
          <div class="recon-portrait-wrap">
            ${portrait ? `<img class="recon-portrait" src="${escapeHtml(portrait)}" alt="${escapeHtml(faction?.name ?? sideLabel)}">` : ''}
            <span class="recon-emblem" aria-hidden="true">${escapeHtml(faction?.emblem ?? '⚔️')}</span>
          </div>
          <div class="recon-side-meta">
            <strong>${escapeHtml(faction?.name ?? sideLabel)}</strong>
            <span class="recon-side-subtitle">${escapeHtml(subtitle)}</span>
          </div>
        </div>
        ${cardHtml}
      </div>`;
  };

  let centerCoinMarkup = '';
  let comparisonMarkup = '';
  let verdictMarkup = '';

  if (result) {
    const pBid = result.bids.player;
    const aBid = result.bids.ai;
    const pType = getReconCardTypeLabel(pBid.cardType);
    const aType = getReconCardTypeLabel(aBid.cardType);
    const cmpSymbol =
      pBid.strength > aBid.strength
        ? '>'
        : pBid.strength < aBid.strength
          ? '<'
          : '=';
    const winType = getReconCardTypeLabel(result.bids[result.winner].cardType);

    if (result.reason === 'coin') {
      const coinSide = result.coinWinner ?? result.winner;
      const coinFaction = coinSide === 'player' ? playerFaction : aiFaction;
      const coinText = coinSide === 'player' ? 'TY' : 'WRÓG';
      centerCoinMarkup = `
        <div class="recon-coin-stage${reconRevealedSettled ? ' is-coin-done' : ''}" data-coin-winner="${coinSide}" aria-label="Rzut monetą">
          <div class="recon-coin">
            <div class="recon-coin-face recon-coin-front">
              <span class="recon-coin-emblem">${escapeHtml(coinFaction?.emblem ?? '🪙')}</span>
              <strong class="recon-coin-label">${coinText}</strong>
            </div>
            <div class="recon-coin-face recon-coin-back">
              <span class="recon-coin-emblem">🪙</span>
              <strong class="recon-coin-label">LOS</strong>
            </div>
          </div>
          <div class="recon-coin-flash" aria-hidden="true"></div>
        </div>`;
    }

    const tieDetail =
      result.reason === 'type'
        ? `<p class="recon-tie-note">Remis siły. Rozstrzyga typ: <strong>Walka Wręcz &gt; Dystans &gt; Oblężenie &gt; specjalna</strong> · Wygrywa: <span class="recon-win-type">${escapeHtml(winType)}</span></p>`
        : result.reason === 'coin'
          ? '<p class="recon-tie-note recon-coin-note">Remis siły i typu. Moneta decyduje. Karty wracają na rękę.</p>'
          : '';

    comparisonMarkup = `
      <div class="recon-comparison${visibleClass}">
        <div class="recon-compare-row">
          <span class="recon-compare-str">Siła: <strong>${pBid.strength}</strong> <span class="recon-compare-op">${cmpSymbol}</span> <strong>${aBid.strength}</strong></span>
          <span class="recon-compare-types">Typ: <strong>${escapeHtml(pType)}</strong> vs <strong>${escapeHtml(aType)}</strong></span>
        </div>
        ${tieDetail}
      </div>`;

    const verdictText =
      result.winner === 'player'
        ? 'Zaczynasz bitwę'
        : 'Przeciwnik zaczyna bitwę';
    const arrowMarkup =
      result.winner === 'player'
        ? '<span class="recon-verdict-arrow" aria-hidden="true">◀</span>'
        : '<span class="recon-verdict-arrow" aria-hidden="true">▶</span>';
    verdictMarkup = `
      <div class="recon-verdict recon-verdict-${result.winner}${visibleClass}" role="status" aria-live="polite">
        ${result.winner === 'player' ? `${arrowMarkup}<strong>${verdictText}</strong>` : `<strong>${verdictText}</strong>${arrowMarkup}`}
      </div>`;
  }

  const footerButtons = !result
    ? `<button type="button" class="action-pill round-btn recon-confirm-btn" data-action="confirm-recon" ${reconSelectedCardUid ? '' : 'disabled'}>⚔️ Wyślij rekonesans</button>${reconSelectedCardUid ? '<button type="button" class="action-pill recon-cancel-btn" data-action="cancel-recon-card">↩ Zmień kartę</button>' : ''}`
    : '<button type="button" class="action-pill round-btn recon-start-btn" data-action="finish-recon">⚔️ Do bitwy</button>';

  return `
    <div class="recon-overlay" role="dialog" aria-modal="false" aria-label="Rekonesans">
      <div class="recon-panel">
        <header class="recon-header">
          <div class="recon-title-row">
            <h2>Rekonesans</h2>
            <span class="recon-faction-pill">${escapeHtml(playerFaction?.emblem ?? '🦅')} ${escapeHtml(playerSubtitle)}</span>
          </div>
          <p class="recon-rule">Wybierz kartę. Wyższa siła zaczyna bitwę (remis: typ Walka Wręcz &gt; Dystans &gt; Oblężenie &gt; specjalna; obie karty trafią na cmentarz). Remis siły i typu: rzut monetą i obie karty wracają na rękę.</p>
        </header>
        <div class="recon-arena${result?.reason === 'coin' ? ' has-coin' : ''}">
          ${renderSlot('player')}
          ${centerCoinMarkup || '<div class="recon-vs-badge" aria-hidden="true">VS</div>'}
          ${renderSlot('ai')}
        </div>
        ${comparisonMarkup}
        ${verdictMarkup}
        <footer class="recon-footer">${footerButtons}</footer>
      </div>
    </div>`;
}

export function playSelectionMarkup(
  state: BattleView,
  selectedCardUid: string | null,
  selection: PlaySelection | null,
  targeting?: BoardTargetingContext,
): string {
  if (selection?.artillerySourceUid) return '';
  if (targeting?.mode === 'medic-grave') return '';
  if (!selectedCardUid || !selection) return '';
  const selectedCard = state.sides.player.hand.find(
    (instance) => instance.uid === selectedCardUid,
  );
  if (!selectedCard) return '';
  const definition = cardDefinition(selectedCard);
  const ability = definition.ability;
  const isBluffMode = selection.playAsBluff === true;
  const isRealHiddenOrder = definition.hiddenOrder === true && !isBluffMode;
  const isRecon = definition.hiddenOrderCounter === true && !isBluffMode;
  const hasExtraPanelChoices =
    isBluffMode ||
    isRealHiddenOrder ||
    isRecon ||
    ability === 'hist_markietanka' ||
    (ability === 'hist_galeon' && state.terrainId === 'port') ||
    ability === 'hist_pasek' ||
    ability === 'hist_tatarzy_kr' ||
    ability === 'hist_herreruelos' ||
    ability === 'hist_kontrmarsz' ||
    ability === 'hist_cabinet_noir' ||
    ability === 'hist_chirurg' ||
    canPlayToReserve(state, 'player', definition) ||
    canSpendFireBoost(
      state,
      'player',
      definition,
      selection.row,
      selection.targetCardUid === 'RESERVE',
    );
  if (
    (targeting?.mode === 'card-unit' || targeting?.mode === 'salwa-unit') &&
    !hasExtraPanelChoices
  ) {
    return '';
  }
  const controls: string[] = [];

  if (!isBluffMode && !isRealHiddenOrder) {
    const availableRows = getPlayableRows(definition, state, 'player');
    if (availableRows.length > 1) {
      controls.push(
        `<div class="selection-group" aria-label="Wybierz rząd">${availableRows
          .map((row) =>
            selectionButton(
              'choose-row',
              rowName(row),
              row,
              selection.row === row,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (!isBluffMode && ability === 'hist_markietanka') {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz wsparcie">${selectionButton('choose-market', '💥 +1 Proch', 'powder', selection.marketChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-market', '🕶️ Podejrzyj odwód', 'scout', selection.marketChoice === 'scout')}</div>`,
    );
  }

  const exchangeCandidates = getHandExchangeCandidates(
    state,
    'player',
    selectedCardUid,
  );

  if (!isBluffMode && ability === 'hist_galeon' && state.terrainId === 'port') {
    const hasExchange = exchangeCandidates.length > 0;
    const noPortOption = state.sides.player.powder >= 3 && !hasExchange;
    controls.push(
      `<div class="selection-group" aria-label="Premia Portu">${selectionButton('choose-port', '💥 +1 Proch', 'powder', selection.portChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-port', '🃏 Wymień kartę', 'exchange', selection.portChoice === 'exchange', !hasExchange)}${noPortOption ? selectionButton('choose-port', '✓ Pomiń', 'skip', selection.portChoice === 'skip') : ''}</div>`,
    );
  }

  const effectTargets = isBluffMode
    ? []
    : getCardTargetCandidates(state, 'player', definition, {
        row: selection.row,
      });
  if (effectTargets.length > 0) {
    const multiTarget = isMultiTargetCard(definition, selection.volleyMode);
    const pickedCount = multiTarget
      ? (selection.targetCardUids?.length ?? 0)
      : selection.targetCardUid
        ? 1
        : 0;
    const maxTargets = multiTarget ? Math.min(2, effectTargets.length) : 1;
    const hintText = multiTarget
      ? `Kliknij podświetlone karty na planszy (${pickedCount}/${maxTargets})`
      : pickedCount > 0
        ? 'Cel wybrany na planszy — potwierdź lub kliknij inną kartę'
        : 'Kliknij podświetloną kartę celu na planszy';
    controls.push(`<span class="target-board-hint">${escapeHtml(hintText)}</span>`);
  } else if (
    !isBluffMode &&
    (ability === 'siege_dmg_2' ||
      ability === 'siege_dmg_3' ||
      ability === 'charge_dmg_2' ||
      ability === 'volley_2' ||
      ability === 'agile_boost_1' ||
      ability === 'sp_barb_ambush')
  ) {
    controls.push(
      `<span class="target-no-target-hint" role="status">Brak celu — wejdzie jako zwykła jednostka</span>`,
    );
  }

  const graveTargets =
    isBluffMode || ability === 'medic'
      ? []
      : getGraveTargetCandidates(state, 'player', definition);
  if (graveTargets.length > 0) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz jednostkę z cmentarza">${graveTargets
        .map((target) =>
          selectionButton(
            'choose-target',
            `${target.definition.name} (cmentarz, ${target.definition.str})`,
            target.uid,
            selection.targetCardUid === target.uid,
          ),
        )
        .join('')}</div>`,
    );
  } else if (!isBluffMode && ability === 'medic') {
    controls.push(
      `<span class="target-no-target-hint" role="status">Brak karty do wskrzeszenia — wejdzie jako zwykła jednostka</span>`,
    );
  }

  const discardCandidates = getHandDiscardCandidates(
    state,
    'player',
    selectedCardUid,
  );
  if (
    !isBluffMode &&
    discardCandidates.length > 0 &&
    (ability === 'hist_pasek' ||
      (ability === 'hist_tatarzy_kr' && effectTargets.length > 0))
  ) {
    controls.push(
      `<div class="selection-group" aria-label="${ability === 'hist_tatarzy_kr' ? 'Jeśli cel zginie — odrzuć kartę z ręki' : 'Wybierz kartę do odrzucenia'}">${discardCandidates
        .map((instance) =>
          selectionButton(
            'choose-discard',
            cardDefinition(instance).name,
            instance.uid,
            selection.discardCardUid === instance.uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (!isBluffMode && ability === 'hist_herreruelos' && selection.targetCardUid) {
    const positions = getHerreruelosPositions(
      state,
      'player',
      selection.targetCardUid,
    );
    if (positions.length > 0) {
      controls.push(
        `<div class="selection-group" aria-label="Wybierz pozycję">${positions
          .map((position) =>
            selectionButton(
              'choose-position',
              formatInsertionPositionLabel(position),
              position.position,
              selection.targetPosition === position.position,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (
    !isBluffMode &&
    ability === 'hist_kontrmarsz' &&
    (selection.targetCardUids?.length ?? 0) > 0
  ) {
    const positions = getCountermarchPositions(
      state,
      'player',
      selection.targetCardUids ?? [],
      selection.targetPositions,
    );
    if (positions.length > 0) {
      const missingIndex = (selection.targetPositions ?? []).findIndex(
        (pos) => pos === undefined,
      );
      const positionIndex =
        missingIndex >= 0
          ? missingIndex
          : (selection.targetPositions?.length ?? 0);
      controls.push(
        `<div class="selection-group" aria-label="Wybierz pozycję kontrmarszu">${positions
          .map((position) =>
            selectionButton(
              'choose-countermarch-position',
              formatInsertionPositionLabel(position),
              position.position,
              false,
              false,
              positionIndex,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (
    !isBluffMode &&
    ability === 'hist_galeon' &&
    selection.portChoice === 'exchange' &&
    exchangeCandidates.length > 0
  ) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${exchangeCandidates
        .map((instance) =>
          selectionButton(
            'choose-discard',
            cardDefinition(instance).name,
            instance.uid,
            selection.discardCardUid === instance.uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (!isBluffMode && ability === 'hist_cabinet_noir' && exchangeCandidates.length > 0) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${exchangeCandidates
        .map((instance) =>
          selectionButton(
            'choose-swap',
            cardDefinition(instance).name,
            instance.uid,
            selection.swapHandCardUid === instance.uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  const salwaTargets =
    !isBluffMode &&
    doesPlayTriggerSalwa(state, 'player', definition, selection.row)
      ? getCardTargetCandidates(state, 'player', definition, { salwa: true })
      : [];
  if (salwaTargets.length > 1) {
    controls.push(
      `<span class="target-board-hint">${selection.salwaTargetUid ? 'Cel Salwy wybrany na planszy' : 'Salwa: kliknij podświetlony cel na planszy'}</span>`,
    );
  }

  if (
    !isBluffMode &&
    canSpendFireBoost(
      state,
      'player',
      definition,
      selection.row,
      selection.targetCardUid === 'RESERVE',
    )
  ) {
    controls.push(
      `<div class="selection-group">${selectionButton('toggle-fire', selection.spendFireBoost ? '🔥 Ogień: WŁ. (+2)' : '🔥 Ogień: WYŁ.', undefined, selection.spendFireBoost === true)}</div>`,
    );
  }

  if (!isBluffMode && canPlayToReserve(state, 'player', definition)) {
    controls.push(
      `<div class="selection-group">${selectionButton('choose-reserve', '🕶️ Odwód → Walka Wręcz', 'close', selection.targetCardUid === 'RESERVE' && selection.row === 'close')}${selectionButton('choose-reserve', '🕶️ Odwód → Dystans', 'ranged', selection.targetCardUid === 'RESERVE' && selection.row === 'ranged')}</div>`,
    );
  }

  const blockReason =
    getFortificationPlayBlockReason(state, 'player', definition) ??
    getHiddenOrderPlayBlockReason(state, 'player', definition) ??
    getMercenaryPlayBlockReason(selectedCard);
  const canPlay =
    !blockReason &&
    isPlaySelectionComplete(
      state,
      'player',
      selectedCardUid,
      selection,
    );
  const canBluff = canPlayCardAsBluff(state, 'player', selectedCard);
  const bluffDisabledReason = !canBluff
    ? state.sides.player.hiddenOrder !== null
      ? 'Slot rozkazu jest już zajęty'
      : (getMercenaryPlayBlockReason(selectedCard) ?? 'Niedostępne')
    : null;
  const isSpy = !isBluffMode && definition.ability === 'spy';
  const targetSideLabel =
    isBluffMode || isRealHiddenOrder
      ? 'Slot rozkazu (zakryta)'
      : definition.fortification
        ? 'Slot Umocnienia'
        : isRecon && !doesReconNeedRowChoice(state, 'player')
          ? 'Slot rozkazu wroga'
          : isSpy
            ? `${rowName(selection.row)} wroga`
            : rowName(selection.row);
  const artwork = getOptionalGraphicUrl(definition.id);
  const faction = factionDefinitions.get(definition.faction);
  const enlargedArt = `<div class="card-inspect-visual${blockReason ? ' is-blocked' : ''}">
    <div class="card-inspect-art-box">
      <div class="card-art-placeholder" aria-hidden="true"><div class="card-skeleton-shimmer"></div><span class="card-placeholder-faction">${escapeHtml(faction?.emblem ?? '🃏')}</span><strong class="card-placeholder-name">${escapeHtml(definition.name)}</strong></div>
      ${artwork ? `<img class="card-art" data-card-art src="${escapeHtml(artwork)}" alt="${escapeHtml(definition.name)}" draggable="false">` : ''}
      <span class="card-inspect-str">${definition.traitor ? '🗡️' : escapeHtml(definition.str)}</span>
    </div>
  </div>`;
  const metaMarkup = `<div class="selection-meta"><span class="selection-target-row">${isBluffMode ? '🎭' : isRealHiddenOrder ? '📜' : isRecon ? '👁️' : definition.fortification ? '🛡️' : isSpy ? '🎯' : '📍'} ${isBluffMode || isRealHiddenOrder || isRecon || definition.fortification ? 'Cel' : 'Rząd'}: <b>${escapeHtml(targetSideLabel)}</b></span>${!definition.special && !definition.traitor ? `<span class="selection-card-str">Siła: <b>${escapeHtml(definition.str)}</b></span>` : ''}${definition.desc ? `<span class="selection-card-desc">${escapeHtml(definition.desc)}</span>` : ''}${blockReason ? `<span class="card-inspect-block-reason" role="note">⚠️ ${escapeHtml(blockReason)}</span>` : ''}</div>`;
  const playLabel = isBluffMode
    ? 'Zagraj jako Pusty rozkaz'
    : isRealHiddenOrder
      ? 'Zagraj jako Ukryty rozkaz'
      : 'Zagraj';
  const bluffSwitchButton =
    !definition.hiddenOrder
      ? isBluffMode
        ? `<button type="button" class="action-pill selection-option" data-action="toggle-bluff-mode" aria-label="Tryb normalny">Tryb normalny</button>`
        : `<button type="button" class="action-pill selection-option bluff-panel-btn" data-action="select-bluff" data-bluff-card-uid="${escapeHtml(selectedCard.uid)}" aria-label="Zagraj jako Pusty rozkaz"${canBluff ? '' : ' disabled'}>Zagraj jako Pusty rozkaz</button>${bluffDisabledReason ? `<span class="bluff-disabled-reason">${escapeHtml(bluffDisabledReason)}</span>` : ''}`
      : '';
  controls.push(
    `<div class="selection-group selection-actions">${selectionButton('play-selected', playLabel, undefined, false, !canPlay)}${bluffSwitchButton}${selectionButton('cancel-selection', 'Anuluj', undefined, false)}</div>`,
  );

  const previewMarkup = canPlay
    ? (() => {
        if (isBluffMode) {
          const bluffDesc = describeBluffPlay(definition);
          return `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Pusty rozkaz (blef)</strong><ul>${bluffDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`;
        }
        if (isRealHiddenOrder) {
          const orderDesc = describeHiddenOrderPlay(state, definition);
          return orderDesc
            ? `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Ukryty rozkaz</strong><ul>${orderDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`
            : '';
        }
        if (isRecon) {
          const reconDesc = describeReconPlay(state, 'player', selection.row);
          return `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Zwiad i podsłuch</strong><ul>${reconDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`;
        }
        const plannedAction = playCardAction(selectedCardUid, selection);
        const preview = previewBattleAction(state, plannedAction);
        const formatDelta = (delta: number) =>
          delta > 0 ? `+${delta}` : `${delta}`;
        const loyaltyWarnings = describeMercenaryLoyaltyWarnings(
          state,
          plannedAction,
        )
          .map(
            (warning) =>
              `<li class="preview-loyalty-warning">⚠️ ${escapeHtml(warning)}</li>`,
          )
          .join('');
        const events = preview.log
          .map(({ text }) => `<li>${escapeHtml(text)}</li>`)
          .join('');
        const logisticsDescription = describeLogisticsPlay(
          state,
          'player',
          definition,
        );
        const logistics = logisticsDescription
          ? logisticsDescription.lines
              .map((line) => `<li>${escapeHtml(line)}</li>`)
              .join('')
          : '';
        const fortificationDescription = describeFortificationPlay(
          state,
          'player',
          definition,
        );
        const fortification = fortificationDescription
          ? fortificationDescription.lines
              .map((line) => `<li>${escapeHtml(line)}</li>`)
              .join('')
          : '';
        return `<div class="action-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku</strong><span>Gracz ${formatDelta(preview.scores.delta.player)} • AI ${formatDelta(preview.scores.delta.ai)}</span>${loyaltyWarnings || events || logistics || fortification ? `<ul>${loyaltyWarnings}${fortification}${events}${logistics}</ul>` : ''}</div>`;
      })()
    : '';

  return `<div class="selection-panel card-inspect-overlay${blockReason ? ' is-card-blocked' : ''}" aria-label="Opcje zagrania">${enlargedArt}<strong>${escapeHtml(definition.name)}</strong><div class="card-inspect-body">${metaMarkup}${controls.join('')}${previewMarkup}</div></div>`;
}

