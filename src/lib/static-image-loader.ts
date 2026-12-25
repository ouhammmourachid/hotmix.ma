import { FILES_BASE_URL } from '@/lib/files';

// next/image loader for the S3 build only (see next.config.ts). Images resized by
// scripts/resize-images.mjs are served from /_img; anything newer than the last build
// falls back to the original file.
const resized = new Set<string>(JSON.parse(process.env.STATIC_IMAGES || '[]'));

export default function staticImageLoader({ src, width }: { src: string; width: number }): string {
  const key = src.startsWith(`${FILES_BASE_URL}/`) ? src.slice(FILES_BASE_URL.length + 1) : '';
  return resized.has(key) ? `/_img/${key}/${width}.webp` : src;
}
