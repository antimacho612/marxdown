import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type Plugin } from 'vite';

const host = process.env.TAURI_DEV_HOST;

/**
 * NOTE: 一覧に無い依存は `shared-*` に数えられ、critical path の計測値が増える。
 * `dompurify` と `katex` は直接使うため含めない。
 */
const MERMAID_PACKAGES = [
  '@braintree',
  '@iconify',
  '@mermaid-js',
  '@upsetjs',
  'cytoscape',
  'cytoscape-cose-bilkent',
  'cytoscape-fcose',
  'd3',
  'dagre-d3-es',
  'dayjs',
  'delaunator',
  'es-toolkit',
  'fastdom',
  'internmap',
  'khroma',
  'marked',
  'mermaid',
  'path-data-parser',
  'points-on-curve',
  'points-on-path',
  'robust-predicates',
  'roughjs',
  'stylis',
  'ts-dedent',
  'uuid',
];

/** 対象の WebView はすべて woff2 に対応するため、残りの 2 形式は同梱しない。 */
function katexWoff2Only(): Plugin {
  return {
    name: 'marxdown:katex-woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('katex') || !/\.css(?:\?|$)/.test(id)) return null;
      return {
        code: code.replaceAll(/,url\(fonts\/[^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g, ''),
        map: null,
      };
    },
  };
}

const MARP_STUBBED = /^(?:mathjax-full\/|highlight\.js\/lib\/|katex(?:\/|$))/;

const MARP_STUB_ID = '\0marxdown:marp-stub';

const MARP_PRIVATE = new Set(['punycode.js', 'mdurl']);

const MARP_COPY = '?marp';

/** NOTE: これ以外の markdown-it は Marpit が使うものである。 */
const APP_MARKDOWN_IT = dirname(createRequire(import.meta.url).resolve('markdown-it/package.json')).replaceAll(
  '\\',
  '/',
);

/**
 * NOTE: `alias` では、Marxdown 自身の highlight.js と KaTeX まで差し替わる。
 * marp-core が初期化時にこれらを呼ぶようになると、Marp の文書を開いたときに例外になる（ADR-0023 §3.2）。
 */
function marpStubs(): Plugin {
  return {
    name: 'marxdown:marp-stubs',
    enforce: 'pre',
    async resolveId(source, importer) {
      const from = importer?.replaceAll('\\', '/') ?? '';
      if (from.includes('/node_modules/@marp-team/marp-core/')) return MARP_STUBBED.test(source) ? MARP_STUB_ID : null;

      // NOTE: Marpit の markdown-it（14）と pipeline の markdown-it（15）は同じ版の punycode と mdurl を使うため、共有チャンクに分かれないよう別のモジュールにする。
      const privateCopy =
        from.endsWith(MARP_COPY) ||
        (from.includes('/node_modules/markdown-it/') && !from.startsWith(APP_MARKDOWN_IT) && MARP_PRIVATE.has(source));
      if (!privateCopy) return null;
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- Rollup のプラグインのフックは解決の文脈を `this` で受け取る
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      return resolved && !resolved.external ? `${resolved.id.replace(/\?.*$/, '')}${MARP_COPY}` : null;
    },
    load(id) {
      return id === MARP_STUB_ID ? 'export default {};' : null;
    },
  };
}

const BUNDLED_PACKAGES_FILE = fileURLToPath(new URL('./node_modules/.tmp/bundled-packages.json', import.meta.url));

function recordBundledPackages(): Plugin {
  const dirs = new Set<string>();
  return {
    name: 'marxdown:record-bundled-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const id of output.moduleIds) {
          const dir = packageDirOf(id);
          if (dir) dirs.add(dir);
        }
      }
    },
    closeBundle() {
      mkdirSync(dirname(BUNDLED_PACKAGES_FILE), { recursive: true });
      writeFileSync(BUNDLED_PACKAGES_FILE, JSON.stringify([...dirs].toSorted(), null, 2));
    },
  };
}

function packageDirOf(id: string): string | null {
  const path = id.replace(/^\0/, '').replace(/\?.*$/, '').replaceAll('\\', '/');
  const marker = '/node_modules/';
  const at = path.lastIndexOf(marker);
  if (at < 0) return null;
  const rest = path.slice(at + marker.length).split('/');
  const name = rest[0]?.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
  return name ? path.slice(0, at + marker.length) + name : null;
}

