// ESLint covers the TypeScript and Node scripts. The .astro files are checked by `astro check` and Prettier:
// the Astro ESLint plugin needs Node 24.16 or newer, which is more than this project requires.
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      'dist/**',
      'dist-designs/**',
      '.shots/**',
      '.astro/**',
      'node_modules/**',
      'public/**',
      'design-src/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  tseslint.configs.recommended,
  {
    files: ['**/*.{ts,mts,js,mjs}'],
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-console': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
