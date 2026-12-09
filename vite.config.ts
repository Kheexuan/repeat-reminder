import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // Relative paths so the site works at https://<user>.github.io/<repo>/ without configuration.
  base: './',
  server: { host: true, port: 5180 },
  test: { include: ['src/**/*.test.ts', 'worker/src/**/*.test.ts'] },
} as any);
