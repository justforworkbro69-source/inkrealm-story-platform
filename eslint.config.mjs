// INKREALM shared ESLint flat config. Pragmatic rule levels: real bug classes
// (hook misuse) fail the build, while established-codebase style nits (unused
// imports, dead assignments) report as warnings. `npm run lint` runs with
// --quiet so only errors fail CI; run `npx eslint .` to see the full ratchet.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.zite/**',
      '**/routeTree.gen.ts',
      '**/public/**',
      'automations/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // The codebase is intentionally `any`-pragmatic against a dynamic SDK.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-require-imports': 'warn',
      'no-useless-assignment': 'warn',
      'prefer-const': 'warn',
      'no-undef': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
);
