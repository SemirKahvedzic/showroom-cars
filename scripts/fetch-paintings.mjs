// Downloads public-domain paintings for the open-air gallery from Wikimedia
// Commons (scaled to ≤1600 px on the long side, JPEG) into public/art/.
//
//   node scripts/fetch-paintings.mjs
//
// The works themselves are in the public domain (the artists died centuries ago;
// faithful photographic reproductions of 2D public-domain art are not
// copyrightable — see https://commons.wikimedia.org/wiki/Commons:Reuse_of_PD-Art_photographs).
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public', 'art');
const UA = { 'User-Agent': 'showroom-asset-fetch/1.0 (open-source demo)' };

/** id → Commons file name */
export const PAINTINGS = {
  venus: 'Sandro Botticelli - La nascita di Venere - Google Art Project - edited.jpg',
  monalisa: 'Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg',
  athens: '"The School of Athens" by Raffaello Sanzio da Urbino.jpg',
  matthew: 'The Calling of Saint Matthew-Caravaggo (1599-1600).jpg',
  sunrise: 'Monet - Impression, Sunrise.jpg',
  starry: 'Van Gogh - Starry Night - Google Art Project.jpg',
};

async function resolve(file) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({ action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '1600', format: 'json', origin: '*' }).toString();
  const j = await (await fetch(url, { headers: UA })).json();
  const page = Object.values(j.query.pages)[0];
  if (!page.imageinfo) throw new Error(`not found on Commons: ${file}`);
  const info = page.imageinfo[0];
  return { thumb: info.thumburl ?? info.url, width: info.width, height: info.height, page: info.descriptionurl };
}

await fs.mkdir(OUT, { recursive: true });
for (const [id, file] of Object.entries(PAINTINGS)) {
  const target = path.join(OUT, `${id}.jpg`);
  const info = await resolve(file);
  try {
    await fs.access(target);
  } catch {
    const res = await fetch(info.thumb, { headers: UA });
    if (!res.ok) throw new Error(`${res.status} ${info.thumb}`);
    await sharp(Buffer.from(await res.arrayBuffer())).resize(1600, 1600, { fit: 'inside' }).jpeg({ quality: 84, mozjpeg: true }).toFile(target);
  }
  const meta = await sharp(target).metadata();
  console.log(`${id}: ${meta.width}×${meta.height} (aspect ${(meta.width / meta.height).toFixed(3)})  ${info.page}`);
}
