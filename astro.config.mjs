import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import designSwitch from './integrations/design-switch.mjs';

const SITE = 'https://arulraj1997.netlify.app';

// One instant for the whole build. The sitemap's lastmod (below) and dateModified in the structured
// data (src/layouts/Base.astro reads this variable) are the same value, so the two always agree.
const BUILD_TIME = new Date();
process.env.SITE_BUILD_TIME = BUILD_TIME.toISOString();

// Which of the three designs is built is decided in design.config.mjs.
export default defineConfig({
  site: SITE,
  output: 'static',
  trailingSlash: 'ignore',
  // Lossless whitespace handling: the page's text is checked word for word against the CV.
  compressHTML: true,
  // One page, so its CSS travels inside the HTML: no render-blocking stylesheet request.
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  integrations: [designSwitch(), sitemap({ lastmod: BUILD_TIME })],
  vite: {
    build: {
      // Keeps the prefixes these browsers still need (for example -webkit-backdrop-filter).
      cssTarget: ['chrome111', 'edge111', 'firefox128', 'safari16.4'],
    },
  },
});
