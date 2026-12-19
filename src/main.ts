import './ui/styles.css';
import { chooseAiAction } from './ai/engine-ai';
import { applyBattleAction, type BattleEvent } from './game/battle';
import { createStandardBattleState } from './game/battle-setup';
import {
  mountBattleScreen,
  type BattleScreenController,
} from './ui/battle-screen';

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) {
  throw new Error('Missing application root element.');
}
const root: HTMLElement = appRoot;

function renderMainMenu(): void {
  root.innerHTML = `
    <section id="mainMenu" class="main-menu">
      <div class="main-menu-panel">
        <h1>Szablą i muszkietem</h1>
        <button type="button" class="menu-btn primary" data-action="start-game">
          ⚔️ Rozpocznij rozgrywkę
        </button>
      </div>
    </section>`;
}

renderMainMenu();

function createSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const seed = values[0];
  if (seed === undefined) {
    throw new RangeError('Could not generate a battle seed');
  }
  return seed;
}

function startBattle(): void {
  let state = createStandardBattleState(createSeed());
  const controller: BattleScreenController = mountBattleScreen(
    root,
    state,
    (action) => {
      const events: BattleEvent[] = [];
      let result = applyBattleAction(state, action);
      state = result.state;
      events.push(...result.events);
      let aiActions = 0;
      while (state.activePlayer === 'ai' && state.phase === 'AI_TURN') {
        if (aiActions >= 256) {
          throw new RangeError('AI turn exceeded 256 actions');
        }
        aiActions++;
        result = applyBattleAction(
          state,
          chooseAiAction(state, 'ai'),
        );
        state = result.state;
        events.push(...result.events);
      }
      return { state, events };
    },
    () => {
      controller.destroy();
      renderMainMenu();
      root.addEventListener('click', handleStart);
    },
  );
}

const handleStart = (event: MouseEvent): void => {
  if (!(event.target instanceof Element)) return;
  if (!event.target.closest('[data-action="start-game"]')) return;
  root.removeEventListener('click', handleStart);
  startBattle();
};

root.addEventListener('click', handleStart);

