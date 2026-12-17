import React from 'react';
import { MoveUpRight, Check } from 'lucide-react';
import { XButton } from '@/components/small-pieces';
import { Size, ThreeButtons, OptionLabel } from '@/components/small-pieces';
import { useProductOptions } from '@/hooks/use-product-options';
import { useState, useRef } from 'react';
import ModalLayout from '@/components/modal/modal-layout';
import Product from '@/types/product';
import SizeType from '@/types/size';
import Color from '@/types/color';
import { useCart } from '@/contexts/cart-context'
import Link from 'next/link';
import styles from '@/styles/modal.module.css';
import { motion } from 'framer-motion';
import filterStyles from '@/styles/filter.module.css';
import { formatPrice, isLightColor } from '@/lib/utils';
import { Discount } from '@/components/ui/discount';
// Import for translation support - will be used later
import { useTranslation } from '@/lib/i18n-utils';

const ProductModal = ({
  isOpen,
  product,
  onClose,
  onCartOpen
}: {
  isOpen: boolean,
  product: Product,
  onClose: () => any,
  onCartOpen?: () => void
}) => {
  const {
    selectedSize,
    selectedColor,
    selectSize,
    selectColor,
    requireOptions,
    missing,
    sizeRowRef,
    colorRowRef,
  } = useProductOptions(product);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const { addToCart } = useCart()
  const modalRef = useRef(null);
  const price = product.sale_price ? product.sale_price : product.price;

  const isArchived = product.status === "archived" || product.status === "draft" || Boolean((product as any).is_archived) || Boolean((product as any).isArchived);

  const handleColorSelect = (color: Color) => {
    if (isArchived) return;
    selectColor(color);

    if (product && product.images && product.images.length > 0) {
      const matchedIndex = product.images.findIndex((img: any) => {
        if (img.color_id && String(img.color_id) === String(color.id)) return true;
        if (img.color && (String(img.color) === String(color.id) || String(img.color).toLowerCase() === color.name.toLowerCase())) return true;
        if (img.path) {
          const lowerPath = img.path.toLowerCase();
          if (color.name && lowerPath.includes(color.name.toLowerCase())) return true;
          if (color.id && lowerPath.includes(color.id.toLowerCase())) return true;
        }
        return false;
      });

      if (matchedIndex !== -1) {
        setCurrentImageIndex(matchedIndex);
      } else if (product.colors && product.colors.length > 0) {
        const colorIndex = product.colors.findIndex(c => c.id === color.id);
        if (colorIndex !== -1 && colorIndex < product.images.length) {
          setCurrentImageIndex(colorIndex);
        }
      }
    }
  };

  // Initialize translation hook - will be used later for translating components
  const { t, language } = useTranslation();
  const isRTL = language === 'ar'; // Check if current language is RTL (Arabic)
  const animationConfig = {
    // Adjust animation direction for RTL languages
    initial: { x: isRTL ? 300 : -300, opacity: 0 },
    animate: { x: 0, opacity: 1 },
    exit: { x: isRTL ? -300 : 300, opacity: 0 },
  };

  const transitionConfig = {
    enter: {
      type: "spring" as const,
      stiffness: 380,
      damping: 38,
      duration: 0.5
    },
    exit: {
      duration: 0.3,
      ease: [0.32, 0.72, 0, 1] as const
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      modalRef={modalRef}
      className={styles.product_modal}
      modalId="product-modal">
      <motion.div
        {...animationConfig}
        transition={isOpen ? transitionConfig.enter : transitionConfig.exit}
        ref={modalRef}
        className={styles.product}>
        {/* Close button */}
        <XButton
          className='text-white hover:text-greny'
          onClick={onClose} />

        {/* Product image */}
        <div className="w-1/2 bg-white relative">
          <img
            src={product.images?.[currentImageIndex]?.path || product.images?.[0]?.path}
            alt={product.name}
            className="w-full h-full object-cover"
          />
          {isArchived && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div className="relative w-20 h-20 sm:w-32 sm:h-32 rounded-full bg-[#eaeaea]/95 flex flex-col items-center justify-center shadow-md">
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100">
                  <line x1="58" y1="42" x2="68" y2="28" stroke="#a0a0a0" strokeWidth="1.2" strokeLinecap="round" />
                  <line x1="32" y1="72" x2="42" y2="58" stroke="#a0a0a0" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
                <span className="text-[#111111] font-medium text-xs sm:text-lg select-none z-10 text-center px-1">
                  {t('sold_out')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Product details */}
        <div className="w-1/2 p-8">
          <Link
            href={`/products/${product.id}`}>
            <h2 className={styles.product_header}>
              {product.name}
            </h2>
          </Link>

          {/* Price */}
          <div className={styles.product_prices}>
            <span className={styles.product_sale_price}>
              {formatPrice(product.sale_price ? product.sale_price : product.price)} DH
            </span>
            {product.sale_price && (
              <span className={styles.product_price}>
                {formatPrice(product.price, 'DH', language)}
              </span>
            )}
            <Discount
              discount={product.discount}
              withOff
              className={styles.product_discount}
              size='sm'
              variant='default' />
          </div>
          {/* Color selector */}
          {product.colors && product.colors.length > 0 && (
            <div className="mb-6" ref={colorRowRef}>
              <div className="flex justify-between mb-2">
                <OptionLabel
                  label={t('color')}
                  value={selectedColor?.name}
                  placeholder={t('choose_color')}
                  missing={missing === 'color'} />
              </div>
              <div className="flex gap-2">
                {product.colors.map((color: Color) => (
                  <div
                    key={color.id}
                    onClick={() => handleColorSelect(color)}
                    className={`relative w-8 h-8 ${isArchived ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                    title={color.name}
                  >
                    <div className={`${filterStyles.filter_color_ring} ${selectedColor?.id === color.id ? 'border-2' : ''}`} />
                    <div
                      style={{ backgroundColor: color.code }}
                      className={`${filterStyles.filter_color_circle} relative overflow-hidden`}
                    >
                      {selectedColor?.id === color.id && !isArchived && (
                        <Check size={15} className={isLightColor(color) ? "text-black" : "text-white"} />
                      )}
                      {isArchived && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="w-[120%] h-[1.5px] bg-white/90 rotate-45 shadow-sm" />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Size selector */}
          {product.sizes && product.sizes.length > 0 && (
            <div className="mb-6" ref={sizeRowRef}>
              <div className="flex justify-between mb-2">
                <OptionLabel
                  label={t('size')}
                  value={selectedSize?.name}
                  placeholder={t('choose_size')}
                  missing={missing === 'size'} />
              </div>
              <div className="flex gap-2">
                {product.sizes.map((size: SizeType) => (
                  <Size
                    key={size.id}
                    size={size}
                    selectedSize={selectedSize}
                    isArchived={isArchived}
                    onClick={() => selectSize(size)} />
                ))}
              </div>
            </div>
          )}

          <div className='flex flex-col gap-4'>
            <ThreeButtons
              quantity={1}
              productId={product.id}
              product={product}
              price={price}
              selectedSize={selectedSize}
              selectedColor={selectedColor}
              isArchived={isArchived}
              onClickAddToCart={() => {
                if (!requireOptions('add_to_cart')) return false;
                addToCart({
                  id: 0,
                  product: product,
                  price: product.sale_price ? product.sale_price : product.price,
                  size: selectedSize,
                  color: selectedColor,
                  quantity: 1
                });
                return true;
              }}
              onBeforeBuyNow={() => requireOptions('buy_now')}
              onCartOpen={onCartOpen} />
            <Link
              href={`/products/${product.id}`}
              className={styles.product_link_detail}>
              {t('product_details')} {<MoveUpRight size={16} className={`mt-0.5 ${isRTL ? 'transform rotate-180' : ''}`} />}
            </Link>
          </div>
        </div>
      </motion.div>
    </ModalLayout >
  );
};

export default ProductModal;
