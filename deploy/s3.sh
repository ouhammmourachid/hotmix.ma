#!/usr/bin/env bash
# Uploads the static build in out/ to S3 and clears the CloudFront cache.
# Usage: S3_BUCKET=<bucket> CLOUDFRONT_DISTRIBUTION_ID=<id> bun run deploy:s3
set -euo pipefail
cd "$(dirname "$0")/.."
: "${S3_BUCKET:?set S3_BUCKET}" "${CLOUDFRONT_DISTRIBUTION_ID:?set CLOUDFRONT_DISTRIBUTION_ID}"
[ -f out/index.html ] || { echo "out/ is missing: run 'bun run build:static' first" >&2; exit 1; }

# Hashed or never-changing files go first and are kept, so visitors with an older page open still find them
forever='public, max-age=31536000, immutable'
aws s3 sync out/_next/static "s3://$S3_BUCKET/_next/static" --cache-control "$forever" --only-show-errors
aws s3 sync out/_img "s3://$S3_BUCKET/_img" --size-only --exclude images.json --cache-control "$forever" --only-show-errors

# Pages: browsers always check for a new version, CloudFront keeps them until the next deploy
aws s3 sync out "s3://$S3_BUCKET" --delete --exclude '_next/static/*' --exclude '_img/*' \
  --cache-control 'public, max-age=0, s-maxage=86400, must-revalidate' --only-show-errors

aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths '/*' --query 'Invalidation.Id' --output text
