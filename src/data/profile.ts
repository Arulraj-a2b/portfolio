/**
 * Who the site is about. `yarn check:content` compares the facts on the page with the CV.
 */
/**
 * The month the first job started (May 2020, as on the CV). Years of experience are worked out
 * from it at build time, so the figure moves on by itself: "6+" until April 2027, "7+" from May 2027.
 */
export const careerStart = { year: 2020, month: 5 } as const;

/** Whole years in frontend so far. */
export function experienceYears(today: Date = new Date()): number {
  const months = (today.getFullYear() - careerStart.year) * 12 + (today.getMonth() + 1 - careerStart.month);
  return Math.max(0, Math.floor(months / 12));
}

const years = `${experienceYears()}+`;
const WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
/** The same figure as a word, for running text: "six". */
const yearsWord = WORDS[experienceYears()] ?? String(experienceYears());

export const profile = {
  name: 'Arulraj Venkadachalam',
  short: 'Arulraj V',
  initials: 'AV',
  role: 'Senior Frontend Engineer',
  /** From the CV headline. */
  roleAlt: 'Frontend Architect',
  /** Current job title, as on the CV. Used in structured data. */
  jobTitle: 'Senior Software Engineer, Frontend',
  employer: 'The Reward Store',
  location: 'Salem, India',
  city: 'Salem',
  region: 'Tamil Nadu',
  country: 'IN',
  /** The offset, not "IST": that abbreviation is shared by three time zones. */
  timezone: 'UTC+5:30',

  /**
   * General on purpose: no number, because the work spans many different products.
   */
  headline: 'I build the frontend behind many products, on web and mobile.',
  /** The part of the headline that carries the accent treatment. Must be a substring of `headline`. */
  headlineAccent: 'many products',
  /**
   * The short form. A design shows both lines: one as the page's main heading, the other as a
   * statement or a sign-off. Which is which is the design's choice.
   */
  headlineShort: 'Frontend platforms, built to ship.',
  /**
   * Three short sentences, 45 words at most. No count except the years: the numbers sit with the work.
   * The third sentence is the claim "ai-daily-use"; "every day" is his own word.
   */
  lede: `I have spent ${years} years in frontend engineering. I design the architecture, build the product and own its release to production. I work with AI coding agents every day, under written rules, automated checks and review.`,
  /** For example "6+". Worked out from `careerStart`. */
  years,
  /** For example "six". Worked out from `careerStart`. */
  yearsWord,

  cv: { href: '/Arulraj_Venkadachalam_CV.pdf', download: 'Arulraj_Venkadachalam_CV.pdf' },
  email: 'abofficial1997@gmail.com',
  links: {
    linkedin: 'https://www.linkedin.com/in/abofficial1997',
    github: 'https://github.com/Arulraj-a2b',
  },
} as const;
