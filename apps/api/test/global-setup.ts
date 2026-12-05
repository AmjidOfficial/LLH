import fs from 'node:fs';
import path from 'node:path';

export default function setup(): void {
  const root = path.resolve(process.cwd(), 'test-data');
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(path.join(root, 'storage'), { recursive: true });
}
