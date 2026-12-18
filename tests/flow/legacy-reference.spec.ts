import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type SelfTestCheck = { name: string; ok: boolean; info: string };
type LegacyReferenceWindow = Window & { runGameSelfTest: () => SelfTestCheck[] };

test('loads the immutable legacy reference and passes its stable self-test checks', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referenceUrl = pathToFileURL(resolve(process.cwd(), 'legacy/game-reference.html')).href;
  await page.goto(referenceUrl);

  await expect(page).toHaveTitle('Szablą i muszkietem v36 | QFL Studio');
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as LegacyReferenceWindow).runGameSelfTest))
    .toBe('function');

  const checks = await page.evaluate(() => (window as unknown as LegacyReferenceWindow).runGameSelfTest());
  const stableCheckNames = [
    'Zasoby graficzne i WAV',
    'Generator talii (5 frakcji)',
    'Moduł Kampanii (35 prowincji)',
    'Błędy startowe JS',
  ];
  const stableChecks = checks.filter((check) => stableCheckNames.includes(check.name));

  expect(stableChecks.map((check) => check.name)).toEqual(stableCheckNames);
  expect(stableChecks.every((check) => check.ok)).toBe(true);
  expect(stableChecks.find((check) => check.name === 'Generator talii (5 frakcji)')?.info).toBe(
    'PO:20 FR:20 SP:20 OT:20 BA:20',
  );
  expect(stableChecks.find((check) => check.name === 'Zasoby graficzne i WAV')?.info).toMatch(/^\d+ grafik, \d+ WAV$/);
  expect(stableChecks.find((check) => check.name === 'Błędy startowe JS')?.info).toBe('Brak (0 błędów)');
  expect(pageErrors).toEqual([]);
});

test('Tyfus obozowy characterizes the selected ranged row without immediate kills', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = { uid: string; damage: number; [key: string]: unknown };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      grave: Card[];
      morale: { close: number; ranged: number; siege: number };
      rowDebuff: { close: number; ranged: number; siege: number };
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        terrain: string;
        uidSeq: number;
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: string, card: { [key: string]: unknown }) => number;
      executeCardEffect: (actor: 'player', card: { [key: string]: unknown }, row: 'ranged') => unknown;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'PLAYER_TURN';
    state.terrain = 'plain';
    state.player = win.makeSide('poland', 0);
    state.ai = win.makeSide('ottoman', 0);

    const playerUnit = { uid: 'test-player-unit', name: 'Test unit', str: 5, row: 'ranged', bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' };
    const playerHero = { uid: 'test-player-hero', name: 'Test hero', str: 7, row: 'ranged', bonus: 0, damage: 0, hero: true, special: false, traitor: false, ability: 'test_hero' };
    const aiUnit = { uid: 'test-ai-unit', name: 'Test enemy unit', str: 5, row: 'ranged', bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' };
    const aiHero = { uid: 'test-ai-hero', name: 'Test enemy hero', str: 7, row: 'ranged', bonus: 0, damage: 0, hero: true, special: false, traitor: false, ability: 'test_hero' };

    state.player.board.ranged = [playerUnit, playerHero];
    state.ai.board.ranged = [aiUnit, aiHero];

    const before = {
      playerUnit: win.calcCardStrength(state.player, 'ranged', playerUnit),
      playerHero: win.calcCardStrength(state.player, 'ranged', playerHero),
      aiUnit: win.calcCardStrength(state.ai, 'ranged', aiUnit),
      aiHero: win.calcCardStrength(state.ai, 'ranged', aiHero),
      playerMorale: state.player.morale.ranged,
      aiMorale: state.ai.morale.ranged,
      playerDebuff: state.player.rowDebuff.ranged,
      aiDebuff: state.ai.rowDebuff.ranged,
      playerBoardUids: state.player.board.ranged.map((card) => card.uid),
      aiBoardUids: state.ai.board.ranged.map((card) => card.uid),
    };

    const tyfus = { uid: 'test-tyfus', name: 'Tyfus obozowy', str: 0, row: 'special', special: true, traitor: false, hero: false, ability: 'hist_tyfus', bonus: 0, damage: 0 };
    win.executeCardEffect('player', tyfus, 'ranged');

    return {
      before,
      after: {
        playerUnit: win.calcCardStrength(state.player, 'ranged', playerUnit),
        playerHero: win.calcCardStrength(state.player, 'ranged', playerHero),
        aiUnit: win.calcCardStrength(state.ai, 'ranged', aiUnit),
        aiHero: win.calcCardStrength(state.ai, 'ranged', aiHero),
        playerMorale: state.player.morale.ranged,
        aiMorale: state.ai.morale.ranged,
        playerDebuff: state.player.rowDebuff.ranged,
        aiDebuff: state.ai.rowDebuff.ranged,
        playerBoardUids: state.player.board.ranged.map((card) => card.uid),
        aiBoardUids: state.ai.board.ranged.map((card) => card.uid),
        playerGraveUids: state.player.grave.map((card) => card.uid),
        aiGraveUids: state.ai.grave.map((card) => card.uid),
        playerUnitDamage: playerUnit.damage,
        playerHeroDamage: playerHero.damage,
        aiUnitDamage: aiUnit.damage,
        aiHeroDamage: aiHero.damage,
      },
    };
  });

  expect(result.before.playerUnit).toBe(5);
  expect(result.before.aiUnit).toBe(5);
  expect(result.before.playerHero).toBe(7);
  expect(result.before.aiHero).toBe(7);
  expect(result.before.playerMorale).toBe(0);
  expect(result.before.aiMorale).toBe(0);

  expect(result.after.playerDebuff).toBe(1);
  expect(result.after.aiDebuff).toBe(1);
  expect(result.after.playerUnit).toBe(4);
  expect(result.after.aiUnit).toBe(4);
  expect(result.after.playerHero).toBe(7);
  expect(result.after.aiHero).toBe(7);
  expect(result.after.playerMorale).toBe(-1);
  expect(result.after.aiMorale).toBe(-1);

  expect(result.after.playerBoardUids).toEqual(result.before.playerBoardUids);
  expect(result.after.aiBoardUids).toEqual(result.before.aiBoardUids);
  expect(result.after.playerGraveUids).not.toContain('test-player-unit');
  expect(result.after.playerGraveUids).not.toContain('test-player-hero');
  expect(result.after.aiGraveUids).not.toContain('test-ai-unit');
  expect(result.after.aiGraveUids).not.toContain('test-ai-hero');
  expect([result.after.playerUnitDamage, result.after.playerHeroDamage, result.after.aiUnitDamage, result.after.aiHeroDamage]).toEqual([0, 0, 0, 0]);
  expect(pageErrors).toEqual([]);
});

