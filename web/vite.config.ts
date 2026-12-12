import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev` serves the UI on :5173 and forwards /api to the Spring Boot API on :8080.
// `npm run build` writes straight into the API's static folder, which Spring Boot serves.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8080' },
    },
  },
  build: {
    outDir: '../api/src/main/resources/static',
    emptyOutDir: true,
  },
});
