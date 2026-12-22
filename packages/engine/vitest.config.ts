import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'scripts/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'scripts/**/*.ts'],
      // The component index is written by the build from the web app's
      // components, not code of its own.
      exclude: ['**/*.spec.ts', 'src/fixtures/**', 'src/generated/**'],
      thresholds: {
        statements: 80,
      },
    },
  },
});
