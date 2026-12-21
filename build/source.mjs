// Reads content/profile.md, the single source of truth. Its format is explained at the top of that file.
// Every text becomes { en, fr }; localize() then picks one language.

export const LANGS = ['en', 'fr'];

const HEADER = ['title', 'location', 'work mode', 'mobility', 'email', 'website', 'linkedin headline', 'linkedin top skills'];
const ITEM = ['role', 'dates', 'place', 'employment', 'linkedin title', 'linkedin skills'];
const REQUIRED_SECTIONS = ['Summary', 'Skills', 'Experience', 'Languages'];

const camel = (s) => s.replace(/ (\w)/g, (_, c) => c.toUpperCase());

const short = (s, fail) => {
  const [en, fr = en, extra] = s.split('|').map((x) => x.trim());
  if (!en || !fr || extra !== undefined) fail(`expected "English | Français", got "${s}"`);
  return { en, fr };
};

function parseDates(value, fail) {
  const [from, to, extra] = value.split(' to ').map((x) => x.trim());
  const point = (s) => {
    const [, year, month] = s?.match(/^(\d{4})(?:-(0[1-9]|1[0-2]))?$/) ?? [];
    return year ? { year: Number(year), month: month ? Number(month) - 1 : null } : null;
  };
  const start = point(from);
  const end = to === 'now' ? 'now' : point(to);
  const order = (p, monthIfMissing) => p.year * 12 + (p.month ?? monthIfMissing);
  if (extra || !start || !end || (end !== 'now' && order(end, 11) < order(start, 0))) {
    fail(`dates must look like "2021-03 to 2026-07" or "2026-08 to now", in order; got "${value}"`);
  }
  return { start, end };
}

export function parse(markdown) {
  const profile = { links: [], sections: [] };
  let section, job, item, pending;
  let line = 0;
  const failAt = (at) => (message) => { throw new Error(`content/profile.md:${at}: ${message}`); };

  const add = (kind, text) => {
    const { blocks } = item ?? section;
    if (kind === 'text') return blocks.push({ type: 'text', line, text });
    if (blocks.at(-1)?.type !== 'list') blocks.push({ type: 'list', line, items: [] });
    blocks.at(-1).items.push(text);
  };

  // Blank out comments but keep their line breaks, so reported line numbers stay right.
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, '')).split('\n');

  for (const raw of [...lines, '# end']) {
    line += 1;
    const text = raw.trim();
    const fail = failAt(line);
    if (!text) continue;

    const long = text.match(/^(- )?(en|fr): (.+)$/);
    if (pending && !(long?.[2] === 'fr' && long[1] === pending.bullet)) {
      failAt(pending.line)('this "en:" text needs its "fr:" translation right after it');
    }
    if (line > lines.length) break;

    const heading = text.match(/^(#{1,4}) (.+)$/);
    const field = text.match(/^- ([A-Za-z][A-Za-z ]*): (.+)$/);

    if (heading) {
      const level = heading[1].length;
      if (level === 1) profile.name = heading[2];
      else if (level === 2) {
        section = { type: 'section', line, title: short(heading[2], fail), blocks: [] };
        job = item = undefined;
        profile.sections.push(section);
      } else {
        const parent = level === 3 ? section : job;
        if (!parent) fail(`"${heading[2]}" has no heading above it`);
        if (level === 4 && section.title.en !== 'Experience') fail('"####" headings only work under Experience');
        item = { type: 'item', line, title: short(heading[2], fail), blocks: [] };
        if (level === 3) job = item;
        parent.blocks.push(item);
      }
    } else if (long) {
      if (!section) fail('text must come under a "##" heading');
      if (long[2] === 'en') pending = { line, bullet: long[1], text: long[3] };
      else if (!pending) fail('this "fr:" text needs its "en:" version right before it');
      else {
        add(pending.bullet ? 'list' : 'text', { en: pending.text, fr: long[3] });
        pending = undefined;
      }
    } else if (field && !section) {
      const [, key, value] = field;
      if (HEADER.includes(key)) profile[camel(key)] = short(value, fail);
      else if (/^https:\/\//.test(value)) profile.links.push({ text: key, href: value });
      else fail(`unknown field "${key}"`);
    } else if (field && item) {
      const [, key, value] = field;
      if (!ITEM.includes(key)) fail(`unknown field "${key}"`);
      item[camel(key)] = key === 'dates' ? parseDates(value, fail) : short(value, fail);
    } else if (text.startsWith('- ') && section && !item) {
      add('list', short(text.slice(2), fail));
    } else {
      fail(`not understood: "${text}". Start long text with "en:" or "fr:"`);
    }
  }

  for (const key of ['name', ...HEADER.map(camel)]) {
    if (!profile[key]) throw new Error(`content/profile.md: "${key}" is missing at the top`);
  }
  for (const title of REQUIRED_SECTIONS) {
    if (!sectionOf(profile, title)) throw new Error(`content/profile.md: the "## ${title}" section is missing`);
  }

  // Each layout shows certain kinds of content. Refuse the rest here, so nothing is ever dropped in silence.
  const only = (parent, type, hint) => {
    const wrong = parent.blocks.find((b) => b.type !== type);
    if (wrong || !parent.blocks.length) failAt((wrong ?? parent).line)(`"${parent.title.en}" can only contain ${hint}`);
  };
  only(sectionOf(profile, 'Summary'), 'text', '"en:" and "fr:" paragraphs');
  only(sectionOf(profile, 'Languages'), 'list', '"- English | Français" bullets');
  only(sectionOf(profile, 'Skills'), 'item', '"###" groups');
  for (const group of sectionOf(profile, 'Skills').blocks) only(group, 'text', '"en:" and "fr:" text, without bullets');
  only(sectionOf(profile, 'Experience'), 'item', '"###" jobs');
  for (const { line: at, title, dates, blocks } of sectionOf(profile, 'Experience').blocks) {
    if (!dates) failAt(at)(`"${title.en}" needs a "- dates:" line`);
    const clients = blocks.filter((b) => b.type === 'item');
    const undated = clients.find((c) => !c.dates);
    if (undated && clients.some((c) => c.dates)) {
      failAt(undated.line)(`"${undated.title.en}" has no dates: give them to every client of "${title.en}", or to none`);
    }
  }
  return profile;
}

// Sections are found by their English title, whichever language is shown.
export const sectionOf = (profile, title) =>
  profile.sections.find((s) => (s.key ?? s.title.en) === title);

export function localize(node, lang) {
  if (Array.isArray(node)) return node.map((n) => localize(n, lang));
  if (node === null || typeof node !== 'object') return node;
  if ('en' in node && 'fr' in node) return node[lang];
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, localize(v, lang)]));
  if (node.type === 'section') out.key = node.title.en;
  return out;
}

// ---------- Dates ----------

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
};
const NOW = { en: 'present', fr: "aujourd'hui" };

export function formatDates({ start, end }, lang) {
  const month = (p) => (p.month === null ? '' : `${MONTHS[lang][p.month]} `);
  const full = (p) => (p === 'now' ? NOW[lang] : `${month(p)}${p.year}`);
  if (full(start) === full(end)) return full(start);
  const sameYear = start.year === end.year && start.month !== null && end.month !== null;
  return `${sameYear ? month(start).trim() : full(start)} – ${full(end)}`;
}

export const capitalize = (s) => s[0].toUpperCase() + s.slice(1);
