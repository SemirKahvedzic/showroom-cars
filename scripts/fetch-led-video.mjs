// Downloads freely licensed Mille Miglia clips from Wikimedia Commons (480p VP9
// transcodes) for the stage LED wall, into public/video/led/, and writes
// public/video/led/clips.json (playlist with author + licence for the credits).
//
//   node scripts/fetch-led-video.mjs
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public', 'video', 'led');
const UA = { 'User-Agent': 'showroom-asset-fetch/1.0 (open-source demo)' };

/** Commons file names, in playback order (short action clips first, the long pass-by last). */
const CLIPS = [
  '2024-06-12 Mille Miglia Ferrari 212 0289EU.webm',
  '2024-06-12 Mille Miglia Ferrari 250 0276MM.webm',
  '2021-06-19 Mille Miglia Brescia Ferrari 250 0298MM.webm',
  '2024-06-12 Mille Miglia Trecate Aston Martin DB2 XMC76.webm',
  "2020-10-23 Mille Miglia Castel'Arquato Ferrari 750 0462M.webm",
  '2024-06-12 Mille Miglia cars at Trecate.webm',
];

const strip = (html = '') => html.replace(/<[^>]+>/g, '').trim();

await fs.mkdir(OUT, { recursive: true });
const playlist = [];
for (const [i, name] of CLIPS.entries()) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    titles: `File:${name}`,
    prop: 'videoinfo',
    viprop: 'url|size|extmetadata|derivatives',
    format: 'json',
    origin: '*',
  }).toString();
  const j = await (await fetch(url, { headers: UA })).json();
  const info = Object.values(j.query.pages)[0].videoinfo[0];
  const d = info.derivatives.find((x) => x.transcodekey === '480p.vp9.webm') ?? info.derivatives.find((x) => x.type.startsWith('video/webm'));
  const file = `clip${i + 1}.webm`;
  const target = path.join(OUT, file);
  try {
    await fs.access(target);
  } catch {
    // Wikimedia rate-limits bursts (429): back off and retry
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(d.src, { headers: UA });
      if (res.ok) {
        await fs.writeFile(target, Buffer.from(await res.arrayBuffer()));
        break;
      }
      if (res.status !== 429 || attempt >= 6) throw new Error(`${res.status} ${d.src}`);
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const size = (await fs.stat(target)).size;
  const m = info.extmetadata;
  playlist.push({
    src: `/video/led/${file}`,
    title: name.replace(/\.webm$/, ''),
    author: strip(m.Artist?.value),
    license: m.LicenseShortName?.value,
    page: info.descriptionurl,
  });
  console.log(`${file}: ${(size / 1e6).toFixed(1)} MB  ${m.LicenseShortName?.value}  ${strip(m.Artist?.value)}`);
}
await fs.writeFile(path.join(OUT, 'clips.json'), JSON.stringify(playlist, null, 2) + '\n');
console.log('playlist written:', playlist.length, 'clips');
