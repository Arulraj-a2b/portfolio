/**
 * Astro integration behind the design switch (see design.config.mjs).
 *
 * It makes the chosen design's page the home page, so only that design's markup, styles, fonts and
 * scripts are in the build: the other two cost visitors nothing. After a build it also copies the
 * chosen design's social preview image and writes its colours into the web manifest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { design as configured, designs } from '../design.config.mjs';

/** Built only by the content check (scripts/check-content.mjs). Never a choice for the site. */
export const CONTRACT = '_contract';

/** The design this build uses: the DESIGN environment variable if set, else design.config.mjs. */
export function activeDesign() {
  const id = String(process.env.DESIGN || configured || '').trim();
  if (id !== CONTRACT && !designs.includes(id)) {
    throw new Error(
      `Unknown design "${id}". Use one of: ${designs.join(', ')}. ` +
        'Set it in design.config.mjs, or with the DESIGN environment variable.',
    );
  }
  return id;
}

export default function designSwitch() {
  const id = activeDesign();
  let root = process.cwd();
  return {
    name: 'design-switch',
    hooks: {
      'astro:config:setup': ({ config, command, injectRoute, logger }) => {
        root = fileURLToPath(config.root);
        const page = (design) => new URL(`./src/designs/${design}/index.astro`, config.root);
        injectRoute({ pattern: '/', entrypoint: page(id) });
        // Local previews of every design. Never part of a build.
        if (command === 'dev') {
          for (const design of designs)
            injectRoute({ pattern: `/preview/${design}`, entrypoint: page(design) });
        }
        logger.info(`design: ${id}`);
      },
      'astro:build:done': ({ dir, logger }) => {
        if (id === CONTRACT) return;
        const out = fileURLToPath(dir);
        const folder = path.join(root, 'src', 'designs', id);

        const preview = path.join(folder, 'og.jpg');
        if (fs.existsSync(preview)) fs.copyFileSync(preview, path.join(out, 'og.jpg'));
        else logger.warn(`${id} has no og.jpg. Run: node scripts/make-og.mjs ${id}`);

        const manifestFile = path.join(out, 'manifest.webmanifest');
        if (fs.existsSync(manifestFile)) {
          const meta = JSON.parse(fs.readFileSync(path.join(folder, 'design.json'), 'utf8'));
          const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
          manifest.theme_color = meta.themeColor;
          manifest.background_color = meta.backgroundColor;
          fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
        }
      },
    },
  };
}
