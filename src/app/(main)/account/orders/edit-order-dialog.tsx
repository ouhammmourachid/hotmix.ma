"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CustomInput, XButton } from '@/components/small-pieces';
import ModalLayout from '@/components/modal/modal-layout';
import { CitySelect, CityItem } from '@/components/ui/city-select';
import { isValidMoroccanPhone, parsePhoneTyping, toLocalPhone } from '@/lib/phone';
import { CustomerOrder, DeliveryDetails, isOrderLocked, updateMyOrder } from '@/lib/customer-orders';
import { useTranslation } from '@/lib/i18n-utils';

type Field = keyof DeliveryDetails;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="text-red-400 text-footnote font-medium">{message}</p>;
}

export default function EditOrderDialog({
  order,
  onClose,
  onSaved,
  onLocked,
}: Readonly<{
  order: CustomerOrder | null;
  onClose: () => void;
  onSaved: (order: CustomerOrder) => void;
  // The shop confirmed the order while the dialog was open
  onLocked: () => void;
}>) {
  const { t } = useTranslation();
  const modalRef = useRef(null);
  const [details, setDetails] = useState<DeliveryDetails>({ full_name: '', phone_number: '', city: '', shipping_address: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Start from the order's current details each time a different order is opened
  useEffect(() => {
    if (!order) return;
    setDetails({
      full_name: order.full_name,
      phone_number: order.phone_number,
      city: order.city,
      shipping_address: order.shipping_address,
    });
    setErrors({});
    setSaveError('');
  }, [order]);

  const update = (field: Field, value: string) => {
    setDetails(prev => ({ ...prev, [field]: value }));
    setErrors(prev => ({ ...prev, [field]: undefined }));
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parsePhoneTyping(e.target.value);
    if (!parsed.ok) {
      setErrors(prev => ({ ...prev, phone_number: t('checkout_err_phone_prefix') }));
      return;
    }
    update('phone_number', parsed.value);
  };

  const handleSave = async () => {
    if (!order) return;
    // Same rules as checkout, so an edited order is still deliverable
    const found: Partial<Record<Field, string>> = {};
    if (!details.full_name.trim()) found.full_name = t('checkout_err_name');
    if (!details.shipping_address.trim()) found.shipping_address = t('checkout_err_address');
    if (!details.city) found.city = t('checkout_err_city');
    if (!details.phone_number.trim()) found.phone_number = t('checkout_err_phone');
    else if (!isValidMoroccanPhone(details.phone_number)) found.phone_number = t('checkout_err_invalid_phone');
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }

    setIsSaving(true);
    setSaveError('');
    try {
      const saved = await updateMyOrder(order.id, {
        full_name: details.full_name.trim(),
        phone_number: toLocalPhone(details.phone_number),
        city: details.city,
        shipping_address: details.shipping_address.trim(),
      });
      onSaved(saved);
    } catch (error) {
      if (isOrderLocked(error)) onLocked();
      else setSaveError(t('orders_action_error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalLayout
      isOpen={Boolean(order)}
      onClose={onClose}
      modalRef={modalRef}
      cursorPadding={20}
      className="account_modal">
      <div ref={modalRef} className="account_modal_content">
        <XButton onClick={onClose} />
        <h1 className="account_modal_title">{t('orders_edit')}</h1>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <label className="account_field_label">{t('checkout_full_name')}</label>
            <CustomInput
              placeholder={t('checkout_full_name')}
              value={details.full_name}
              onChange={(e) => update('full_name', e.target.value)}
              type="text"
              invalid={Boolean(errors.full_name)} />
            <FieldError message={errors.full_name} />
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_phone')}</label>
            <CustomInput
              placeholder={t('checkout_phone')}
              value={details.phone_number}
              onChange={handlePhoneChange}
              type="tel"
              invalid={Boolean(errors.phone_number)} />
            <FieldError message={errors.phone_number} />
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_city')}</label>
            <CitySelect
              value={details.city}
              onChange={(city: CityItem) => update('city', city.name)}
              placeholder={t('checkout_select_city')}
              searchPlaceholder={t('checkout_search_city')}
              invalid={Boolean(errors.city)} />
            <FieldError message={errors.city} />
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_address')}</label>
            <CustomInput
              placeholder={t('checkout_address')}
              value={details.shipping_address}
              onChange={(e) => update('shipping_address', e.target.value)}
              type="text"
              invalid={Boolean(errors.shipping_address)} />
            <FieldError message={errors.shipping_address} />
          </div>
        </div>
        {saveError && <p role="alert" className="text-red-400 text-subhead font-medium pb-4">{saveError}</p>}
        <div className="account_save_cancel">
          <Button onClick={onClose} type="button" variant="tinted" className="account_cancel_button">
            {t('profile_cancel')}
          </Button>
          <Button onClick={handleSave} disabled={isSaving} variant="accent" className="account_save_button">
            {isSaving ? t('profile_saving') : t('profile_save')}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
