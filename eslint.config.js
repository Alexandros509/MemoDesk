import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'src-tauri', 'android', 'mockup', 'node_modules', 'playwright-report', 'test-results'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  // Hexagonal / DDD-Lite Boundary Rule 1: domain/ must remain 100% pure TypeScript
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*'], message: 'domain/ must not depend on React.' },
            { group: ['zustand', 'zustand/*'], message: 'domain/ must not depend on Zustand.' },
            { group: ['dexie', 'dexie/*'], message: 'domain/ must not depend on Dexie.' },
            { group: ['@tiptap/*'], message: 'domain/ must not depend on TipTap.' },
            { group: ['@tauri-apps/*'], message: 'domain/ must not depend on Tauri.' },
            { group: ['@capacitor/*', '@capgo/*'], message: 'domain/ must not depend on Capacitor.' },
            { group: ['firebase', 'firebase/*'], message: 'domain/ must not depend on Firebase.' },
            { group: ['@/application/*', '../application/*', '../../application/*'], message: 'domain/ cannot import from application/.' },
            { group: ['@/infrastructure/*', '../infrastructure/*', '../../infrastructure/*'], message: 'domain/ cannot import from infrastructure/.' },
            { group: ['@/presentation/*', '../presentation/*', '../../presentation/*'], message: 'domain/ cannot import from presentation/.' },
          ],
        },
      ],
    },
  },
  // Boundary Rule 2: application/ depends only on domain/ + zustand
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*'], message: 'application/ must not depend on React.' },
            { group: ['dexie', 'dexie/*'], message: 'application/ must use domain ports, not Dexie directly.' },
            { group: ['@tiptap/*'], message: 'application/ must not depend on TipTap.' },
            { group: ['@tauri-apps/*'], message: 'application/ must use PlatformWindowPort, not Tauri directly.' },
            { group: ['@capacitor/*', '@capgo/*'], message: 'application/ must use domain ports, not Capacitor directly.' },
            { group: ['firebase', 'firebase/*'], message: 'application/ must use SyncPort/AuthPort, not Firebase directly.' },
            { group: ['@/infrastructure/*', '../infrastructure/*', '../../infrastructure/*'], message: 'application/ cannot import infrastructure/ adapters directly.' },
            { group: ['@/presentation/*', '../presentation/*', '../../presentation/*'], message: 'application/ cannot import from presentation/.' },
          ],
        },
      ],
    },
  },
  // Boundary Rule 3: infrastructure/ implements ports, never imports presentation/
  {
    files: ['src/infrastructure/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*'], message: 'infrastructure/ must not depend on React.' },
            { group: ['@/presentation/*', '../presentation/*', '../../presentation/*'], message: 'infrastructure/ cannot import from presentation/.' },
          ],
        },
      ],
    },
  },
  // Boundary Rule 4: presentation/ uses application/ store & pure domain/ types/helpers only — never infrastructure/ directly
  {
    files: ['src/presentation/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['dexie', 'dexie/*'], message: 'presentation/ must not access Dexie directly.' },
            { group: ['@tauri-apps/*'], message: 'presentation/ must use store/PlatformWindowPort, not Tauri directly.' },
            { group: ['@capacitor/*', '@capgo/*'], message: 'presentation/ must use store/ports, not Capacitor directly.' },
            { group: ['firebase', 'firebase/*'], message: 'presentation/ must not access Firebase directly.' },
            { group: ['@/infrastructure/*', '../infrastructure/*', '../../infrastructure/*'], message: 'presentation/ cannot import infrastructure/ directly.' },
          ],
        },
      ],
    },
  },
);
