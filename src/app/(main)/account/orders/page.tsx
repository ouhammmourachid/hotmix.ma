"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, ChevronLeft, MapPin, Package, Pencil, Phone, ShoppingBag, User, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import ModalLayout from '@/components/modal/modal-layout';
import { XButton } from '@/components/small-pieces';
import useAuth from '@/hooks/useAuth';
import { useTranslation } from '@/lib/i18n-utils';
import { getShippingPrice } from '@/lib/shipping';
import { forgetOpenOrder } from '@/lib/open-order';
import {
  CustomerOrder, OrderStatus, cancelMyOrder, isOrderLocked, listMyOrders, orderImageUrl,
} from '@/lib/customer-orders';
import EditOrderDialog from './edit-order-dialog';

// The normal path of an order; any other status ends it early and is shown on its own
const PROGRESS: OrderStatus[] = ['placed', 'confirmed', 'preparing', 'shipped'];

// Tinted pills, no outline, same as the rest of the site's chips
const STATUS_STYLE: Record<OrderStatus, string> = {
  placed: 'bg-greny/15 text-greny',
  confirmed: 'bg-sky-400/15 text-sky-300',
  preparing: 'bg-amber-400/15 text-amber-300',
  shipped: 'bg-emerald-400/15 text-emerald-300',
  cancelled: 'bg-red-500/15 text-red-300',
  failed_delivery: 'bg-red-500/15 text-red-300',
  returned: 'bg-fill text-label-2',
  change: 'bg-fill text-label-2',
};

const LOCALES = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA' } as const;

function StatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center h-7 px-3 rounded-full text-footnote font-semibold whitespace-nowrap ${STATUS_STYLE[status] ?? STATUS_STYLE.returned}`}>
      {t(`order_status_${status}`)}
    </span>
  );
}

function ProgressSteps({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  const current = PROGRESS.indexOf(status);
  if (current === -1) return null;
  return (
    <ol className="grid grid-cols-4 gap-1" aria-label={t(`order_status_${status}`)}>
      {PROGRESS.map((step, index) => {
        const reached = index <= current;
        return (
          <li key={step} className="flex flex-col gap-1.5" aria-current={index === current ? 'step' : undefined}>
            <span className={`h-1 rounded-full transition-colors ${reached ? 'bg-greny' : 'bg-fill-2'}`} />
            <span className={`flex items-center gap-1 text-[11px] sm:text-caption ${reached ? 'text-label' : 'text-label-3'}`}>
              {reached && <Check className="w-3 h-3 shrink-0 text-greny" aria-hidden />}
              {t(`order_status_${step}`)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function OrderCard({
  order,
  notice,
  onEdit,
  onCancel,
}: {
  order: CustomerOrder;
  notice?: string;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const { t, language } = useTranslation();
  const shipping = getShippingPrice(order.city);
  const placedOn = new Date(order.created.replace(' ', 'T')).toLocaleDateString(LOCALES[language] ?? 'fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <article className="bg-surface rounded-card overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-4">
        <div className="min-w-0">
          <h2 className="text-body font-semibold text-label tnum">{t('orders_number', { id: order.id.slice(0, 8).toUpperCase() })}</h2>
          <p className="text-footnote text-label-2 mt-0.5">{t('orders_placed_on', { date: placedOn })}</p>
        </div>
        <StatusBadge status={order.status} />
      </header>

      <div className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-5">
        <ProgressSteps status={order.status} />

        <ul className="divide-y divide-separator border-y border-separator">
          {order.items.map((item) => {
            const image = orderImageUrl(item.image);
            return (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <div className="relative w-14 h-[70px] shrink-0 rounded-xl overflow-hidden bg-fill">
                  {image
                    ? <Image src={image} alt={item.name} fill sizes="56px" className="object-cover" />
                    : <Package className="w-5 h-5 text-label-3 absolute inset-0 m-auto" aria-hidden />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-subhead font-medium text-label truncate">{item.name || '—'}</p>
                  <p className="text-footnote text-label-2 mt-0.5">
                    {[item.size && `${t('size')}: ${item.size}`, item.color && `${t('orders_color')}: ${item.color}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className="text-subhead text-label-2 whitespace-nowrap tnum">
                  {item.quantity} × <span className="text-label">{Number(item.price).toFixed(0)} DH</span>
                </p>
              </li>
            );
          })}
        </ul>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="bg-fill rounded-xl p-3.5 space-y-2 text-subhead">
            <p className="text-footnote font-medium text-label-2">{t('checkout_delivery_title')}</p>
            <p className="flex items-center gap-2 text-label"><User className="w-4 h-4 text-label-3 shrink-0" aria-hidden />{order.full_name}</p>
            <p className="flex items-center gap-2 text-label" dir="ltr"><Phone className="w-4 h-4 text-label-3 shrink-0" aria-hidden /><span className="tnum">{order.phone_number}</span></p>
            <p className="flex items-start gap-2 text-label">
              <MapPin className="w-4 h-4 text-label-3 shrink-0 mt-0.5" aria-hidden />
              <span className="break-words">{order.shipping_address}, {order.city}</span>
            </p>
          </div>
          <dl className="bg-fill rounded-xl p-3.5 space-y-2 text-subhead tnum">
            <div className="flex justify-between text-label-2"><dt>{t('cart_subtotal')}</dt><dd>{order.total_price.toFixed(0)} DH</dd></div>
            <div className="flex justify-between text-label-2"><dt>{t('cart_shipping')}</dt><dd>{shipping} DH</dd></div>
            <div className="flex justify-between items-baseline pt-2 border-t border-separator">
              <dt className="font-semibold text-label">{t('cart_total')}</dt>
              <dd className="text-body font-semibold text-greny">{(order.total_price + shipping).toFixed(0)} DH</dd>
            </div>
          </dl>
        </div>

        {notice && <p role="alert" className="text-subhead text-amber-200 bg-amber-400/10 rounded-xl px-3.5 py-3">{notice}</p>}

        {order.can_modify && (
          <div className="space-y-3">
            <p className="text-footnote text-label-2">{t('orders_modify_hint')}</p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button onClick={onEdit} variant="tinted" className="h-11 px-5 text-subhead">
                <Pencil aria-hidden />
                {t('orders_edit')}
              </Button>
              <Button
                onClick={onCancel}
                variant="tinted"
                className="h-11 px-5 text-subhead bg-red-500/10 text-red-400 hover:bg-red-500/15">
                <XCircle aria-hidden />
                {t('orders_cancel')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function CancelDialog({
  order,
  onClose,
  onCancelled,
  onLocked,
}: {
  order: CustomerOrder | null;
  onClose: () => void;
  onCancelled: (order: CustomerOrder) => void;
  onLocked: () => void;
}) {
  const { t } = useTranslation();
  const modalRef = useRef(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
  }, [order]);

  const confirm = async () => {
    if (!order) return;
    setIsCancelling(true);
    setError('');
    try {
      onCancelled(await cancelMyOrder(order.id));
    } catch (err) {
      if (isOrderLocked(err)) onLocked();
      else setError(t('orders_action_error'));
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <ModalLayout isOpen={Boolean(order)} onClose={onClose} modalRef={modalRef} cursorPadding={20} className="account_modal">
      <div ref={modalRef} className="account_modal_content" role="alertdialog" aria-labelledby="cancel-order-title">
        <XButton onClick={onClose} />
        <h1 id="cancel-order-title" className="account_modal_title">{t('orders_cancel_title')}</h1>
        <p className="text-subhead text-label-2 pt-2 pb-6">{t('orders_cancel_body')}</p>
        {error && <p role="alert" className="text-red-400 text-subhead font-medium pb-4">{error}</p>}
        <div className="account_save_cancel">
          <Button onClick={onClose} type="button" variant="tinted" className="account_cancel_button">
            {t('orders_keep')}
          </Button>
          <Button
            onClick={confirm}
            disabled={isCancelling}
            className="account_save_button rounded-full shadow-none bg-red-500 text-white font-semibold hover:bg-red-500/90">
            {isCancelling ? t('orders_cancelling') : t('orders_cancel')}
          </Button>
        </div>
      </div>
    </ModalLayout>
  );
}

export default function OrdersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<CustomerOrder | null>(null);
  const [cancelling, setCancelling] = useState<CustomerOrder | null>(null);
  // Per-order message, e.g. when the shop confirmed it while the customer was changing it
  const [notices, setNotices] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      setOrders(await listMyOrders());
    } catch (error) {
      console.error('Failed to load orders:', error);
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    if (user?.id) load();
  }, [user?.id, load]);

  const replaceOrder = (updated: CustomerOrder) => {
    setOrders(prev => prev?.map(o => (o.id === updated.id ? updated : o)) ?? prev);
    setNotices(prev => ({ ...prev, [updated.id]: '' }));
  };

  // The shop confirmed it meanwhile: say so, close the dialog and show the current status
  const handleLocked = (orderId: string) => {
    setEditing(null);
    setCancelling(null);
    setNotices(prev => ({ ...prev, [orderId]: t('orders_locked') }));
    listMyOrders().then(setOrders).catch(() => {});
  };

  return (
    <div className="min-h-[60vh] px-4 sm:px-6 max-w-3xl mx-auto pt-6 sm:pt-10 pb-28 md:pb-16 text-label space-y-6">
      <Link href="/account" className="inline-flex items-center gap-1 h-9 -ms-1 pe-3 ps-1 rounded-full text-subhead text-label-2 hover:text-label hover:bg-fill transition-colors">
        <ChevronLeft className="w-5 h-5 rtl:rotate-180" aria-hidden />
        <span>{t('profile_title')}</span>
      </Link>

      <div>
        <h1 className="text-title-1 md:text-large-title font-semibold">{t('orders_title')}</h1>
        <p className="text-subhead text-label-2 mt-1">{t('orders_subtitle')}</p>
      </div>

      {loadError ? (
        <div role="alert" className="bg-surface rounded-card flex flex-col items-center text-center gap-4 px-6 py-12">
          <p className="text-body text-label-2">{t('orders_load_error')}</p>
          <Button onClick={load} variant="tinted" className="h-11 px-6 text-subhead">
            {t('orders_retry')}
          </Button>
        </div>
      ) : orders === null ? (
        <div className="space-y-4" aria-busy="true">
          {[0, 1].map(i => <Skeleton key={i} className="h-72 w-full rounded-card bg-surface" />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center text-center py-16">
          <div className="w-20 h-20 rounded-full bg-fill text-greny flex items-center justify-center mb-6">
            <ShoppingBag className="w-9 h-9" strokeWidth={1.75} aria-hidden />
          </div>
          <p className="text-title-2 font-semibold">{t('orders_empty')}</p>
          <p className="text-subhead text-label-2 max-w-sm mt-2">{t('orders_empty_hint')}</p>
          <Link
            href="/products"
            className="mt-8 inline-flex items-center h-12 px-6 rounded-full bg-greny text-primary font-semibold hover:bg-greny/90 transition-[background-color,transform] duration-200 active:scale-[0.98]">
            {t('checkout_continue_shopping')}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map(order => (
            <OrderCard
              key={order.id}
              order={order}
              notice={notices[order.id]}
              onEdit={() => setEditing(order)}
              onCancel={() => setCancelling(order)} />
          ))}
        </div>
      )}

      <EditOrderDialog
        order={editing}
        onClose={() => setEditing(null)}
        onSaved={(updated) => {
          replaceOrder(updated);
          setEditing(null);
        }}
        onLocked={() => editing && handleLocked(editing.id)} />

      <CancelDialog
        order={cancelling}
        onClose={() => setCancelling(null)}
        onCancelled={(updated) => {
          replaceOrder(updated);
          forgetOpenOrder(updated.id);
          setCancelling(null);
        }}
        onLocked={() => cancelling && handleLocked(cancelling.id)} />
    </div>
  );
}
