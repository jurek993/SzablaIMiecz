import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'legacy/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    files: ['src/ui/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '../game/battle',
              importNames: [
                'applyBattleAction',
                'createBattleState',
                'sanitizeBattleStateForViewer',
              ],
              message:
                'UI must never execute applyBattleAction or hold authoritative BattleState; use BattleView, BattleSession, or previewBattleAction.',
            },
          ],
          patterns: [
            {
              group: ['../ai/*', './ai/*'],
              allowTypeImports: true,
              message:
                'UI must never import runtime AI modules; delegate AI turns through BattleSession.',
            },
            {
              group: ['../save/*', './save/*'],
              message:
                'UI must never access raw persisted battle saves directly.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/game/**/*.ts', 'src/ai/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../ui/*', './ui/*'],
              message: 'Game engine and AI must remain completely decoupled from UI.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/game/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../ai/*', '../ui/*', '../save/*'],
              message:
                'Core game engine must not depend on AI, UI, or persistence layers.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/main.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: './game/battle',
              importNames: ['applyBattleAction'],
              message:
                'main.ts must drive battles exclusively through BattleSession so authoritative BattleState never leaks into UI.',
            },
          ],
        },
      ],
    },
  },
);
