# Hotmix.ma Store

A modern e-commerce web application built with [Next.js 16](https://nextjs.org/), [TypeScript](https://www.typescriptlang.org/), and [Tailwind CSS](https://tailwindcss.com/). This project features a dynamic shopping experience with [PocketBase](https://pocketbase.io/) as the backend.

## 🚀 Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS, Radix UI Primitives, Framer Motion
- **Backend:** PocketBase (Authentication, Database, Realtime)
- **Icons:** Lucide React
- **Internationalization:** next-intl

## ✨ Features

- **Dynamic Product Catalog:** Browse collections and products with real-time data from PocketBase.
- **Rich Product Details:** Detailed views with image galleries, variants, and recommendations.
- **Shopping Cart & Wishlist:** Seamless cart management and wishlist functionality.
- **User Authentication:** Secure login and registration flows (OTP support).
- **Responsive Design:** Optimized for all devices using Tailwind CSS and mobile-first principles.
- **Smooth Animations:** Enhanced user experience with Framer Motion transitions.

## 🛠️ Getting Started

### Prerequisites

- Node.js (v18 or later recommended)
- A running instance of [PocketBase](https://pocketbase.io/) with the appropriate schema.

### Installation

1. **Clone the repository:**

   ```bash
   git clone <repository-url>
   cd hotmix.ma
   ```

2. **Install Bun** if it is not already available:

   ```bash
   curl -fsSL https://bun.sh/install | bash
   ```

3. **Install dependencies:**

   ```bash
   bun install
   ```

4. **Configure Environment Variables:**

   Create a `.env.local` file in the root directory. You typically need to configure your PocketBase URL:

   ```env
   NEXT_PUBLIC_POCKETBASE_URL=http://127.0.0.1:8090
   ```

5. **Run the development server:**

   ```bash
   bun run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## 📜 Scripts

- `bun run dev`: Starts the development server with Turbopack.
- `bun run build`: Builds the application for production.
- `bun run build:static`: Builds the site as static files for S3 (in `out/`).
- `bun run deploy:s3`: Uploads `out/` to S3 and clears the CloudFront cache.
- `bun run start`: Starts the production server.
- `bun run lint`: Runs ESLint to check for code quality.

## ☁️ Deploying to AWS (S3 + CloudFront)

`bun run build:static` writes the whole site as plain files to `out/`, and `bun run deploy:s3` uploads them.
Normal builds (`bun run build`, Vercel) are unaffected.

Product pages are created at build time, for published and archived products (archived ones show as sold out). `.github/workflows/deploy-s3.yml` therefore rebuilds on every push to
`main`, every 3 hours, and on demand (Actions → Deploy to S3 → Run workflow). Prices and sizes
on existing pages refresh in the browser.

A product added since the last rebuild opens through the 404 page, which loads it live from PocketBase
(`src/components/product/new-product-page.tsx`). Visitors see it normally, but link previews, ad reviews and
search engines get a 404 until the rebuild, so run the workflow before sharing or advertising a new product.

AWS resources:

1. **S3 bucket**, private (Block Public Access on, static website hosting off).
2. **ACM certificate** in `us-east-1` for `www.hotmix.ma` and `hotmix.ma`.
3. **CloudFront Function** (runtime 2.0) with the code in `deploy/cloudfront-function.js`, published.
4. **CloudFront distribution**: the bucket as origin with Origin Access Control, redirect HTTP to HTTPS,
   `CachingOptimized` cache policy, `SecurityHeadersPolicy` response headers policy, compression on, the function
   on *Viewer request*, the certificate with `www.hotmix.ma` as alternate domain name, and custom error
   responses 403 and 404 → `/404.html` with status 404.
5. **IAM role for GitHub Actions** (OIDC provider `token.actions.githubusercontent.com`, audience
   `sts.amazonaws.com`, limited to this repository's `main` branch) allowing `s3:ListBucket` on the bucket,
   `s3:PutObject` and `s3:DeleteObject` on its objects, and `cloudfront:CreateInvalidation` on the distribution.

GitHub repository variables: `S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`, `AWS_REGION`, `AWS_ROLE_ARN`.
The workflow does nothing until `S3_BUCKET` is set.

## 📂 Project Structure

Key directories in `src/`:

- `app`: Next.js App Router pages and layouts.
- `components`: Reusable UI components, including Shadcn/Radix primitives and feature-specific components.
- `lib` / `utils`: Utility functions and helpers.
- `hooks`: Custom React hooks.
