import Product from '@/types/product';
import SizeType from '@/types/size';
import Color from '@/types/color';

export type MissingOption = 'size' | 'color' | null;

// Pick an option for the shopper only when there is nothing to choose between.
// With several sizes, pre-selecting the first one lets a shopper order the wrong size
// without ever looking at the size row.
export function defaultOption<T>(options?: T[] | null): T | undefined {
  return options && options.length === 1 ? options[0] : undefined;
}

// The first option the product has that the shopper hasn't chosen yet, or null when
// it can go in the cart. A product with no sizes (or no colours) needs none.
export function missingOption(
  product: Pick<Product, 'sizes' | 'colors'>,
  size?: SizeType,
  color?: Color,
): MissingOption {
  // Colour first: it sits above the size row on the product page and in the modals
  if ((product.colors?.length ?? 0) > 0 && !color) return 'color';
  if ((product.sizes?.length ?? 0) > 0 && !size) return 'size';
  return null;
}
