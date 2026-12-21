import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import type { BattleSeason } from '../game/battle';
import { getGraphicUrl } from './artwork';

const playableFactions = FACTION_DEFINITIONS.filter(
  (faction) => faction.playable !== false,
);

const battleBoards = [
  {
    id: 'poland',
    name: 'Dwór Rzeczypospolitej',
    emblem: '🦅',
    artwork: 'bg_board_poland',
    description: 'Stary polski dąb w blasku świec i jesiennych liści.',
  },
  {
    id: 'france',
    name: 'Wersal — Sala Rady',
    emblem: '⚜️',
    artwork: 'bg_board_france',
    description: 'Królewski granat, lilie Burbonów i dworski pył.',
  },
  {
    id: 'spain',
    name: 'Escorial i Galeony',
    emblem: '✝️',
    artwork: 'bg_board_spain',
    description: 'Karmazynowy stół konkwistadorów i blask złota.',
  },
  {
    id: 'ottoman',
    name: 'Namiot Wezyra',
    emblem: '☪️',
    artwork: 'bg_board_ottoman',
    description: 'Purpurowe kobierce, lampiony i wschodnia aura.',
  },
  {
    id: 'classic',
    name: 'Karczma XVII wieku',
    emblem: '🪵',
    artwork: 'bg_table',
    description: 'Klasyczny, ciemny blat wojenny bez barw frakcji.',
  },
] as const;

const setupSteps = [
  'Wybierz Mocarstwo',
  'Wybierz Stół Bitewny',
  'Wybierz Bohatera',
  'Wybierz Przeciwnika',
] as const;
const setupStepLabels: Record<(typeof setupSteps)[number], string> = {
  'Wybierz Mocarstwo': 'Mocarstwo',
  'Wybierz Stół Bitewny': 'Stół Bitewny',
  'Wybierz Bohatera': 'Bohater',
  'Wybierz Przeciwnika': 'Przeciwnik',
};

export interface BattleSetupSelection {
  playerFactionId: string;
  playerLeaderId: string;
  aiFactionId?: string;
  boardId: string;
  terrainId: string;
  season: BattleSeason | undefined;
}

export interface BattleSetupScreenActions {
  onStart(selection: BattleSetupSelection): void;
  onMenu(): void;
}

