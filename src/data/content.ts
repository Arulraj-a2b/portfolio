/**
 * Every word on the page that is not about identity (see profile.ts) or the document head (see site.ts).
 * All three designs render from this one file, so a change here changes every design.
 *
 * The page has two readers: an employer hiring a senior or lead frontend engineer, and a client who
 * needs frontend work done. Each reader has their own switch below.
 *
 * The CV must say the same: `yarn check:content` compares the two. Technologies may be named; how a
 * company's system is wired stays generic, and the same check fails on terms that must not reach a page.
 *
 * Voice: first person, plain words, British spelling (as on the CV). No counts in the opening of the
 * page: the numbers sit with the work they describe.
 */
import { profile } from './profile';
import roles from './experience.json';
import schools from './education.json';

export type Fact = { value: string; label: string };
export type WorkCase = { tag: string; title: string; body: string; facts: Fact[]; stack: string[] };
export type WorkRow = { title: string; body: string };
export type Principle = { title: string; body: string };
export type Offer = { title: string; body: string; proof: string };
export type Role = {
  dates: string;
  role: string;
  org: string;
  about: string;
  /** One or two sentences: what the job was. */
  summary: string;
  /** What was delivered there, most important first. */
  highlights: string[];
  stack: string[];
  url?: string;
  current?: boolean;
};
export type School = { award: string; school: string; place: string; years: string };
export type SkillGroup = { name: string; items: string[]; note?: string };

/* Switches ----------------------------------------------------------------- */

/** For employers: the "open to roles" wording in the hero and the hiring half of the contact section. */
export const openToRoles = true;

/**
 * For clients: the "Work with me" section, its place in the navigation, the project-work wording in the
 * hero and the project half of the contact section. Set to false and the page speaks to employers only.
 */
export const openToProjects = false;

/**
 * The independent projects, shown inside "Work with me". They only appear while `openToProjects` is on.
 */
export const showIndependent = false;

/* Header ------------------------------------------------------------------- */

export const nav: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'About', href: '#about' },
  { label: 'AI', href: '#ai' },
  { label: 'Work', href: '#work' },
  { label: 'Experience', href: '#experience' },
  ...(openToProjects ? [{ label: 'Services', href: '#services' }] : []),
  { label: 'Contact', href: '#contact' },
];

/**
 * The name of the button that opens the navigation on a small screen. A design that has such a button
 * uses this as its text or its accessible name.
 */
export const menuLabel = 'Menu';

export const cta = {
  primary: 'Download CV',
  secondary: 'Get in touch',
} as const;

/* Hero --------------------------------------------------------------------- */

/** The availability line. `null` when both switches are off: render nothing in that case. */
export const status: string | null =
  openToRoles && openToProjects
    ? 'Open to senior and lead frontend roles, and to project work'
    : openToRoles
      ? 'Open to senior and lead frontend roles'
      : openToProjects
        ? 'Available for project work'
        : null;

/** Each chip is a word the CV carries (the content check compares them). */
export const tech = [
  'React',
  'TypeScript',
  'Design systems',
  'Accessibility',
  'Playwright',
  'CI/CD',
  'Micro-frontends',
  'Module Federation',
  'React Native',
  'AI-assisted development',
] as const;

/* About -------------------------------------------------------------------- */

/**
 * Who the site is about, in his own voice: a frontend engineer first. Three short paragraphs (who,
 * what he built, the scope he works at today) and the eight key strengths from the CV, in the CV's
 * order. "Act as the frontend lead" is a role, not a held title: the held title is in Experience.
 */
export const about: { title: string; paragraphs: string[]; strengthsTitle: string; strengths: string[] } = {
  title: 'About',
  paragraphs: [
    'I am a frontend engineer in Salem, India. I have built frontends for e-commerce, recruitment, payments, marketing and rewards, shipped 6+ iOS and Android apps, and managed projects for a US client and an Australian client.',
    `I am a ${profile.jobTitle} at The Reward Store, which I joined as its only senior frontend engineer. There I designed the micro-frontend platform and the design system that several products run on, and wrote most of both.`,
    'I act as the frontend lead. I hold the frontend architecture-review role, and about twenty other contributors work in repositories that carry the rules and checks I maintain. I own frontend deployment, release our native app to the App Store and Google Play, review pull requests and mentor a junior developer.',
  ],
  strengthsTitle: 'Key strengths',
  strengths: [
    'Frontend architecture and micro-frontends',
    'Design systems and multi-brand theming',
    'AI-assisted development and code review',
    'Testing and accessibility',
    'Deployment and release ownership',
    'Web performance and bundle budgets',
    'Mobile apps and SDKs',
    'Technical leadership and mentoring',
  ],
};

