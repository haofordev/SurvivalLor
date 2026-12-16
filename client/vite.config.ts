import { defineConfig } from 'vite';

// Dev: the browser talks to Vite (5173), which forwards /api and /ws to the game server (3000).
// Production: `npm run build` writes client/dist, which the game server serves itself on one port.
// GAME_PORT / VITE_PORT override the ports (e.g. to test against a second server without touching the live one).
const gamePort = process.env.GAME_PORT || '3000';
export default defineConfig({
  server: {
    host: true,
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: true,
    proxy: {
      '/api': `http://localhost:${gamePort}`,
      '/ws': { target: `ws://localhost:${gamePort}`, ws: true },
    },
    fs: { allow: ['..'] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