export interface BattleSetupScreenController {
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

function isBattleSeason(value: string): value is BattleSeason {
  return (
    value === 'spring' ||
    value === 'summer' ||
    value === 'autumn' ||
    value === 'winter'
  );
}

export function mountBattleSetupScreen(
  root: HTMLElement,
  actions: BattleSetupScreenActions,
): BattleSetupScreenController {
  const firstFaction = playableFactions[0];
  if (!firstFaction) throw new RangeError('No playable factions are available');
  let step = 0;
  let playerFactionId = firstFaction.id;
  let playerLeaderId = firstFaction.leaders[0]?.id;
  let aiFactionId = 'random';
  let boardId = firstFaction.id;
  let boardLockedByUser = false;
  let terrainId = 'plain';
  let season: BattleSeason | undefined;

  if (!playerLeaderId) {
    throw new RangeError(`No commander found for faction: ${playerFactionId}`);
  }

  const selectedFaction = () => {
    const faction = playableFactions.find(
      (candidate) => candidate.id === playerFactionId,
    );
    if (!faction) throw new RangeError(`Unknown faction: ${playerFactionId}`);
    return faction;
  };

  const render = (): void => {
    const faction = selectedFaction();
    const currentBoard = battleBoards.find((board) => board.id === boardId);
    if (!currentBoard) throw new RangeError(`Unknown battle table: ${boardId}`);
    const opponentChoices = playableFactions.filter(
      (candidate) => candidate.id !== playerFactionId,
    );
    const stageContent = [
      `<div class="battle-setup-intro"><h2>I. ${setupSteps[0]}</h2><p>Każda nacja ma własne zdolności, karty i styl walki.</p></div><div class="setup-faction-grid">${playableFactions
        .map(
          (candidate) => `<button type="button" class="setup-choice setup-faction-choice${candidate.id === playerFactionId ? ' selected' : ''}" data-setup-faction="${escapeHtml(candidate.id)}" aria-pressed="${candidate.id === playerFactionId}" style="--choice-art: url('${escapeHtml(getGraphicUrl(candidate.heroArt))}')"><span class="setup-choice-top">${escapeHtml(candidate.emblem)} ${candidate.id === playerFactionId ? '✓ Wybrano' : ''}</span><strong>${escapeHtml(candidate.name)}</strong><span>${escapeHtml(candidate.nativeAbility.shortTag)}</span><small>${escapeHtml(candidate.perk)}</small></button>`,
        )
        .join('')}</div>`,
      `<div class="battle-setup-intro"><h2>II. ${setupSteps[1]}</h2><p>Wybierz ilustrację i paletę blatu bitewnego.</p></div><div class="setup-board-grid">${battleBoards
        .map(
          (board) => `<button type="button" class="setup-choice setup-board-choice${board.id === boardId ? ' selected' : ''}" data-setup-board="${board.id}" aria-pressed="${board.id === boardId}" style="--choice-art: url('${escapeHtml(getGraphicUrl(board.artwork))}')"><span class="setup-choice-top">${board.emblem} ${board.id === faction.id ? 'Stół nacji' : ''}</span><strong>${escapeHtml(board.name)}</strong><small>${escapeHtml(board.description)}</small></button>`,
        )
        .join('')}</div>`,
      `<div class="battle-setup-intro"><h2>III. ${setupSteps[2]}</h2><p>${escapeHtml(faction.emblem)} ${escapeHtml(faction.name)} — wybierz dowódcę na tę bitwę.</p></div><div class="setup-leader-grid">${faction.leaders
        .map(
          (leader) => `<button type="button" class="setup-choice setup-leader-choice${leader.id === playerLeaderId ? ' selected' : ''}" data-setup-leader="${escapeHtml(leader.id)}" aria-pressed="${leader.id === playerLeaderId}" style="--choice-art: url('${escapeHtml(getGraphicUrl(faction.heroArt))}')"><span class="setup-choice-top">👑 ${leader.id === playerLeaderId ? 'Wybrany' : 'Dowódca'}</span><strong>${escapeHtml(leader.name.split(' — ')[0] ?? leader.name)}</strong><small>${escapeHtml(leader.desc)}</small></button>`,
        )
        .join('')}</div>`,
      `<div class="battle-setup-intro"><h2>IV. ${setupSteps[3]}</h2><p>Wskaż wrogie mocarstwo lub zdaj się na los.</p></div><div class="setup-opponent-grid"><button type="button" class="setup-choice setup-opponent-choice${aiFactionId === 'random' ? ' selected' : ''}" data-setup-opponent="random" aria-pressed="${aiFactionId === 'random'}"><span class="setup-choice-top">🎲 ${aiFactionId === 'random' ? '✓ Wybrano' : 'Losowanie'}</span><strong>Losowy Przeciwnik (AI)</strong><small>Niespodzianka — bitwa wylosuje jedno z pozostałych mocarstw.</small></button>${opponentChoices
        .map(
          (candidate) => `<button type="button" class="setup-choice setup-opponent-choice${candidate.id === aiFactionId ? ' selected' : ''}" data-setup-opponent="${escapeHtml(candidate.id)}" aria-pressed="${candidate.id === aiFactionId}" style="--choice-art: url('${escapeHtml(getGraphicUrl(candidate.heroArt))}')"><span class="setup-choice-top">${escapeHtml(candidate.emblem)} ${candidate.id === aiFactionId ? 'Wróg' : ''}</span><strong>${escapeHtml(candidate.name)}</strong><small>${escapeHtml(candidate.nativeAbility.shortTag)}</small></button>`,
        )
        .join('')}</div><div class="setup-battle-options"><label>Teren<select data-setup-terrain>${TERRAIN_DEFINITIONS.map((terrain) => `<option value="${escapeHtml(terrain.id)}"${terrain.id === terrainId ? ' selected' : ''}>${escapeHtml(terrain.icon)} ${escapeHtml(terrain.name)}</option>`).join('')}</select></label><label>Pora roku<select data-setup-season><option value="random"${season === undefined ? ' selected' : ''}>Losowa</option><option value="spring"${season === 'spring' ? ' selected' : ''}>🌸 Wiosna</option><option value="summer"${season === 'summer' ? ' selected' : ''}>☀️ Lato</option><option value="autumn"${season === 'autumn' ? ' selected' : ''}>🍂 Jesień</option><option value="winter"${season === 'winter' ? ' selected' : ''}>❄️ Zima</option></select></label></div><aside class="setup-dossier"><img data-setup-dossier-art src="${escapeHtml(getGraphicUrl(faction.heroArt))}" alt=""><div class="setup-dossier-art-placeholder" hidden><span>${escapeHtml(faction.emblem)}</span><strong>${escapeHtml(faction.name)}</strong></div><div><span>ODPRAWA BITEWNA</span><strong>${escapeHtml(faction.name)} · ${escapeHtml(currentBoard.name)}</strong><small>${escapeHtml(faction.leaders.find((leader) => leader.id === playerLeaderId)?.name.split(' — ')[0] ?? 'Dowódca')} kontra ${escapeHtml(playableFactions.find((candidate) => candidate.id === aiFactionId)?.name ?? 'Losowy przeciwnik')}</small></div></aside>`,
    ];

    root.innerHTML = `<section class="battle-setup-screen" style="--setup-art: url('${escapeHtml(getGraphicUrl(currentBoard.artwork))}')"><header class="battle-setup-header"><button type="button" class="setup-back-btn" data-setup-action="menu">← Menu</button><div><h1>Szablą i muszkietem — Bitwa</h1><p>Przygotowanie bitwy · etap ${step + 1} z ${setupSteps.length}</p></div><img src="${escapeHtml(getGraphicUrl('logo_sim'))}" alt=""></header><nav class="battle-setup-stepper" aria-label="Etapy przygotowania bitwy">${setupSteps
      .map(
        (title, index) => `<button type="button" class="${index === step ? 'active' : ''}" data-setup-step="${index}" aria-current="${index === step ? 'step' : 'false'}"><span>${index + 1}</span><span>${escapeHtml(setupStepLabels[title])}</span></button>`,
      )
      .join('')}</nav><main class="battle-setup-stage">${stageContent[step]}</main><footer class="battle-setup-footer">${step === 0 ? '<span class="setup-footer-spacer"></span>' : '<button type="button" class="setup-nav-btn" data-setup-action="previous">◀ Wstecz</button>'}<span>${escapeHtml(faction.emblem)} ${escapeHtml(faction.name)} · ${escapeHtml(currentBoard.name)}</span><button type="button" class="setup-nav-btn primary" data-setup-action="${step === setupSteps.length - 1 ? 'start' : 'next'}">${step === setupSteps.length - 1 ? '⚔️ Rozpocznij bitwę' : ['Dalej: Stół ▶', 'Dalej: Bohater ▶', 'Dalej: Wróg ▶'][step]}</button></footer></section>`;
  };

  const handleClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('[data-setup-action], [data-setup-step], [data-setup-faction], [data-setup-board], [data-setup-leader], [data-setup-opponent]');
    if (!control || !root.contains(control)) return;

    if (control.dataset.setupFaction) {
      playerFactionId = control.dataset.setupFaction;
      const faction = selectedFaction();
      const firstLeaderId = faction.leaders[0]?.id;
      if (!firstLeaderId) {
        throw new RangeError(`No commander found for faction: ${playerFactionId}`);
      }
      playerLeaderId = firstLeaderId;
      if (aiFactionId === playerFactionId) aiFactionId = 'random';
      if (!boardLockedByUser) boardId = playerFactionId;
      render();
      return;
    }
    if (control.dataset.setupBoard) {
      boardId = control.dataset.setupBoard;
      boardLockedByUser = true;
      render();
      return;
    }
    if (control.dataset.setupLeader) {
      playerLeaderId = control.dataset.setupLeader;
      render();
      return;
    }
    if (control.dataset.setupOpponent) {
      aiFactionId = control.dataset.setupOpponent;
      render();
      return;
    }
    if (control.dataset.setupStep !== undefined) {
      step = Number(control.dataset.setupStep);
      render();
      return;
    }

    switch (control.dataset.setupAction) {
      case 'menu':
        actions.onMenu();
        return;
      case 'previous':
        if (step === 0) actions.onMenu();
        else {
          step--;
          render();
        }
        return;
      case 'next':
        step = Math.min(step + 1, setupSteps.length - 1);
        render();
        return;
      case 'start': {
        const terrainSelect =
          root.querySelector<HTMLSelectElement>('[data-setup-terrain]');
        const seasonSelect =
          root.querySelector<HTMLSelectElement>('[data-setup-season]');
        if (!terrainSelect || !seasonSelect) {
          throw new Error('Battle setup controls are missing');
        }
        terrainId = terrainSelect.value;
        season = isBattleSeason(seasonSelect.value)
          ? seasonSelect.value
          : undefined;
        actions.onStart({
          playerFactionId,
          playerLeaderId,
          aiFactionId: aiFactionId === 'random' ? undefined : aiFactionId,
          boardId,
          terrainId,
          season,
        });
      }
    }
  };

  const handleChange = (event: Event): void => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    if (event.target.matches('[data-setup-terrain]')) {
      terrainId = event.target.value;
    } else if (event.target.matches('[data-setup-season]')) {
      season = isBattleSeason(event.target.value)
        ? event.target.value
        : undefined;
    }
  };

  const handleImageError = (event: Event): void => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.hasAttribute('data-setup-dossier-art')) return;
    image.hidden = true;
    const placeholder = image.parentElement?.querySelector<HTMLElement>('.setup-dossier-art-placeholder');
    if (placeholder) placeholder.hidden = false;
  };

  root.addEventListener('click', handleClick);
  root.addEventListener('change', handleChange);
  root.addEventListener('error', handleImageError, true);
  render();
  return {
    destroy: () => {
      root.removeEventListener('click', handleClick);
      root.removeEventListener('change', handleChange);
      root.removeEventListener('error', handleImageError, true);
    },
  };
}