/* How I work with AI -------------------------------------------------------- */

/**
 * How he uses AI coding agents, and the rules that keep quality while doing it.
 */
export const ai: { title: string; intro: string; principles: Principle[]; facts: Fact[] } = {
  title: 'How I work with AI',
  // "Harness" is explained once, in plain words. The last sentence is deliberate: no effect of AI and no
  // accuracy of the AI review has been measured, so no figure is quoted.
  intro:
    'What an AI coding agent writes for me passes the same checks and review as any other change. In my current role most of our frontend repositories carry a harness: shared rules, hooks and checks around coding agents. I maintain it and ship every upgrade. I built the AI code review that reviewers can request on frontend pull requests, and an internal workspace tool for our developers and their agents. I quote no speed-up figure and no review-accuracy figure, because I have measured neither.',
  // Six principles. Each title is six words or fewer and each body 40 words or fewer. Every body describes how the
  // workflow is designed, never a result. A check "fails"; nothing here says it cannot be bypassed.
  principles: [
    {
      title: 'One set of workflows, four tools',
      body: 'I keep one set of written workflows that four AI coding tools read from one source. In the tools that support one, a guard refuses dangerous shell commands, such as a force push.',
    },
    {
      title: 'A written path per change type',
      body: 'A new feature, a change and a production fix each have written steps. New work needs an approved plan first. A production fix starts from the production code, with the smallest possible diff and a rollback plan.',
    },
    {
      title: 'People keep the decisions',
      body: 'In my workflow an agent never commits on its own. It shows what changed and asks; a yes covers that one commit. People decide the plan, breaking changes, sign-offs and the merge. A named engineer is accountable for every commit.',
    },
    {
      title: 'AI code review, never an approval',
      body: 'A named reviewer asks for the review. The AI reviewer can only read, and reads the whole change twice: to find defects, then to verify each one. People and the AI reviewer share one rubric, which I wrote.',
    },
    {
      title: 'Interface contracts checked across repositories',
      body: 'An interface contract is what one repository exposes to others, such as an API. I wrote checks that name the repositories a change affects. A breaking change fails them until someone other than its author approves a dated deprecation plan.',
    },
    {
      title: 'The guardrails are tested too',
      body: 'One command runs the real hooks and checks on temporary copies. It can also open live agent sessions to prove that an attempt to skip a check is stopped.',
    },
  ],
  // Number tiles: each is listed in checks/facts.json with the CV text that backs it.
  facts: [
    { value: '23', label: 'repositories with AI code review on request' },
    { value: '7', label: 'interface contract detectors' },
    { value: '110+', label: 'repositories described in one file' },
  ],
};

/* Selected work ------------------------------------------------------------ */

