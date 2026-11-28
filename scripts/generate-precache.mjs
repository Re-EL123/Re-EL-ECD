#!/usr/bin/env node
/** Build the service worker's offline precache list from index.html. */
import fs from 'node:fs';
import path from 'node:path';

const web = path.join(process.cwd(), 'apps', 'web');
const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
const urls = new Set(['/', '/index.html', '/manifest.webmanifest', '/robots.txt']);
for (const match of html.matchAll(/(?:src|href)="(\/?(?:assets|vendor|src)\/[^"]+|\/?manifest\.webmanifest)"/g)) {
  const raw = match[1];
  if (!raw.startsWith('/') && !raw.includes('/')) continue;
  urls.add(raw.startsWith('/') ? raw : '/' + raw);
}
const list = Array.from(urls).filter((url) => !url.includes('${')).sort();
fs.writeFileSync(path.join(web, 'precache.json'), JSON.stringify(list, null, 2) + '\n');
console.log(JSON.stringify({ level: 'info', message: 'Precache manifest written', urls: list.length }));
