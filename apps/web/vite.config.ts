import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { rolldownOptions: { input: ['index.html', 'privacy.html'] } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Another port would not match APP_ORIGIN, and the API would refuse every change.
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
});
