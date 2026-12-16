import { defineConfig } from 'vite';

// Dev: the browser talks to Vite (5173), which forwards /api and /ws to the game server (3000).
// Production: `npm run build` writes client/dist, which the game server serves itself on one port.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
    fs: { allow: ['..'] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
