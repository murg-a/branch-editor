import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Un solo file HTML: si apre anche facendo doppio clic, senza server.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  test: { include: ['test/**/*.test.ts'] },
} as any);
