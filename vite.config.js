import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const KC_SERVER = 'http://172.30.0.188:8181';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,   // expose to network (0.0.0.0)
    port: 5173,
    proxy: {
      // Proxy all Keycloak API calls — browser sees same origin, no CORS
      '/realms': {
        target: KC_SERVER,
        changeOrigin: true,
        secure: false,
      },
      '/admin': {
        target: KC_SERVER,
        changeOrigin: true,
        secure: false,
      },
    }
  }
})