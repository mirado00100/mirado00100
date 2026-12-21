// Turns the profile into the website: one page per language.
import { localize, sectionOf, formatDates, capitalize } from './source.mjs';
import { details, unbold } from './markdown.mjs';

const UI = {
  en: { other: 'fr', otherName: 'Français', otherPath: 'fr/', root: '', save: 'Save as PDF', skip: 'Skip to content', career: 'Career timeline', independent: 'Independent' },
  fr: { other: 'en', otherName: 'English', otherPath: '../', root: '../', save: 'Enregistrer en PDF', skip: 'Aller au contenu', career: 'Chronologie du parcours', independent: 'Indépendant' },
};

// ---------- Dates -> timeline ----------

// Months are counted from year 0. A date without a month starts in January and ends in December.
function range({ start, end }, now) {
  const last = end === 'now' ? { year: now.getUTCFullYear(), month: now.getUTCMonth() } : end;
  const from = start.year * 12 + (start.month ?? 0);
  return { start: from, months: last.year * 12 + (last.month ?? 11) - from + 1 };
}

// One segment per dated client; a job whose clients carry no dates is one segment.
export function timeline(cv, now = new Date()) {
  return sectionOf(cv, 'Experience').blocks.flatMap((job) => {
    const dated = job.blocks.filter((b) => b.type === 'item' && b.dates);
    return (dated.length ? dated : [job]).map((item) => ({ job, item, ...range(item.dates, now) }));
  }).sort((a, b) => a.start - b.start);
}

// ---------- Data -> HTML ----------

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const safeHref = (href) => {
  if (!/^(https:\/\/|mailto:)/.test(href)) throw new Error(`Refused link: ${href}`);
  return escape(href);
};

// Links to other sites open in a new tab.
const anchor = (href, html) =>
  `<a href="${safeHref(href)}"${href.startsWith('https:') ? ' target="_blank" rel="noopener"' : ''}>${html}</a>`;

// Escapes, then sets real apostrophes and French no-break spaces.
const typeset = (s) => escape(s).replace(/'/g, '’').replace(/ ([:;?!»])/g, '\u00a0$1');

// Typesets text (bold only matters to the README) and turns [text](url) into links, leaving the address itself untouched.
const inline = (s) => unbold(s).split(/(\[[^\]]+\]\([^)]+\))/).map((part) => {
  const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  return link ? anchor(link[2], typeset(link[1])) : typeset(part);
}).join('');

// For places that can't hold a link (page title, description, tooltips, labels): keeps only the link's words.
const words = (s) => unbold(s).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const plain = (s) => typeset(words(s));

const slug = (s) => words(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 3).join('-');

// site/style.css defines the stripe colours .s0 to .s5; further placements reuse them in order.
const colour = (i) => `s${i % 6}`;

function renderBlock(block, context, level = 3) {
  if (block.type === 'text') return `<p>${inline(block.text)}</p>`;
  if (block.type === 'list') return `<ul>${block.items.map((i) => `<li>${inline(i)}</li>`).join('\n')}</ul>`;

  const { stripes, lang } = context;
  const stripe = stripes.indexOf(block);
  const swatch = stripe < 0 ? '' : `<span class="swatch ${colour(stripe)}" aria-hidden="true"></span>`;
  const when = block.dates ? `<p>${swatch}${inline(capitalize(formatDates(block.dates, lang)))}</p>` : '';
  const where = details(block).map((d) => `<p>${inline(d)}</p>`).join('');
  const role = block.role ? `<span class="role">${inline(block.role)}</span>` : '';
  const isJob = context.jobs.includes(block);
  const own = block.blocks.filter((b) => b.type !== 'item');
  const clients = block.blocks.filter((b) => b.type === 'item');
  return `<article class="row ${isJob ? 'job' : 'entry'}"${isJob ? ` id="${slug(block.title)}"` : ''}>
<div class="when">${when}${where}</div>
<div class="what"><h${level}>${inline(block.title)}${role}</h${level}>
${own.map((b) => renderBlock(b, context)).join('\n')}</div>
</article>
${clients.map((b) => renderBlock(b, context, 4)).join('\n')}`;
}

