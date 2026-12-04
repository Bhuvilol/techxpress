import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001',
          changeOrigin: true,
        },
        // Local dev only: the portal runs on its own dev server (5174). In
        // production the Worker serves /vortex on the same domain instead.
        '/vortex': {
          target: env.VITE_PORTAL_DEV_TARGET || 'http://localhost:5174',
          ws: true,
          changeOrigin: true,
        },
        // The opening show's live push (see src/showtime/useShowtime.js).
        '/socket.io': {
          target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001',
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
