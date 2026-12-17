import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const SEARCH_META = '<meta name="claude:search" content="Bilingual Arabic and English esports tournament site for the Arab Heroes Delta Force Detonation 5v5 community cup. Browse group standings, the double-elimination playoff bracket, the match schedule, team pages with stats and rosters, and the rules. Dark black and champagne-gold broadcast style with red accents, like an esports league hub." />';

export default defineConfig(({ mode }) => ({
  // The view-only snapshot (npm run build:artifact) is served from a sub-folder, so it uses relative paths.
  base: mode === 'artifact' ? './' : '/',
  plugins: [
    react(),
    mode === 'artifact' && { name: 'snapshot-meta', transformIndexHtml: (html) => html.replace('</title>', `</title>\n    ${SEARCH_META}`) },
  ],
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
}));
