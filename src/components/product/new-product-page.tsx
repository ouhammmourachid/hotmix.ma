"use client";
import { ReactNode, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import ProductPageSkeleton from '@/components/product/product-page-skeleton';
import { withNetworkRetry } from '@/lib/pocketbase-retry';
import { useApiService } from '@/services/api.service';
import { SITE_NAME } from '@/lib/seo';
import Product from '@/types/product';

// Loaded on demand: the 404 page is part of every page's bundle
const MainLayout = dynamic(() => import('@/app/(main)/layout'));
const ProductPageClient = dynamic(() => import('@/app/(main)/products/[id]/product-page-client'), {
  loading: () => <ProductPageSkeleton />,
});

const PRODUCT_PATH = /^\/products\/([a-z0-9]{15})\/?$/;

const noSubscription = () => () => {};

// Each product has its own file on S3, created at deploy time. For one that has no file yet,
// CloudFront answers with the 404 page, which uses this to load the product from PocketBase.
// `children` is the normal 404 message, shown when the address really doesn't exist.
export default function NewProductPage({ children }: { children: ReactNode }) {
  const path = useSyncExternalStore(noSubscription, () => window.location.pathname, () => '');
  const productId = PRODUCT_PATH.exec(path)?.[1];
  return productId ? <LiveProduct id={productId} notFound={children} /> : children;
}

function LiveProduct({ id, notFound }: { id: string; notFound: ReactNode }) {
  const api = useApiService();
  const [params] = useState(() => Promise.resolve({ id }));
  // undefined while loading, null when there is no such product
  const [product, setProduct] = useState<Product | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    withNetworkRetry<{ data: Product | null }>(() => api.product.get(id))
      .then(({ data }) => {
        if (cancelled) return;
        setProduct(data);
        if (data) document.title = `${data.name} | ${SITE_NAME}`;
      })
      .catch(() => { if (!cancelled) setProduct(null); });
    return () => { cancelled = true; };
  }, [id]);

  if (product === null) return notFound;

  return (
    <MainLayout>
      <Suspense fallback={<ProductPageSkeleton />}>
        {product ? <ProductPageClient params={params} initialProduct={product} /> : <ProductPageSkeleton />}
      </Suspense>
    </MainLayout>
  );
}