test('Kozacy zaporoscy characterize their current terrain strength bonus', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const strengths = await page.evaluate(() => {
    type Side = {
      board: { close: object[]; ranged: object[]; siege: object[] };
      morale: { close: number; ranged: number; siege: number };
      rowDebuff: { close: number; ranged: number; siege: number };
      horn: { close: boolean; ranged: boolean; siege: boolean };
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: 'ranged', card: { [key: string]: unknown }) => number;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.player = win.makeSide('ottoman', 0);
    state.ai = win.makeSide('poland', 0);
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player.morale = { close: 0, ranged: 0, siege: 0 };
    state.player.rowDebuff = { close: 0, ranged: 0, siege: 0 };
    state.player.horn = { close: false, ranged: false, siege: false };

    const kozacy = {
      uid: 'test-kozacy-zap',
      name: 'Kozacy zaporoscy',
      str: 5,
      row: 'agile',
      ability: 'hist_kozacy_zap',
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
    };
    state.player.board.ranged = [kozacy];

    const result: Record<string, number> = {};
    for (const terrain of ['plain', 'river', 'forest']) {
      state.terrain = terrain;
      result[terrain] = win.calcCardStrength(state.player, 'ranged', kozacy);
    }
    return result;
  });

  expect(strengths).toEqual({ plain: 5, river: 7, forest: 7 });
  expect(pageErrors).toEqual([]);
});

test('Róg Dowódcy characterizes its selected row bonus for units but not heroes', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = { uid: string; str: number; damage: number; [key: string]: unknown };
    type Row = 'close' | 'ranged' | 'siege';
    type Side = {
      board: Record<Row, Card[]>;
      grave: Card[];
      horn: Record<Row, boolean>;
      morale: Record<Row, number>;
      rowDebuff: Record<Row, number>;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: Row, card: Card) => number;
      calcRowScore: (side: Side, row: Row) => number;
      executeCardEffect: (actor: 'player', card: Card, row: Row) => string;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'PLAYER_TURN';
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('ottoman', 0);
    state.ai = win.makeSide('ottoman', 0);

    const playerUnit = { uid: 'test-player-unit', name: 'Test unit', str: 5, row: 'ranged', bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' };
    const playerHero = { uid: 'test-player-hero', name: 'Test hero', str: 7, row: 'ranged', bonus: 0, damage: 0, hero: true, special: false, traitor: false, ability: 'test_hero' };
    const otherRowUnit = { uid: 'test-player-close-unit', name: 'Other row unit', str: 3, row: 'close', bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' };
    const aiUnit = { uid: 'test-ai-unit', name: 'Enemy unit', str: 4, row: 'ranged', bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' };
    const aiHero = { uid: 'test-ai-hero', name: 'Enemy hero', str: 9, row: 'ranged', bonus: 0, damage: 0, hero: true, special: false, traitor: false, ability: 'test_hero' };
    state.player.board.ranged = [playerUnit, playerHero];
    state.player.board.close = [otherRowUnit];
    state.ai.board.ranged = [aiUnit, aiHero];

    const before = {
      playerUnit: win.calcCardStrength(state.player, 'ranged', playerUnit),
      playerHero: win.calcCardStrength(state.player, 'ranged', playerHero),
      otherRowUnit: win.calcCardStrength(state.player, 'close', otherRowUnit),
      aiUnit: win.calcCardStrength(state.ai, 'ranged', aiUnit),
      aiHero: win.calcCardStrength(state.ai, 'ranged', aiHero),
      playerRangedScore: win.calcRowScore(state.player, 'ranged'),
      playerCloseScore: win.calcRowScore(state.player, 'close'),
      aiRangedScore: win.calcRowScore(state.ai, 'ranged'),
    };
    const horn = { uid: 'test-horn', name: 'Róg Dowódcy', str: 0, row: 'special', bonus: 0, damage: 0, hero: false, special: true, traitor: false, ability: 'horn' };
    const popup = win.executeCardEffect('player', horn, 'ranged');

    return {
      popup,
      before,
      after: {
        playerUnit: win.calcCardStrength(state.player, 'ranged', playerUnit),
        playerHero: win.calcCardStrength(state.player, 'ranged', playerHero),
        otherRowUnit: win.calcCardStrength(state.player, 'close', otherRowUnit),
        aiUnit: win.calcCardStrength(state.ai, 'ranged', aiUnit),
        aiHero: win.calcCardStrength(state.ai, 'ranged', aiHero),
        playerRangedScore: win.calcRowScore(state.player, 'ranged'),
        playerCloseScore: win.calcRowScore(state.player, 'close'),
        aiRangedScore: win.calcRowScore(state.ai, 'ranged'),
        playerHorn: state.player.horn,
        aiHorn: state.ai.horn,
        playerBoardUids: {
          close: state.player.board.close.map((card) => card.uid),
          ranged: state.player.board.ranged.map((card) => card.uid),
        },
        aiBoardUids: state.ai.board.ranged.map((card) => card.uid),
        playerGraveUids: state.player.grave.map((card) => card.uid),
        aiGraveUids: state.ai.grave.map((card) => card.uid),
        damages: [playerUnit.damage, playerHero.damage, otherRowUnit.damage, aiUnit.damage, aiHero.damage],
      },
    };
  });

  expect(result.before).toEqual({
    playerUnit: 5,
    playerHero: 7,
    otherRowUnit: 3,
    aiUnit: 4,
    aiHero: 9,
    playerRangedScore: 12,
    playerCloseScore: 3,
    aiRangedScore: 13,
  });
  expect(result.popup).toBe('📯 +2');
  expect(result.after.playerHorn).toEqual({ close: false, ranged: true, siege: false });
  expect(result.after.aiHorn).toEqual({ close: false, ranged: false, siege: false });
  expect(result.after.playerUnit).toBe(7);
  expect(result.after.playerHero).toBe(7);
  expect(result.after.otherRowUnit).toBe(3);
  expect(result.after.aiUnit).toBe(4);
  expect(result.after.aiHero).toBe(9);
  expect(result.after.playerRangedScore).toBe(14);
  expect(result.after.playerCloseScore).toBe(3);
  expect(result.after.aiRangedScore).toBe(13);
  expect(result.after.playerBoardUids).toEqual({
    close: ['test-player-close-unit'],
    ranged: ['test-player-unit', 'test-player-hero'],
  });
  expect(result.after.aiBoardUids).toEqual(['test-ai-unit', 'test-ai-hero']);
  expect(result.after.playerGraveUids).toEqual(['test-horn']);
  expect(result.after.aiGraveUids).toEqual([]);
  expect(result.after.damages).toEqual([0, 0, 0, 0, 0]);
  expect(pageErrors).toEqual([]);
});

