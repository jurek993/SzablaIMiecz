import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { getGraphicUrl } from './artwork';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import {
  validateHistoricalSwapLimits,
  type CampaignBattle,
  type CampaignHistoricalSwaps,
  type CampaignState,
  type HistoricalSwapLimitViolation,
} from '../game/campaign';

export interface CampaignDeckDraftActions {
  onConfirm(swaps: CampaignHistoricalSwaps): void;
  onCancel(): void;
}

export interface CampaignDeckDraftController {
  destroy(): void;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

function formatSwapLimitNotice(
  violation: HistoricalSwapLimitViolation | undefined,
): string {
  switch (violation) {
    case 'artillery_faction':
      return 'Możesz wybrać maksymalnie 1 frakcyjną kartę artylerii.';
    case 'artillery_total':
      return 'Możesz wybrać maksymalnie 2 karty artylerii.';
    case 'logistics_faction':
      return 'Możesz wybrać maksymalnie 1 frakcyjną kartę logistyki.';
    case 'logistics_total':
      return 'Możesz wybrać maksymalnie 2 karty logistyki.';
    case 'fortification_total':
      return 'Możesz wybrać maksymalnie 1 Umocnienie w talii.';
    case 'mercenary_faction':
      return 'Możesz wybrać maksymalnie 1 frakcyjną kartę Najemnika.';
    case 'mercenary_total':
      return 'Możesz wybrać maksymalnie 2 karty Najemników w talii.';
    case 'hidden_order_total':
      return 'Możesz wybrać maksymalnie 1 Ukryty rozkaz w talii.';
    case 'hidden_order_counter_total':
      return 'Możesz wybrać maksymalnie 1 kartę Zwiad i podsłuch w talii.';
    case 'combined_total':
    default:
      return 'Talia może zawierać maksymalnie 2 karty artylerii, 2 logistyki, 2 Najemników, 1 Umocnienie, 1 Ukryty rozkaz, 1 Zwiad i podsłuch (po 1 frakcyjnej każdego typu) i 5 nowych kart łącznie.';
  }
}

export function mountCampaignDeckDraft(
  root: HTMLElement,
  state: CampaignState,
  battle: CampaignBattle,
  actions: CampaignDeckDraftActions,
): CampaignDeckDraftController {
  const factionSelections = [...state.historicalSwaps.faction];
  const neutralSelections = [...state.historicalSwaps.neutral];
  const factionCards = CARD_DEFINITIONS.filter(
    (card) =>
      card.source === 'historical' &&
      card.poolGroup === state.playerFactionId &&
      state.historicalUnlocks.faction.includes(card.id),
  );
  const neutralCards = CARD_DEFINITIONS.filter(
    (card) =>
      card.source === 'historical' &&
      card.poolGroup === 'neutral' &&
      state.historicalUnlocks.neutral.includes(card.id),
  );
  const opponentId =
    battle.attackerFactionId === state.playerFactionId
      ? battle.defenderFactionId
      : battle.attackerFactionId;
  const playerName =
    FACTION_DEFINITIONS.find((faction) => faction.id === state.playerFactionId)
      ?.name ?? state.playerFactionId;
  const opponentName =
    FACTION_DEFINITIONS.find((faction) => faction.id === opponentId)?.name ??
    opponentId;
  const terrainName =
    TERRAIN_DEFINITIONS.find((terrain) => terrain.id === battle.terrainId)
      ?.name ?? battle.terrainId;
  const seasonLabels = {
    spring: 'Wiosna',
    summer: 'Lato',
    autumn: 'Jesień',
    winter: 'Zima',
  };
  const seasonCards = {
    spring: 'sp_fog',
    summer: 'sp_scorch',
    autumn: 'sp_rain',
    winter: 'sp_frost',
  };
  const seasonCardName =
    CARD_DEFINITIONS.find((card) => card.id === seasonCards[state.season])
      ?.name ?? seasonCards[state.season];

  const renderCards = (
    cards: typeof factionCards,
    pool: 'faction' | 'neutral',
    selections: readonly string[],
  ): string =>
    cards
      .map((card) => {
        const selected = selections.includes(card.id);
        const value = card.special ? 'Taktyka' : `Siła ${card.str}`;
        const purseBadge = card.mercenary
          ? '<span class="merc-purse-badge merc-purse-gold" aria-label="Najemnik"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1.5 3.2c3.2 1.1 5.5 4 5.5 7.6 0 4-3.1 7.2-7 7.2s-7-3.2-7-7.2c0-3.6 2.3-6.5 5.5-7.6L9 3z" fill="currentColor"/><path d="M8.5 7.5h7" stroke="#180d04" stroke-width="1.8" stroke-linecap="round"/></svg></span>'
          : '';
        return `<button type="button" class="campaign-draft-card${selected ? ' selected' : ''}${card.mercenary ? ' draft-mercenary-card' : ''}" data-pool="${pool}" data-card-id="${escapeHtml(card.id)}" aria-pressed="${selected}">${purseBadge}<strong>${escapeHtml(card.name)}</strong><span>${escapeHtml(value)} · ${escapeHtml(card.armTag ?? '')}</span><p>${escapeHtml(card.desc ?? '')}</p></button>`;
      })
      .join('') || '<p>Brak odblokowanych kart.</p>';

  const render = (notice = ''): void => {
    root.innerHTML = `
      <section class="campaign-screen campaign-deck-draft" style="--campaign-map-art: url('${escapeHtml(getGraphicUrl('bg_camp_europe'))}')">
        <section class="campaign-panel campaign-draft-panel" aria-labelledby="campaignDraftTitle">
          <h1 id="campaignDraftTitle">Narada przed bitwą</h1>
          <p>${escapeHtml(playerName)} vs ${escapeHtml(opponentName)} · Teren: ${escapeHtml(terrainName)}</p>
          <p>Talia zachowuje ${battle.attackerFactionId === state.playerFactionId ? battle.attackerDeckSize : battle.defenderDeckSize} kart. Podmień maksymalnie 3 karty frakcyjne i 2 neutralne.</p>
          <p>Pora roku: ${seasonLabels[state.season]} · Karta sezonowa: ${escapeHtml(seasonCardName)}. Karty frakcyjne zastępują najsłabsze jednostki, a neutralne — karty specjalne poza kartą sezonu.</p>
          <h2>Pula historyczna nacji (${factionSelections.length}/3)</h2>
          <div class="campaign-draft-grid">${renderCards(factionCards, 'faction', factionSelections)}</div>
          <h2>Pula neutralna (${neutralSelections.length}/2)</h2>
          <div class="campaign-draft-grid">${renderCards(neutralCards, 'neutral', neutralSelections)}</div>
          <p class="campaign-draft-notice" role="status">${escapeHtml(notice)}</p>
          <div class="campaign-draft-actions">
            <button type="button" class="menu-btn" data-action="campaign-draft-cancel">Cofnij</button>
            <button type="button" class="menu-btn primary" data-action="campaign-draft-confirm">Zatwierdź talię</button>
          </div>
        </section>
      </section>`;
  };

  const handleClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const cardButton = event.target.closest<HTMLButtonElement>(
      '[data-pool][data-card-id]',
    );
    if (cardButton?.dataset.cardId) {
      const pool = cardButton.dataset.pool;
      const selections =
        pool === 'faction' ? factionSelections : neutralSelections;
      const limit = pool === 'faction' ? 3 : 2;
      const existing = selections.indexOf(cardButton.dataset.cardId);
      if (existing >= 0) {
        selections.splice(existing, 1);
        render();
      } else if (selections.length < limit) {
        const nextSwaps: CampaignHistoricalSwaps = {
          faction:
            pool === 'faction'
              ? [...factionSelections, cardButton.dataset.cardId]
              : [...factionSelections],
          neutral:
            pool === 'neutral'
              ? [...neutralSelections, cardButton.dataset.cardId]
              : [...neutralSelections],
        };
        const swapLimits = validateHistoricalSwapLimits(
          state.playerFactionId,
          nextSwaps,
        );
        if (!swapLimits.valid) {
          render(formatSwapLimitNotice(swapLimits.violation));
          return;
        }
        selections.push(cardButton.dataset.cardId);
        render();
      } else {
        render(`Możesz wybrać maksymalnie ${limit} kart.`);
      }
      return;
    }
    if (event.target.closest('[data-action="campaign-draft-confirm"]')) {
      const swaps: CampaignHistoricalSwaps = {
        faction: [...factionSelections],
        neutral: [...neutralSelections],
      };
      const swapLimits = validateHistoricalSwapLimits(
        state.playerFactionId,
        swaps,
      );
      if (!swapLimits.valid) {
        render(formatSwapLimitNotice(swapLimits.violation));
        return;
      }
      actions.onConfirm(swaps);
      return;
    }
    if (event.target.closest('[data-action="campaign-draft-cancel"]')) {
      actions.onCancel();
    }
  };

  render();
  root.addEventListener('click', handleClick);
  return {
    destroy: () => root.removeEventListener('click', handleClick),
  };
}