function renderSection(section, context) {
  if (section.key === 'Skills') {
    const rows = section.blocks.map((group) =>
      `<div class="row"><dt>${inline(group.title)}</dt><dd>${inline(group.blocks.map((b) => b.text).join(' '))}</dd></div>`);
    return `<dl>${rows.join('\n')}</dl>`;
  }
  if (section.key === 'Languages') {
    return `<ul class="plain">${section.blocks.flatMap((b) => b.items).map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`;
  }
  return section.blocks.map((b) => renderBlock(b, context)).join('\n');
}

// The cloth: one thread per month, one colour per placement, a bright thread every January.
function renderCloth(segments, ui, lang) {
  const first = segments[0].start;
  const end = Math.max(...segments.map((s) => s.start + s.months));
  const total = end - first;
  const bands = segments.map((s, i) => {
    const x = s.start - first;
    const threads = Array.from({ length: s.months }, (_, m) =>
      `<rect class="${(s.start + m) % 12 === 0 ? 'january' : 'thread'}" x="${x + m}" width="${(s.start + m) % 12 === 0 ? 0.34 : 0.12}" height="100"/>`);
    return `<g><title>${plain(s.item.title)}, ${plain(capitalize(formatDates(s.item.dates, lang)))}</title><rect class="${colour(i)}" x="${x}" width="${s.months}" height="100"/>${threads.join('')}</g>`;
  });

  // Each label runs from its job's start to the next job's start, on the same scale as the cloth.
  const jobs = [...new Set(segments.map((s) => s.job))]
    .map((job) => ({ job, start: segments.find((s) => s.job === job).start }));
  const labels = jobs.map(({ job, start }, i) =>
    `<li style="--months:${(jobs[i + 1]?.start ?? end) - start}"><a href="#${slug(job.title)}">${plain(job.role ? job.title : ui.independent)}</a> <span>${Math.floor(start / 12)}</span></li>`);

  return `<nav class="career" aria-label="${ui.career}">
<svg class="cloth" viewBox="0 0 ${total} 100" preserveAspectRatio="none" aria-hidden="true">${bands.join('')}</svg>
<ol>${labels.join('')}</ol>
</nav>`;
}

export function render(profile, lang, now = new Date()) {
  const cv = localize(profile, lang);
  const ui = UI[lang];
  const segments = timeline(cv, now);
  const context = { lang, stripes: segments.map((s) => s.item), jobs: sectionOf(cv, 'Experience').blocks };
  const summary = sectionOf(cv, 'Summary');
  const sections = cv.sections.filter((s) => s !== summary);
  const description = words(summary.blocks[0].text).split('. ')[0].replace(/\.$/, '');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${plain(cv.name)}, ${plain(cv.title)}</title>
<meta name="description" content="${plain(description)}.">
<meta property="og:title" content="${plain(cv.name)}, ${plain(cv.title)}">
<meta property="og:description" content="${plain(description)}.">
<meta property="og:type" content="profile">
<link rel="alternate" hreflang="${ui.other}" href="${ui.otherPath}">
<link rel="icon" href="${ui.root}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${ui.root}fonts/mona-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${ui.root}style.css">
</head>
<body>
<a class="skip" href="#content">${ui.skip}</a>
<header>
<div class="tools"><a href="${ui.otherPath}" hreflang="${ui.other}" lang="${ui.other}">${ui.otherName}</a><button type="button" hidden onclick="print()">${ui.save}</button></div>
<h1>${inline(cv.name)}</h1>
<p class="title">${inline(cv.title)}</p>
</header>
${segments.length ? renderCloth(segments, ui, lang) : ''}
<main id="content">
<section class="row intro">
<div class="when">${[cv.location, cv.workMode, cv.mobility].map((m) => `<p>${inline(m)}</p>`).join('')}</div>
<div class="what"><h2 class="quiet">${inline(summary.title)}</h2>
${renderSection(summary, context)}
<p class="contact"><a class="email" href="${safeHref(`mailto:${cv.email}`)}">${inline(cv.email)}</a> ${cv.links.map((l) => anchor(l.href, inline(l.text))).join(' ')}</p></div>
</section>
${sections.map((s) => `<section>
<h2>${inline(s.title)}</h2>
${renderSection(s, context)}
</section>`).join('\n')}
</main>
<script>document.querySelector('.tools button').hidden = false</script>
</body>
</html>
`;
}
