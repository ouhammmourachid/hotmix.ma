"use client";
import React, { useState, useRef, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { CustomInput } from '@/components/small-pieces';
import ModalLayout from '@/components/modal/modal-layout';
import { XButton } from '@/components/small-pieces';
import { CitySelect, CityItem } from '@/components/ui/city-select';
import useAuth from "@/hooks/useAuth";
import pb from "@/lib/pocketbase";
import { isValidMoroccanPhone, parsePhoneTyping, toLocalPhone } from '@/lib/phone';
import { profileContact } from '@/lib/user-profile';
import { useTranslation } from '@/lib/i18n-utils';

export default function UpdateProfile({
  isOpen,
  onClose
}: Readonly<{
  isOpen: boolean,
  onClose: () => void
}>) {
  const { t } = useTranslation();
  const modalRef = useRef(null);
  const { user } = useAuth();
  const [details, setDetails] = useState(profileContact(user));
  const [phoneError, setPhoneError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Start from what is saved each time the dialog opens, dropping unsaved edits and old errors.
  // Only on open: the user record also changes on unrelated saves (e.g. the wishlist), which must not wipe typing.
  useEffect(() => {
    if (!isOpen) return;
    setDetails(profileContact(user));
    setPhoneError('');
    setSaveError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parsePhoneTyping(e.target.value);
    if (!parsed.ok) {
      setPhoneError(t('checkout_err_phone_prefix'));
      return;
    }
    setPhoneError('');
    setDetails(prev => ({ ...prev, phone_number: parsed.value }));
  };

  const handleSave = async () => {
    if (!user) return;
    // The phone is optional here, but a saved one has to be usable at checkout
    if (details.phone_number && !isValidMoroccanPhone(details.phone_number)) {
      setPhoneError(t('checkout_err_invalid_phone'));
      return;
    }
    setIsLoading(true);
    setSaveError('');
    try {
      // Updating the logged-in user's own record also refreshes the auth store, so the page shows the new values
      await pb.collection('users').update(user.id, {
        name: details.full_name.trim(),
        phone_number: details.phone_number ? toLocalPhone(details.phone_number) : '',
        shipping_address: details.shipping_address.trim(),
        city: details.city,
      });
      onClose();
    } catch (error) {
      console.error("Failed to update profile:", error);
      setSaveError(t('profile_save_error'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      modalRef={modalRef}
      cursorPadding={20}
      className="account_modal">
      <div
        ref={modalRef}
        className="account_modal_content">
        <XButton onClick={onClose} />
        <h1 className="account_modal_title">
          {t('profile_edit_title')}
        </h1>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_full_name')}</label>
            <CustomInput
              placeholder={t('profile_full_name')}
              value={details.full_name}
              onChange={(e) => setDetails(prev => ({ ...prev, full_name: e.target.value }))}
              type='text'
            />
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_phone')}</label>
            <CustomInput
              placeholder={t('checkout_phone')}
              value={details.phone_number}
              onChange={handlePhoneChange}
              type='tel'
              invalid={Boolean(phoneError)}
            />
            {phoneError && (
              <p role="alert" className="text-red-400 text-footnote font-medium">{phoneError}</p>
            )}
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_city')}</label>
            <CitySelect
              value={details.city}
              onChange={(city: CityItem) => setDetails(prev => ({ ...prev, city: city.name }))}
              placeholder={t('checkout_select_city')}
              searchPlaceholder={t('checkout_search_city')}
            />
          </div>
          <div className="space-y-2">
            <label className="account_field_label">{t('profile_address')}</label>
            <CustomInput
              placeholder={t('checkout_address')}
              value={details.shipping_address}
              onChange={(e) => setDetails(prev => ({ ...prev, shipping_address: e.target.value }))}
              type='text'
            />
          </div>
        </div>
        {saveError && (
          <p role="alert" className="text-red-400 text-subhead font-medium pb-4">{saveError}</p>
        )}
        {/* Save and Cancel buttons */}
        <div className="account_save_cancel">
          <Button
            onClick={onClose}
            type="button"
            variant="tinted"
            className="account_cancel_button">
            {t('profile_cancel')}
          </Button>
          <Button
            onClick={handleSave}
            disabled={isLoading}
            variant="accent"
            className="account_save_button"
          >
            {isLoading ? t('profile_saving') : t('profile_save')}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}
