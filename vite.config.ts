import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleMetaProxy } from './server/proxyHandler.mjs';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'meta-muse-api-proxy',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && (req.url.startsWith('/api/meta/') || req.url.startsWith('/api/proxy-media'))) {
            handleMetaProxy(req, res, next);
          } else {
            next();
          }
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && (req.url.startsWith('/api/meta/') || req.url.startsWith('/api/proxy-media'))) {
            handleMetaProxy(req, res, next);
          } else {
            next();
          }
        });
      },
    },
  ],
  server: {
    port: 5173,
    host: true,
  },
});
