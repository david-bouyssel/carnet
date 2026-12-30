import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readConfig } from './firebase-config.mjs';

// « / » partout, sauf pour la copie laissée à l'ancienne adresse (deploy.yml).
const base = process.env.CARNET_BASE || '/';
const csp = (emu: boolean): Plugin => ({
  name: 'csp', apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend', attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https://www.google.com/images/cleardot.gif", "font-src 'self' data:",
        "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com" + (emu ? ' http://127.0.0.1:9099 http://127.0.0.1:8080' : ''),
        "object-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; '),
    },
  }],
});

export default defineConfig(({ mode }) => ({
  base,
  // Variable GitHub pour la publication, fichier .env.local pour développer.
  define: { __FIREBASE__: JSON.stringify(mode === 'emu' ? null : readConfig(loadEnv(mode, process.cwd(), 'CARNET_').CARNET_CONFIG)) },
  build: { chunkSizeWarningLimit: 900 },
  plugins: [csp(mode === 'emu'), VitePWA({
    registerType: 'autoUpdate', injectRegister: 'script-defer',
    manifest: {
      id: base, name: 'Carnet', short_name: 'Carnet', description: 'Mes liens, idées et notes.', lang: 'fr',
      start_url: './', scope: './', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      share_target: { action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
    },
    // Une nouvelle version s'active sans attendre la fermeture de tous les onglets ; src/update.ts propose alors de recharger.
    workbox: { skipWaiting: true, clientsClaim: true, globPatterns: ['**/*.{js,css,html,woff2,png}'], navigateFallback: base + 'index.html',
      navigateFallbackDenylist: [/^\/__\//] },
  })],
}));
