import { defineConfig } from 'vite';

function multiplayerPlugin() {
  return {
    name: 'atomic-frontline-multiplayer',
    configureServer(server) {
      if (server.httpServer) {
        import('./server/multiplayer.js').then(({ attachMultiplayer, handleApi }) => {
          attachMultiplayer(server.httpServer);
          server.middlewares.use((req, res, next) => {
            if (req.url && req.url.startsWith('/api')) {
              handleApi(req, res).catch(next);
            } else {
              next();
            }
          });
        }).catch((err) => console.warn('[Multiplayer Plugin] Server hook warning:', err.message));
      }
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        import('./server/multiplayer.js').then(({ attachMultiplayer, handleApi }) => {
          attachMultiplayer(server.httpServer);
          server.middlewares.use((req, res, next) => {
            if (req.url && req.url.startsWith('/api')) {
              handleApi(req, res).catch(next);
            } else {
              next();
            }
          });
        }).catch((err) => console.warn('[Multiplayer Plugin] Preview server hook warning:', err.message));
      }
    }
  };
}

// Perf (docs/PERF.md): vendor code is split into separately cacheable chunks that download in parallel
// (three / post FX / physics+nav); game code stays small so most edits only invalidate one chunk.
const VENDOR = [
  ['rapier', /@dimforge/],
  ['three', /node_modules\/three\//],
  ['postfx', /node_modules\/(postprocessing|n8ao)\//],
  ['nav', /@recast-navigation/],
  ['vendor', /node_modules\//],
];

export default defineConfig({
  base: './',
  plugins: [multiplayerPlugin()],
  server: { host: '0.0.0.0', strictPort: true, port: 5173, proxy: { '/multiplayer': { target: 'ws://127.0.0.1:8081', ws: true }, '/api': 'http://127.0.0.1:8081' }, hmr: process.env.NO_HMR ? false : true, watch: process.env.NO_HMR ? { ignored: ['**/*'] } : undefined },
  preview: { host: '0.0.0.0', port: 5173, strictPort: true, allowedHosts: true, proxy: { '/multiplayer': { target: 'ws://127.0.0.1:8081', ws: true }, '/api': 'http://127.0.0.1:8081' } },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        codeSplitting: { groups: VENDOR.map(([name, test], i) => ({ name, test, priority: VENDOR.length - i })) },
      },
    },
  },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat', '@recast-navigation/core', '@recast-navigation/wasm'] },
});