export const work: {
  title: string;
  intro: string;
  numbersTitle: string;
  numbers: Fact[];
  cases: WorkCase[];
  more: WorkRow[];
} = {
  title: 'Selected work',
  // The headline says "many products". This line says where these three cases come from.
  intro: 'Three cases from my current role, where several products run on one platform.',
  // The counts live here, beside the work they describe, not in the opening of the page.
  numbersTitle: 'The platform in numbers',
  numbers: [
    { value: '9', label: 'micro-frontends' },
    { value: '90+', label: 'design-system components' },
    { value: '25', label: 'of 31 active frontend repositories started by me' },
    { value: '~460', label: 'Playwright tests' },
    { value: '6', label: 'runtimes for one embed SDK' },
  ],
  // Each case: the decision and what exists today.
  cases: [
    {
      tag: 'Frontend architecture',
      title: 'One micro-frontend platform for several products',
      body: 'I designed a platform of nine micro-frontends on Module Federation, composed into four host applications, so each feature is built once and reused. I started eight of the nine and wrote most of the code.',
      facts: [
        { value: '9', label: 'micro-frontends' },
        { value: '4', label: 'host applications' },
        { value: '8', label: 'of 9 started by me' },
      ],
      stack: ['React 19', 'TypeScript', 'Rspack', 'Module Federation'],
    },
    {
      tag: 'Payments',
      title: 'A shared checkout, from its first version',
      body: 'In 2025 I built the first version of our shared checkout and its payment routing. With the team, it now serves six purchase categories through five payment routes chosen per customer, and handles failed, dismissed and refunded payments.',
      facts: [
        { value: '6', label: 'purchase categories today' },
        { value: '5', label: 'payment routes' },
        { value: '2025', label: 'first version built' },
      ],
      stack: ['React', 'TypeScript', 'Payment gateway integrations'],
    },
    {
      tag: 'Design system',
      title: 'A multi-brand design system',
      body: 'I designed and built the design system our frontends share: more than 90 components with multi-brand theming. I have made almost every release of it. I also wrote its Model Context Protocol (MCP) server for AI coding tools.',
      facts: [
        { value: '90+', label: 'components' },
        { value: '140', label: 'of 144 release tags created by me' },
        { value: '~460', label: 'Playwright tests' },
      ],
      stack: ['Radix UI', 'Tailwind CSS v4', 'Storybook', 'Changesets'],
    },
  ],
  // The rest of the current role, six rows at most. Deployment first: it is what he asked to be shown.
  // There is no backend row: the CV no longer has that bullet, and Skills marks Go as working knowledge.
  more: [
    {
      title: 'Deployment and releases',
      body: 'I own frontend deployment, from build configuration to production fixes. I first wrote 19 of the 22 frontend build recipes. I made more than nine in ten of the production release merges across six apps (August to December 2026).',
    },
    {
      title: 'Mobile releases and embed SDK',
      body: 'I release our native iOS and Android app to the App Store and Google Play. I built its Capacitor shell and prepared most of its versions. I designed and released an embed SDK for six runtimes.',
    },
    {
      title: 'Release isolation and performance',
      body: 'I made each micro-frontend independently releasable, with its own rollback and recovery for visitors on an old build. In five other apps I set up bundle budgets as a gate. The speed rules I wrote for the micro-frontends are targets, not results I have measured.',
    },
    {
      title: 'Testing and accessibility',
      body: 'I set up about 460 Playwright tests against the design system’s Storybook, including accessibility checks. In thirteen repositories a changed file needs its own test and a 90 to 95% coverage floor before it can be pushed. A colleague started this gate and I maintain it.',
    },
    {
      title: 'Architecture leadership and standards',
      body: 'I wrote most of the branch rules our frontend repositories follow, and more than 45 architecture decision records. I built the GitHub Actions pull-request pipeline for 24 frontend repositories from one template, with new-dependency checks and secret scanning.',
    },
    {
      title: 'Backend, planned from the frontend',
      body: 'I plan the backend architecture behind the features I build, starting from what the frontend needs. With AI coding agents I have contributed Go and gRPC routes, protobuf contracts, PostgreSQL migrations and Kafka consumers. I reviewed and tested every change.',
    },
  ],
};

/* Work with me (for clients) ------------------------------------------------ */

/**
 * Finished frontend work, in the past tense, without client names.
 */
const independentProjects: WorkRow[] = [
  {
    title: 'Web and mobile apps',
    body: 'The frontend foundations of a web app for patients and staff, and most of its mobile app.',
  },
  {
    title: 'Shared component library',
    body: 'Built for another product.',
  },
];

/**
 * The client-facing section. `null` when `openToProjects` is off: render nothing in that case, and the
 * navigation drops its "Services" item by itself.
 *
 * Each offer has a proof.
 */
export const services: {
  title: string;
  intro: string;
  offers: Offer[];
  projectsTitle: string;
  /** Empty when `showIndependent` is off: render neither the title nor the list then. */
  projects: WorkRow[];
  workingTitle: string;
  working: string[];
  action: string;
} | null = openToProjects
  ? {
      title: 'Work with me',
      intro: 'I am also open to independent frontend projects.',
      offers: [
        {
          title: 'A frontend built from scratch',
          body: 'A web app designed, built and shipped, from architecture to deployment.',
          proof:
            'On an independent project I set up a new web frontend: component kit, typed API contract, checks and pipeline.',
        },
        {
          title: 'A design system for your team',
          body: 'A component library with theming, documentation and versioned releases.',
          proof: 'On another independent project I built the shared component library.',
        },
        {
          title: 'One frontend, several products',
          body: 'A growing frontend split into parts that teams share and release independently.',
          proof:
            'In my current role I designed a platform of nine micro-frontends in four host applications.',
        },
        {
          title: 'Mobile apps on both stores',
          body: 'iOS and Android apps in React Native or Capacitor, through to store release.',
          proof:
            'I shipped React Native apps to both stores in an earlier role, and I release a Capacitor app in my current one.',
        },
        {
          title: 'Checkout and payment flows',
          body: 'A checkout and its payment routing, built into your product.',
          proof: 'In my current role I built the first version of a shared checkout and its payment routing.',
        },
        {
          title: 'AI coding agents, set up safely',
          body: 'Coding agents that work from your project’s written conventions, tested before your team relies on them.',
          proof: 'I set this up on independent projects and tested it with agent tasks scored by a script.',
        },
      ],
      projectsTitle: 'Independent projects',
      projects: showIndependent ? independentProjects : [],
      workingTitle: 'Working with clients',
      working: [
        `I work in English, from ${profile.location} (${profile.timezone}).`,
        'In an earlier role I managed projects for a US client and an Australian client.',
      ],
      action: 'Start a conversation',
    }
  : null;

