import { execSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import optimizeLocales from '@react-aria/optimize-locales-plugin'
import { defineConfig, lazyPlugins } from 'vite-plus'

/** The app's version: the time of the commit being built, so rebuilding the same code doesn't change it. */
function versionTime() {
  try {
    const time = execSync('git log -1 --format=%cI', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    if (!Number.isNaN(Date.parse(time))) return time
  } catch {
    // No git: fall back to the build time.
  }
  return new Date().toISOString()
}

// https://vite.dev/config/
export default defineConfig({
  define: { __BUILT_AT__: JSON.stringify(versionTime()) },
  staged: {
    '*': 'vp check --fix',
  },
  fmt: {
    singleQuote: true,
    semi: false,
    printWidth: 120,
    ignorePatterns: [
      'dist',
      '.cloudflare',
      'coverage',
      'test-results',
      'playwright-report',
      '.claude',
      '.agents',
      'package-lock.json',
      'skills-lock.json',
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'worker/**/*.test.ts', 'scripts/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      include: ['src/lib/**', 'src/schema.ts', 'src/store.ts', 'worker/**'],
      reporter: ['text', 'html'],
    },
  },
  lint: {
    plugins: ['react', 'typescript', 'oxc', 'unicorn', 'import', 'vitest'],
    categories: {
      correctness: 'error',
      suspicious: 'warn',
      perf: 'warn',
    },
    rules: {
      'react/rules-of-hooks': 'error',
      'react/exhaustive-deps': 'error',
      'react/only-export-components': [
        'warn',
        {
          allowConstantExport: true,
        },
      ],
      'react/jsx-key': 'error',
      'react/no-array-index-key': 'off',
      'typescript/no-explicit-any': 'error',
      'typescript/no-non-null-asserted-optional-chain': 'error',
      'typescript/consistent-type-imports': 'error',
      eqeqeq: ['error', 'smart'],
      'no-console': [
        'warn',
        {
          allow: ['warn', 'error'],
        },
      ],
      // Dialogs, confirmations included, go through React Aria (components/ConfirmDialog).
      'no-alert': 'error',
      // One component library: everything a person presses, picks or types into is react-aria-components', through
      // the wrappers in src/components/, so it behaves the same everywhere.
      'react/forbid-elements': [
        'error',
        {
          forbid: [
            { element: 'button', message: 'Use components/Button.' },
            { element: 'a', message: 'Use Link from react-aria-components.' },
            { element: 'input', message: 'Use components/Field, Checkbox, DatePicker, or FileTrigger.' },
            { element: 'textarea', message: 'Use TextField with rows (components/Field).' },
            { element: 'select', message: 'Use components/Select.' },
            { element: 'form', message: 'Use Form from react-aria-components.' },
            { element: 'dialog', message: 'Use components/Sheet or ConfirmDialog.' },
            { element: 'details', message: 'Use components/Disclosure.' },
            { element: 'summary', message: 'Use components/Disclosure.' },
          ],
        },
      ],
      'unicorn/no-array-reduce': 'off',
      'unicorn/prefer-add-event-listener': 'error',
      'import/no-cycle': 'error',
      'react/react-in-jsx-scope': 'off',
      'unicorn/no-array-sort': 'error',
      'unicorn/no-array-reverse': 'error',
      'no-await-in-loop': 'off',
      'oxc/no-map-spread': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'no-underscore-dangle': 'off',
      'import/no-unassigned-import': [
        'warn',
        {
          allow: ['**/*.css'],
        },
      ],
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
    ignorePatterns: [
      'dist',
      '.cloudflare',
      'coverage',
      'test-results',
      'playwright-report',
      '.claude',
      '.agents',
      'node_modules',
    ],
    overrides: [
      {
        files: ['**/*.test.ts', '**/*.test.tsx'],
        rules: {
          'vitest/require-to-throw-message': 'off',
          'react/forbid-elements': 'off',
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
  },
  plugins: lazyPlugins(async () => {
    // The Cloudflare plugin runs the Worker (worker/index.ts) and a local D1 inside `vp dev`, and builds it with the
    // app. Unit tests don't need it: the Worker's tests use an in-memory SQLite instead.
    if (process.env.VITEST) return [react()]
    const { cloudflare } = await import('@cloudflare/vite-plugin')
    // The e2e tests (playwright.config.ts) run on their own throwaway local D1, not the one `npm run dev` keeps.
    const state = process.env.KAL_STATE_DIR
    // The AI binding (the free AI) only exists on Cloudflare: locally it would need a Cloudflare sign-in, which CI's
    // e2e job and a fresh clone don't have. Local runs answer the free AI with 503 (the app says it is busy).
    const remoteBindings = !!process.env.KAL_REMOTE_AI
    return [
      // React Aria ships its built-in labels in 30-odd languages; the app speaks only Hebrew and English.
      optimizeLocales.vite({ locales: ['he-IL', 'en-US'] }),
      react(),
      // The Worker's types come from @cloudflare/workers-types, so a fresh clone type-checks before its first build.
      cloudflare({ types: { generate: false }, remoteBindings, ...(state ? { persistState: { path: state } } : {}) }),
    ]
  }),
})
