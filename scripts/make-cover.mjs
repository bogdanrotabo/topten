#!/usr/bin/env node
/**
 * Cut the edition cover into the files the page asks for.
 *
 *   node scripts/make-cover.mjs [slug]
 *
 * Source art lives in assets/cover/src/<slug>-wide.png (desktop panorama) and
 * <slug>-tall.png (mobile portrait). The page loads exactly one of the outputs
 * through <picture>, so each is cut at the sizes a real viewport asks for.
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const slug = process.argv[2] || 'landing';
const src = (n) => join(root, 'assets/cover/src', `${slug}-${n}.png`);
const out = (n) => join(root, 'assets/cover', n);
mkdirSync(join(root, 'assets/cover'), { recursive: true });

for (const w of [1920, 1536, 1024]) {
  await sharp(src('wide')).resize({ width: w }).webp({ quality: 78 }).toFile(out(`${slug}-wide-${w}.webp`));
}
await sharp(src('wide')).resize({ width: 1536 }).jpeg({ quality: 80, mozjpeg: true }).toFile(out(`${slug}-wide-1536.jpg`));
for (const w of [864, 540]) {
  await sharp(src('tall')).resize({ width: w }).webp({ quality: 78 }).toFile(out(`${slug}-tall-${w}.webp`));
}
await sharp(src('tall')).resize({ width: 864 }).jpeg({ quality: 80, mozjpeg: true }).toFile(out(`${slug}-tall-864.jpg`));
/* The story card draws on a 1080x1920 canvas; this is its backdrop. */
await sharp(src('tall')).resize({ width: 1080, height: 1920, fit: 'cover' }).jpeg({ quality: 82, mozjpeg: true }).toFile(out(`${slug}-story.jpg`));
/* The link-preview card, 1200x630: the panorama with the edition's name on its
   dark third. The title is passed in because a slug is not a title. */
const title = (process.argv[3] || 'The Cleanest Landing').toUpperCase().split(/\s+/);
const lines = title.length < 2 ? [title.join(' ')] : [title.slice(0, -1).join(' '), title[title.length - 1]];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#100D1E" stop-opacity=".9"/><stop offset=".55" stop-color="#100D1E" stop-opacity="0"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <text x="64" y="96" font-family="Arial Narrow, Arial, sans-serif" font-weight="700" font-size="40" fill="#FFF3DD" letter-spacing="2">TOPTEN<tspan fill="#FF836E">.ONE</tspan></text>
  ${lines.map((l, i) => `<text x="60" y="${420 + i * 88}" font-family="Arial Narrow, Arial, sans-serif" font-weight="700" font-size="92" fill="#FFF3DD">${l}</text>`).join('')}
  <text x="64" y="584" font-family="Arial, sans-serif" font-size="28" fill="#b9afc9">Weekly GTA VI clip challenge · independent fan community</text>
</svg>`;
await sharp(src('wide')).resize({ width: 1200, height: 630, fit: 'cover', position: 'right' })
  .composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 84, mozjpeg: true }).toFile(out(`${slug}-og.jpg`));
console.log('cover cut for', slug);
