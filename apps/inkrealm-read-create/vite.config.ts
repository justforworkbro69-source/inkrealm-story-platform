import { defineConfig } from 'vite';
import { zite } from 'zitejs/start/plugin/vite';

export default defineConfig({
  plugins: [zite()],
  server: {
    // Dev-previews are reached through a sandbox proxy with a dynamic host
    // header (e.g. 5173-<sandbox>.e2b.app); Vite 8's DNS-rebinding protection
    // would otherwise answer 403 "Blocked request" and the preview stays red.
    allowedHosts: true,
  },
});
