// S3 can't resize images on request like Vercel does, so before a static build this writes
// WebP copies of the products' images (drafts excluded) to public/_img/<key>/<width>.webp (used by src/lib/static-image-loader.ts).
// File names are unique per upload, so images already in public/_img are skipped.
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import PocketBase from 'pocketbase';
import sharp from 'sharp';
import widths from '../src/config/static-image-widths.json' with { type: 'json' };

const FILES_BASE_URL = 'https://files.hotmix.ma';
const OUT_DIR = path.join(import.meta.dirname, '..', 'public', '_img');
const PARALLEL = 8;

const pb = new PocketBase(process.env.NEXT_PUBLIC_POCKETBASE_URL || 'https://admin.hotmix.ma');

async function withRetry(fn, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

async function download(key) {
  const response = await fetch(`${FILES_BASE_URL}/${key}`, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function resize(key) {
  const dir = path.join(OUT_DIR, key);
  const targets = widths.map((width) => ({ width, file: path.join(dir, `${width}.webp`) }));
  const missing = [];
  for (const target of targets) {
    await access(target.file).catch(() => missing.push(target));
  }
  if (missing.length === 0) return;

  const original = await withRetry(() => download(key));
  await mkdir(dir, { recursive: true });
  for (const { width, file } of missing) {
    const data = await sharp(original).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    // Written under a temporary name first, so an interrupted run never leaves half an image
    await writeFile(`${file}.tmp`, data);
    await rename(`${file}.tmp`, file);
  }
}

const products = await withRetry(() => pb.collection('products').getFullList({
  filter: 'status != "draft"',
  fields: 'id,collectionId,images',
}));
const keys = products.flatMap((p) => (p.images ?? []).map((image) => `${p.collectionId}/${p.id}/${image}`));
if (keys.length === 0) throw new Error('PocketBase returned no product images');

const ready = [];
const queue = [...keys];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let key = queue.shift(); key; key = queue.shift()) {
    try {
      await resize(key);
      ready.push(key);
    } catch (error) {
      // The site falls back to the original for any image missing from the list
      console.warn(`Skipped ${key}: ${error.message}`);
    }
  }
}));

await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, 'images.json'), JSON.stringify(ready.sort()));
console.log(`${ready.length} of ${keys.length} product images ready in public/_img`);