/* Experience and education -------------------------------------------------- */

export const experience: { title: string; intro: string; roles: Role[] } = {
  title: 'Experience',
  intro: 'The CV has the full detail.',
  roles,
};

export const education: { title: string; schools: School[]; languagesTitle: string; languages: string[] } = {
  title: 'Education',
  schools,
  languagesTitle: 'Languages',
  // The CV's words, English first.
  languages: ['English (Professional Working Proficiency)', 'Tamil (Native)'],
};

/* Skills -------------------------------------------------------------------- */

/** The CV's skills rows, item for item. No payment vendor is named, here or on the CV. */
export const skills: { title: string; groups: SkillGroup[] } = {
  title: 'Skills',
  groups: [
    {
      name: 'Frontend',
      items: [
        'React 19',
        'TypeScript',
        'JavaScript',
        'HTML',
        'CSS',
        'Next.js',
        'Vite',
        'React Router',
        'Tailwind CSS v4',
        'React Hook Form + Zod',
        'Redux Toolkit / RTK Query',
      ],
    },
    {
      name: 'Architecture and build',
      items: [
        'Micro-frontends',
        'Module Federation',
        'Rspack / webpack',
        'Code splitting',
        'Bundle budgets',
        'Design systems',
        'Radix UI',
        'pnpm / Turborepo monorepos',
        'Changesets',
      ],
    },
    {
      name: 'Payments and APIs',
      items: [
        'Payment gateway integrations',
        'Points and wallet checkout',
        'REST APIs',
        'OpenAPI (generated types)',
        'GraphQL (Apollo, AWS AppSync)',
        'Server-sent events',
        'OAuth / SSO / OTP',
      ],
    },
    {
      name: 'Testing and accessibility',
      items: [
        'Unit and component tests',
        'Vitest',
        'Jest',
        'React Testing Library',
        'Playwright',
        'axe-core accessibility checks',
        'Storybook',
        'Push-time coverage gates',
      ],
    },
    {
      name: 'Mobile, cloud and delivery',
      items: [
        'React Native',
        'Capacitor',
        '6+ iOS and Android apps shipped',
        'Mobile SDKs',
        'AWS Amplify',
        'CI/CD',
        'GitHub Actions',
        'GitLab CI',
        'Bitbucket Pipelines',
        'Git',
        'Feature flags',
      ],
    },
    {
      name: 'AI-assisted development',
      items: [
        'Claude Code',
        'Cursor',
        'Codex',
        'Antigravity',
        'Agent rules, skills and hooks',
        'MCP server',
        'AI code review',
        'API contract checks',
      ],
    },
    {
      name: 'Backend (AI-assisted)',
      items: ['Go / gRPC', 'protobuf', 'PostgreSQL', 'Kafka', 'Backend architecture planning'],
    },
  ],
};

/* Contact and footer -------------------------------------------------------- */

/**
 * One section, two ways in. Each half is `null` when its switch is off: render only the halves that
 * exist. With both off, the section still has its title, the "where" line and the actions.
 */
export const contact: {
  title: string;
  roles: { title: string; body: string } | null;
  projects: { title: string; body: string } | null;
  where: string;
  actions: { email: string; linkedin: string; github: string; cv: string };
} = {
  title: 'Let’s talk.',
  roles: openToRoles
    ? {
        title: 'For employers',
        body: 'I am open to senior and lead frontend roles.',
      }
    : null,
  projects: openToProjects
    ? {
        title: 'For clients',
        body: 'Tell me your goal, your stack, your timeline and a budget range.',
      }
    : null,
  where: `${profile.location} · India Standard Time (${profile.timezone})`,
  actions: {
    email: 'Email me',
    linkedin: 'LinkedIn',
    github: 'GitHub',
    cv: 'CV (PDF)',
  },
};

export const footer = {
  /** The year is the build year, so the line never goes stale. */
  copyright: `© ${new Date().getFullYear()} ${profile.name}`,
} as const;
