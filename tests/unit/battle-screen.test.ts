import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
} from '../../src/game/battle';
import { scoreBattleRow, scoreBattleSide } from '../../src/game/scoring';
import { renderBattleScreen } from '../../src/ui/battle-screen';

describe('engine-backed battle screen', () => {
  it('renders the legacy board structure with scores from the engine', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'player-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
    });
    const played = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-unit',
      row: 'close',
    }).state;
    const html = renderBattleScreen(played);

    expect(html).toContain('<section id="gameScreen" class="screen active">');
    expect(html).toContain('id="cards-player-close"');
    expect(html).toContain(unit.name);
    expect(html).toContain(`id="playerTotalScore" data-score="${scoreBattleSide(played, 'player')}">${scoreBattleSide(played, 'player')}</div>`);
    expect(html).toContain(`id="pts-player-close" data-score="${scoreBattleRow(played, 'player', 'close').total}">${scoreBattleRow(played, 'player', 'close').total}</span>`);
  });

  it('does not render inline event handlers', () => {
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(renderBattleScreen(state)).not.toMatch(/\bon(?:click|input|change)\s*=/i);
  });
});
