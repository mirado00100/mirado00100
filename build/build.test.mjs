import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, localize, LANGS } from './source.mjs';
import { cvMarkdown, readme, linkedin } from './markdown.mjs';
import { render, timeline } from './page.mjs';
import { readSource, generatedFiles } from './build.mjs';

const now = new Date(Date.UTC(2026, 11, 21));

// Reduce Markdown or HTML to comparable plain text.
const plain = (s) => s
  .replace(/<(style|script|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  .replace(/\*\*/g, '').replace(/’/g, "'").replace(/[\s\u00a0\u202f]+/g, ' ').trim();

// ---------- My real content ----------

test('generated files are up to date (if this fails, run: node build/build.mjs)', () => {
  for (const [path, content] of Object.entries(generatedFiles(readSource()))) {
    assert.equal(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), content, `${path} is out of date`);
  }
});

for (const lang of LANGS) {
  test(`${lang}: every text in the source reaches the Markdown CV and the page`, () => {
    const texts = [];
    const visit = (b) => {
      for (const t of [b.title, b.role, b.place, b.text, ...(b.items ?? [])]) if (t) texts.push(plain(t));
      b.blocks?.forEach(visit);
    };
    const cv = localize(readSource(), lang);
    texts.push(cv.title, cv.location, cv.workMode, cv.mobility, cv.email);
    cv.sections.forEach(visit);
    assert.ok(texts.length > 80);
    const outputs = { markdown: plain(cvMarkdown(readSource(), lang)), page: plain(render(readSource(), lang, now)) };
    for (const [name, output] of Object.entries(outputs)) {
      for (const text of texts) assert.ok(output.includes(text), `missing from the ${lang} ${name}: "${text}"`);
    }
  });

  test(`${lang}: the page is self-contained and its anchors work`, () => {
    const html = render(readSource(), lang, now);
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    assert.doesNotMatch(html, /(src|<link[^>]+rel="(stylesheet|preload|icon)"[^>]+href)="https?:/);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'duplicate id');
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(target), `dead anchor #${target}`);
  });
}

// ---------- The format, tested on a made-up profile ----------

const source = (experience, skills = 'en: **C#**, Java\n\nfr: **C#**, Java') => `<!-- private note -->
# Ada

- title: Developer | Développeuse
- location: Paris
- work mode: Remote | Télétravail
- mobility: Mobile
- email: ada@example.com
- LinkedIn: https://example.com/in/ada
- website: https://example.com/
- linkedin headline: Developer
- linkedin top skills: C#

## Summary | Profil

en: Hello.

fr: Bonjour.

## Skills | Compétences

### Backend | Back-end

${skills}

## Experience | Expérience

${experience}

## Languages | Langues

- French (native) | Français (langue maternelle)
`;
const job = (body = '', dates = '2020-01 to 2020-12') => `### Firm\n\n- role: Dev | Dév\n- dates: ${dates}\n${body}`;

test('short text without "|" is shared, and dates follow each language', () => {
  const md = (dates, lang) => cvMarkdown(parse(source(job('', dates))), lang);
  assert.match(md('2018-08 to 2020-02', 'en'), /### Firm – Dev\n\nAug 2018 – Feb 2020\n/);
  assert.match(md('2018-08 to 2020-02', 'fr'), /### Firm – Dév\n\nAoût 2018 – février 2020\n/);
  assert.match(md('2019-01 to 2019-07', 'en'), /Jan – Jul 2019/);
  assert.match(md('2020-01 to 2020-01', 'en'), /\nJan 2020\n/);
  assert.match(md('2021-02 to now', 'fr'), /Février 2021 – aujourd'hui/);
});

test('mistakes stop the build and give the line', () => {
  const fails = (text, message) => assert.throws(() => parse(source(text)), message);
  fails(job('\n- en: Only English\n'), /profile\.md:\d+: .*fr:/);
  fails(job('\n- en: One\n- en: Two\n- fr: Deux\n'), /profile\.md:\d+: .*fr:/);
  fails(job('\n- fr: Seulement\n'), /profile\.md:\d+: .*en:/);
  fails(job('- plcae: Paris\n'), /profile\.md:\d+: .*plcae/);
  fails(job('\nStray sentence.\n'), /profile\.md:\d+: /);
  fails(job('- place: Paris | Paris | Lyon\n'), /profile\.md:\d+: .*\|/);
  fails(job('', '2020-13 to 2021-01'), /profile\.md:\d+: .*dates/);
  fails(job('', '2021-05 to 2020-01'), /profile\.md:\d+: .*dates/);
  fails('### Firm\n\n- role: Dev\n', /profile\.md:\d+: .*Firm.*dates/);
  assert.throws(() => parse(source(job()).replace(/- email.*\n/, '')), /email/);
  assert.throws(() => parse(source(job()).replace('## Skills', '## Skils')), /Skills/);
});

test('content the layout has no place for is refused, never dropped', () => {
  const swap = (from, to) => { assert.ok(source(job()).includes(from)); return () => parse(source(job()).replace(from, to)); };
  const client = (name, dates = '') => `\n#### ${name}\n\n${dates}\n- en: Did ${name}.\n- fr: Fait ${name}.\n`;
  assert.throws(() => parse(source(job(client('A', '- dates: 2020-01 to 2020-05\n') + client('B')))), /profile\.md:\d+: .*every client/);
  assert.throws(swap('en: **C#**, Java\n\nfr: **C#**, Java', '- en: C#\n- fr: C#'), /profile\.md:\d+: .*Backend/);
  assert.throws(swap('en: Hello.\n\nfr: Bonjour.', '- en: Hello.\n- fr: Bonjour.'), /profile\.md:\d+: .*Summary/);
  assert.throws(swap('## Experience | Expérience\n', '## Experience | Expérience\n\nen: Hi.\n\nfr: Salut.\n'), /profile\.md:\d+: .*Experience/);
  assert.throws(swap('- French (native)', 'en: Hi.\n\nfr: Salut.\n\n- French (native)'), /profile\.md:\d+: .*Languages/);
  assert.throws(swap('## Languages', `## Education | Formation\n\n### Degree\n${client('Course')}\n## Languages`), /profile\.md:\d+: .*Experience/);
});

test('dates are optional outside Experience, and an end year covers the whole year', () => {
  const profile = parse(source(job('', '2021-03 to 2021')).replace('## Languages', '## Education | Formation\n\n### Degree\n\nen: School.\n\nfr: École.\n\n## Languages'));
  assert.match(cvMarkdown(profile, 'en'), /Mar 2021 – 2021/);
  assert.equal(timeline(localize(profile, 'en'), now)[0].months, 10);
  assert.match(linkedin(profile), /\*\*Degree\*\*\n/);
});

test('bold and links read well in every output', () => {
  const profile = parse(source(job('\n- en: Used **Go** at [ITU](https://itu.test).\n- fr: x\n')));
  assert.match(render(profile, 'en', now), /<li>Used Go at <a href="https:\/\/itu\.test" target="_blank" rel="noopener">ITU<\/a>\.<\/li>/);
  assert.match(linkedin(profile), /• Used Go at ITU \(https:\/\/itu\.test\)\./);
});

test('the reported line is the right one, even after a comment', () => {
  const text = source(job()).replace('<!-- private note -->', '<!--\nprivate\nnote\n-->').replace('- mobility: Mobile', '- mobilty: Mobile');
  const line = text.split('\n').indexOf('- mobilty: Mobile') + 1;
  assert.throws(() => parse(text), new RegExp(`profile\\.md:${line}: `));
});

test('comments never reach a generated file', () => {
  const profile = parse(source(job('<!-- secret -->\n')));
  for (const out of [...Object.values(generatedFiles(profile)), render(profile, 'en', now)]) assert.doesNotMatch(out, /secret|private note/);
});

test('timeline: dated clients replace their job, and a gap stays visible', () => {
  const profile = parse(source(`${job('', '2020-07 to 2020-12')}\n### Early\n\n- role: Dev\n- dates: 2020-01 to 2020-03\n\n#### B\n\n- dates: 2020-03 to 2020-03\n\n#### A\n\n- dates: 2020-01 to 2020-02\n`));
  assert.deepEqual(timeline(localize(profile, 'en'), now).map((s) => [s.item.title, s.months]), [['A', 2], ['B', 1], ['Firm', 6]]);
  const html = render(profile, 'en', now);
  assert.match(html, /viewBox="0 0 12 100"/);
  assert.deepEqual([...html.matchAll(/--months:(\d+)/g)].map((m) => m[1]), ['6', '6']);
});

test('timeline: labels name the employer, or independence in the page language', () => {
  const profile = parse(source(`### Me\n\n- dates: 2021-01 to now\n\n${job()}`));
  const labels = (lang) => [...render(profile, lang, now).match(/<nav[\s\S]*?<\/nav>/)[0].matchAll(/<a [^>]+>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(labels('en'), ['Firm', 'Independent']);
  assert.deepEqual(labels('fr'), ['Firm', 'Indépendant']);
});

test('page: text is escaped, links keep their address, unsafe links are refused', () => {
  const page = (text) => render(parse(source(job(`\n- en: ${text}\n- fr: x\n`))), 'en', now);
  assert.match(page('P&G <script>'), /P&amp;G &lt;script&gt;/);
  assert.match(page("It's [P&G's](https://x.test/?a=1&b='2')"), /It’s <a href="https:\/\/x\.test\/\?a=1&amp;b='2'" target="_blank" rel="noopener">P&amp;G’s<\/a>/);
  assert.throws(() => page('[y](javascript:alert)'), /link/i);
});

test('page: links to other sites open in a new tab, all others in the same one', () => {
  const pages = [
    ...LANGS.map((lang) => render(readSource(), lang, now)),
    render(parse(source(job('\n- en: See [site](https://x.test) or [mail](mailto:a@x.test).\n- fr: x\n'))), 'en', now),
  ];
  for (const html of pages) {
    const links = [...html.matchAll(/<a [^>]+>/g)].map((m) => m[0]);
    const external = links.filter((a) => a.includes('href="https:'));
    assert.ok(external.length > 0 && external.length < links.length);
    for (const a of links) assert.equal(a.includes('target="_blank" rel="noopener"'), external.includes(a), a);
  }
});

test('page: places that only take plain text show a link as its words', () => {
  const link = (words) => `[${words}](https://acme.test/x)`;
  const text = source(job().replace(/^### .*$/m, `### ${link('Acme')}`))
    .replace(/^- title: .*$/m, `- title: Dev at ${link('Acme')}`)
    .replace('en: Hello.', `en: I build **things** at ${link('Acme')}. Then more.`);
  const html = render(parse(text), 'en', now);
  assert.match(html, /<title>[^<]*, Dev at Acme<\/title>/);
  assert.match(html, /<meta property="og:title" content="[^"<]*, Dev at Acme">/);
  for (const name of ['name="description"', 'property="og:description"']) {
    assert.ok(html.includes(`<meta ${name} content="I build things at Acme.">`), name);
  }
  assert.match(html, /<g><title>Acme, /);
  assert.match(html, /<li style="[^"]*"><a href="#acme">[^<]+<\/a> <span>/);
  assert.match(html, /<p>I build things at <a href="https:\/\/acme\.test\/x" target="_blank" rel="noopener">Acme<\/a>\. Then more\.<\/p>/);
});

test('page: every stripe has a colour, however many jobs there are', () => {
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  const jobs = Array.from({ length: 9 }, (_, i) => `### Firm${i}\n\n- role: Dev\n- dates: ${2010 + i}-01 to ${2010 + i}-12\n`).join('\n');
  const used = new Set([...render(parse(source(jobs)), 'en', now).matchAll(/class="(?:swatch )?(s\d+)"/g)].map((m) => m[1]));
  for (const name of used) assert.ok(css.includes(`.${name} {`), `${name} has no colour`);
});

test('README lists only the bold skills', () => {
  assert.match(readme(parse(source(job()))), /- \*\*Backend:\*\* C#\n/);
  assert.doesNotMatch(readme(parse(source(job(), 'en: Java\n\nfr: Java'))), /Backend/);
});

test('LinkedIn: each dated client is a position, and limits are enforced', () => {
  const profile = parse(source(`${job()}\n#### Client\n\n- dates: 2020-01 to 2020-12\n- linkedin title: Dev at Client\n\n- en: Did it.\n- fr: Fait.\n`));
  assert.match(linkedin(profile), /### 1\. Dev at Client\n\nCompany: Firm/);
  assert.match(linkedin(profile), /• Did it\./);
  assert.throws(() => linkedin(parse(source(job(`\n- en: ${'x'.repeat(2001)}\n- fr: x\n`)))), /2000/);
});
