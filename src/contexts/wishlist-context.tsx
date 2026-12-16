'use client'

import React, { createContext, useContext, useState, useEffect, useRef } from 'react'
import pb from '@/lib/pocketbase'
import useAuth from '@/hooks/useAuth'
import { trackAddToWishlist } from '@/lib/pixel'

interface WishListContextType {
  wishListItems: string[]
  addToWithList: (id:string) => void
  removeFromWithList: (id: string) => void
  isInWithList: (id: string) => boolean
  totalWishList: number
  isInitialized: boolean
}

const WishListContext = createContext<WishListContextType | undefined>(undefined)

// requestKey null: the SDK cancels a pending request when another one with the same key starts,
// which would drop all but the last of several quick wishlist taps
const NO_CANCEL = { requestKey: null }

// Adds products to the account's wishlist and returns the ones it kept. One product that no longer
// exists makes PocketBase reject the whole batch, so on failure they are added one at a time.
async function addToAccount(userId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return []
  try {
    await pb.collection('users').update(userId, { 'wishlist+': ids }, NO_CANCEL)
    return ids
  } catch {
    const kept: string[] = []
    for (const id of ids) {
      try {
        await pb.collection('users').update(userId, { 'wishlist+': id }, NO_CANCEL)
        kept.push(id)
      } catch {
        // The product was deleted; leave it out
      }
    }
    return kept
  }
}

export function WishListProvider({ children }: { children: React.ReactNode }) {
  const [isInitialized, setIsInitialized] = useState(false)
  const [wishListItems, setWishListItems] = useState<string[]>([])
  const { user } = useAuth()
  const userId: string | null = user?.id ?? null
  // The account the list was last merged with, so it merges once per login and not on every user update
  const syncedUserId = useRef<string | null>(null)
  const itemsRef = useRef<string[]>([])
  itemsRef.current = wishListItems

  useEffect(() => {
    // Only run on client after mount
    const storedItems = localStorage.getItem('wishlist-items')
    setWishListItems(storedItems ? JSON.parse(storedItems) : [])
    setIsInitialized(true)
  }, [])

  useEffect(() => {
    if (isInitialized) {
      localStorage.setItem('wishlist-items', JSON.stringify(wishListItems))
    }
  }, [wishListItems, isInitialized])

  // On login (or a page load while logged in): merge this device's list with the account's, both ways
  useEffect(() => {
    if (!isInitialized) return
    if (!userId) {
      // Logged out: the list belongs to the account, so don't leave it for the next person on this device
      if (syncedUserId.current) setWishListItems([])
      syncedUserId.current = null
      return
    }
    if (syncedUserId.current === userId) return

    let cancelled = false
    const localAtStart = itemsRef.current
    ;(async () => {
      try {
        const record = await pb.collection('users').getOne(userId, { fields: 'wishlist', ...NO_CANCEL })
        // No wishlist field means the database hasn't been updated yet; keep the list on this device only
        if (cancelled || !Array.isArray(record.wishlist)) return
        const saved: string[] = record.wishlist
        const added = await addToAccount(userId, localAtStart.filter(id => !saved.includes(id)))
        if (cancelled) return
        syncedUserId.current = userId
        const merged = [...saved, ...added]
        // Keep anything hearted while the merge was running (it was already sent to the account)
        setWishListItems(prev => [...merged, ...prev.filter(id => !merged.includes(id) && !localAtStart.includes(id))])
      } catch (err) {
        console.error('Failed to sync wishlist with account:', err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [userId, isInitialized])

  // Logged in: save each change to the account too. A failure only loses it on other devices.
  const saveChange = (patch: Record<string, string>) => {
    if (!userId) return
    pb.collection('users').update(userId, patch, NO_CANCEL)
      .catch(err => console.error('Failed to save wishlist change:', err))
  }

  const addToWithList = (id: string) => {
    if (itemsRef.current.includes(id)) return
    trackAddToWishlist(id)
    setWishListItems(prev => (prev.includes(id) ? prev : [...prev, id]))
    saveChange({ 'wishlist+': id })
  }
  const removeFromWithList = (id: string) => {
    setWishListItems(prev => prev.filter(item => item !== id))
    saveChange({ 'wishlist-': id })
  }
  const isInWithList = (id: string) => wishListItems.includes(id)
  const totalWishList = wishListItems.length

  return (
    <WishListContext.Provider
      value={{
        wishListItems,
        addToWithList,
        removeFromWithList,
        isInWithList,
        totalWishList,
        isInitialized,
      }}
    >
      {children}
    </WishListContext.Provider>
  )
}

export function useWishlist() {
  const context = useContext(WishListContext)
  if (!context) {
    throw new Error('useWishlist must be used within a WishListProvider')
  }
  return context
}