test('ordinary weather affects only its row, spares heroes, and clears directly with Czyste Niebo', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Row = 'close' | 'ranged' | 'siege';
    type Card = { uid: string; str: number; damage: number; hero: boolean; [key: string]: unknown };
    type Side = {
      board: Record<Row, Card[]>;
      grave: Card[];
      morale: Record<Row, number>;
      rowDebuff: Record<Row, number>;
      horn: Record<Row, boolean>;
      [key: string]: unknown;
    };
    type Weather = { frost: boolean; fog: boolean; rain: boolean };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        season: string;
        terrain: string;
        weather: Weather;
        [key: string]: unknown;
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: Row, card: Card) => number;
      executeCardEffect: (actor: 'player', card: Card, row: Row) => string;
    };

    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    const rows: Row[] = ['close', 'ranged', 'siege'];
    state.player = win.makeSide('ottoman', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state._dryRun = true;

    for (const side of [state.player, state.ai]) {
      side.morale = { close: 0, ranged: 0, siege: 0 };
      side.rowDebuff = { close: 0, ranged: 0, siege: 0 };
      side.horn = { close: false, ranged: false, siege: false };
      for (const row of rows) {
        side.board[row] = [
          { uid: `${row}-unit`, name: 'Test unit', str: 5, row, bonus: 0, damage: 0, hero: false, special: false, traitor: false, ability: 'test_unit' },
          { uid: `${row}-hero`, name: 'Test hero', str: 9, row, bonus: 0, damage: 0, hero: true, special: false, traitor: false, ability: 'test_hero' },
        ];
      }
    }

    const snapshot = () => ({
      weather: { ...state.weather },
      strengths: Object.fromEntries(rows.map((row) => {
        const player = state.player.board[row];
        const ai = state.ai.board[row];
        return [row, {
          playerUnit: win.calcCardStrength(state.player, row, player[0]),
          playerHero: win.calcCardStrength(state.player, row, player[1]),
          aiUnit: win.calcCardStrength(state.ai, row, ai[0]),
          aiHero: win.calcCardStrength(state.ai, row, ai[1]),
        }];
      })),
    });

    const snapshots: Record<string, ReturnType<typeof snapshot>> = { before: snapshot() };
    for (const [ability, label] of [
      ['weather_frost', 'frost'],
      ['weather_fog', 'fog'],
      ['weather_rain', 'rain'],
    ]) {
      const card: Card = {
        uid: `test-${label}`, name: `Test ${label}`, str: 0, row: 'special', bonus: 0, damage: 0,
        hero: false, special: true, traitor: false, ability,
      };
      win.executeCardEffect('player', card, 'close');
      snapshots[label] = snapshot();
    }

    const clearSky: Card = {
      uid: 'test-clear-sky', name: 'Test clear sky', str: 0, row: 'special', bonus: 0, damage: 0,
      hero: false, special: true, traitor: false, ability: 'weather_clear',
    };
    win.executeCardEffect('player', clearSky, 'close');
    snapshots.clear = snapshot();
    return snapshots;
  });

  const baselineStrengths = {
    close: { playerUnit: 5, playerHero: 9, aiUnit: 5, aiHero: 9 },
    ranged: { playerUnit: 5, playerHero: 9, aiUnit: 5, aiHero: 9 },
    siege: { playerUnit: 5, playerHero: 9, aiUnit: 5, aiHero: 9 },
  };
  expect(result.before.weather).toEqual({ frost: false, fog: false, rain: false });
  expect(result.before.strengths).toEqual(baselineStrengths);

  expect(result.frost.weather).toEqual({ frost: true, fog: false, rain: false });
  expect(result.frost.strengths).toEqual({
    close: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
    ranged: baselineStrengths.ranged,
    siege: baselineStrengths.siege,
  });
  expect(result.fog.weather).toEqual({ frost: true, fog: true, rain: false });
  expect(result.fog.strengths).toEqual({
    close: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
    ranged: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
    siege: baselineStrengths.siege,
  });
  expect(result.rain.weather).toEqual({ frost: true, fog: true, rain: true });
  expect(result.rain.strengths).toEqual({
    close: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
    ranged: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
    siege: { playerUnit: 1, playerHero: 9, aiUnit: 1, aiHero: 9 },
  });
  expect(result.clear.weather).toEqual({ frost: false, fog: false, rain: false });
  expect(result.clear.strengths).toEqual(baselineStrengths);
  expect(pageErrors).toEqual([]);
});

