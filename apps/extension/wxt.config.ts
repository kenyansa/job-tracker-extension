import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// Public addresses, not secrets. Everything built into an extension can be read by whoever installs it.
const apiUrl = new URL(process.env.API_URL ?? 'http://localhost:4000').origin;
const appUrl = new URL(process.env.APP_URL ?? 'http://localhost:5173').origin;

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  outDir: process.env.WXT_OUT_DIR ?? '.output',
  // Load the extension by hand: WSL has no browser of its own to open.
  webExt: { disabled: true },
  manifest: {
    name: 'Job Tracker',
    description: 'Save the job post you are reading to your Job Tracker board.',
    // activeTab reads the current page only after a click, so there is no access to other sites.
    permissions: ['activeTab', 'scripting', 'storage'],
    host_permissions: [`${apiUrl}/*`],
  },
  vite: () => ({
    plugins: [tailwindcss()],
    define: { __API_URL__: JSON.stringify(apiUrl), __APP_URL__: JSON.stringify(appUrl) },
  }),
});
