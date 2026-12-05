import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

const pdfPath = 'D:/LLH/Legacy_Leathers_Catalogue.pdf';
const outDir = path.resolve('pages');
fs.mkdirSync(outDir, { recursive: true });

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(fs.readFileSync(pdfPath));
const doc = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: false }).promise;
console.log('pages:', doc.numPages);

const scale = 1.4;
for (let i = 1; i <= doc.numPages; i++) {
  const page = await doc.getPage(i);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;
  const file = path.join(outDir, `page-${String(i).padStart(2, '0')}.png`);
  fs.writeFileSync(file, canvas.toBuffer('image/png'));
  console.log('rendered', i, Math.round(viewport.width) + 'x' + Math.round(viewport.height));
}
