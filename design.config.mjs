/**
 * THE DESIGN SWITCH
 *
 * Three complete designs live in src/designs/. They share one set of content (src/data/) and differ only
 * in look and motion. The value of `design` below decides which one the site is built with.
 *
 *   'dark-3d'    Dark, glow and 3D     near-black, glowing colour, glass cards, portrait in orbit rings
 *   'cinematic'  Cinematic scroll      full-screen scenes that play as you scroll, very large type
 *   'bold'       Bold and colourful    bright colour blocks, huge type, springy motion
 *
 * To switch: change the value, commit and deploy. Nothing else needs to change.
 *
 * To switch for one build without editing this file, set the DESIGN environment variable. It wins over
 * the value below. Locally: `DESIGN=bold yarn build`. On Netlify: Site configuration, Environment
 * variables, add DESIGN.
 *
 * To look at all three side by side: `yarn dev`, then open /preview/dark-3d, /preview/cinematic and
 * /preview/bold. Those addresses exist only on your machine, never on the deployed site.
 *
 * Every design is built and checked by `yarn check` and `yarn test`, whichever one is switched on, so
 * the two that are not live stay ready to use.
 */
export const designs = ['dark-3d', 'cinematic', 'bold'];

export const design = 'cinematic';
