// Turns the profile into Markdown: the CVs, the README and the LinkedIn text.
import { localize, sectionOf, formatDates, capitalize } from './source.mjs';

const NOTICE = '<!-- Generated from content/profile.md. Edit that file, then run: node build/build.mjs -->';
export const unbold = (s) => s.replace(/\*\*/g, '');
const join = (parts) => parts.filter(Boolean).join(' · ');

// "Full-time" goes without saying on a CV; anything else, such as an internship, is shown.
const isFullTime = (employment) => /^(Full-time|Temps plein)$/.test(employment);
export const details = (item) => [item.place, item.employment && !isFullTime(item.employment) ? item.employment : null].filter(Boolean);

// ---------- CV ----------

export function cvMarkdown(profile, lang) {
  const cv = localize(profile, lang);
  const out = [
    NOTICE,
    `# ${cv.name}`,
    `**${cv.title}**`,
    join([cv.location, cv.workMode, cv.mobility]),
    join([`[${cv.email}](mailto:${cv.email})`, ...cv.links.map((l) => `[${l.text}](${l.href})`)]),
  ];
  const body = (blocks) => blocks.filter((b) => b.type !== 'item').forEach((b) =>
    out.push(b.type === 'text' ? b.text : b.items.map((i) => `- ${i}`).join('\n')));

  for (const section of cv.sections) {
    out.push(`## ${section.title}`);
    const items = section.blocks.filter((b) => b.type === 'item');
    if (section.key === 'Skills') {
      const colon = lang === 'fr' ? ' :' : ':';
      out.push(items.map((i) => `- **${i.title}${colon}** ${unbold(i.blocks.map((b) => b.text).join(' '))}`).join('\n'));
      continue;
    }
    if (section.key === 'Languages') {
      out.push(join(section.blocks.flatMap((b) => b.items)));
      continue;
    }
    body(section.blocks);
    const entry = (item) => {
      out.push(join([`**${item.title}**`, item.dates && formatDates(item.dates, lang), ...details(item)]));
      body(item.blocks);
    };
    for (const item of items) {
      if (section.key !== 'Experience') { entry(item); continue; }
      out.push(`### ${item.title}${item.role ? ` – ${item.role}` : ''}`);
      out.push(join([capitalize(formatDates(item.dates, lang)), ...details(item)]));
      body(item.blocks);
      item.blocks.filter((b) => b.type === 'item').forEach(entry);
    }
  }
  return `${out.join('\n\n')}\n`;
}

// ---------- README ----------

const BADGES = {
  LinkedIn: ['Mirado RANDRIA', '0A66C2', 'linkedin'],
  LeetCode: ['MiradoRandria', 'FFA116', 'leetcode'],
  Email: ['Contact me', 'D14836', 'gmail'],
};
const FLAGS = { English: '🇬🇧', French: '🇫🇷', Malagasy: '🇲🇬' };

const badge = (name, href) => {
  const [label, color, logo] = BADGES[name];
  return `[![${name}](https://img.shields.io/badge/${name}-${encodeURIComponent(label)}-${color}?logo=${logo}&logoColor=white)](${href})`;
};

export function readme(profile) {
  const [en, fr] = ['en', 'fr'].map((lang) => localize(profile, lang));
  const skills = sectionOf(en, 'Skills').blocks
    .map((group) => [group.title, [...group.blocks.map((b) => b.text).join(' ').matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1])])
    .filter(([, bold]) => bold.length)
    .map(([title, bold]) => `- **${title}:** ${bold.join(', ')}`);
  const links = [...en.links, { text: 'Email', href: `mailto:${en.email}` }].filter((l) => BADGES[l.text]);
  const languages = sectionOf(en, 'Languages').blocks.flatMap((b) => b.items)
    .map((text) => `- ${FLAGS[text.split(' ')[0]] ? `${FLAGS[text.split(' ')[0]]} ` : ''}${text}`);

  return `${NOTICE}

# Hi, I'm ${en.name} 👋

**${en.title}**<br>
*${fr.title}*

${sectionOf(en, 'Summary').blocks.map((b) => b.text).join('\n\n')}

${join([en.location, en.workMode, en.mobility])}

## 📄 My CV
- **Website:** [English](${en.website}) · [Français](${en.website}fr/)
- **Markdown:** [English](cv/cv.en.md) · [Français](cv/cv.fr.md)

## 🛠️ What I work with
${skills.join('\n')}

## 📫 Contact
${links.map((l) => badge(l.text, l.href)).join('\n')}

**Languages:**
${languages.join('\n')}
`;
}