test('Rozkaz Natarcie gives +3 to the first non-hero close unit only', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Row = 'close' | 'ranged' | 'siege';
    type Card = { uid: string; str: number; bonus: number; damage: number; [key: string]: unknown };
    type Side = {
      board: Record<Row, Card[]>;
      ordersUsed: { natarcie: boolean; salwa: boolean; manewr: boolean };
      activeOrder: string | null;
      orderTriggered: boolean;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
        _dryRun: boolean;
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: Row, card: Card) => number;
      executeCardEffect: (actor: 'player', card: Card, row: 'close') => string;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.player = win.makeSide('ottoman', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.phase = 'PLAYER_TURN';
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state._dryRun = true;
    state.player.ordersUsed = { natarcie: true, salwa: false, manewr: false };
    state.player.activeOrder = 'natarcie';
    state.player.orderTriggered = false;

    const hero: Card = {
      uid: 'test-close-hero',
      name: 'Test close hero',
      str: 5,
      row: 'close',
      bonus: 0,
      damage: 0,
      hero: true,
      special: false,
      traitor: false,
      ability: 'test_hero',
    };
    const firstUnit: Card = {
      uid: 'test-first-close-unit',
      name: 'Test first unit',
      str: 5,
      row: 'close',
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
    };
    const secondUnit: Card = {
      uid: 'test-second-close-unit',
      name: 'Test second unit',
      str: 5,
      row: 'close',
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
    };

    win.executeCardEffect('player', hero, 'close');
    const afterHero = {
      heroStrength: win.calcCardStrength(state.player, 'close', hero),
      heroBonus: hero.bonus,
      orderTriggered: state.player.orderTriggered,
      activeOrder: state.player.activeOrder,
      ordersUsed: { ...state.player.ordersUsed },
    };

    win.executeCardEffect('player', firstUnit, 'close');
    const afterFirst = {
      heroStrength: win.calcCardStrength(state.player, 'close', hero),
      firstStrength: win.calcCardStrength(state.player, 'close', firstUnit),
      firstBonus: firstUnit.bonus,
      orderTriggered: state.player.orderTriggered,
      activeOrder: state.player.activeOrder,
      ordersUsed: { ...state.player.ordersUsed },
    };

    win.executeCardEffect('player', secondUnit, 'close');
    return {
      afterHero,
      afterFirst,
      afterSecond: {
        heroStrength: win.calcCardStrength(state.player, 'close', hero),
        firstStrength: win.calcCardStrength(state.player, 'close', firstUnit),
        secondStrength: win.calcCardStrength(state.player, 'close', secondUnit),
        secondBonus: secondUnit.bonus,
        orderTriggered: state.player.orderTriggered,
        activeOrder: state.player.activeOrder,
        ordersUsed: { ...state.player.ordersUsed },
        boardUids: state.player.board.close.map((card) => card.uid),
      },
    };
  });

  expect(result.afterHero).toEqual({
    heroStrength: 5,
    heroBonus: 0,
    orderTriggered: false,
    activeOrder: 'natarcie',
    ordersUsed: { natarcie: true, salwa: false, manewr: false },
  });
  expect(result.afterFirst).toEqual({
    heroStrength: 5,
    firstStrength: 8,
    firstBonus: 3,
    orderTriggered: true,
    activeOrder: 'natarcie',
    ordersUsed: { natarcie: true, salwa: false, manewr: false },
  });
  expect(result.afterSecond).toEqual({
    heroStrength: 5,
    firstStrength: 8,
    secondStrength: 5,
    secondBonus: 0,
    orderTriggered: true,
    activeOrder: 'natarcie',
    ordersUsed: { natarcie: true, salwa: false, manewr: false },
    boardUids: ['test-close-hero', 'test-first-close-unit', 'test-second-close-unit'],
  });
  expect(pageErrors).toEqual([]);
});

