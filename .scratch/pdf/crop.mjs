import fs from 'node:fs';
import path from 'node:path';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const S = 1; // full-res page coords
const outDir = path.resolve('crops');
fs.mkdirSync(outDir, { recursive: true });

const jobs = [
  ['p03', 'men-classic-biker', 112, 315, 462, 640],
  ['p03', 'men-cafe-racer', 580, 315, 950, 640],
  ['p03', 'men-bomber', 112, 725, 462, 1032],
  ['p03', 'men-vintage', 580, 725, 950, 1032],
  ['p03', 'men-suede', 112, 1102, 462, 1386],
  ['p03', 'men-hooded', 580, 1102, 950, 1386],
  ['p05', 'women-biker', 118, 288, 462, 600],
  ['p05', 'women-cropped', 588, 288, 950, 596],
  ['p05', 'women-classic', 120, 676, 482, 992],
  ['p05', 'women-long-coat', 612, 668, 945, 990],
  ['p05', 'women-belted', 118, 1105, 472, 1365],
  ['p05', 'women-suede', 578, 1105, 952, 1365]
];

for (const [page, key, x0, y0, x1, y1] of jobs) {
  const img = await loadImage(path.resolve(`images/${page === 'p03' ? 'p03' : 'p05'}-img01-1055x1491.png`));
  const sx = Math.round(x0 * S), sy = Math.round(y0 * S);
  const sw = Math.round((x1 - x0) * S), sh = Math.round((y1 - y0) * S);
  const canvas = createCanvas(sw, sh);
  canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const file = path.join(outDir, `${key}.png`);
  fs.writeFileSync(file, canvas.toBuffer('image/png'));
  console.log(key, sx, sy, sw, sh);
}
