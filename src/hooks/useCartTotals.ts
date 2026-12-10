'use client'

import { useCartStore } from '@/stores/cart'
import { getEffectivePrice } from '@/lib/utils'
import { usePackOffers } from '@/components/offers/PackOfferProvider'
import { computePackOffers, type PackOfferConfig, type PackOffersResult } from '@/lib/pack-offer'

export interface CartTotals extends PackOffersResult {
  /** Somme des articles à leur prix unitaire, avant offres pack */
  subtotal: number
  /** Total à payer hors livraison (subtotal - discount) */
  total: number
  /** Toutes les offres configurées (pour information) */
  offers: PackOfferConfig[]
}

// Source unique des totaux du panier côté client — utilisée par le drawer,
// la page panier et le checkout pour qu'ils affichent tous le même montant.
export function useCartTotals(): CartTotals {
  const items = useCartStore((state) => state.items)
  const offers = usePackOffers()

  const subtotal = items.reduce(
    (sum, item) => sum + getEffectivePrice(item.regularPrice, item.salePrice) * item.quantity,
    0
  )

  // Toutes les offres actives sont calculées d'un coup : chacune sur ses propres
  // produits, sans qu'un article puisse être remisé deux fois.
  const pack = computePackOffers(
    items.map((item) => ({
      productId: item.productId,
      unitPrice: getEffectivePrice(item.regularPrice, item.salePrice),
      quantity: item.quantity,
    })),
    offers
  )

  return {
    ...pack,
    subtotal,
    total: Math.max(0, subtotal - pack.discount),
    offers,
  }
}
