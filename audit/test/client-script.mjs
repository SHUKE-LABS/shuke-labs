// Finds a built page's client module. Astro inlines a small script in the page
// and emits a larger one as a file under dist/_astro, so both forms are read.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');

export function clientScript(html, marker) {
  return [...html.matchAll(/<script type="module"(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)]
    .map(([, src, inline]) => (src ? readFileSync(join(dist, src), 'utf8') : inline))
    .find((source) => source.includes(marker));
}
