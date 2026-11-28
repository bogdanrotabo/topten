#!/usr/bin/env node
/**
 * Write the whole site.
 *
 *   node scripts/build.mjs
 *
 * The site is the weekly clip competition and nothing else. Its pages are
 * written by scripts/build-competition.mjs, from the live database; this file
 * adds the three things that are about the site as a whole: the sitemap,
 * robots.txt and the manifest.
 *
 * Until 28 November 2026 this file also wrote 72 paid-ranking pages, their
 * finder, their receipts and their dashboard. The owner closed that product
 * and those pages are gone. The build that wrote them is in the history
 * (`git show 5414ac51:scripts/build.mjs`); the listings and payments are
 * still in the database, untouched.
 */
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCompetition } from './build-competition.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => join(root, p);
const SITE = 'https://topten.one';

const urls = await buildCompetition({ log: console.log });

writeFileSync(R('manifest.json'), JSON.stringify({
  name: 'TOPTEN.ONE — weekly GTA VI clip challenge',
  short_name: 'TOPTEN.ONE',
  description: 'One gameplay challenge a week, ten places on the board, an archive of winners. '
    + 'Independent fan community. Unaffiliated with Rockstar Games.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#100D1E',
  theme_color: '#100D1E',
  orientation: 'portrait-primary',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2) + '\n');
console.log('  manifest.json');

/* A lastmod only where the build knows the day: an edition's, when it closed.
   A date that is really "the day this was rebuilt" is a page crying wolf. */
writeFileSync(R('sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + urls.map(({ u, at }) => `  <url><loc>${SITE}${u}</loc>` + (at ? `<lastmod>${at}</lastmod>` : '') + '</url>').join('\n')
  + '\n</urlset>\n');

/* The AI engines, named one by one. The "*" rule already lets everyone in;
   naming them is what their own docs ask for. */
const AI_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User',
  'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot',
  'Bingbot', 'Amazonbot', 'meta-externalagent',
];
writeFileSync(R('robots.txt'), `User-agent: *\nAllow: /\n\n`
  + `# llms.txt: ${SITE}/llms.txt\n\n`
  + AI_CRAWLERS.map((bot) => `User-agent: ${bot}\nAllow: /\n`).join('\n')
  + `\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`  sitemap.xml (${urls.length} addresses), robots.txt`);
console.log('done.');