test('Rozkaz Salwa fires on the first ranged or siege unit and damages only its chosen enemy', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  ).replace(
    'const res = resolvePlayEffectCore(STATE, actorKey, card, chosenRow, chosenTargetUid, opts || {});',
    'const res = resolvePlayEffectCore(STATE, actorKey, card, chosenRow, chosenTargetUid, opts || {});\n    window.__legacyLastOrderUsed = res.orderUsed;',
  );
  expect(instrumented).not.toBe(source);
  expect(instrumented).toContain('window.__legacyLastOrderUsed = res.orderUsed;');

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Row = 'close' | 'ranged' | 'siege';
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: Row;
      bonus: number;
      damage: number;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
    };
    type Side = {
      board: Record<Row, Card[]>;
      grave: Card[];
      ordersUsed: { natarcie: boolean; salwa: boolean; manewr: boolean };
      activeOrder: string | null;
      orderTriggered: boolean;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
        _dryRun: boolean;
      };
      __legacyLastOrderUsed: string | null;
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcCardStrength: (side: Side, row: Row, card: Card) => number;
      executeCardEffect: (
        actorKey: 'player',
        card: Card,
        chosenRow: Row,
        chosenTargetUid?: string | null,
        opts?: { salwaTargetUid?: string },
      ) => string;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.player = win.makeSide('poland', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.phase = 'PLAYER_TURN';
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state._dryRun = true;
    state.player.activeOrder = 'salwa';
    state.player.orderTriggered = false;
    state.player.ordersUsed = { natarcie: false, salwa: true, manewr: false };

    const makeCard = (uid: string, row: Row, hero = false, str = 6): Card => ({
      uid,
      name: uid,
      str,
      row,
      bonus: 0,
      damage: 0,
      hero,
      special: false,
      traitor: false,
      ability: hero ? 'test_hero' : 'test_unit',
    });
    const closeUnit = makeCard('test-player-close', 'close');
    const playerHero = makeCard('test-player-hero', 'close', true);
    const defaultEnemy = makeCard('test-default-enemy', 'close', false, 10);
    const enemyTarget = makeCard('test-salwa-target', 'close', false, 4);
    const otherEnemy = makeCard('test-other-enemy', 'ranged', false, 7);
    const enemyHero = makeCard('test-enemy-hero', 'siege', true);
    state.ai.board.close = [defaultEnemy, enemyTarget, enemyHero];
    state.ai.board.ranged = [otherEnemy];
    state.ai.board.siege = [];
    state.player.board.close = [playerHero];
    const enemyStrengthsBeforeSalwa = {
      defaultEnemy: win.calcCardStrength(state.ai, 'close', defaultEnemy),
      chosenTarget: win.calcCardStrength(state.ai, 'close', enemyTarget),
      otherEnemy: win.calcCardStrength(state.ai, 'ranged', otherEnemy),
    };

    win.executeCardEffect('player', closeUnit, 'close');
    const afterClose = {
      orderTriggered: state.player.orderTriggered,
      enemyTargetDamage: enemyTarget.damage,
      otherEnemyDamage: otherEnemy.damage,
    };

    const siegeUnit = makeCard('test-player-siege', 'siege');
    win.executeCardEffect('player', siegeUnit, 'siege', null, {
      salwaTargetUid: enemyTarget.uid,
    });
    const firstOrderUsed = win.__legacyLastOrderUsed;
    const afterFirstQualifyingCard = {
      orderTriggered: state.player.orderTriggered,
      defaultEnemyDamage: defaultEnemy.damage,
      enemyTargetDamage: enemyTarget.damage,
      otherEnemyDamage: otherEnemy.damage,
    };

    const rangedUnit = makeCard('test-player-ranged', 'ranged');
    win.executeCardEffect('player', rangedUnit, 'ranged', null, {
      salwaTargetUid: defaultEnemy.uid,
    });
    const secondOrderUsed = win.__legacyLastOrderUsed;
    return {
      afterClose,
      enemyStrengthsBeforeSalwa,
      afterFirstQualifyingCard,
      firstOrderUsed,
      secondOrderUsed,
      salwa: {
        orderTriggered: state.player.orderTriggered,
        activeOrder: state.player.activeOrder,
        ordersUsed: { ...state.player.ordersUsed },
        defaultEnemyDamage: defaultEnemy.damage,
        enemyTargetDamage: enemyTarget.damage,
        otherEnemyDamage: otherEnemy.damage,
        enemyHeroDamage: enemyHero.damage,
        playerHeroDamage: playerHero.damage,
        enemyBoardUids: [
          ...state.ai.board.close.map((card) => card.uid),
          ...state.ai.board.ranged.map((card) => card.uid),
          ...state.ai.board.siege.map((card) => card.uid),
        ],
        enemyGraveUids: state.ai.grave.map((card) => card.uid),
      },
    };
  });

  expect(result.afterClose).toEqual({
    orderTriggered: false,
    enemyTargetDamage: 0,
    otherEnemyDamage: 0,
  });
  expect(result.enemyStrengthsBeforeSalwa.defaultEnemy).toBeGreaterThan(result.enemyStrengthsBeforeSalwa.chosenTarget);
  expect(result.enemyStrengthsBeforeSalwa.defaultEnemy).toBeGreaterThan(result.enemyStrengthsBeforeSalwa.otherEnemy);
  expect(result.enemyStrengthsBeforeSalwa.chosenTarget).not.toBe(result.enemyStrengthsBeforeSalwa.defaultEnemy);
  expect(result.firstOrderUsed).toBe('salwa');
  expect(result.secondOrderUsed).toBeNull();
  expect(result.afterFirstQualifyingCard).toEqual({
    orderTriggered: true,
    defaultEnemyDamage: 0,
    enemyTargetDamage: 2,
    otherEnemyDamage: 0,
  });
  expect(result.salwa.orderTriggered).toBe(true);
  expect(result.salwa.activeOrder).toBe('salwa');
  expect(result.salwa.ordersUsed).toEqual({ natarcie: false, salwa: true, manewr: false });
  expect(result.salwa.defaultEnemyDamage).toBe(0);
  expect(result.salwa.enemyTargetDamage).toBe(2);
  expect(result.salwa.defaultEnemyDamage).toBe(result.afterFirstQualifyingCard.defaultEnemyDamage);
  expect(result.salwa.enemyTargetDamage).toBe(result.afterFirstQualifyingCard.enemyTargetDamage);
  expect(result.salwa.otherEnemyDamage).toBe(result.afterFirstQualifyingCard.otherEnemyDamage);
  expect(result.salwa.otherEnemyDamage).toBe(0);
  expect(result.salwa.enemyHeroDamage).toBe(0);
  expect(result.salwa.playerHeroDamage).toBe(0);
  expect(result.salwa.enemyBoardUids).toEqual([
    'test-default-enemy',
    'test-salwa-target',
    'test-enemy-hero',
    'test-other-enemy',
  ]);
  expect(result.salwa.enemyGraveUids).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('Rozkaz Salwa obecnie uruchamia się także po zagraniu bohatera w Dystansie', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  ).replace(
    'const res = resolvePlayEffectCore(STATE, actorKey, card, chosenRow, chosenTargetUid, opts || {});',
    'const res = resolvePlayEffectCore(STATE, actorKey, card, chosenRow, chosenTargetUid, opts || {});\n    window.__legacyLastOrderUsed = res.orderUsed;',
  );
  expect(instrumented).not.toBe(source);
  expect(instrumented).toContain('window.__legacyLastOrderUsed = res.orderUsed;');

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Row = 'close' | 'ranged' | 'siege';
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: Row;
      bonus: number;
      damage: number;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
    };
    type Side = {
      board: Record<Row, Card[]>;
      grave: Card[];
      ordersUsed: { natarcie: boolean; salwa: boolean; manewr: boolean };
      activeOrder: string | null;
      orderTriggered: boolean;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
        _dryRun: boolean;
      };
      __legacyLastOrderUsed: string | null;
      makeSide: (factionId: string, leaderIdx: number) => Side;
      executeCardEffect: (actorKey: 'player', card: Card, chosenRow: Row) => string;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.player = win.makeSide('poland', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.phase = 'PLAYER_TURN';
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state._dryRun = true;
    state.player.activeOrder = 'salwa';
    state.player.orderTriggered = false;
    state.player.ordersUsed = { natarcie: false, salwa: true, manewr: false };

    const enemy = {
      uid: 'test-hero-salwa-enemy',
      name: 'Test enemy',
      str: 5,
      row: 'close' as const,
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
    };
    const hero = {
      uid: 'test-ranged-hero',
      name: 'Test ranged hero',
      str: 8,
      row: 'ranged' as const,
      bonus: 0,
      damage: 0,
      hero: true,
      special: false,
      traitor: false,
      ability: 'test_hero',
    };
    state.ai.board.close = [enemy];

    win.executeCardEffect('player', hero, 'ranged');
    return {
      hero: { hero: hero.hero, row: hero.row },
      orderUsed: win.__legacyLastOrderUsed,
      orderTriggered: state.player.orderTriggered,
      enemyDamage: enemy.damage,
      ordersUsed: { ...state.player.ordersUsed },
    };
  });

  expect(result.hero).toEqual({ hero: true, row: 'ranged' });
  expect(result.orderUsed).toBe('salwa');
  expect(result.orderTriggered).toBe(true);
  expect(result.enemyDamage).toBe(2);
  expect(result.ordersUsed).toEqual({ natarcie: false, salwa: true, manewr: false });
  expect(pageErrors).toEqual([]);
});

