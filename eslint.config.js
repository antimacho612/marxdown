import { readdirSync } from 'node:fs';

import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import promise from 'eslint-plugin-promise';
import svelte from 'eslint-plugin-svelte';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import svelteParser from 'svelte-eslint-parser';
import tseslint from 'typescript-eslint';

const INJECTED_GLOBALS = ['__MARXDOWN_BOOTSTRAP__', '__MARXDOWN_T4__', '__TAURI_INTERNALS__'];

const UNICORN_NOT_ENFORCED_BEFORE = [
  'catch-error-name',
  'consistent-boolean-name',
  'consistent-class-member-order',
  'consistent-existence-index-check',
  'consistent-function-scoping',
  'dom-node-dataset',
  'import-style',
  'max-nested-calls',
  'name-replacements',
  'no-array-callback-reference',
  'no-asterisk-prefix-in-documentation-comments',
  'no-break-in-nested-loop',
  'no-computed-property-existence-check',
  'no-declarations-before-early-exit',
  'no-immediate-mutation',
  'no-magic-escape-sequences',
  'no-return-array-push',
  'no-top-level-assignment-in-function',
  'no-top-level-side-effects',
  'no-unnecessary-array-flat-map',
  'no-unnecessary-global-this',
  'no-unnecessary-nested-ternary',
  'no-unnecessary-parameters',
  'no-unreadable-for-of-expression',
  'no-unsafe-string-replacement',
  'no-useless-undefined',
  'numeric-separators-style',
  'prefer-code-point',
  'prefer-combined-guards',
  'prefer-continue',
  'prefer-default-parameters',
  'prefer-early-return',
  'prefer-escaped-irregular-whitespace',
  'prefer-global-number-constants',
  'prefer-includes-over-repeated-comparisons',
  'prefer-keyboard-event-key',
  'prefer-minimal-ternary',
  'prefer-object-iterable-methods',
  'prefer-promise-with-resolvers',
  'prefer-scoped-selector',
  'prefer-simple-condition-first',
  'prefer-single-call',
  'prefer-single-object-destructuring',
  'prefer-smaller-scope',
  'prefer-spread',
  'prefer-string-raw',
  'prefer-string-replace-all',
  'prefer-ternary',
  'relative-url-style',
  'require-array-sort-compare',
  'require-css-escape',
  'single-line-block-comment-style',
  'switch-case-braces',
];

const FEATURES = readdirSync(new URL('src/features', import.meta.url));

/** モジュール直下に `let` を残しているファイル。増やさず、状態を持つ処理はクラスか関数の中に置く。 */
const MODULE_STATE_REMAINING = [
  'src/app/window.ts',
  'src/features/editor/lazy/editor.ts',
  'src/features/editor/lazy/theme.ts',
  'src/features/explorer/lazy/tree-drag.ts',
  'src/features/export/lazy/print.ts',
  'src/features/mode/mode.ts',
  'src/features/palette/open-palette.ts',
  'src/features/preview/lazy/marp.ts',
  'src/features/preview/lazy/search.ts',
  'src/features/settings/lazy/change.ts',
  'src/features/view/role.ts',
  'src/features/workspace/lazy/temporary-tab.svelte.ts',
  'src/features/workspace/marp-themes.ts',
  'src/features/workspace/text.ts',
  'src/i18n/index.ts',
  'src/i18n/locale.ts',
  'src/lib/commands.ts',
  'src/lib/shortcuts.ts',
  'src/lib/trace.ts',
  'src/markdown/marp.ts',
  'src/markdown/pipeline.ts',
  'src/platform/index.ts',
  'src/platform/web/lifecycle.ts',
];

const NO_LATE_WIRING = {
  selector: 'ExportNamedDeclaration > FunctionDeclaration[id.name=/^(configure|reset)[A-Z]/]',
  message: '後から差し込む口と、状態を戻す口を公開しない。必要なものは引数で渡し、テストでは新しく作る。',
};

const MODULE_STATE = ':matches(Program, Program > ExportNamedDeclaration) > VariableDeclaration[kind="let"]';

const STATIC_IMPORT_FORBIDDEN = [
  {
    regex: '(^|/)lazy(/|$)',
    allowTypeImports: true,
    message: '遅延チャンクは動的 import で読み込む。静的に import すると、起動時に読み込まれる。',
  },
  {
    regex: '^@/markdown/(pipeline|front-matter-table|marp)$|^monaco-editor',
    allowTypeImports: true,
    message: '起動時に読み込まれないよう、動的 import で読み込む。',
  },
];

