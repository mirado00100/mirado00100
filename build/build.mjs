// Generates everything from content/profile.md. No dependencies.
//   node build/build.mjs   ->  README.md, cv/*.md and the website in _site/
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from './source.mjs';
import { cvMarkdown, readme, linkedin } from './markdown.mjs';
import { render } from './page.mjs';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

export const readSource = () => parse(readFileSync(at('content/profile.md'), 'utf8'));

// The generated files kept in the repository. The website is not: CI builds it on every push.
export const generatedFiles = (profile) => ({
  'README.md': readme(profile),
  'cv/cv.en.md': cvMarkdown(profile, 'en'),
  'cv/cv.fr.md': cvMarkdown(profile, 'fr'),
  'cv/linkedin.md': linkedin(profile),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const profile = readSource();
  const files = { ...generatedFiles(profile), '_site/index.html': render(profile, 'en'), '_site/fr/index.html': render(profile, 'fr') };
  rmSync(at('_site'), { recursive: true, force: true });
  for (const dir of ['cv', '_site/fr']) mkdirSync(at(dir), { recursive: true });
  for (const [path, content] of Object.entries(files)) writeFileSync(at(path), content);
  for (const asset of ['style.css', 'favicon.svg', 'fonts']) cpSync(at(`site/${asset}`), at(`_site/${asset}`), { recursive: true });
  console.log(`Built ${Object.keys(files).join(', ')}`);
}