test('Rozkaz Manewr deterministycznie przenosi jednostkę bez zużycia zagrania karty', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  await page.evaluate(() => {
    type Card = {
      uid: string;
      id: string;
      name: string;
      str: number;
      row: string;
      bonus: number;
      damage: number;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      hand: Card[];
      deck: Card[];
      ordersUsed: { natarcie: boolean; salwa: boolean; manewr: boolean };
      activeOrder: string | null;
      orderTriggered: boolean;
      passed: boolean;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        round: number;
        season: string;
        terrain: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      renderBoard: () => void;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.player = win.makeSide('ottoman', 0);
    state.ai = win.makeSide('poland', 0);
    state.phase = 'PLAYER_TURN';
    state.round = 1;
    state.season = 'summer';
    state.terrain = 'plain';
    state.weather = { frost: false, fog: false, rain: false };
    state.player.activeOrder = 'manewr';
    state.player.ordersUsed = { natarcie: false, salwa: false, manewr: true };
    state.player.orderTriggered = false;
    state.player.passed = false;

    const unit: Card = {
      uid: 'test-manewr-unit',
      id: 'test-manewr-unit',
      name: 'Test Manewr unit',
      str: 6,
      row: 'close',
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
    };
    const handCard: Card = {
      uid: 'test-manewr-hand-card',
      id: 'test-manewr-hand-card',
      name: 'Test hand card',
      str: 4,
      row: 'close',
      bonus: 0,
      damage: 0,
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
    };
    const deckCard: Card = { ...handCard, uid: 'test-manewr-deck-card', name: 'Test deck card' };
    state.player.board.close = [unit];
    state.player.hand = [handCard];
    state.player.deck = [deckCard];
    document.getElementById('gameScreen')?.classList.add('active');
    win.renderBoard();
  });

  await page.locator('#manewrActionBtn').click();
  await page.locator('#mnMoveBtn').click();
  await page.locator('#mnUnitGrid .pool-card-tile').click();
  await page.getByRole('button', { name: /Dystans/ }).click();

  const result = await page.evaluate(() => {
    type Card = { uid: string };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      hand: Card[];
      deck: Card[];
      ordersUsed: { natarcie: boolean; salwa: boolean; manewr: boolean };
      activeOrder: string | null;
      orderTriggered: boolean;
      passed: boolean;
    };
    const state = (window as unknown as {
      __legacyCharacterizationState: { player: Side; phase: string };
    }).__legacyCharacterizationState;
    return {
      phase: state.phase,
      activeOrder: state.player.activeOrder,
      orderTriggered: state.player.orderTriggered,
      ordersUsed: { ...state.player.ordersUsed },
      passed: state.player.passed,
      boardUids: {
        close: state.player.board.close.map((card) => card.uid),
        ranged: state.player.board.ranged.map((card) => card.uid),
        siege: state.player.board.siege.map((card) => card.uid),
      },
      handUids: state.player.hand.map((card) => card.uid),
      deckUids: state.player.deck.map((card) => card.uid),
    };
  });

  expect(result.phase).toBe('PLAYER_TURN');
  expect(result.activeOrder).toBe('manewr');
  expect(result.orderTriggered).toBe(true);
  expect(result.ordersUsed).toEqual({ natarcie: false, salwa: false, manewr: true });
  expect(result.passed).toBe(false);
  expect(result.boardUids).toEqual({
    close: [],
    ranged: ['test-manewr-unit'],
    siege: [],
  });
  expect(result.handUids).toEqual(['test-manewr-hand-card']);
  expect(result.deckUids).toEqual(['test-manewr-deck-card']);
  await expect(page.locator('#manewrActionBtn')).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test('spending one Fire token adds +2 strength to a close unit only', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: string;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
      bonus: number;
      damage: number;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      fireTokens: number;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        terrain: string;
        season: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      executeCardEffect: (
        actor: 'player',
        card: Card,
        row: 'close',
        chosenTargetUid: null,
        opts: { spendFireBoost: boolean },
      ) => unknown;
      calcCardStrength: (side: Side, row: 'close', card: Card) => number;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'PLAYER_TURN';
    state.terrain = 'plain';
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('france', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.player.fireTokens = 1;

    const fireUnit: Card = {
      uid: 'test-fire-unit',
      name: 'Test fire unit',
      str: 5,
      row: 'close',
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
      bonus: 0,
      damage: 0,
    };
    win.executeCardEffect('player', fireUnit, 'close', null, { spendFireBoost: true });

    const afterFireSpend = {
      fireTokens: state.player.fireTokens,
      bonus: fireUnit.bonus,
      strength: win.calcCardStrength(state.player, 'close', fireUnit),
      closeUids: state.player.board.close.map((card) => card.uid),
    };

    const noFireUnit: Card = {
      ...fireUnit,
      uid: 'test-no-fire-unit',
      name: 'Test unit without fire',
      bonus: 0,
      damage: 0,
    };
    win.executeCardEffect('player', noFireUnit, 'close', null, { spendFireBoost: true });

    return {
      afterFireSpend,
      withoutToken: {
        fireTokens: state.player.fireTokens,
        bonus: noFireUnit.bonus,
        strength: win.calcCardStrength(state.player, 'close', noFireUnit),
        closeUids: state.player.board.close.map((card) => card.uid),
      },
    };
  });

  expect(result.afterFireSpend).toEqual({
    fireTokens: 0,
    bonus: 2,
    strength: 7,
    closeUids: ['test-fire-unit'],
  });
  expect(result.withoutToken).toEqual({
    fireTokens: 0,
    bonus: 0,
    strength: 5,
    closeUids: ['test-fire-unit', 'test-no-fire-unit'],
  });
  expect(pageErrors).toEqual([]);
});

