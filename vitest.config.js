import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['client/src/test/setup.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**', 'dist/**'],
  },
});
