import { resolve } from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@main': resolve('src/main'),
      '@shared': resolve('src/shared'),
      '@core': resolve('src/core'),
      '@database': resolve('src/database'),
      '@security': resolve('src/security'),
      '@services': resolve('src/services'),
      '@modules': resolve('src/modules'),
      '@integrations': resolve('src/integrations'),
      '@renderer': resolve('src/renderer/src'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
  },
});