test('spending one Powder with Swedish cannons damages only the chosen enemy', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: string;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
      bonus: number;
      damage: number;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      powder: number;
      grave: Card[];
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        terrain: string;
        season: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      executeCardEffect: (
        actor: 'player',
        card: Card,
        row: 'siege',
        chosenTargetUid: string,
        opts: Record<string, never>,
      ) => unknown;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'PLAYER_TURN';
    state.terrain = 'plain';
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('france', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.player.powder = 1;

    const selectedTarget: Card = {
      uid: 'test-powder-target',
      name: 'Selected target',
      str: 8,
      row: 'close',
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
      bonus: 0,
      damage: 0,
    };
    const otherTarget: Card = { ...selectedTarget, uid: 'test-powder-other', str: 5 };
    state.ai.board.close = [selectedTarget, otherTarget];

    const cannon: Card = {
      uid: 'test-swedish-cannons',
      name: 'Swedish cannons',
      str: 5,
      row: 'siege',
      hero: false,
      special: false,
      traitor: false,
      ability: 'hist_dziala_szw',
      bonus: 0,
      damage: 0,
    };
    win.executeCardEffect('player', cannon, 'siege', selectedTarget.uid, {});

    return {
      powder: state.player.powder,
      selectedDamage: selectedTarget.damage,
      otherDamage: otherTarget.damage,
      enemyBoardUids: state.ai.board.close.map((card) => card.uid),
      enemyGraveUids: state.ai.grave.map((card) => card.uid),
      cannonBoardUids: state.player.board.siege.map((card) => card.uid),
    };
  });

  expect(result.powder).toBe(0);
  expect(result.selectedDamage).toBe(2);
  expect(result.otherDamage).toBe(0);
  expect(result.enemyBoardUids).toEqual(['test-powder-target', 'test-powder-other']);
  expect(result.enemyGraveUids).toEqual([]);
  expect(result.cannonBoardUids).toEqual(['test-swedish-cannons']);
  expect(pageErrors).toEqual([]);
});

test('morale changes row score by its current tier and cannot score an empty row', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: string;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
      bonus: number;
      damage: number;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      morale: { close: number; ranged: number; siege: number };
      [key: string]: unknown;
    };
    type RowScore = {
      cardsSum: number;
      moraleDelta: number;
      total: number;
      moraleLvl: number;
      hasUnits: boolean;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        terrain: string;
        season: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      getRowScoreBreakdown: (side: Side, row: 'close' | 'siege') => RowScore;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.terrain = 'plain';
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('france', 0);
    state.ai = win.makeSide('ottoman', 0);

    const unit: Card = {
      uid: 'test-morale-unit',
      name: 'Test morale unit',
      str: 5,
      row: 'close',
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
      bonus: 0,
      damage: 0,
    };
    state.player.board.close = [unit];

    const tiers = [-2, -1, 0, 1, 2].map((level) => {
      state.player.morale.close = level;
      const score = win.getRowScoreBreakdown(state.player, 'close');
      return {
        level,
        cardsSum: score.cardsSum,
        moraleDelta: score.moraleDelta,
        total: score.total,
        moraleLvl: score.moraleLvl,
        hasUnits: score.hasUnits,
      };
    });

    state.player.morale.siege = 2;
    const emptyRow = win.getRowScoreBreakdown(state.player, 'siege');
    return {
      tiers,
      emptyRow: {
        cardsSum: emptyRow.cardsSum,
        moraleDelta: emptyRow.moraleDelta,
        total: emptyRow.total,
        hasUnits: emptyRow.hasUnits,
      },
    };
  });

  expect(result.tiers).toEqual([
    { level: -2, cardsSum: 5, moraleDelta: -3, total: 2, moraleLvl: -2, hasUnits: true },
    { level: -1, cardsSum: 5, moraleDelta: -1, total: 4, moraleLvl: -1, hasUnits: true },
    { level: 0, cardsSum: 5, moraleDelta: 0, total: 5, moraleLvl: 0, hasUnits: true },
    { level: 1, cardsSum: 5, moraleDelta: 1, total: 6, moraleLvl: 1, hasUnits: true },
    { level: 2, cardsSum: 5, moraleDelta: 3, total: 8, moraleLvl: 2, hasUnits: true },
  ]);
  expect(result.emptyRow).toEqual({ cardsSum: 0, moraleDelta: 0, total: 0, hasUnits: false });
  expect(pageErrors).toEqual([]);
});

