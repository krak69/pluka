import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  // Même alias que le site, pour tester le module réellement livré.
  resolve: {
    alias: { '@': resolve(import.meta.dirname, 'src') },
  },
});
