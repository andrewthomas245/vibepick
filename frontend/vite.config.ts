import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Dev proxy to the local backend (backend/server.js) so the frontend
    // can call /api/* without shipping any third-party keys in the bundle.
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
