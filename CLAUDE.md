# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Personal portfolio of Arulraj Venkadachalam, Senior Frontend Engineer. **v6**: one page, static, built with Astro 7, plain CSS and small TypeScript modules. No UI framework, no animation library, no 3D library.

The site has **three complete designs** that share one set of content. One switch decides which design is built and deployed:

| Name        | Look                                                                          |
| ----------- | ----------------------------------------------------------------------------- |
| `cinematic` | Cinematic scroll: full-screen scenes that play as you scroll, very large type |
| `bold`      | Bold and colourful: bright colour blocks, huge type, springy motion           |
| `dark-3d`   | Dark, glow and 3D: near-black, glass cards, the portrait inside orbit rings   |

The switch is `design.config.mjs` (`export const design = '…'`). The `DESIGN` environment variable overrides it for one build. Only the chosen design's markup, CSS, fonts and script are in a build.

## Commands

```bash
yarn dev                 # http://localhost:4321 ; every design is also at /preview/<name>
yarn build               # the chosen design -> dist/   (this is what Netlify runs)
yarn build:designs       # every design -> dist-designs/<name>/
yarn check               # types, lint, formatting, then build + content/weight/metadata checks for EVERY design
yarn test                # Playwright against EVERY design on 18 screens, then the throttled performance test
DESIGN=bold yarn test    # the same for one design
yarn render <name> [label] [--steps 8] [--devices]   # screenshots + problem list -> .shots/<name>/<label>/
yarn og [name]           # redraw the social preview image(s) from design.json
node scripts/subset-font.mjs <in> <out.woff2> --axes "wght=400:600"   # cut a font down to budget
```

`yarn check` and `yarn test` must both pass before a task is finished, for all three designs, not only the live one. Look at the result too: `yarn render <name> --devices` and open the pictures.

## Where things live

- `design.config.mjs` — the switch. `integrations/design-switch.mjs` — makes the chosen design the `/` route, copies its `og.jpg` and writes its colours into the web manifest after a build.
- `src/data/` — **all copy**. `profile.ts` (identity, headline, links, the career start that the years of experience are worked out from), `content.ts` (everything else, plus the switches `openToRoles`, `openToProjects` and `showIndependent`), `experience.json`, `education.json`, `site.ts` (title, description). Designs contain no copy of their own.
- `src/data/checks/` — `facts.json` (figures that must be on the page and still match the CV) and `public-safe.json` (terms that must never reach the site; an optional git-ignored `public-safe.private.json` of the same shape is read too). Phone numbers are caught by a pattern (`scripts/contact-patterns.mjs`).
- `src/components/Structure.astro` — the **content contract**: every piece of content, unstyled. `yarn check:content` builds it (as the internal `_contract` design) and fails any design that is missing a piece.
- `src/components/Avatar.astro` — the cut-out portrait with its depth effect. `src/layouts/Base.astro` — head, structured data, skip link. The head (title, description, Open Graph, structured data) is generated from `src/data`, never written by hand, and carries no phone number or email; `yarn check:seo` fails when a tag is missing, doubled or says something the page does not. `src/pages/llms.txt.ts` writes `/llms.txt` from the same data.
- `src/scripts/kit.ts` — motion kit: `data-pointer` (`--mx`, `--my`), `data-scene` (`--p`, `--pin`), `data-count`, `data-depth`. Sets `html.kit-on`, or `html.kit-reduced` under reduced motion.
- `src/designs/<name>/` — one folder per design: `index.astro` (the page), `style.css`, `main.ts`, `design.json` (colours), `fonts/`, `og.jpg`.
- `scripts/` — `build-designs`, `check-designs`, `check-content`, `check-budget`, `check-seo`, `contact-patterns` (the phone and email patterns the two checks share), `render-design`, `make-og`, `subset-font`, `serve-dist`, and the asset makers (`make-avatar-cutout`, `make-icons`, `make-lockup`).
- `tests/` — Playwright: `responsive` (18 screens: overflow; text that is cut off, clipped, covered or on other text; text size, tap targets, first screen), `a11y` (axe, headings, keyboard), `nojs`, `motion`, `perf` (`@perf`), `visual` (`@visual`).

## Rules

- **Truth.** The CV and the site say the same: `yarn check:content` compares every number, role, date, qualification, skill and strength on the page with the CV. The PDF in `public/` must be the CV's public edition; the check fails on any other.
- **Two readers.** Employers get the hero, About, How I work with AI, Selected work, Experience and Skills; clients get "Work with me". Each has a switch in `content.ts`: `openToRoles` and `openToProjects`.
- **Frontend engineer first.** Every section is planned around that.
- **No counts in the hero.** The number tiles open Selected work, beside the work they describe. The one figure in the opening is the years of experience, worked out from `careerStart` in `profile.ts`.
- **How I work with AI** describes practice, never an effect: no speed-up or accuracy figure is quoted, because none has been measured.
- **Public-safe.** Technologies may be named; how a company's system is wired stays generic. No phone number on the page.
- **First paint is complete.** All content is in the HTML. Nothing in the first screen waits for JavaScript or starts hidden in the base CSS; hidden starting states are allowed only under `html.kit-on`. Without JavaScript and under reduced motion the page is fully readable.
- **Every screen.** 320 px phones to 2560 px desktops, phones on their side included: no overflow, no cut-off text, nothing under 12 px, tap targets 44 px on touch, name + headline + CV link in the first screen.
- **Budgets** (fail the checks): fonts 60 KB, own JavaScript 15 KB, first-paint path 170 KB, first load 300 KB; on a throttled phone LCP 1.5 s, FCP 1.0 s, CLS 0.02, TBT 100 ms.
- **No outside requests.** Fonts are self-hosted subsets (`@fontsource-variable/*` cut down with `scripts/subset-font.mjs`).
- An element meant to lie over its neighbours (a sticker on a corner) carries `data-overlap`, a ticker carries `data-pan`; the text tests skip them. Never use either to silence a real fault.
- A hover effect never fades or hides other content.
- A change to the copy is a change to `src/data/`, never to a design. A change to a design stays inside its folder. A new shared need goes into `src/components/` and the content contract.
- `design-src/photo.jpg` is a personal photo: never commit or deploy it.

## Style

Single quotes, trailing commas, 2 spaces, 110 columns (`.prettierrc`). TypeScript strict (`astro/tsconfigs/strict`). British spelling in copy.
