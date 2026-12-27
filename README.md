# Arulraj Venkadachalam — portfolio (v6)

One-page portfolio of a senior frontend engineer. Static, built with Astro 7, plain CSS and small TypeScript modules. Live at https://arulraj1997.netlify.app.

It has **three designs** and **one switch**.

## Switching the design

Open `design.config.mjs` and change one word:

```js
export const design = 'cinematic'; // or 'bold', or 'dark-3d'
```

Commit and deploy. Nothing else changes: all three designs read the same content, and only the chosen one is in the build.

| Name        | Look                                                                          |
| ----------- | ----------------------------------------------------------------------------- |
| `cinematic` | Cinematic scroll: full-screen scenes that play as you scroll, very large type |
| `bold`      | Bold and colourful: bright colour blocks, huge type, springy motion           |
| `dark-3d`   | Dark, glow and 3D: near-black, glass cards, the portrait inside orbit rings   |

To switch without editing the file, set the `DESIGN` environment variable (it wins over the file). Locally: `DESIGN=bold yarn build`. On Netlify: Site configuration → Environment variables → `DESIGN`.

To look at all three side by side, run `yarn dev` and open `/preview/cinematic`, `/preview/bold` and `/preview/dark-3d`. Those addresses exist only on your machine.

The two designs that are not live are still built, checked and tested every time, so any of them can be switched on at any moment.

## Commands

```bash
yarn install
yarn dev               # http://localhost:4321
yarn build             # the chosen design -> dist/
yarn check             # types, lint, formatting, and content / weight / metadata checks for every design
yarn test              # every design on 18 screen sizes, accessibility, no-JavaScript, motion, performance
DESIGN=bold yarn test  # one design only
yarn render bold look --devices   # screenshots of one design at every screen size -> .shots/bold/look/
```

Needs Node 22.23 or newer and Google Chrome (the tests and the screenshot tool use the installed Chrome).

## Editing content

Every word is in `src/data/`, and a change there changes all three designs:

- `profile.ts` — name, role, headline, the paragraph under it, links, the CV file name, and `careerStart`: the years of experience on the page are worked out from it at build time.
- `content.ts` — navigation, About, How I work with AI, Selected work, Work with me, Skills, Contact. Three switches live here:
  - `openToRoles` — the "open to roles" wording in the hero and the hiring half of the contact section.
  - `openToProjects` — everything for clients: the "Work with me" section, its item in the navigation, the project-work wording in the hero and the project half of the contact section. Set it to `false` and the page speaks to employers only.
  - `showIndependent` — the independent projects listed inside "Work with me".
- `experience.json`, `education.json` — roles and qualifications.
- `site.ts` — page title and description for search engines and link previews, and the two tokens that prove ownership to Google Search Console and Bing Webmaster Tools. The rest of the document head (Open Graph, structured data, the sitemap date) is generated from the files above.

The CV and the site say the same: `yarn check` compares the page with the CV source, when that folder sits next to this one (facts, number tiles, job titles, dates, education, skills, strengths), and fails when they drift apart. It also fails if a denied term (`src/data/checks/public-safe.json`, plus an optional git-ignored `public-safe.private.json`) or a phone number reaches the site.

### Updating the CV

Rebuild it in the resume repo, then copy the **public edition** into `public/`:

```bash
cp ../arulraj-resume/Arulraj_Venkadachalam_CV_public.pdf public/Arulraj_Venkadachalam_CV.pdf
```

The resume repo builds two editions:

- **Full** (`Arulraj_Venkadachalam_CV.pdf`): for direct applications. Never on the site.
- **Public** (`Arulraj_Venkadachalam_CV_public.pdf`, built with `CV_EDITION=public`): the same roles and figures without the phone number. This is the download.

Search engines index the text of a PDF like the text of a page, so `yarn check:content` fails when `public/` holds anything but the public edition, and when the text of that edition contains a denied term or a phone number. It needs the resume repo next to this one to compare: where that is missing, it says the download could not be verified.

## How a design is put together

`src/designs/<name>/` holds one design: `index.astro` (the page), `style.css`, `main.ts`, `design.json` (its colours), `fonts/` and `og.jpg` (its link-preview image, redrawn with `yarn og <name>`).

Shared by all designs: `src/layouts/Base.astro` (document head, structured data), `src/components/Avatar.astro` (the portrait and its depth effect), `src/scripts/kit.ts` (pointer, scroll and count-up helpers) and `src/components/Structure.astro`, the unstyled page that lists every piece of content. A design may arrange that content however it likes, but the content check fails if any piece is missing.

## What the checks hold every design to

- All content in the first HTML paint; the page reads completely with JavaScript off and with reduced motion.
- No overflow, no cut-off text, no text under 12 px and 44 px tap targets on 18 screens, from a 320 px phone to a 2560 px desktop, phones on their side included.
- Name, headline and a CV link in the first screen.
- No accessibility violations (axe, WCAG A and AA).
- One h1, a title and description within length, Open Graph tags and structured data that match the page, no phone number or email in the head, a sitemap with one address and a 404 page that stays out of search.
- Fonts under 60 KB, own JavaScript under 15 KB, first load under 300 KB, no requests to other hosts.
- On a throttled phone: largest paint within 1.5 s, layout shift under 0.02, blocking time under 100 ms.

## Deploy

Netlify, from `dist/` (`netlify.toml`). The build command is `yarn build`.