const rules = {
  eqeqeq: 'error',
  'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
  'no-underscore-dangle': ['error', { allow: INJECTED_GLOBALS }],
  'no-await-in-loop': 'error',

  'no-irregular-whitespace': ['error', { skipRegExps: true }],

  '@typescript-eslint/consistent-type-imports': 'error',
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],

  'unicorn/filename-case': ['error', { cases: { kebabCase: true, pascalCase: true } }],
  'unicorn/prevent-abbreviations': 'off',
  'unicorn/no-null': 'off',
  'unicorn/prefer-global-this': 'off',
  'unicorn/prefer-query-selector': 'off',
  ...Object.fromEntries(UNICORN_NOT_ENFORCED_BEFORE.map((r) => [`unicorn/${r}`, 'off'])),

  'no-restricted-imports': [
    'error',
    {
      patterns: FEATURES.map((feature) => ({
        // NOTE: gitignore と同じ解釈のため、`lazy/` 自身を先に除外から戻さないと配下に届かない。
        group: [`@/features/${feature}/*`, `!@/features/${feature}/lazy`, `!@/features/${feature}/lazy/**`],
        message: `feature の外からは '@/features/${feature}' を経由すること（遅延チャンクの入口だけは 'lazy/' 直下を名指しする）。`,
      })),
    },
  ],

  'import-x/no-restricted-paths': [
    'error',
    {
      zones: [
        {
          target: './src/features',
          from: './src/app',
          message: 'features は app を参照しない。必要な処理は app から渡す。',
        },
        {
          target: ['./src/lib', './src/markdown', './src/platform', './src/i18n'],
          from: ['./src/app', './src/features'],
          message: '土台の層は、機能を参照しない。',
        },
      ],
    },
  ],
  'import-x/no-cycle': 'error',
  'import-x/no-unassigned-import': 'error',
  // DOMPurify の default export に同名の named export があるため（`sanitize.ts`）。
  'import-x/no-named-as-default': 'off',

  'promise/param-names': 'off',
};

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/storybook-static/**',
      'src-tauri/target/**',
      'bench/fixtures/**',
      '.claude/**',
      'design/**',
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommended,
  unicorn.configs.recommended,
  promise.configs['flat/recommended'],
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  svelte.configs.recommended,

  {
    languageOptions: {
      globals: { ...globals.browser },
    },
    settings: {
      // NOTE: 依存先の解析には import 元のパーサが使われる。`.svelte` 経由で monaco の ESM を svelte-eslint-parser が読むと解析エラーのログが大量に出るため、node_modules は解析しない。
      'import-x/ignore': ['node_modules'],
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: ['./tsconfig.json', './tsconfig.node.json'],
          noWarnOnMultipleProjects: true,
        }),
      ],
    },
    rules,
  },

  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parser: svelteParser,
      parserOptions: { parser: tseslint.parser },
    },
    rules: {
      // NOTE: 拡張子が 2 段になると、ルールが `store.svelte` を 1 語と見なさない。
      'unicorn/filename-case': 'off',
    },
  },

  {
    files: ['scripts/**', '*.config.ts', '*.config.js', 'vitest.config.ts', 'vite.config.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-console': 'off',
      'no-await-in-loop': 'off',
      'import-x/no-unassigned-import': 'off',
    },
  },

  {
    files: ['bench/**'],
    rules: { 'no-console': 'off' },
  },

  {
    files: ['site/vite.config.ts', 'site/build/**'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'unicorn/no-this-outside-of-class': 'off' },
  },

  {
    files: ['site/**'],
    rules: {
      'no-await-in-loop': 'off',
      'svelte/no-at-html-tags': 'off',
    },
  },

  {
    files: ['site/src/content/**'],
    rules: {
      'unicorn/no-incorrect-template-string-interpolation': 'off',
      'unicorn/text-encoding-identifier-case': 'off',
    },
  },

  {
    files: [
      'src/main.ts',
      'tests/setup.ts',
      'tests/browser-setup.ts',
      'src/features/editor/lazy/monaco.ts',
      'src/features/editor/lazy/nls.ts',
      'src/platform-ui/macos.ts',
      'src/platform-ui/linux.ts',
      'src/features/preview/lazy/math.ts',
      'src/features/preview/lazy/mermaid.ts',
      '.storybook/**',
    ],
    rules: { 'import-x/no-unassigned-import': 'off' },
  },

  {
    files: ['src/**/*.{ts,svelte}'],
    ignores: ['src/**/lazy/**', '**/*.test.ts', '**/*.stories.svelte'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: STATIC_IMPORT_FORBIDDEN }] },
  },

  {
    files: ['src/features/**/*.stories.svelte'],
    rules: { 'import-x/no-restricted-paths': 'off' },
  },

  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        NO_LATE_WIRING,
        {
          selector: MODULE_STATE,
          message: 'モジュール直下に書き換え可能な変数を置かない。状態を持つ処理はクラスか関数の中に置く。',
        },
      ],
    },
  },

  {
    files: MODULE_STATE_REMAINING,
    rules: { 'no-restricted-syntax': ['error', NO_LATE_WIRING] },
  },

  {
    // NOTE: 設定の見本のチャンクから参照される。
    files: ['src/features/settings/format.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            ...STATIC_IMPORT_FORBIDDEN,
            { regex: '^@/platform', allowTypeImports: true, message: '見本のチャンクに platform が含まれる。' },
          ],
        },
      ],
    },
  },

  {
    files: ['tests/setup.ts'],
    rules: { 'unicorn/no-global-object-property-assignment': 'off' },
  },

  {
    files: ['eslint.config.js'],
    rules: { 'import-x/no-named-as-default-member': 'off' },
  },

  {
    files: ['tests/**', '**/*.test.ts', '**/*.bench.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },

  {
    files: ['e2e/**'],
    languageOptions: {
      globals: { ...globals.node, ...globals.mocha, browser: 'readonly', $: 'readonly', $$: 'readonly' },
    },
    rules: {
      'no-console': 'off',
      'no-await-in-loop': 'off',
      'unicorn/no-process-exit': 'off',
      // NOTE: `browser.keys()` は Promise を返す WebdriverIO の API だが、ルールが `Array.prototype.keys()` と取り違える。
      'unicorn/no-unused-builtin-method-return': 'off',
    },
  },

  prettier,
);
