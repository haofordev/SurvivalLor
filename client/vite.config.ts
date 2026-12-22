import { defineConfig, loadEnv } from 'vite';
import { portraitPlugin } from './portraitPlugin';

// Dev: the browser talks to Vite, which forwards /api and /ws to the game server at BACKEND_URL.
// BACKEND_URL comes from client/.env (not in git; see client/.env.example) or the environment,
// e.g. BACKEND_URL=https://xxxx-3100.asse.devtunnels.ms. Unset: the game server on GAME_PORT of this machine.
// Production: `npm run build` writes client/dist, which the game server serves itself on one port.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backend = (env.BACKEND_URL || `http://127.0.0.1:${env.GAME_PORT || '3000'}`).replace(/\/+$/, '');
  const proxyOpts = {
    target: backend,
    changeOrigin: true,
    secure: false,
    // Dev tunnels show a warning page instead of the API unless this header is sent.
    headers: { 'X-Tunnel-Skip-AntiPhishing-Page': 'true' },
  };
  return {
    plugins: [portraitPlugin()],
    server: {
      host: true,
      port: Number(env.VITE_PORT) || 5173,
      strictPort: true,
      allowedHosts: true, // reachable through a tunnel / forwarded domain
      proxy: {
        '/api': proxyOpts,
        '/ws': { ...proxyOpts, ws: true },
      },
      fs: { allow: ['..'] },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
