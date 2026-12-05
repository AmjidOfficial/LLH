import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, ImageData } from '@napi-rs/canvas';

const pdfPath = 'D:/LLH/Legacy_Leathers_Catalogue.pdf';
const outDir = path.resolve('images');
fs.mkdirSync(outDir, { recursive: true });

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(fs.readFileSync(pdfPath));
const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;

const OPS = pdfjs.OPS;

for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const ops = await page.getOperatorList();
  const seen = new Set();
  let n = 0;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject && fn !== OPS.paintImageXObjectRepeat) continue;
    let img;
    try {
      if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
        const id = ops.argsArray[i][0];
        if (seen.has(id)) continue;
        seen.add(id);
        img = await new Promise((resolve) => page.objs.get(id, resolve));
      } else {
        img = ops.argsArray[i][0];
      }
    } catch (err) {
      console.log('page', p, 'img err', err.message);
      continue;
    }
    if (!img || !img.width || !img.height) continue;
    const w = img.width, h = img.height;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (img.bitmap) {
      ctx.drawImage(img.bitmap, 0, 0);
    } else if (img.data) {
      const px = img.data;
      let rgba;
      if (px.length === w * h * 4) {
        rgba = new Uint8ClampedArray(px);
      } else if (px.length === w * h * 3) {
        rgba = new Uint8ClampedArray(w * h * 4);
        for (let a = 0, b = 0; a < px.length; a += 3, b += 4) {
          rgba[b] = px[a];
          rgba[b + 1] = px[a + 1];
          rgba[b + 2] = px[a + 2];
          rgba[b + 3] = 255;
        }
      } else if (px.length === w * h) {
        rgba = new Uint8ClampedArray(w * h * 4);
        for (let a = 0, b = 0; a < px.length; a += 1, b += 4) {
          rgba[b] = rgba[b + 1] = rgba[b + 2] = px[a];
          rgba[b + 3] = 255;
        }
      } else {
        console.log('unexpected data length', w, h, px.length, 'kind', img.kind);
        continue;
      }
      const imageData = new ImageData(rgba, w, h);
      ctx.putImageData(imageData, 0, 0);
    } else if (img.bytes) {
      console.log('bytes-only image', w, h, img.kind);
      continue;
    }
    const file = path.join(outDir, `p${String(p).padStart(2, '0')}-img${String(++n).padStart(2, '0')}-${w}x${h}.png`);
    fs.writeFileSync(file, canvas.toBuffer('image/png'));
    console.log('saved', path.basename(file));
  }
}
