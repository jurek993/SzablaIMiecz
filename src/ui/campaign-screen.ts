import { CAMPAIGN_EDGES, CAMPAIGN_PROVINCES } from '../content/campaign';
import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  getAvailableCampaignMoves,
  type CampaignState,
} from '../game/campaign';

export interface CampaignScreenActions {
  onSelectArmy(armyId: string): void;
  onMove(targetProvinceId: string): void;
  onEndYear(): void;
  onChooseReward(cardId: string): void;
  onMenu(): void;
}

export interface CampaignScreenController {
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

function factionName(factionId: string): string {
  return (
    FACTION_DEFINITIONS.find((faction) => faction.id === factionId)?.name ??
    factionId
  );
}

export function mountCampaignScreen(
  root: HTMLElement,
  state: CampaignState,
  actions: CampaignScreenActions,
): CampaignScreenController {
  const selectedArmy = state.armies[state.playerFactionId].find(
    (army) => army.id === state.selectedArmyId,
  );
  const availableMoves = new Set(getAvailableCampaignMoves(state));
  const allPlayerArmiesMoved = state.armies[state.playerFactionId].every(
    (army) => army.movedThisTurn,
  );
  const provinceById = new Map(
    CAMPAIGN_PROVINCES.map((province) => [province.id, province]),
  );
  const provinceButtons = CAMPAIGN_PROVINCES.map((province) => {
    const siege = state.sieges.find(
      (candidate) => candidate.targetProvinceId === province.id,
    );
    const armies = Object.entries(state.armies).flatMap(
      ([factionId, factionArmies]) =>
        factionArmies
          .filter((army) => army.provinceId === province.id)
          .map(
            () =>
              `<span class="campaign-army-marker">${escapeHtml(factionId === state.playerFactionId ? '⚔' : '●')}</span>`,
          ),
    );
    const movable = availableMoves.has(province.id);
    const label = `${province.name}, ${factionName(state.ownership[province.id] ?? '')}${siege ? `, oblężenie ${siege.turns}. rok` : ''}${movable ? ', możliwy ruch' : ''}`;
    return `<button type="button" class="campaign-province faction-${escapeHtml(state.ownership[province.id] ?? 'none')}${movable ? ' is-reachable' : ''}${siege ? ' is-besieged' : ''}" data-province-id="${escapeHtml(province.id)}" aria-label="${escapeHtml(label)}" style="left:${province.x / 9}%;top:${province.y / 6}%"><span class="campaign-province-name">${escapeHtml(province.name)}</span><span class="campaign-armies">${armies.join('')}</span>${siege ? '<span class="campaign-siege-marker">🏰</span>' : ''}</button>`;
  }).join('');
  const connectionLines = CAMPAIGN_EDGES.map(([left, right]) => {
    const from = provinceById.get(left);
    const to = provinceById.get(right);
    if (!from || !to) return '';
    return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"/>`;
  }).join('');
  const armyButtons = state.armies[state.playerFactionId]
    .map((army) => {
      const province = provinceById.get(army.provinceId);
      const faction = FACTION_DEFINITIONS.find(
        (candidate) => candidate.id === state.playerFactionId,
      );
      const leader = faction?.leaders[army.leaderIndex]?.name.split(' — ')[0];
      return `<button type="button" class="campaign-army-choice${army.id === state.selectedArmyId ? ' selected' : ''}" data-army-id="${escapeHtml(army.id)}"${army.movedThisTurn || state.isOver || state.pendingReward ? ' disabled' : ''}>${escapeHtml(leader ?? 'Armia')} — ${escapeHtml(province?.name ?? army.provinceId)} · ${army.deckSize}/20 kart</button>`;
    })
    .join('');
  const season = {
    spring: 'Wiosna',
    summer: 'Lato',
    autumn: 'Jesień',
    winter: 'Zima',
  }[state.season];
  const playerOwnsAllProvinces = CAMPAIGN_PROVINCES.every(
    (province) => state.ownership[province.id] === state.playerFactionId,
  );
  const campaignEndMessage = state.isOver
    ? playerOwnsAllProvinces
      ? `👑 ZWYCIĘSTWO w roku ${state.year}! ${factionName(state.playerFactionId)} panuje nad całą Europą i Azją Mniejszą.`
      : '💀 Twoja nacja upadła. Kampania przegrana.'
    : '';
  const rewardMarkup = state.pendingReward
    ? (() => {
        const cards = state.pendingReward.cardIds.map((cardId) => {
          const card = CARD_DEFINITIONS.find(
            (candidate) =>
              candidate.id === cardId && candidate.source === 'historical',
          );
          if (!card) throw new RangeError(`Unknown campaign reward: ${cardId}`);
          return `<button type="button" class="campaign-reward-card" data-reward-card="${escapeHtml(card.id)}"><strong>${escapeHtml(card.name)}</strong><span>${escapeHtml(card.armTag ?? '')}</span><p>${escapeHtml(card.desc ?? '')}</p></button>`;
        });
        return `<div class="campaign-reward-backdrop"><section class="campaign-panel campaign-reward-dialog" role="dialog" aria-modal="true" aria-labelledby="campaignRewardTitle"><h2 id="campaignRewardTitle">🏆 Podbój ${escapeHtml(provinceById.get(state.pendingReward.provinceId)?.name ?? state.pendingReward.provinceId)} — wybierz kartę historyczną</h2><p>Ta karta zostanie na stałe odblokowana w tej kampanii.</p><div class="campaign-reward-list">${cards.join('')}</div></section></div>`;
      })()
    : '';

  root.innerHTML = `
    <section class="campaign-screen">
      <header class="campaign-header">
        <div><h1>Kampania</h1><p>${escapeHtml(factionName(state.playerFactionId))} · A.D. ${state.year} · ${season}</p></div>
        <button type="button" class="menu-btn" data-action="campaign-menu">Menu</button>
      </header>
      <div class="campaign-layout">
        <div class="campaign-map-wrap">
          <div class="campaign-map" role="group" aria-label="Mapa kampanii">
            <svg class="campaign-routes" viewBox="0 0 900 600" aria-hidden="true">${connectionLines}</svg>
            ${provinceButtons}
          </div>
        </div>
        <aside class="campaign-panel">
          <h2>Twoje armie</h2>
          <div class="campaign-armies-list">${armyButtons || '<p>Brak armii.</p>'}</div>
          <p>${selectedArmy ? 'Wybierz połączoną prowincję na mapie.' : 'Wybierz armię, aby wyznaczyć jej ruch.'}</p>
          ${campaignEndMessage ? `<p class="campaign-finished" role="status">${escapeHtml(campaignEndMessage)}</p>` : ''}
          <button type="button" class="menu-btn primary" data-action="campaign-end-year"${!state.isOver && !state.pendingReward && (allPlayerArmiesMoved || state.armies[state.playerFactionId].length === 0) ? '' : ' disabled'}>Koniec roku</button>
        </aside>
      </div>
      ${rewardMarkup}
    </section>`;

  const handleClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const rewardButton =
      event.target.closest<HTMLButtonElement>('[data-reward-card]');
    if (rewardButton?.dataset.rewardCard) {
      actions.onChooseReward(rewardButton.dataset.rewardCard);
      return;
    }
    const armyButton = event.target.closest<HTMLButtonElement>('[data-army-id]');
    if (armyButton?.dataset.armyId) {
      actions.onSelectArmy(armyButton.dataset.armyId);
      return;
    }
    const provinceButton =
      event.target.closest<HTMLButtonElement>('[data-province-id]');
    if (provinceButton?.dataset.provinceId && availableMoves.has(provinceButton.dataset.provinceId)) {
      actions.onMove(provinceButton.dataset.provinceId);
      return;
    }
    if (event.target.closest('[data-action="campaign-end-year"]')) {
      actions.onEndYear();
      return;
    }
    if (event.target.closest('[data-action="campaign-menu"]')) {
      actions.onMenu();
    }
  };
  root.addEventListener('click', handleClick);
  return {
    destroy: () => root.removeEventListener('click', handleClick),
  };
}
