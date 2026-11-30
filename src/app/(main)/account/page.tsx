"use client"
import React, { useState } from 'react';
import UpdateProfile from './update-profile';
import { Button } from '@/components/ui/button';
import { Pencil, Heart, LogOut, ChevronRight, ShoppingBag } from 'lucide-react';
import useAuth from "@/hooks/useAuth";
import { useTranslation } from '@/lib/i18n-utils';
import Link from 'next/link';

// One saved detail as a row of a grouped list; an empty one says so in muted text instead of a bare dash
function ProfileField({ label, value, emptyText, dir, className = '' }: {
  label: string;
  value?: string;
  emptyText: string;
  dir?: 'ltr';
  className?: string;
}) {
  return (
    <div className={`px-4 py-3 min-w-0 ${className}`}>
      <dt className="text-caption text-label-2">{label}</dt>
      <dd className="mt-0.5">
        {value
          ? <span dir={dir} className="text-subhead text-label block break-words">{value}</span>
          : <span className="text-subhead text-label-3 block">{emptyText}</span>}
      </dd>
    </div>
  );
}

// A tappable row that leads somewhere else, iOS settings style
function NavRow({ href, icon, title, subtitle }: {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-fill active:bg-fill-2 transition-colors group">
      <span className="w-9 h-9 rounded-[10px] bg-greny/15 text-greny flex items-center justify-center shrink-0" aria-hidden>
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-body font-medium text-label">{title}</span>
        <span className="block text-footnote text-label-2 truncate">{subtitle}</span>
      </span>
      <ChevronRight className="w-5 h-5 text-label-3 group-hover:text-label-2 transition-colors rtl:rotate-180 shrink-0" aria-hidden />
    </Link>
  );
}

export default function ProfilePage() {
  const [isModalInfoOpen, setIsModalInfoOpen] = useState(false);
  const { t } = useTranslation();
  const { user, logout } = useAuth();

  const displayName = user?.name || user?.username;
  const userInitial = (displayName || user?.email || 'U')[0].toUpperCase();

  return (
    <div className="min-h-screen px-4 sm:px-6 max-w-2xl mx-auto pt-8 sm:pt-12 pb-28 md:pb-16 text-label">
      {/* Identity and saved details in one compact card; name and email live in the header row only */}
      <section className="bg-surface rounded-card overflow-hidden mb-8">
        <header className="flex items-center gap-3.5 p-4">
          <div className="w-12 h-12 rounded-full bg-greny/15 text-greny flex items-center justify-center text-title-3 font-semibold shrink-0" aria-hidden>
            {userInitial}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-body font-semibold text-label truncate">{displayName || t('profile_title')}</h1>
            {user?.email && (
              <p className="text-footnote text-label-2 truncate">{user.email}</p>
            )}
          </div>
          <Button
            onClick={() => setIsModalInfoOpen(true)}
            variant="tinted"
            aria-label={t('profile_edit_title')}
            className="h-9 w-9 p-0 sm:w-auto sm:px-4 text-footnote shrink-0">
            <Pencil aria-hidden />
            <span className="hidden sm:inline">{t('profile_edit_title')}</span>
          </Button>
        </header>
        <dl className="grid grid-cols-2 border-t border-separator">
          <ProfileField label={t('profile_phone')} value={user?.phone_number} emptyText={t('profile_not_set')} dir="ltr" />
          <ProfileField label={t('profile_city')} value={user?.city} emptyText={t('profile_not_set')} className="border-s border-separator" />
          <ProfileField label={t('profile_address')} value={user?.shipping_address} emptyText={t('profile_not_set')} className="col-span-2 border-t border-separator" />
        </dl>
      </section>

      {/* Where to go next */}
      <nav className="bg-surface rounded-card overflow-hidden divide-y divide-separator mb-8">
        <NavRow
          href="/account/orders"
          icon={<ShoppingBag className="w-[18px] h-[18px]" />}
          title={t('orders_title')}
          subtitle={t('orders_subtitle')} />
        <NavRow
          href="/wishlist"
          icon={<Heart className="w-[18px] h-[18px]" />}
          title={t('side_menu_wishlist')}
          subtitle={t('wishlist_subtitle')} />
      </nav>

      {/* Sign out stands alone, like a destructive row in iOS settings */}
      <div className="bg-surface rounded-card overflow-hidden">
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-4 py-3.5 text-body font-medium text-red-400 hover:bg-fill active:bg-fill-2 transition-colors">
          <LogOut className="w-[18px] h-[18px]" aria-hidden />
          {t('nav_logout')}
        </button>
      </div>

      <UpdateProfile
        isOpen={isModalInfoOpen}
        onClose={() => setIsModalInfoOpen(false)}
      />
    </div>
  );
}
