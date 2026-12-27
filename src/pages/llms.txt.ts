/**
 * /llms.txt: a short plain-text summary of the page for AI assistants that read sites.
 *
 * No search engine reads this file, so it is a courtesy, not a ranking tool. Every line is taken from
 * src/data, word for word, so it cannot say more than the page, and it passes through the same content
 * gate as the page (`node scripts/check-content.mjs`). It carries no email address, no phone number,
 * no availability line and no text addressed to a model.
 */
import type { APIRoute } from 'astro';
import { site } from '@/data/site';
import { profile } from '@/data/profile';
import { about, ai, contact } from '@/data/content';

const absolute = (path: string) => new URL(path, site.url).href;
const list = (items: string[]) => items.map((item) => `- ${item}`);

const lines = [
  `# ${profile.name}`,
  '',
  `> ${site.description}`,
  '',
  profile.lede,
  '',
  ...list([`Role: ${profile.jobTitle}`, `Employer: ${profile.employer}`, `Based in: ${contact.where}`]),
  '',
  `## ${about.strengthsTitle}`,
  '',
  ...list(about.strengths),
  '',
  `## ${ai.title}`,
  '',
  ...list(ai.principles.map((principle) => principle.title)),
  '',
  '## Links',
  '',
  ...list([
    `[${site.title}](${absolute('/')}): the full page`,
    `[${contact.actions.cv}](${absolute(profile.cv.href)})`,
    `[${contact.actions.linkedin}](${profile.links.linkedin})`,
    `[${contact.actions.github}](${profile.links.github})`,
  ]),
  '',
];

export const GET: APIRoute = () =>
  new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