export default defineConfig(({ mode }) => ({
  plugins: [
    svelte(),
    katexWoff2Only(),
    marpStubs(),
    recordBundledPackages(),
    ...(mode === 'analyze'
      ? [visualizer({ filename: 'dist/stats.html', gzipSize: true, brotliSize: true, open: false })]
      : []),
  ],

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  build: {
    target: 'esnext',
    /* NOTE: CSP の `font-src` は `'self'` だけのため、data URI に埋め込まれたフォントは読み込まれない。 */
    assetsInlineLimit(filePath) {
      return /\.(?:woff2?|ttf|otf|eot)$/i.test(filePath) ? false : undefined;
    },
    sourcemap: mode !== 'production',
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/main-[hash].js',
        /**
         * NOTE: `package.json` の size-limit が名前で予算を指定する。
         * 名前の無いチャンクは `shared-*` として critical path に数えられる。
         */
        chunkFileNames(chunk) {
          const isLanguage = /highlight\.js[\\/](?:es|lib)[\\/]languages[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isLanguage) return 'assets/hljs-[name]-[hash].js';

          const i18n = /[\\/]src[\\/]i18n[\\/](\w+)[\\/](\w+)\.ts$/.exec(chunk.facadeModuleId ?? '');
          if (i18n) return `assets/i18n-${i18n[1]}-${i18n[2]}-[hash].js`;

          const platformUi = /[\\/]src[\\/]platform-ui[\\/](macos|linux)\.ts$/.exec(chunk.facadeModuleId ?? '');
          if (platformUi) return `assets/platform-${platformUi[1]}-[hash].js`;
          const platformModules = chunk.moduleIds ?? [];
          const isPlatformShared =
            platformModules.length > 0 && platformModules.every((id) => /[\\/]src[\\/]platform-ui[\\/]/.test(id));
          if (isPlatformShared) return 'assets/platform-shared-[hash].js';

          const isMenu = /[\\/]src[\\/]app[\\/]menu[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isMenu) return 'assets/menu-[hash].js';

          /*
           * NOTE: `isSettings` より前に置く。
           * `settings-` で始めると `settings` の予算に含まれる。
           */
          const isSettingsSample = /[\\/]src[\\/]features[\\/]settings[\\/]lazy[\\/]samples[\\/]/.test(
            chunk.facadeModuleId ?? '',
          );
          if (isSettingsSample) return 'assets/sample-[hash].js';

          /*
           * NOTE: 複数の動的 import から共有されるため facade が無い。
           * `isEditor` / `isSettings` より前に置く。
           */
          const modules = chunk.moduleIds ?? [];
          const isThemeOnly =
            modules.length > 0 && modules.every((id) => /[\\/]src[\\/]features[\\/]theme[\\/]lazy[\\/]/.test(id));
          if (isThemeOnly) return 'assets/theme-[hash].js';

          const isSettings = /[\\/]src[\\/]features[\\/]settings[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isSettings) return 'assets/settings-[hash].js';

          const isOutlineJump = /[\\/]src[\\/]features[\\/]outline[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isOutlineJump) return 'assets/outline-[hash].js';

          /* NOTE: 複数の遅延チャンクが共有する部分には facade が無いため、含まれるモジュールで判定する。 */
          const isPaletteOnly =
            modules.length > 0 &&
            modules.every((id) => /[\\/]src[\\/](?:features|app)[\\/]palette[\\/]lazy[\\/]/.test(id));
          if (isPaletteOnly) return 'assets/palette-[hash].js';

          const isExplorerOnly =
            !chunk.facadeModuleId &&
            modules.length > 0 &&
            modules.every((id) =>
              /[\\/]src[\\/](?:features[\\/]workspace[\\/]lazy[\\/]|i18n[\\/]explorer\.ts$)/.test(id),
            );
          if (isExplorerOnly) return 'assets/explorer-[hash].js';

          const isStatusMenu = /[\\/]src[\\/]features[\\/]status[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isStatusMenu) return 'assets/status-[hash].js';

          const isUpdate = /[\\/]src[\\/]features[\\/]update[\\/]lazy[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isUpdate) return 'assets/update-[hash].js';

          const isHelp = /[\\/]src[\\/]features[\\/]help[\\/]lazy[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isHelp) return 'assets/help-[hash].js';

          const isWysiwyg = /[\\/]src[\\/]features[\\/]wysiwyg[\\/]lazy[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isWysiwyg) return 'assets/wysiwyg-[hash].js';

          const isEditor = /[\\/]src[\\/]features[\\/]editor[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isEditor) return 'assets/editor-[hash].js';

          /* NOTE: `manualChunks` で分けると、Monaco が `modulepreload` に含まれて起動時に評価される。 */
          const isMonacoOnly = modules.length > 0 && modules.every((id) => id.includes('node_modules/monaco-editor'));
          if (isMonacoOnly) return 'assets/editor-[hash].js';

          const isBench = /[\\/]src[\\/]features[\\/]bench[\\/]/.test(chunk.facadeModuleId ?? '');
          if (isBench) return 'assets/bench-[hash].js';

          const isPipeline = /[\\/]src[\\/]markdown[\\/]pipeline\.ts$/.test(chunk.facadeModuleId ?? '');
          if (isPipeline) return 'assets/pipeline-[hash].js';

          const isKatexOnly = modules.length > 0 && modules.every((id) => id.includes('node_modules/katex'));
          if (isKatexOnly) return 'assets/math-[hash].js';

          /* NOTE: Marpit は CJS 版の js-yaml を読むため、このチャンクとは共有されない。 */
          const isFrontMatterTable =
            modules.length > 0 &&
            modules.every(
              (id) =>
                id.includes('node_modules/js-yaml/') || /[\\/]src[\\/]markdown[\\/]front-matter-table\.ts$/.test(id),
            );
          if (isFrontMatterTable) return 'assets/front-matter-[hash].js';

          /* NOTE: Mermaid のチャンクはほとんどが facade を持たない。 */
          const isVendorOnly = modules.length > 0 && modules.every((id) => id.includes('node_modules'));
          if (
            isVendorOnly &&
            modules.some((id) => MERMAID_PACKAGES.some((name) => id.includes(`node_modules/${name}/`)))
          ) {
            return 'assets/mermaid-[hash].js';
          }

          /* NOTE: `main` から切り出された部分は起動時に読み込まれるため、critical path に数える。 */
          const hasFacade = chunk.facadeModuleId !== null && chunk.facadeModuleId !== undefined;
          if (!hasFacade) {
            return 'assets/shared-[hash].js';
          }

          return 'assets/[name]-[hash].js';
        },
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**', '**/bench/fixtures/**'] },
  },
}));
