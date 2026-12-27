/** The designs the site can be built with. Keep in step with design.config.mjs. */
export type DesignId = 'dark-3d' | 'cinematic' | 'bold';

/** What each design declares about itself in its design.json. */
export type DesignMeta = {
  id: DesignId;
  name: string;
  /** Drives <meta name="color-scheme"> so form controls and scrollbars match the page. */
  colorScheme: 'dark' | 'light';
  /** Browser chrome colour and the web manifest's theme colour. The page background at the top. */
  themeColor: string;
  /** Web manifest background colour (the splash screen of an installed site). */
  backgroundColor: string;
  /** Colours for the social preview image, drawn by scripts/make-og.mjs. */
  og: { background: string; text: string; muted: string; accent: string; accent2: string };
};
