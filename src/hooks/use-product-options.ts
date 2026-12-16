"use client";
import { useRef, useState } from 'react';
import posthog from 'posthog-js';
import Product from '@/types/product';
import SizeType from '@/types/size';
import Color from '@/types/color';
import { defaultOption, missingOption, MissingOption } from '@/lib/product-options';

export type OptionAction = 'add_to_cart' | 'buy_now';

// Size and colour choice for one product, shared by the product page and the modals.
// Nothing is pre-selected unless the product has a single size or colour, and
// requireOptions() stops Add to cart / Buy now until the shopper has chosen.
export function useProductOptions(product: Product | null | undefined) {
  const [selectedSize, setSelectedSize] = useState<SizeType | undefined>(() => defaultOption(product?.sizes));
  const [selectedColor, setSelectedColor] = useState<Color | undefined>(() => defaultOption(product?.colors));
  const [missing, setMissing] = useState<MissingOption>(null);
  const sizeRowRef = useRef<HTMLDivElement>(null);
  const colorRowRef = useRef<HTMLDivElement>(null);

  const selectSize = (size: SizeType) => {
    setSelectedSize(size);
    setMissing((current) => (current === 'size' ? null : current));
  };

  const selectColor = (color: Color) => {
    setSelectedColor(color);
    setMissing((current) => (current === 'color' ? null : current));
  };

  // For a product that arrives after the first render (fetched, or a different product)
  const resetOptions = (next: Product, color?: Color) => {
    setSelectedSize(defaultOption(next.sizes));
    setSelectedColor(color ?? defaultOption(next.colors));
    setMissing(null);
  };

  const requireOptions = (action: OptionAction): boolean => {
    if (!product) return false;
    const notChosen = missingOption(product, selectedSize, selectedColor);
    if (!notChosen) return true;
    setMissing(notChosen);
    const row = notChosen === 'size' ? sizeRowRef.current : colorRowRef.current;
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    posthog.capture(`${notChosen}_not_selected`, { product_id: product.id, action });
    return false;
  };

  return {
    selectedSize,
    selectedColor,
    selectSize,
    selectColor,
    resetOptions,
    requireOptions,
    missing,
    sizeRowRef,
    colorRowRef,
  };
}
