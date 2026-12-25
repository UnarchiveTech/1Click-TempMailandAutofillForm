/** Extract the public inline branding graphic. Reads source; writes docs-2 only. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const docsRoot = resolve(import.meta.dir, '../..');
const repoRoot = resolve(docsRoot, '..');
const sourcePath = 'src/ui/components/icons/AppLogo.svelte';
const source = readFileSync(resolve(repoRoot, sourcePath), 'utf8');
const start = source.indexOf('<svg');
const openingEnd = source.indexOf('>', start);
const closing = source.lastIndexOf('</svg>');
if (start < 0 || openingEnd < start || closing <= openingEnd) {
  throw new Error('Brand SVG bounds not found; inspect source before updating extraction.');
}
const content = source
  .slice(openingEnd + 1, closing)
  .replace(/<svg\b(?![^>]*\baria-hidden=)/g, '<svg aria-hidden="true"');
if (content.includes('{#') || content.includes('style:') || content.includes('$derived')) {
  throw new Error('Brand SVG is no longer a static graphic; review extraction.');
}
const graphic = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 900 900" aria-hidden="true">${content}</svg>\n`;
const artifact = '02-interface/assets/brand-mark.svg';
writeFileSync(resolve(docsRoot, artifact), graphic);
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
writeFileSync(
  resolve(docsRoot, '02-interface/Brand-Asset.json'),
  `${JSON.stringify(
    {
      status: 'IMPLEMENTED',
      source: sourcePath,
      sourceSha256: hash(source),
      artifact,
      artifactSha256: hash(graphic),
      qualification:
        'Static inner SVG geometry/styles extracted; nested decorative SVGs marked aria-hidden. Reactive outer size/classes and text lockup are specified in Design-System. Not a fresh rendered/pixel verification.',
    },
    null,
    2
  )}\n`
);
console.log(
  JSON.stringify({
    artifact,
    bytes: Buffer.byteLength(graphic),
    qualification: 'Documentation-only asset extraction; no application writes or rendering.',
  })
);