// ---------- LinkedIn ----------

const limit = (name, max, text) => {
  if (text.length > max) throw new Error(`LinkedIn: ${name} is ${text.length} characters, over the limit of ${max}`);
  return text;
};
const paste = (text) => `\`\`\`text\n${text}\n\`\`\``;

export function linkedin(profile) {
  const cv = localize(profile, 'en');
  const lines = (blocks) => blocks.filter((b) => b.type !== 'item')
    .flatMap((b) => (b.type === 'text' ? [b.text] : b.items.map((i) => `• ${i}`))).map((s) => unbold(s).replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')).join('\n');
  const items = (title) => sectionOf(cv, title)?.blocks.filter((b) => b.type === 'item') ?? [];
  const languages = sectionOf(cv, 'Languages').blocks.flatMap((b) => b.items);
  const process = items('Skills').find((s) => s.title.startsWith('AI-assisted'));

  const about = [
    lines(sectionOf(cv, 'Summary').blocks),
    process && `${process.title}: ${lines(process.blocks)}`,
    `${cv.location}. ${cv.workMode}. ${cv.mobility}.\nLanguages: ${languages.join(', ')}.`,
  ].filter(Boolean).join('\n\n');

  // A job whose clients have their own dates becomes one position per client, as on the timeline.
  const positions = items('Experience').flatMap((job) => {
    const clients = job.blocks.filter((b) => b.type === 'item');
    const dated = clients.filter((c) => c.dates);
    if (dated.length) {
      return dated.map((c) => ({ ...c, name: c.linkedinTitle ?? c.title, company: job.title, text: [lines(job.blocks), `${c.title}\n${lines(c.blocks)}`].filter(Boolean).join('\n\n') }));
    }
    const text = [lines(job.blocks), ...clients.map((c) => `${c.title}\n${lines(c.blocks)}`)].join('\n\n');
    return [{ ...job, name: job.role ?? job.title, company: job.role ? job.title : 'Self-employed', text }];
  });

  const entry = (item) => `${join([`**${item.title}**`, item.dates && formatDates(item.dates, 'en')])}\n\n${paste(lines(item.blocks))}`;

  return `${[
    NOTICE,
    '# LinkedIn profile text',
    'Each grey block is ready to paste into the matching LinkedIn field.',
    '## Headline', paste(limit('the headline', 220, cv.linkedinHeadline)),
    '## About', paste(limit('the About text', 2600, about)),
    '## Experience',
    ...positions.flatMap((p, i) => [
      `### ${i + 1}. ${p.name}`,
      join([`Company: ${p.company}`, p.employment, formatDates(p.dates, 'en'), p.place]),
      paste(limit(`"${p.name}"`, 2000, p.text.trim())),
      p.linkedinSkills && `Skills: ${p.linkedinSkills}`,
    ]).filter(Boolean),
    ...['Education', 'Volunteering'].flatMap((title) => (items(title).length ? [`## ${title}`, ...items(title).map(entry)] : [])),
    '## Skills', `Pin these as top skills: ${cv.linkedinTopSkills}`,
    '## Languages', languages.map((l) => `- ${l}`).join('\n'),
  ].join('\n\n')}\n`;
}
