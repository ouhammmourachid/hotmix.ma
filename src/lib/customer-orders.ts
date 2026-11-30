import pb from '@/lib/pocketbase';

// A logged-in customer's order, as returned by the /api/my/orders routes (customer_orders.pb.js)
export type OrderStatus =
  | 'placed' | 'confirmed' | 'preparing' | 'shipped'
  | 'cancelled' | 'returned' | 'failed_delivery' | 'change';

export interface CustomerOrderItem {
  id: string;
  product_id: string;
  name: string;
  // "collectionId/recordId/filename", or empty when the product has no image or was deleted
  image: string;
  color: string;
  size: string;
  quantity: number;
  price: number;
}

export interface CustomerOrder {
  id: string;
  created: string;
  status: OrderStatus;
  // Only a 'placed' order can still be edited or cancelled
  can_modify: boolean;
  full_name: string;
  phone_number: string;
  city: string;
  shipping_address: string;
  total_price: number;
  items: CustomerOrderItem[];
}

export interface DeliveryDetails {
  full_name: string;
  phone_number: string;
  city: string;
  shipping_address: string;
}

// The server answers 409 { code: 'order_locked' } when the shop confirmed the order meanwhile
export function isOrderLocked(error: unknown): boolean {
  const e = error as { status?: number; response?: { code?: string } };
  return e?.status === 409 && e.response?.code === 'order_locked';
}

export function orderImageUrl(image: string): string | null {
  return image ? `https://hotmix-files.s3.eu-north-1.amazonaws.com/${image}` : null;
}

// requestKey null: the SDK would otherwise cancel one of two identical requests sent close together
const NO_CANCEL = { requestKey: null };

export async function listMyOrders(): Promise<CustomerOrder[]> {
  const res = await pb.send<{ items: CustomerOrder[] }>('/api/my/orders', { method: 'GET', ...NO_CANCEL });
  return res.items;
}

export function updateMyOrder(orderId: string, details: DeliveryDetails): Promise<CustomerOrder> {
  return pb.send<CustomerOrder>(`/api/my/orders/${encodeURIComponent(orderId)}`, { method: 'PATCH', body: details, ...NO_CANCEL });
}

export function cancelMyOrder(orderId: string): Promise<CustomerOrder> {
  return pb.send<CustomerOrder>(`/api/my/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', ...NO_CANCEL });
}
