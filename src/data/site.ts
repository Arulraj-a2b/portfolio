/**
 * Site-wide facts used by the document head, the social tags and the structured data.
 *
 * Name, role and location are read from profile.ts, so the head cannot say something the page does not.
 * scripts/check-seo.mjs checks every value here against the built page.
 */
import { profile } from './profile';

/**
 * The offset of his city from UTC. A reader abroad needs the offset, not the letters "IST", and a
 * time zone is the first thing a remote employer or client looks for.
 */
const UTC_OFFSET = 'UTC+5:30';

/**
 * Ownership tokens for Google Search Console and Bing Webmaster Tools. Each service gives a token when
 * the site is added (the "HTML tag" method): paste only the value of its content attribute here and
 * deploy. Empty means no tag is printed. The tokens are public by design.
 */
const verification: { google: string; bing: string } = {
  google: '',
  bing: '',
};

export const site = {
  /** Keep in step with SITE in astro.config.mjs (the check compares them). No trailing slash. */
  url: 'https://arulraj1997.netlify.app',
  /** British English, as the copy is written. The Open Graph locale (en_GB) is worked out from it. */
  lang: 'en-GB',
  /** Name first, then the role. Never a title he has not held. */
  title: `${profile.name} | ${profile.role}`,
  /**
   * Shown under the title in a search result and in a link preview: level, city and country with the
   * UTC offset, then the kind of work and the stack. Level and place come first because some previews
   * show only the first 80 characters. The check holds it to 70 to 170 characters.
   */
  description: `${profile.role} in ${profile.location} (${UTC_OFFSET}): micro-frontend platforms, design systems, checkout flows and mobile apps in React and TypeScript.`,
  /**
   * Social preview, 1200 x 630. Each design has its own (src/designs/<name>/og.jpg, drawn by
   * `node scripts/make-og.mjs`); the build copies the chosen design's image to this address.
   */
  ogImage: {
    path: '/og.jpg',
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: `${profile.name}, ${profile.role}`,
  },
  /** The portrait named in the structured data: the same photo the page shows as a cut-out. */
  portrait: {
    path: '/avatar-3d.jpg',
    width: 1024,
    height: 1024,
  },
  verification,
};
