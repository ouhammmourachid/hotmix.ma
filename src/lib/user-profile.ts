import pb from '@/lib/pocketbase';
import { toLocalPhone } from '@/lib/phone';

// The delivery details a customer can keep on their account (fields of the PocketBase `users` record)
export interface ContactDetails {
  full_name: string;
  shipping_address: string;
  city: string;
  phone_number: string;
}

type UserRecord = {
  id: string;
  name?: string;
  shipping_address?: string;
  city?: string;
  phone_number?: string;
} | null | undefined;

export function profileContact(user: UserRecord): ContactDetails {
  return {
    full_name: user?.name || '',
    shipping_address: user?.shipping_address || '',
    city: user?.city || '',
    phone_number: user?.phone_number || '',
  };
}

// After an order, fill in the account fields that are still empty; ones the customer already set are kept
export async function saveMissingContact(user: UserRecord, details: ContactDetails): Promise<void> {
  if (!user?.id) return;
  const saved = profileContact(user);
  const patch: Record<string, string> = {};
  if (!saved.full_name && details.full_name.trim()) patch.name = details.full_name.trim();
  if (!saved.shipping_address && details.shipping_address.trim()) patch.shipping_address = details.shipping_address.trim();
  if (!saved.city && details.city) patch.city = details.city;
  if (!saved.phone_number && details.phone_number) patch.phone_number = toLocalPhone(details.phone_number);
  if (Object.keys(patch).length === 0) return;
  // requestKey null: the SDK would otherwise cancel this if another update to the user starts meanwhile
  await pb.collection('users').update(user.id, patch, { requestKey: null });
}
