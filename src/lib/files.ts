// Public address of uploaded files: the PocketBase S3 bucket (hotmix-files) served through CloudFront,
// which adds a 1-year Cache-Control header (file names are unique per upload, so they never change)
export const FILES_BASE_URL = 'https://files.hotmix.ma';

// `path` is the file's key in the bucket: "<collectionId>/<recordId>/<filename>"
export function fileUrl(path: string): string {
  return `${FILES_BASE_URL}/${path}`;
}