test('Dzik helps turn a one-point deficit into a round win at resolution time', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: string;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
      bonus: number;
      damage: number;
      [key: string]: unknown;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      grave: Card[];
      gems: number;
      [key: string]: unknown;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        round: number;
        terrain: string;
        season: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      calcTotalScore: (side: Side, includeBoar?: boolean) => number;
      resolveRound: () => void;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'ROUND_PENDING';
    state.round = 1;
    state.terrain = 'fortress';
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('france', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.player.gems = 2;
    state.ai.gems = 2;

    const card = (uid: string, str: number, ability = 'test_unit'): Card => ({
      uid,
      name: uid,
      str,
      row: 'close',
      hero: false,
      special: false,
      traitor: false,
      ability,
      bonus: 0,
      damage: 0,
    });
    const boar = card('test-dzik', 4, 'hist_dzik');
    state.player.board.close = [card('test-player-unit', 5), boar];
    state.ai.board.close = [card('test-ai-unit', 6)];

    const before = {
      player: win.calcTotalScore(state.player, false),
      ai: win.calcTotalScore(state.ai, false),
    };
    win.resolveRound();

    return {
      before,
      phase: state.phase,
      playerGems: state.player.gems,
      aiGems: state.ai.gems,
      scoreLine: document.getElementById('resultScoreLine')?.textContent,
      resultTitle: document.getElementById('resultTitle')?.textContent,
      resultModalOpen: document.getElementById('resultModal')?.classList.contains('open'),
      playerBoardUids: state.player.board.close.map((unit) => unit.uid),
      playerGraveUids: state.player.grave.map((unit) => unit.uid),
      boarCountFlag: boar._boarCountNow,
    };
  });

  expect(result.before).toEqual({ player: 5, ai: 6 });
  expect(result.phase).toBe('ROUND_END');
  expect(result.playerGems).toBe(2);
  expect(result.aiGems).toBe(1);
  expect(result.scoreLine).toBe('9 : 6');
  expect(result.resultTitle).toContain('Wygrywasz Rundę 1');
  expect(result.resultModalOpen).toBe(true);
  expect(result.playerBoardUids).toEqual(['test-player-unit', 'test-dzik']);
  expect(result.playerGraveUids).toEqual([]);
  expect(result.boarCountFlag).toBeUndefined();
  expect(pageErrors).toEqual([]);
});

test('round-end draw reduces both gems and opens the result modal', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const referencePath = resolve(process.cwd(), 'legacy/game-reference.html');
  const source = await readFile(referencePath, 'utf8');
  const instrumented = source.replace(
    '  ai: null\n};\n\nfunction makeSide',
    '  ai: null\n};\nwindow.__legacyCharacterizationState = STATE;\n\nfunction makeSide',
  );
  expect(instrumented).not.toBe(source);

  await page.setContent(instrumented, { waitUntil: 'load' });
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __legacyCharacterizationState?: unknown }).__legacyCharacterizationState))
    .toBe('object');

  const result = await page.evaluate(() => {
    type Card = {
      uid: string;
      name: string;
      str: number;
      row: string;
      hero: boolean;
      special: boolean;
      traitor: boolean;
      ability: string;
      bonus: number;
      damage: number;
    };
    type Side = {
      board: { close: Card[]; ranged: Card[]; siege: Card[] };
      gems: number;
    };
    type CharacterizationWindow = Window & {
      __legacyCharacterizationState: {
        player: Side;
        ai: Side;
        phase: string;
        round: number;
        terrain: string;
        season: string;
        weather: { frost: boolean; fog: boolean; rain: boolean };
      };
      makeSide: (factionId: string, leaderIdx: number) => Side;
      resolveRound: () => void;
    };
    const win = window as unknown as CharacterizationWindow;
    const state = win.__legacyCharacterizationState;
    state.phase = 'ROUND_PENDING';
    state.round = 1;
    state.terrain = 'plain';
    state.season = 'summer';
    state.weather = { frost: false, fog: false, rain: false };
    state.player = win.makeSide('spain', 0);
    state.ai = win.makeSide('ottoman', 0);
    state.player.gems = 2;
    state.ai.gems = 2;

    const unit = (uid: string): Card => ({
      uid,
      name: uid,
      str: 5,
      row: 'siege',
      hero: false,
      special: false,
      traitor: false,
      ability: 'test_unit',
      bonus: 0,
      damage: 0,
    });
    state.player.board.siege = [unit('test-player-tie-unit')];
    state.ai.board.siege = [unit('test-ai-tie-unit')];
    win.resolveRound();

    return {
      phase: state.phase,
      playerGems: state.player.gems,
      aiGems: state.ai.gems,
      scoreLine: document.getElementById('resultScoreLine')?.textContent,
      resultTitle: document.getElementById('resultTitle')?.textContent,
      resultModalOpen: document.getElementById('resultModal')?.classList.contains('open'),
    };
  });

  expect(result.phase).toBe('ROUND_END');
  expect(result.playerGems).toBe(1);
  expect(result.aiGems).toBe(1);
  expect(result.scoreLine).toBe('5 : 5');
  expect(result.resultTitle).toContain('Remis w Rundzie 1');
  expect(result.resultModalOpen).toBe(true);
  expect(pageErrors).toEqual([]);
});
