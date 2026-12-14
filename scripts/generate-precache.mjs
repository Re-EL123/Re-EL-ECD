#!/usr/bin/env node
/** Build the service worker's offline precache list from the shell and marketing pages. */
import fs from 'node:fs';
import path from 'node:path';

const web = path.join(process.cwd(), 'apps', 'web');
const urls = new Set([
  '/', '/index.html', '/app/', '/app/index.html', '/manifest.webmanifest',
  '/robots.txt', '/sitemap.xml'
]);

function collect(html) {
  for (const match of html.matchAll(/(?:src|href)="(\/?(?:assets|vendor|src)\/[^"]+|\/?manifest\.webmanifest)"/g)) {
    const raw = match[1];
    if (!raw.startsWith('/') && !raw.includes('/')) continue;
    urls.add(raw.startsWith('/') ? raw : '/' + raw);
  }
}

collect(fs.readFileSync(path.join(web, 'index.html'), 'utf8'));
collect(fs.readFileSync(path.join(web, 'app', 'index.html'), 'utf8'));

function collectDir(dir, prefix) {
  const full = path.join(web, dir);
  if (!fs.existsSync(full)) return;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(full, entry.name, 'index.html');
    if (fs.existsSync(file)) urls.add(prefix + '/' + entry.name + '/');
    collectDir(path.join(dir, entry.name), prefix + '/' + entry.name);
  }
}

const backgrounds = path.join(web, 'assets', 'backgrounds');
if (fs.existsSync(backgrounds)) {
  for (const file of fs.readdirSync(backgrounds)) urls.add('/assets/backgrounds/' + file);
}

collectDir('features', '/features');
collectDir('resources', '/resources');
for (const page of ['pricing', 'about', 'contact', 'ecd-app', 'ecd-management-app', 'child-management-app', 'teaching-app', 'nursery-rhymes-app']) {
  if (fs.existsSync(path.join(web, page, 'index.html'))) urls.add('/' + page + '/');
}

const list = Array.from(urls).filter((url) => !url.includes('${')).sort();
fs.writeFileSync(path.join(web, 'precache.json'), JSON.stringify(list, null, 2) + '\n');
console.log(JSON.stringify({ level: 'info', message: 'Precache manifest written', urls: list.length }));
