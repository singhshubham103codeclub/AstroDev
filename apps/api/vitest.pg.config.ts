import { defineConfig } from 'vitest/config';
import baseConfig from './vitest.config';

export default defineConfig({
  ...baseConfig,
  test: {
    environment: 'node',
    include: ['src/**/*.pg.{test,spec}.ts'],
    exclude: [],
    fileParallelism: false,
  },
});
